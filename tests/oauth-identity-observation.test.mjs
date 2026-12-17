import test from "node:test";
import assert from "node:assert/strict";
import {createHash,createSign,generateKeyPairSync} from "node:crypto";
import {observeIdToken,verifyIdToken,observeRefreshIdToken,
  observeProviderAuthorizationError,preserveFreshOAuthRefreshObservation,
  attachOAuthObservationCookie,readOAuthObservationCookie,clearOAuthObservationCookie,
  probeOIDCKeySources}
  from "../src/oauth-identity-observation.js";
import {handleCallback,handleOAuthStatus} from "../src/oauth-callback.js";

const env={CAPTAIN_ENCRYPTION_KEY_HEX:"a".repeat(64)};
const SESSION="a".repeat(43);
const b64=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
const jwt=(header,claims)=>`${b64(header)}.${b64(claims)}.synthetic-signature`;
const ISSUER="https://hydra-public.prod.m3.scopelypv.com/";
const DISCOVERY="https://hydra-public.prod.m3.scopelypv.com/.well-known/openid-configuration";
const JWKS="https://hydra-public.prod.m3.scopelypv.com/.well-known/jwks.json";
function oidcPair(kid="test-key"){
  const pair=generateKeyPairSync("rsa",{modulusLength:2048});
  const publicJwk=pair.publicKey.export({format:"jwk"});
  return {pair,jwk:{...publicJwk,kid,alg:"RS256",use:"sig",key_ops:["verify"],ext:true}};
}
function signedToken(pair,{header={},claims={},now=Date.now()}={}){
  const seconds=Math.floor(now/1000);
  const protectedHeader=b64({alg:"RS256",kid:"test-key",typ:"JWT",...header});
  const payload=b64({iss:ISSUER,sub:"pairwise-subject",aud:"client-test",
    iat:seconds-5,exp:seconds+300,...claims});
  const input=protectedHeader+"."+payload;
  return input+"."+createSign("RSA-SHA256").update(input).end()
    .sign(pair.privateKey).toString("base64url");
}
function oidcFetch(jwks,{metadata={},onRequest=()=>{}}={}){
  return async(url,init={})=>{
    const address=String(url);onRequest(address,init);
    if(address===DISCOVERY)return Response.json({issuer:ISSUER,
      authorization_endpoint:"https://hydra-public.prod.m3.scopelypv.com/oauth2/auth",
      token_endpoint:"https://hydra-public.prod.m3.scopelypv.com/oauth2/token",
      jwks_uri:JWKS,response_types_supported:["code"],
      id_token_signing_alg_values_supported:["RS256"],subject_types_supported:["pairwise"],
      ...metadata});
    if(address===JWKS)return Response.json({keys:jwks});
    throw Error("unexpected outbound request");
  };
}

test("missing and malformed ID tokens are observed without token material",()=>{
  assert.deepEqual(observeIdToken(undefined),{
    source:"oauth-response",idTokenReceived:"no",format:"not-applicable",
    identityAvailable:"no",issuerPresent:false,subjectPresent:false,algorithm:null,
    algorithmCandidateAllowed:false,signingKeys:"not-checked",verificationStatus:"not-attempted",
    cryptographicallyVerified:false,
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
  const otherAllowed=observeIdToken(jwt({alg:"PS256"},{iss:"issuer",sub:"private-subject"}));
  assert.equal(otherAllowed.algorithm,"PS256");
  assert.equal(otherAllowed.algorithmCandidateAllowed,false);
});

test("RS256 ID token verifies from the fixed Scopely discovery and JWKS endpoints",async()=>{
  const {pair,jwk}=oidcPair();let fetchCount=0;const now=Date.now();
  const fetchImpl=oidcFetch([jwk],{onRequest:(url,init)=>{
    fetchCount++;assert.equal(init.method,"GET");assert.equal(init.redirect,"manual");
    assert.equal(init.body,undefined);
    assert.equal(new Headers(init.headers).get("authorization"),null);
    assert.ok(url===DISCOVERY||url===JWKS);
  }});
  const token=signedToken(pair,{now});
  const observed=await verifyIdToken(token,"client-test",{fetchImpl,now,accessToken:"synthetic-access"});
  assert.equal(observed.verificationStatus,"verified");
  assert.equal(observed.cryptographicallyVerified,true);
  assert.equal(observed.issuerAudienceTimeValid,true);
  assert.equal(observed.identityAvailable,"claims-cryptographically-verified-not-mapped-to-msf");
  assert.equal(observed.algorithm,"RS256");
  assert.equal(observed.signingKeys,"available");
  assert.equal(observed.stability,"not-verifiable");
  assert.equal(fetchCount,2);
  assert.doesNotMatch(JSON.stringify(observed),/pairwise-subject|test-key|client-test|hydra-public/);
  await verifyIdToken(signedToken(pair,{now,claims:{sub:"another-pairwise-subject"}}),
    "client-test",{fetchImpl,now});
  assert.equal(fetchCount,2,"the trusted JWKS is cached briefly per Worker isolate");
  const withoutKid=await verifyIdToken(signedToken(pair,{now,header:{kid:undefined}}),
    "client-test",{fetchImpl,now});
  assert.equal(withoutKid.verificationStatus,"verified",
    "a single trusted RS256 key can be selected when the header has no kid");
});

test("OIDC key-source probe validates only the two pinned public documents",async()=>{
  const {jwk}=oidcPair();const requested=[];
  const result=await probeOIDCKeySources(oidcFetch([jwk],{onRequest:(url,init)=>{
    requested.push(url);assert.equal(init.method,"GET");assert.equal(init.redirect,"manual");
    assert.equal(new Headers(init.headers).get("authorization"),null);
    assert.equal(init.body,undefined);
  }}),Date.UTC(2026,11,5));
  assert.deepEqual(new Set(requested),new Set([DISCOVERY,JWKS]));
  assert.equal(result.status,"available");
  assert.equal(result.discovery.status,"compatible");
  assert.equal(result.discovery.checks.issuerMatches,true);
  assert.equal(result.discovery.checks.jwksUriMatches,true);
  assert.equal(result.jwks.status,"valid");
  assert.equal(result.jwks.usableRs256KeyCount,1);
  assert.doesNotMatch(JSON.stringify(result),/test-key|pairwise-subject|private|"n"|"e"/);
});

test("OIDC key-source probe reports safe redirect, HTTP and timeout categories",async()=>{
  const {jwk}=oidcPair();
  const run=async(discoveryResponse,keysResponse=Response.json({keys:[jwk]}))=>
    probeOIDCKeySources(async url=>{
      if(String(url)===DISCOVERY){
        if(typeof discoveryResponse==="function")return discoveryResponse();
        return discoveryResponse;
      }
      return keysResponse;
    });
  const redirect=await run(new Response(null,{status:302,headers:{Location:"https://private.invalid/path"}}));
  assert.equal(redirect.discovery.status,"redirect");
  assert.doesNotMatch(JSON.stringify(redirect),/private\.invalid|Location/);
  const http=await run(new Response("sensitive response",{status:403}));
  assert.equal(http.discovery.status,"http-error");assert.equal(http.discovery.httpStatus,403);
  assert.doesNotMatch(JSON.stringify(http),/sensitive response/);
  const timeout=await run(()=>{throw Object.assign(new Error("origin timeout details"),{name:"TimeoutError"});});
  assert.equal(timeout.discovery.status,"timeout");
  assert.doesNotMatch(JSON.stringify(timeout),/origin timeout details/);
});

test("signature and signed OIDC claims are rejected without exposing their values",async()=>{
  const {pair,jwk}=oidcPair(),now=Date.now(),fetchImpl=oidcFetch([jwk]);
  const valid=signedToken(pair,{now}),parts=valid.split(".");
  const badSignature=parts[0]+"."+parts[1]+"."+Buffer.from("wrong signature").toString("base64url");
  const cases=[
    [badSignature,"signature-invalid"],
    [signedToken(pair,{now,claims:{iss:"https://wrong.invalid"}}),"issuer-mismatch"],
    [signedToken(pair,{now,claims:{aud:"wrong-client"}}),"audience-mismatch"],
    [signedToken(pair,{now,claims:{exp:Math.floor(now/1000)-120}}),"time-invalid"],
    [signedToken(pair,{now,claims:{sub:""}}),"subject-invalid"],
    [signedToken(pair,{now,claims:{nonce:"unrequested-nonce"}}),"unexpected-nonce"]
  ];
  for(const [token,reason] of cases){
    const observed=await verifyIdToken(token,"client-test",{fetchImpl,now});
    assert.equal(observed.verificationStatus,"invalid");
    assert.equal(observed.reason,reason);
    assert.equal(observed.identityAvailable,observed.subjectPresent
      ?"claims-present-unverified":"no");
    assert.doesNotMatch(JSON.stringify(observed),/wrong\.invalid|wrong-client|pairwise-subject|test-key/);
  }
  const unsupported=await verifyIdToken(jwt({alg:"HS256",kid:"x"},
    {iss:ISSUER,sub:"private-subject"}),"client-test",{fetchImpl,now});
  assert.equal(unsupported.verificationStatus,"invalid");
  assert.equal(unsupported.reason,"algorithm-not-allowed");
  assert.equal(observeIdToken(jwt({alg:"HS256"},{iss:"issuer",sub:"account"})).reason,
    "algorithm-not-in-candidate-allowlist");
});

test("metadata mismatch and unavailable key source fail closed as observation only",async()=>{
  const {pair,jwk}=oidcPair(),now=Date.now(),token=signedToken(pair,{now});
  const mismatch=await verifyIdToken(token,"client-test",{now,
    fetchImpl:oidcFetch([jwk],{metadata:{issuer:"https://untrusted.invalid/"}})});
  assert.equal(mismatch.verificationStatus,"unavailable");
  assert.equal(mismatch.reason,"trusted-metadata-mismatch");
  assert.equal(mismatch.cryptographicallyVerified,false);
  const unavailable=await verifyIdToken(token,"client-test",{now,fetchImpl:async()=>{
    throw Error("private network details");
  }});
  assert.equal(unavailable.verificationStatus,"unavailable");
  assert.equal(unavailable.signingKeys,"unavailable");
  assert.doesNotMatch(JSON.stringify([mismatch,unavailable]),/untrusted\.invalid|private network/);
});

test("unknown kid refreshes the pinned JWKS once to support key rotation",async()=>{
  const old=oidcPair("old-key"),next=oidcPair("new-key");let jwksReads=0;
  let published=[old.jwk];
  const fetchImpl=async(url,init={})=>{
    if(String(url)===DISCOVERY)return oidcFetch([])(url,init);
    if(String(url)===JWKS){jwksReads++;return Response.json({keys:published});}
    throw Error("unexpected outbound request");
  };
  const now=Date.now();
  assert.equal((await verifyIdToken(signedToken(old.pair,{now,header:{kid:"old-key"}}),
    "client-test",{fetchImpl,now})).verificationStatus,"verified");
  published=[next.jwk];
  const rotated=await verifyIdToken(signedToken(next.pair,{now,header:{kid:"new-key"}}),
    "client-test",{fetchImpl,now});
  assert.equal(rotated.verificationStatus,"verified");
  assert.equal(jwksReads,2);
  assert.doesNotMatch(JSON.stringify(rotated),/old-key|new-key/);
});

test("at_hash is validated when the code-flow token response includes it",async()=>{
  const {pair,jwk}=oidcPair(),now=Date.now(),accessToken="synthetic-access";
  const digest=createHash("sha256").update(accessToken).digest();
  const atHash=digest.subarray(0,digest.length/2).toString("base64url");
  const fetchImpl=oidcFetch([jwk]);
  const valid=await verifyIdToken(signedToken(pair,{now,claims:{at_hash:atHash}}),
    "client-test",{fetchImpl,now,accessToken});
  assert.equal(valid.verificationStatus,"verified");
  const invalid=await verifyIdToken(signedToken(pair,{now,claims:{at_hash:"bad-hash"}}),
    "client-test",{fetchImpl,now,accessToken});
  assert.equal(invalid.verificationStatus,"invalid");
  assert.equal(invalid.reason,"access-token-hash-invalid");
});

test("natural refresh indicators distinguish verified tokens, absent ID tokens and unavailable checks",async()=>{
  const {pair,jwk}=oidcPair(),now=Date.now(),fetchImpl=oidcFetch([jwk]);
  const verified=await observeRefreshIdToken(signedToken(pair,{now}),"client-test",fetchImpl,now);
  assert.equal(verified.available,true);assert.equal(verified.present,true);
  assert.equal(verified.cryptographicallyVerified,true);
  assert.equal(verified.verificationStatus,"verified");
  const absent=await observeRefreshIdToken(undefined,"client-test",fetchImpl,now);
  assert.equal(absent.present,false);assert.equal(absent.verificationStatus,"not-applicable");
  const unavailable=await observeRefreshIdToken(signedToken(pair,{now}),"client-test",
    async()=>{throw Error("no key source");},now);
  assert.equal(unavailable.available,true);assert.equal(unavailable.present,true);
  assert.equal(unavailable.cryptographicallyVerified,false);
  assert.equal(unavailable.verificationStatus,"unavailable");
  assert.doesNotMatch(JSON.stringify([verified,absent,unavailable]),/pairwise-subject|test-key|client-test/);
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
  assert.equal(read.algorithm,"PS256");assert.equal(read.algorithmCandidateAllowed,false);
  assert.equal(read.subjectPresent,true);
  assert.doesNotMatch(JSON.stringify(read),/private-subject|issuer\.invalid|private-key-id/);
  const tampered=value.slice(0,8)+(value[8]==="a"?"b":"a")+value.slice(9);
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
  assert.deepEqual(calls,["https://hydra-public.prod.m3.scopelypv.com/oauth2/token",
    "https://hydra-public.prod.m3.scopelypv.com/.well-known/openid-configuration"]);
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
  assert.deepEqual(calls,["https://hydra-public.prod.m3.scopelypv.com/oauth2/token",
    "https://hydra-public.prod.m3.scopelypv.com/.well-known/openid-configuration"]);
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

test("subject evidence is emitted only after full signature and claim verification",async()=>{
  const {pair,jwk}=oidcPair(),now=Date.now(),seen=[];
  const fetchImpl=oidcFetch([jwk]);
  await verifyIdToken(signedToken(pair,{now}),"client-test",{fetchImpl,now,
    onVerified:identity=>seen.push(identity)});
  assert.equal(seen.length,1);
  await verifyIdToken(signedToken(pair,{now,claims:{aud:"wrong-client"}}),"client-test",
    {fetchImpl,now,onVerified:identity=>seen.push(identity)});
  assert.equal(seen.length,1);
});

test("verified subject tags are stable and purpose-separated without exposing the subject",async()=>{
  const {accountLinkTag}=await import("../src/account-link-provenance.js");
  const secret="ab".repeat(32),identity=JSON.stringify(["issuer","subject"]);
  const a=await accountLinkTag(secret,"oauth-subject-v1",identity);
  assert.match(a,/^[a-f0-9]{64}$/);
  assert.equal(a,await accountLinkTag(secret,"oauth-subject-v1",identity));
  assert.notEqual(a,await accountLinkTag(secret,"oauth-subject-v1",JSON.stringify(["issuer","other"])));
  assert.notEqual(a,await accountLinkTag(secret,"collector-session",identity));
});
