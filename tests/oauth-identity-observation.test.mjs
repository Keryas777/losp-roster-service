import test from "node:test";
import assert from "node:assert/strict";
import {observeIdToken,observeProviderAuthorizationError,preserveFreshOAuthRefreshObservation,
  attachOAuthObservationCookie,readOAuthObservationCookie,clearOAuthObservationCookie}
  from "../src/oauth-identity-observation.js";
import {handleCallback,handleOAuthStatus} from "../src/oauth-callback.js";

const env={CAPTAIN_ENCRYPTION_KEY_HEX:"a".repeat(64)};
const SESSION="a".repeat(43);
const b64=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
const jwt=(header,claims)=>`${b64(header)}.${b64(claims)}.synthetic-signature`;

test("missing and malformed ID tokens are observed without token material",()=>{
  assert.deepEqual(observeIdToken(undefined),{
    source:"oauth-response",idTokenReceived:"no",format:"not-applicable",
    identityAvailable:"no",issuerPresent:false,subjectPresent:false,algorithm:null,
    algorithmCandidateAllowed:false,signingKeys:"not-checked",cryptographicallyVerified:false,
    issuerAudienceTimeValid:false,stability:"not-verifiable",reason:"id-token-not-returned"
  });
  for(const token of ["not-a-jwt","a.b","a.b.c.d",jwt({alg:"none"},{iss:"issuer",sub:"private-subject"})]){
    const observed=observeIdToken(token);
    assert.equal(observed.cryptographicallyVerified,false);
    assert.doesNotMatch(JSON.stringify(observed),/private-subject|issuer\.invalid/);
  }
});

test("JWT-shaped claims and allowed algorithm are detected but never treated as verified",()=>{
  const observed=observeIdToken(jwt({alg:"RS256",kid:"private-key-id"},
    {iss:"https://issuer.invalid",sub:"private-subject",aud:"private-client"}));
  assert.equal(observed.idTokenReceived,"yes");
  assert.equal(observed.issuerPresent,true);assert.equal(observed.subjectPresent,true);
  assert.equal(observed.identityAvailable,"claims-present-unverified");
  assert.equal(observed.algorithm,"RS256");assert.equal(observed.algorithmCandidateAllowed,true);
  assert.equal(observed.signingKeys,"not-checked");assert.equal(observed.cryptographicallyVerified,false);
  assert.equal(observed.issuerAudienceTimeValid,false);assert.equal(observed.stability,"not-verifiable");
  assert.doesNotMatch(JSON.stringify(observed),/private-subject|issuer\.invalid|private-client|private-key-id/);
});

test("signature, issuer, audience, time and cross-session identity are not accepted without trusted OIDC keys",()=>{
  const cases=[
    {iss:"https://expected.invalid",sub:"same-account",aud:"client",exp:Date.now()/1000+3600},
    {iss:"https://wrong.invalid",sub:"same-account",aud:"other-client",exp:1},
    {iss:"https://expected.invalid",sub:"different-account",aud:"client",exp:1}
  ];
  const outputs=cases.map(claims=>observeIdToken(jwt({alg:"RS256",kid:"untrusted-kid"},claims)));
  for(const output of outputs){
    assert.equal(output.cryptographicallyVerified,false);
    assert.equal(output.issuerAudienceTimeValid,false);
    assert.equal(output.signingKeys,"not-checked");
    assert.equal(output.stability,"not-verifiable");
    assert.equal(output.reason,"trusted-issuer-and-key-source-not-configured");
  }
  assert.doesNotMatch(JSON.stringify(outputs),/expected\.invalid|wrong\.invalid|same-account|different-account|other-client|untrusted-kid/);
  assert.equal(observeIdToken(jwt({alg:"HS256"},{iss:"issuer",sub:"account"})).reason,
    "algorithm-not-in-candidate-allowlist");
});

test("the short-lived observation cookie is HMAC-protected and carries only fixed metadata",async()=>{
  const observation=observeIdToken(jwt({alg:"PS256"},{iss:"issuer",sub:"private-subject"}));
  const response=await attachOAuthObservationCookie(new Response(null,{status:303}),observation,env,SESSION);
  const setCookie=response.headers.getSetCookie().find(value=>value.startsWith("__Host-losp_oidc_observation="));
  assert.match(setCookie,/Max-Age=900; Path=\/; Secure; HttpOnly; SameSite=Strict/);
  const value=setCookie.split(";",1)[0].split("=")[1];
  const request=new Request("https://losp-roster-service.deliriousfan7.workers.dev/admin/api/oauth-observation",{
    headers:{Cookie:"__Host-losp_oidc_observation="+value+"; __Host-losp_oidc_observation_session="+SESSION}});
  const read=await readOAuthObservationCookie(request,env);
  assert.equal(read.algorithm,"PS256");assert.equal(read.subjectPresent,true);
  assert.doesNotMatch(JSON.stringify(read),/private-subject|issuer\.invalid|private-key-id/);
  const tampered=value.slice(0,-1)+(value.endsWith("a")?"b":"a");
  const bad=await readOAuthObservationCookie(new Request(request.url,{headers:{Cookie:
    "__Host-losp_oidc_observation="+tampered+"; __Host-losp_oidc_observation_session="+SESSION}}),env);
  assert.equal(bad,null);
  const other=await readOAuthObservationCookie(new Request(request.url,{headers:{Cookie:
    "__Host-losp_oidc_observation="+value+"; __Host-losp_oidc_observation_session="+"b".repeat(43)}}),env);
  assert.equal(other,null);
  const actualNow=Date.now;
  try{
    Date.now=()=>actualNow()+900001;
    assert.equal(await readOAuthObservationCookie(request,env),null);
  }finally{Date.now=actualNow;}
  const duplicate=await readOAuthObservationCookie(new Request(request.url,{headers:{Cookie:
    "__Host-losp_oidc_observation="+value+"; __Host-losp_oidc_observation="+value+
    "; __Host-losp_oidc_observation_session="+SESSION}}),env);
  assert.equal(duplicate,null);
  const cleared=clearOAuthObservationCookie(new Response(null));
  assert.ok(cleared.headers.getSetCookie().some(row=>/__Host-losp_oidc_observation=; Max-Age=0/.test(row)));
  assert.ok(cleared.headers.getSetCookie().some(row=>/__Host-losp_oidc_observation_session=; Max-Age=0/.test(row)));
});

test("the isolated admin OAuth flow stops after token exchange without Scopely data calls",async()=>{
  const state="c".repeat(43),verifier="d".repeat(43),binding="e".repeat(43),calls=[];
  const response=await handleCallback(new Request(
    "https://losp-roster-service.deliriousfan7.workers.dev/oauth/callback?state="+state+"&code=sample",{
      headers:{Cookie:[
        "__Host-losp_oauth_state="+state,
        "__Host-losp_oauth_verifier="+verifier,
        "__Host-losp_oauth_observation_return="+state,
        "__Host-losp_oidc_observation_session="+binding
      ].join("; ")}
    }),{SCOPELY_CLIENT_ID:"client",SCOPELY_CLIENT_SECRET:"secret",
      CAPTAIN_ENCRYPTION_KEY_HEX:env.CAPTAIN_ENCRYPTION_KEY_HEX},async url=>{
    calls.push(url);
    return Response.json({access_token:"PRIVATE_ACCESS",token_type:"Bearer",
      id_token:jwt({alg:"RS256",kid:"private-kid"},{iss:"private-issuer",sub:"private-subject"})});
  });
  assert.equal(response.status,200);
  assert.match(await response.text(),/href="\/admin\/api\/oauth-observation"/);
  assert.equal(response.headers.get("location"),null);
  assert.deepEqual(calls,["https://hydra-public.prod.m3.scopelypv.com/oauth2/token"]);
  const setCookies=response.headers.getSetCookie();
  const observationCookie=setCookies.find(value=>value.startsWith("__Host-losp_oidc_observation="));
  assert.match(observationCookie,/Max-Age=900; Path=\/; Secure; HttpOnly; SameSite=Strict/);
  assert.ok(setCookies.some(value=>value.startsWith("__Host-losp_oauth_observation_return=; Max-Age=0")));
  assert.ok(!setCookies.some(value=>value.startsWith("__Host-losp_oidc_observation_session=;")));
  assert.doesNotMatch(JSON.stringify([...response.headers]),/PRIVATE_ACCESS|private-subject|private-issuer|private-kid/);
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
