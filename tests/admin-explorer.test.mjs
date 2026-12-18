import {test} from "node:test";
import assert from "node:assert/strict";
import {createSign,generateKeyPairSync,webcrypto} from "node:crypto";
import {adminReady,authenticateAdmin} from "../src/admin-auth.js";
import {adminCatalog,adminSessionList,adminResource,adminCoverage,adminRefreshCron,adminMemberCard,API_RESOURCES} from "../src/admin-data-api.js";
import {handleAdmin} from "../src/admin-routes.js";
import worker from "../src/index.js";
import {observeIdToken,attachOAuthObservationCookie} from "../src/oauth-identity-observation.js";

const origin="https://losp-roster-service.deliriousfan7.workers.dev";
const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
const jwk=publicKey.export({format:"jwk"});
const domain="losp-test.cloudflareaccess.com",aud="a".repeat(64);
const envAccess={MSF_ADMIN_ENABLED:"true",CF_ACCESS_TEAM_DOMAIN:domain,
  CF_ACCESS_AUD:aud,MSF_ADMIN_EMAILS:"admin@example.test"};
const b64=x=>Buffer.from(typeof x==="string"?x:JSON.stringify(x)).toString("base64url");
function assertion(claims={},override={}){
  const header=b64({alg:"RS256",kid:"test-key",typ:"JWT"});
  const payload=b64({iss:"https://"+domain,aud:[aud],email:"admin@example.test",
    iat:Math.floor(Date.now()/1000)-10,exp:Math.floor(Date.now()/1000)+600,...claims});
  const signed=header+"."+payload;
  const sig=createSign("RSA-SHA256").update(signed).end().sign(privateKey).toString("base64url");
  return signed+"."+(override.signature||sig);
}
const certs=async()=>Response.json({keys:[{...jwk,kid:"test-key",alg:"RS256"}]});
const adminRequest=(p,jwt)=>new Request(origin+p,{headers:
  jwt?{"Cf-Access-Jwt-Assertion":jwt}:{}});
const sid="b".repeat(64),prefix="oauth-captains/v1/";
function apiEnv(){
  const env={...envAccess,CAPTAIN_SESSIONS_ENABLED:"true",CAPTAIN_ENCRYPTION_KEY_HEX:"cd".repeat(32)};
  env.CAPTAIN_BUCKET={
    get:async()=>null,delete:async()=>{},put:async()=>{},
    list:async()=>({objects:[{key:prefix+sid}],truncated:false})
  };
  env.CAPTAIN_REFRESH_COORDINATOR={
    idFromName:key=>key,
    get:()=>({fetch:async()=>Response.json({status:"active",accessToken:"PRIVATE_ACCESS_TOKEN"})})
  };
  return env;
}
const dataFetch=async(url,options={})=>{
  assert.match(options.headers.Authorization,/Bearer PRIVATE_ACCESS_TOKEN/);
  if(url.endsWith("/player/v1/card"))return Response.json({data:{name:"Captain Alpha",secretNote:"not-public"},meta:{source:"MSF"}});
  if(url.endsWith("/player/v1/alliance/card"))return Response.json({data:{id:"aid001:rev3",name:"Zeus"},meta:{source:"MSF"}});
  if(url.includes("/alliance/members"))return Response.json({data:[
    {id:"self",isSelf:true,card:{name:"Captain Alpha",rosterShare:true}},
    {id:"member-1",isSelf:false,card:{name:"Teammate",rosterShare:true}},
    {id:"member-2",isSelf:false,card:{name:"Not shared",rosterShare:false}}
  ],meta:{member_version:"rev3"}});
  if(url.includes("/roster/member/member-1"))return Response.json({data:[
    {id:"Darkstar",gear:21,stats:{hp:2500000,power:12345},newField:{keep:true}}
  ],meta:{page:1,perPage:20,perTotal:1,newMeta:"retained"}});
  if(url.includes("/inventory"))return Response.json({data:[
    {itemId:"ITEM_1",count:152,extra:{futureScopelyField:["kept","intact"]}}
  ],meta:{page:1,perTotal:1}});
  return Response.json({data:[{id:"Character",gear:22}],meta:{new:"field"}});
};

test("global admin is disabled without explicitly configured Zero Trust Access",async()=>{
  assert.equal(adminReady({}),false);
  assert.equal(adminReady({...envAccess,MSF_ADMIN_ENABLED:"false"}),false);
  assert.equal(adminReady({...envAccess,MSF_ADMIN_ENABLED:"true"}),true);
  const result=await worker.fetch(new Request(origin+"/admin"),{});
  assert.equal(result.status,503);
});

test("captain cookie alone and untrusted email header never authenticate as admin",async()=>{
  const headers={Cookie:"__Host-losp_captain_session="+"x".repeat(43),
    "Cf-Access-Authenticated-User-Email":"admin@example.test"};
  const result=await handleAdmin(new Request(origin+"/admin",{headers}),envAccess,certs);
  assert.equal(result.status,403);
});

test("signed Access RS256 JWT is validated against domain/audience/email/expiry",async()=>{
  assert.equal(await authenticateAdmin(adminRequest("/admin",assertion()),envAccess,certs),true);
  for(const claims of [
    {email:"intruder@example.test"},{aud:["different"]},
    {iss:"https://evil.cloudflareaccess.com"},
    {exp:Math.floor(Date.now()/1000)-1},
    {nbf:Math.floor(Date.now()/1000)+9999}
  ]){
    assert.equal(await authenticateAdmin(adminRequest("/admin",assertion(claims)),envAccess,certs),false);
  }
  assert.equal(await authenticateAdmin(adminRequest("/admin",assertion({},{
    signature:"garbage"})),envAccess,certs),false);
});

test("a cryptographically valid CF_Authorization cookie authenticates only its permitted owner",async()=>{
  const cookie="CF_Authorization="+assertion();
  assert.equal(await authenticateAdmin(new Request(origin+"/admin",{headers:{
    Cookie:"unrelated=1; "+cookie+"; other=2"
  }}),envAccess,certs),true);
  const result=await handleAdmin(new Request(origin+"/admin",{headers:{Cookie:cookie}}),envAccess,certs);
  assert.equal(result.status,200);
});

test("invalid, forged, duplicate and unauthorized Access cookies are all denied",async()=>{
  const cases=[
    "CF_Authorization=not-a-jwt",
    "CF_Authorization="+assertion({}, {signature:"forged"}),
    "CF_Authorization="+assertion({email:"other@example.test"}),
    "CF_Authorization="+assertion({aud:["other-audience"]}),
    "CF_Authorization="+assertion()+"; CF_Authorization="+assertion()
  ];
  for(const cookie of cases){
    const res=await handleAdmin(new Request(origin+"/admin",{headers:{Cookie:cookie}}),envAccess,certs);
    assert.equal(res.status,403);
    assert.equal(await res.text(),"Accès administrateur refusé");
  }
});

test("invalid explicit Access assertion cannot be bypassed by a valid cookie",async()=>{
  assert.equal(await authenticateAdmin(new Request(origin+"/admin",{headers:{
    "Cf-Access-Jwt-Assertion":"invalid",
    Cookie:"CF_Authorization="+assertion()
  }}),envAccess,certs),false);
});

test("valid admin sees a no-store page, access to unknown paths is denied",async()=>{
  const valid=adminRequest("/admin",assertion());
  const page=await handleAdmin(valid,envAccess,certs);
  assert.equal(page.status,200);
  assert.match(page.headers.get("content-security-policy"),/script-src 'self'/);
  assert.match(page.headers.get("cache-control"),/no-store/);
  assert.match(await page.text(),/administration|Administration/);
  assert.equal((await handleAdmin(adminRequest("/admin/api/forbidden",assertion()),envAccess,certs)).status,404);
});

test("OAuth observation is read once through the existing authenticated admin routes",async()=>{
  const env={...envAccess,CAPTAIN_ENCRYPTION_KEY_HEX:"a".repeat(64)};
  const binding="c".repeat(43);
  const value=await attachOAuthObservationCookie(new Response(null),
    observeIdToken("eyJhbGciOiJSUzI1NiJ9.eyJpc3MiOiJwcml2YXRlIiwic3ViIjoicHJpdmF0ZSJ9.signature"),env,binding);
  const cookie=value.headers.getSetCookie().find(row=>row.startsWith("__Host-losp_oidc_observation="))
    .split(";",1)[0];
  const request=adminRequest("/admin/api/oauth-observation",assertion());
  const headers=new Headers(request.headers);
  headers.set("Cookie",cookie+"; __Host-losp_oidc_observation_session="+binding);
  const previousFetch=globalThis.fetch;
  let result;
  try{
    globalThis.fetch=certs;
    result=await worker.fetch(new Request(request.url,{headers}),env);
  }finally{globalThis.fetch=previousFetch;}
  const payload=await result.json();
  assert.equal(result.status,200);
  assert.equal(payload.status,"observed");
  assert.equal(payload.oauthObservation.subjectPresent,true);
  assert.equal(payload.oauthObservation.cryptographicallyVerified,false);
  assert.doesNotMatch(JSON.stringify(payload),/private/);
  assert.match(result.headers.get("cache-control"),/no-store/);
  assert.ok(result.headers.getSetCookie().some(row=>/__Host-losp_oidc_observation=; Max-Age=0/.test(row)));
  assert.ok(result.headers.getSetCookie().some(row=>/__Host-losp_oidc_observation_session=; Max-Age=0/.test(row)));
  const denied=await worker.fetch(new Request(request.url,{headers:{Cookie:cookie+
    "; __Host-losp_oidc_observation_session="+binding}}),env);
  assert.equal(denied.status,403);
});

test("the key-source probe runs through the Worker router only for an authenticated admin",async()=>{
  const sourceDomain="hydra-public.prod.m3.scopelypv.com";
  const discoveryUrl="https://"+sourceDomain+"/.well-known/openid-configuration";
  const jwksUrl="https://"+sourceDomain+"/.well-known/jwks.json";
  const sourceJwk={...jwk,kid:"source-key",alg:"RS256",use:"sig",key_ops:["verify"],ext:true};
  const previousFetch=globalThis.fetch;const requested=[];
  globalThis.fetch=async(input,init={})=>{
    const url=String(input);requested.push(url);
    if(url.includes("/cdn-cgi/access/certs"))return certs();
    if(url===discoveryUrl)return Response.json({issuer:"https://"+sourceDomain+"/",
      authorization_endpoint:"https://"+sourceDomain+"/oauth2/auth",
      token_endpoint:"https://"+sourceDomain+"/oauth2/token",jwks_uri:jwksUrl,
      response_types_supported:["code"],id_token_signing_alg_values_supported:["RS256"]});
    if(url===jwksUrl)return Response.json({keys:[sourceJwk]});
    throw Error("unexpected outbound request");
  };
  try{
    const denied=await worker.fetch(new Request(origin+"/admin/api/oauth-observation/key-sources"),envAccess);
    assert.equal(denied.status,403);
    assert.deepEqual(requested,[]);
    const result=await worker.fetch(adminRequest("/admin/api/oauth-observation/key-sources",assertion()),envAccess);
    const payload=await result.json();
    assert.equal(result.status,200);assert.equal(payload.status,"available");
    assert.equal(payload.sourceProbe.discovery.status,"compatible");
    assert.equal(payload.sourceProbe.jwks.status,"valid");
    assert.deepEqual(new Set(requested.filter(url=>url.includes(sourceDomain))),
      new Set([discoveryUrl,jwksUrl]));
    assert.match(result.headers.get("cache-control"),/no-store/);
    assert.doesNotMatch(JSON.stringify(payload),/source-key|"n"|"e"|hydra-public|private/);
  }finally{globalThis.fetch=previousFetch;}
});

test("OAuth observation entry requires admin Access and requests only existing login scopes",async()=>{
  const env={...envAccess,SCOPELY_CLIENT_ID:"client-id"};
  const path="/admin/login/oauth-observation";
  const denied=await worker.fetch(adminRequest(path,null),env);
  assert.equal(denied.status,403);
  const previousFetch=globalThis.fetch;globalThis.fetch=certs;
  let started;
  try{started=await worker.fetch(adminRequest(path,assertion()),env);}
  finally{globalThis.fetch=previousFetch;}
  assert.equal(started.status,302);
  const authorize=new URL(started.headers.get("location"));
  assert.equal(authorize.searchParams.get("scope"),"openid m3p.f.pr.pro");
  const cookies=started.headers.getSetCookie();
  assert.ok(cookies.some(value=>value.startsWith("__Host-losp_oauth_observation_return=")));
  assert.ok(cookies.some(value=>value.startsWith("__Host-losp_oidc_observation_session=")));
  assert.equal(cookies.some(value=>value.startsWith("__Host-losp_captain_session=")),false);
});

test("read-only resource list exposes official routes, not custom arbitrary requests",async()=>{
  const r=await adminCatalog();
  const c=await r.json();
  assert.equal(c.resources.length,API_RESOURCES.length);
  assert.ok(!c.resources.some(item=>/post|put|delete/i.test(item.id)));
  assert.ok(c.resources.some(item=>item.id==="personal-inventory"));
  assert.ok(c.resources.some(item=>item.id==="alliance-roster"));
});

test("admin sessions list reads independently authorized accounts without exposing tokens",async()=>{
  const env=apiEnv();
  const profileFetch=async(url,options)=>{
    if(url.endsWith("/player/v1/card"))
      return Response.json({data:{name:"Captain Alpha",level:{completedTier:110}}});
    return dataFetch(url,options);
  };
  const res=await adminSessionList(env,profileFetch,new URL(origin+"/admin/api/sessions"));
  const payload=await res.json();
  assert.equal(res.status,200);
  assert.equal(payload.sessions.length,1);
  assert.equal(payload.sessions[0].allianceId,"aid001");
  assert.equal(payload.sessions[0].playerName,"Captain Alpha");
  assert.equal(payload.sessions[0].playerLevel,110);
  assert.equal(payload.sessions[0].id,sid);
  assert.doesNotMatch(JSON.stringify(payload),/PRIVATE_ACCESS_TOKEN|secretNote/);
});

test("returns complete provider payload and unknown future fields without truncating them",async()=>{
  const env=apiEnv(),res=await adminResource(adminRequest("/admin/api/data?session="+sid+
    "&resource=personal-inventory&page=1&perPage=20"),env,dataFetch);
  assert.equal(res.status,200);
  assert.match(res.headers.get("cache-control"),/no-store/);
  const body=await res.json();
  assert.equal(body.payload.data[0].extra.futureScopelyField[1],"intact");
  assert.equal(body.payload.meta.perTotal,1);
  assert.doesNotMatch(JSON.stringify(body),/PRIVATE_ACCESS_TOKEN/);
});

test("unshared or absent member roster is forbidden before making the roster request",async()=>{
  const env=apiEnv();const paths=[];
  for(const member of ["member-2","outsider","self"]){
    const res=await adminResource(adminRequest("/admin/api/data?session="+sid+
      "&resource=alliance-roster&member="+member),env,async(url,opt)=>{
        paths.push(url);assert.ok(!url.includes("/roster/member/"));
        return dataFetch(url,opt);
      });
    assert.equal(res.status,403);
  }
  assert.equal(paths.length,3);
});

test("shared member roster includes all nested stats and metadata",async()=>{
  const env=apiEnv(),res=await adminResource(adminRequest("/admin/api/data?session="+sid+
    "&resource=alliance-roster&member=member-1&page=1&perPage=20"),env,dataFetch);
  const obj=await res.json();
  assert.equal(res.status,200);
  assert.equal(obj.payload.data[0].stats.hp,2500000);
  assert.equal(obj.payload.data[0].newField.keep,true);
  assert.equal(obj.payload.meta.newMeta,"retained");
});

test("rejects arbitrary URLs, invalid pagination and unsafe member identifiers",async()=>{
  const env=apiEnv();
  for(const path of [
    "/admin/api/data?session="+sid+"&resource=https://example.com/private",
    "/admin/api/data?session="+sid+"&resource=personal-roster&page=-1",
    "/admin/api/data?session="+sid+"&resource=personal-roster&perPage=1000",
    "/admin/api/data?session="+sid+"&resource=alliance-roster&member=../member"
  ]){
    const res=await adminResource(adminRequest(path),env,dataFetch);
    assert.equal(res.status,400);
  }
});

test("API routes with only OAuth captain login never grant admin access",async()=>{
  const env=apiEnv();
  const res=await worker.fetch(new Request(origin+"/admin/api/sessions",{headers:{
    Cookie:"__Host-losp_captain_session="+"x".repeat(43)
  }}),env);
  assert.equal(res.status,403);
});

test("admin coverage reads current alliance counts through stored grants, no R2 writes",async()=>{
  const env=apiEnv();
  env.CAPTAIN_COVERAGE_ENABLED="false";
  env.CAPTAIN_BUCKET.put=async()=>{throw Error("Admin scan must not store game data");};
  const fetchImpl=async(url,opts)=>url.endsWith("/cdn-cgi/access/certs")?
    certs():dataFetch(url,opts);
  const result=await handleAdmin(adminRequest("/admin/api/coverage",assertion()),env,fetchImpl);
  assert.equal(result.status,200);
  assert.match(result.headers.get("cache-control"),/no-store/);
  const payload=await result.json();
  assert.equal(payload.mode,"private-discovery-only");
  assert.equal(payload.complete,true);
  assert.equal(payload.scannedSessions,1);
  assert.equal(payload.alliances.length,1);
  assert.equal(payload.alliances[0].memberCount,3);
  assert.equal(payload.alliances[0].sharedCount,2);
  assert.equal(payload.alliances[0].notSharedCount,1);
  assert.doesNotMatch(JSON.stringify(payload),/PRIVATE_ACCESS_TOKEN|Captain Alpha|Teammate|Not shared/);
});

test("admin coverage cannot be accessed with a captain cookie or forged Access header",async()=>{
  const env=apiEnv();
  let calls=0;
  const provider=async()=>{calls++;throw Error("No provider data for unauthorized client");};
  const request=new Request(origin+"/admin/api/coverage",{headers:{
    Cookie:"__Host-losp_captain_session="+"x".repeat(43),
    "Cf-Access-Authenticated-User-Email":"admin@example.test"
  }});
  assert.equal((await handleAdmin(request,env,provider)).status,403);
  assert.equal(calls,0);
  const missing=await adminCoverage({...env,CAPTAIN_BUCKET:null},provider);
  assert.equal(missing.status,503);
});

test("admin health endpoint reveals only safe hourly aggregate after signed Access authentication",async()=>{
  const env=apiEnv();
  const stamp=new Date().toISOString();
  const expiry=new Date(Date.now()+3600000).toISOString();
  env.CAPTAIN_BUCKET.get=async(key)=>{
    assert.equal(key,"oauth-monitoring/v1/last-refresh-check.json");
    return {text:async()=>JSON.stringify({version:1,checkedAt:stamp,status:"ok",
      checked:8,rotated:3,failed:0,oauthObservation:{version:1,status:"available",
        observedAt:stamp,expiresAt:expiry,successfulRefreshes:2,
        idTokenPresent:1,idTokenAbsent:1,jwtReadable:1,issPresent:1,subPresent:1,
        unknownFormats:0,unknownAlgorithms:0,observationUnavailable:0,
        signatureVerified:1,identityValidated:1,validationFailed:0,validationUnavailable:0,
        algorithms:{RS256:1,PS256:0,ES256:0}},
      accessToken:"PRIVATE_ACCESS_TOKEN",refreshToken:"PRIVATE_REFRESH_TOKEN",
      playerName:"Captain Alpha"})};
  };
  const endpoint="/admin/api/refresh-cron";
  const ok=await handleAdmin(adminRequest(endpoint,assertion()),env,certs);
  assert.equal(ok.status,200);
  assert.match(ok.headers.get("cache-control"),/no-store/);
  const parsed=await ok.json();
  assert.deepEqual(parsed,{status:"ok",checkedAt:stamp,checked:8,failed:0,rotated:3,
    oauthObservation:{status:"available",observedAt:stamp,
      expiresAt:expiry,successfulRefreshes:2,idTokenPresent:1,
      idTokenAbsent:1,jwtReadable:1,issPresent:1,subPresent:1,unknownFormats:0,
      unknownAlgorithms:0,observationUnavailable:0,
      cryptographicValidation:{status:"available",signatureVerified:1,
        identityValidated:1,validationFailed:0,validationUnavailable:0},
      algorithms:{RS256:1,PS256:0,ES256:0}}});
  assert.doesNotMatch(JSON.stringify(parsed),/PRIVATE_|Captain Alpha/);
  const denied=await handleAdmin(adminRequest(endpoint),env,certs);
  assert.equal(denied.status,403);
});

test("admin health monitoring does not fabricate historical rotations",async()=>{
  const env=apiEnv();
  env.CAPTAIN_BUCKET.get=async()=>null;
  const report=await adminRefreshCron(env);
  assert.deepEqual(await report.json(),{status:"not-yet-observed",checkedAt:null});
  env.CAPTAIN_BUCKET.get=async()=>({text:async()=>JSON.stringify({version:1,
    checkedAt:new Date().toISOString(),status:"ok",checked:1,rotated:2,failed:0})});
  assert.equal((await adminRefreshCron(env)).status,503);
});

test("expired aggregate OAuth observations are unavailable without exposing stale counts",async()=>{
  const env=apiEnv();
  const observedAt=new Date(Date.now()-25*60*60*1000).toISOString();
  env.CAPTAIN_BUCKET.get=async()=>({text:async()=>JSON.stringify({version:1,
    checkedAt:observedAt,status:"ok",checked:1,failed:0,rotated:1,
    oauthObservation:{version:1,status:"available",observedAt,
      expiresAt:new Date(Date.parse(observedAt)+24*60*60*1000).toISOString(),successfulRefreshes:1,
      idTokenPresent:1,idTokenAbsent:0,jwtReadable:1,issPresent:1,subPresent:1,
      unknownFormats:0,unknownAlgorithms:0,observationUnavailable:0,
      algorithms:{RS256:1,PS256:0,ES256:0}}})});
  const report=await (await adminRefreshCron(env)).json();
  assert.deepEqual(report.oauthObservation,{status:"unavailable",reason:"expired"});
});

test("admin session list exposes refresh dates and counts but no token",async()=>{
  const env=apiEnv();
  const stamp=Date.now();
  env.CAPTAIN_REFRESH_COORDINATOR.get=()=>({fetch:async()=>Response.json({
    status:"active",accessToken:"PRIVATE_ACCESS_TOKEN",accessExpiresAt:stamp+600000,
    lastRotatedAt:stamp-1000,observedRotations:3
  })});
  const result=await adminSessionList(env,dataFetch,new URL(origin+"/admin/api/sessions"));
  const payload=await result.json();
  assert.equal(payload.sessions[0].observedRotations,3);
  assert.equal(payload.sessions[0].lastRotatedAt,stamp-1000);
  assert.equal(payload.sessions[0].accessExpiresAt,stamp+600000);
  assert.doesNotMatch(JSON.stringify(payload),/PRIVATE_ACCESS_TOKEN|PRIVATE_REFRESH/);
});

test("admin PID member-card lookup revalidates live membership without requiring roster sharing",async()=>{
  const env=apiEnv(),calls=[];
  const provider=async(url,opts)=>{
    calls.push(url);
    if(url.endsWith("/player/v1/card/member/member-2"))
      return Response.json({data:{name:"Not shared",socialState:"offline"},meta:{source:"MSF"}});
    return dataFetch(url,opts);
  };
  const response=await handleAdmin(adminRequest(
    "/admin/api/pid-member-card?session="+sid+"&member=member-2",assertion()),
    env,async(url,opts)=>url.endsWith("/cdn-cgi/access/certs")?certs():provider(url,opts));
  assert.equal(response.status,200);
  assert.match(response.headers.get("cache-control"),/no-store/);
  const body=await response.json();
  assert.equal(body.resource,"member-card");
  assert.equal(body.payload.data.name,"Not shared");
  assert.equal(body.payload.data.socialState,"offline");
  assert.doesNotMatch(JSON.stringify(body),/PRIVATE_ACCESS_TOKEN|PRIVATE_REFRESH_TOKEN|member-2/);
  assert.equal(calls.filter(x=>x.endsWith("/alliance/members")).length,1);
  assert.equal(calls.filter(x=>x.includes("/card/member/")).length,1);
});

test("PID member-card rejects outsiders, former members, self and malformed IDs before reading profile",async()=>{
  const env=apiEnv();
  for(const member of ["outsider","self","../member"]){
    const calls=[];
    const provider=async(url,opts)=>{
      calls.push(url);
      assert.ok(!url.includes("/card/member/"));
      return dataFetch(url,opts);
    };
    const response=await adminMemberCard(adminRequest(
      "/admin/api/pid-member-card?session="+sid+"&member="+encodeURIComponent(member)),
      env,provider);
    assert.equal(response.status,member==="../member"?400:403);
    assert.ok(calls.length<=1);
  }
  const missing=await adminMemberCard(adminRequest(
    "/admin/api/pid-member-card?session="+sid+"&member=member-1"),
    {...env,CAPTAIN_BUCKET:null},async()=>{throw Error("No requests allowed");});
  assert.equal(missing.status,503);
});

test("PID member-card is restricted to cryptographically authenticated admin",async()=>{
  const env=apiEnv();
  let providerCalls=0;
  const fake=async()=>{providerCalls++;throw Error("Should not call provider");};
  const res=await handleAdmin(adminRequest(
    "/admin/api/pid-member-card?session="+sid+"&member=member-1"),
    env,fake);
  assert.equal(res.status,403);
  assert.equal(providerCalls,0);
});

test("PID member-card rejects ambiguous or changed membership without member lookup",async()=>{
  const env=apiEnv();
  const cases=[
    {data:[]},
    {data:[{id:"member-1",isSelf:false},{id:"member-2",isSelf:false}]},
    {data:[{id:"self",isSelf:true},{id:"self-two",isSelf:true},{id:"member-1",isSelf:false}]},
    {data:[{id:"self",isSelf:true},{id:"member-1",isSelf:false},{id:"member-1",isSelf:false}]}
  ];
  for(const payload of cases){
    let calls=0;
    const fake=async(url)=>{
      calls++;
      assert.ok(!url.includes("/card/member/"));
      return Response.json(payload);
    };
    const response=await adminMemberCard(adminRequest(
      "/admin/api/pid-member-card?session="+sid+"&member=member-1"),env,fake);
    assert.ok([403,502].includes(response.status));
    assert.equal(calls,1);
  }
});
