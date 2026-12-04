import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import worker from "../src/index.js";

const origin = "https://losp-roster-service.deliriousfan7.workers.dev";
const env = { SCOPELY_CLIENT_ID: "test-client-id" };
const call = (path, options = {}, bindings = env) =>
  worker.fetch(new Request(origin + path, options), bindings);

function cookiesFrom(response) {
  const cookies = response.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  return Object.fromEntries(cookies.map(cookie => {
    const [pair] = cookie.split(";");
    const at = pair.indexOf("=");
    const name = pair.slice(0, at);
    const value = pair.slice(at + 1);
    assert.match(cookie, /; Max-Age=600; Path=\/; Secure; HttpOnly; SameSite=Lax$/);
    assert.doesNotMatch(cookie, /; Domain=/i);
    return [name, value];
  }));
}

test("GET /login constructs Scopely OAuth 2.0 authorization code URL with PKCE", async () => {
  const response = await call("/login");
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.equal(response.headers.get("x-robots-tag"), "noindex");

  const target = new URL(response.headers.get("location"));
  assert.equal(target.origin, "https://hydra-public.prod.m3.scopelypv.com");
  assert.equal(target.pathname, "/oauth2/auth");
  assert.equal(target.searchParams.get("response_type"), "code");
  assert.equal(target.searchParams.get("client_id"), env.SCOPELY_CLIENT_ID);
  assert.equal(target.searchParams.get("redirect_uri"), origin + "/oauth/callback");
  assert.equal(target.searchParams.get("scope"), "openid m3p.f.pr.pro");
  assert.equal(target.searchParams.get("code_challenge_method"), "S256");
  assert.equal(target.searchParams.has("client_secret"), false);

  const cookies = cookiesFrom(response);
  const state = cookies["__Host-losp_oauth_state"];
  const verifier = cookies["__Host-losp_oauth_verifier"];
  assert.match(state, /^[A-Za-z0-9_-]{43}$/);
  assert.match(verifier, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(target.searchParams.get("state"), state);
  const expectedChallenge = createHash("sha256").update(verifier).digest("base64url");
  assert.equal(target.searchParams.get("code_challenge"), expectedChallenge);
});

test("each login generates unique state and verifier", async () => {
  const a = cookiesFrom(await call("/login"));
  const b = cookiesFrom(await call("/login"));
  assert.notEqual(a["__Host-losp_oauth_state"], b["__Host-losp_oauth_state"]);
  assert.notEqual(a["__Host-losp_oauth_verifier"], b["__Host-losp_oauth_verifier"]);
});

test("login refuses non-production hosts", async () => {
  const response = await worker.fetch(
    new Request("https://preview.example.workers.dev/login"), env
  );
  assert.equal(response.status, 404);
  assert.equal(response.headers.get("location"), null);
});

test("login fails closed when no Client ID is configured", async () => {
  const response = await call("/login", {}, {});
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("location"), null);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("login accepts GET only", async () => {
  const response = await call("/login", { method: "POST" });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET");
});

test("health, home and unknown routes retain existing Worker behavior", async () => {
  const health = await call("/health");
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), {
    status: "ok", service: "losp-roster-service", version: "0.1.2"
  });
  const home = await call("/");
  assert.equal(home.status, 302);
  assert.equal(home.headers.get("location"), origin + "/index.html");
  const notFound = await call("/missing");
  assert.equal(notFound.status, 404);
});



test("standard provider authorization errors use a closed category list and disclose no raw details",()=>{
  const errors=["access_denied","invalid_scope","invalid_request","unauthorized_client",
    "unsupported_response_type","server_error","temporarily_unavailable","login_required",
    "consent_required","interaction_required","account_selection_required",
    "invalid_request_object","invalid_request_uri","request_not_supported",
    "request_uri_not_supported","registration_not_supported","request_forbidden"];
  for(const error of errors){
    const value=observeProviderAuthorizationError(error,"private claim value","<b>private hint</b>");
    assert.equal(value.providerErrorCategory,error);
    assert.equal(value.idTokenReceived,"not-observed");
    assert.equal(value.cryptographicallyVerified,false);
    assert.doesNotMatch(JSON.stringify(value),/private claim|private hint|<b>/);
  }
  assert.equal(observeProviderAuthorizationError("provider_private_error",
    "request is forbidden").providerErrorCategory,"other");
  assert.equal(observeProviderAuthorizationError("provider_private_error",
    "request is forbidden").providerDetailCategory,"authorization-policy");
});

test("provider descriptions are reduced to fixed diagnostic categories",()=>{
  const cases=[
    ["No CSRF value available in the session cookie","You are not allowed to perform this action.",
      "csrf-cookie-missing"],
    ["CSRF value does not match stored value","", "csrf-cookie-invalid"],
    ["requested scope is not allowed","", "scope-rejected"],
    ["redirect_uri was rejected","", "redirect-uri-rejected"],
    ["code_verifier does not match","", "pkce-rejected"],
    ["client is not authorized","", "client-not-authorized"],
    ["login session cookie missing","", "provider-session"],
    ["arbitrary private text user@example.invalid","", "unclassified"]
  ];
  for(const [description,hint,expected] of cases){
    const value=observeProviderAuthorizationError("request_forbidden",description,hint);
    assert.equal(value.providerDetailCategory,expected);
    for(const raw of ["CSRF value","stored value","scope is not allowed",
      "redirect_uri","code_verifier","user@example"])
      assert.ok(!JSON.stringify(value).includes(raw));
  }
});

test("request_forbidden callback retains only safe metadata and never exchanges a code",async()=>{
  const state="f".repeat(43),verifier="g".repeat(43),calls=[];
  const raw="No CSRF value available in the session cookie; private-user@example.invalid";
  const request=new Request("https://losp-roster-service.deliriousfan7.workers.dev/oauth/callback?"+
    new URLSearchParams({error:"request_forbidden",error_description:raw,
      error_hint:"You are not allowed to perform this action.",state}),{
    headers:{Cookie:[
      "__Host-losp_oauth_state="+state,
      "__Host-losp_oauth_verifier="+verifier,
      "__Host-losp_oauth_observation_return="+state,
      "__Host-losp_oidc_observation_session="+SESSION
    ].join("; ")}
  });
  const response=await handleCallback(request,{CAPTAIN_ENCRYPTION_KEY_HEX:env.CAPTAIN_ENCRYPTION_KEY_HEX},
    async url=>{calls.push(String(url));throw Error("token endpoint must not be called");});
  assert.equal(response.status,303);
  assert.match(response.headers.get("location"),/observation-provider-request_forbidden/);
  assert.doesNotMatch(response.headers.get("location"),/CSRF|private-user|error_description/i);
  assert.deepEqual(calls,[]);
  const cookies=response.headers.getSetCookie();
  const observationCookie=cookies.find(value=>value.startsWith("__Host-losp_oidc_observation="));
  assert.match(observationCookie,/Max-Age=900; Path=\/; Secure; HttpOnly; SameSite=Strict/);
  assert.ok(cookies.some(value=>value.startsWith("__Host-losp_oauth_observation_return=; Max-Age=0")));
  const value=observationCookie.split(";",1)[0].split("=")[1];
  const diagnostic=await readOAuthObservationCookie(new Request(
    "https://losp-roster-service.deliriousfan7.workers.dev/admin/api/oauth-observation",{
      headers:{Cookie:"__Host-losp_oidc_observation="+value+
        "; __Host-losp_oidc_observation_session="+SESSION}
    }),env);
  assert.equal(diagnostic.source,"authorization-error");
  assert.equal(diagnostic.providerErrorCategory,"request_forbidden");
  assert.equal(diagnostic.providerDetailCategory,"csrf-cookie-missing");
  assert.equal(diagnostic.idTokenReceived,"not-observed");
  assert.equal(diagnostic.cryptographicallyVerified,false);
  assert.doesNotMatch(JSON.stringify(diagnostic),/CSRF value|private-user|example.invalid/);
  const status=handleOAuthStatus(new Request(response.headers.get("location")));
  assert.match(await status.text(),/Consulter le diagnostic administrateur à usage unique/);
});

test("optional observation failure cannot fail an otherwise successful OAuth exchange",async()=>{
  const state="h".repeat(43),verifier="i".repeat(43),calls=[];
  const sensitiveEnv={SCOPELY_CLIENT_ID:"client",SCOPELY_CLIENT_SECRET:"secret"};
  Object.defineProperty(sensitiveEnv,"CAPTAIN_ENCRYPTION_KEY_HEX",{get(){throw Error("instrumentation failure");}});
  const response=await handleCallback(new Request(
    "https://losp-roster-service.deliriousfan7.workers.dev/oauth/callback?state="+state+"&code=sample",{
      headers:{Cookie:[
        "__Host-losp_oauth_state="+state,
        "__Host-losp_oauth_verifier="+verifier,
        "__Host-losp_oauth_observation_return="+state,
        "__Host-losp_oidc_observation_session="+SESSION
      ].join("; ")}
    }),sensitiveEnv,async url=>{
      calls.push(String(url));
      return Response.json({access_token:"PRIVATE_ACCESS",token_type:"Bearer",
        id_token:jwt({alg:"RS256"},{iss:"issuer",sub:"private-subject"})});
    });
  assert.equal(response.status,200);
  assert.deepEqual(calls,["https://hydra-public.prod.m3.scopelypv.com/oauth2/token"]);
  assert.doesNotMatch(await response.text(),/PRIVATE_ACCESS|private-subject|issuer/);
});

test("only a fresh, valid aggregate refresh observation can be retained",()=>{
  const now=Date.now();
  const data={version:1,status:"available",observedAt:new Date(now-3600000).toISOString(),
    expiresAt:new Date(now+23*3600000).toISOString(),successfulRefreshes:2,
    idTokenPresent:2,idTokenAbsent:0,jwtReadable:2,issPresent:2,subPresent:2,
    unknownFormats:0,unknownAlgorithms:0,observationUnavailable:0,
    algorithms:{RS256:2,PS256:0,ES256:0},token:"must-not-copy"};
  const retained=preserveFreshOAuthRefreshObservation(data,now);
  assert.ok(retained);
  assert.deepEqual(Object.keys(retained).sort(),
    ["algorithms","expiresAt","idTokenAbsent","idTokenPresent","issPresent","jwtReadable",
      "observationUnavailable","observedAt","status","subPresent","successfulRefreshes",
      "unknownAlgorithms","unknownFormats","version"].sort());
  assert.equal(retained.expiresAt,data.expiresAt);
  assert.equal(preserveFreshOAuthRefreshObservation({...data,expiresAt:new Date(now-1).toISOString()},now),null);
  assert.equal(preserveFreshOAuthRefreshObservation({...data,status:"unavailable"},now),null);
  assert.equal(preserveFreshOAuthRefreshObservation({...data,successfulRefreshes:0},now),null);
});
