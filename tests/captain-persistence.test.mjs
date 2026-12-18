import {accessJwt,accessFetch,ACCESS_OWNER} from "./event-planner/access-fixtures.mjs";
import { test } from "node:test";
import {AUDIT_PREFIX,auditCaptainEvent} from "../src/captain-audit.js";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { handleCallback } from "../src/oauth-callback.js";
import {
  CAPTAIN_PREFIX, PLANNER_PREFIX, CAPTAIN_MAX_AGE, newCaptainSessionId, captainSessionKey,plannerSessionKey,
  captainConfigReady, getCaptainRecord, putCaptainRecord
} from "../src/captain-vault.js";
import {PLANNER_SCOPE_STRING} from "../src/event-planner-scopes.js";
import { CaptainRefreshCoordinator } from "../src/captain-refresh-coordinator.js";
import {readConnectedPersonalRoster} from "../src/connected-personal-rosters.js";
import {ROSTER_APPROVAL_KEY} from "../src/roster-sync-preflight.js";
import {createHash,createSign,generateKeyPairSync} from "node:crypto";
import {
  CONNECTED_ALLIANCE_PREFIX,listConnectedAlliances,handleConnectedAlliances,
  removeConnectedAlliance,saveConnectedAlliance
} from "../src/connected-alliance-index.js";
import {
  accountLinkTag,memberBindingTag,memberContextTag,validAccountLinkTag
} from "../src/account-link-provenance.js";
import {
  saveCaptainConsent, handleCaptainSession, handleCaptainLogout,
  handleCaptainLanding, handleCaptainRosters, handleCaptainCoverage, renewCaptainGrants
} from "../src/captain-session-routes.js";

const origin="https://losp-roster-service.deliriousfan7.workers.dev";
const secret="ac".repeat(32);
const scopes="openid m3p.f.pr.pro m3p.f.ar.pro m3p.f.ar.ros offline";
const token=(access,refresh)=>({access_token:access,refresh_token:refresh,
  expires_in:3600,scope:scopes,token_type:"Bearer"});
class Bucket {
  constructor(){this.map=new Map();this.writes=0;}
  etag(value){return createHash("md5").update(String(value)).digest("hex");}
  async get(key){const text=this.map.get(key);return text===undefined?null:{
    etag:this.etag(text),size:String(text).length,text:async()=>text
  };}
  async put(key,data,options={}){
    if(options.onlyIf?.etagMatches!==undefined){
      const current=this.map.get(key);
      if(current===undefined||this.etag(current)!==options.onlyIf.etagMatches)return null;
    }
    this.writes++;this.map.set(key,data);
    return {etag:this.etag(data)};
  }
  async delete(key){this.map.delete(key);}
  async list({prefix}){return {objects:[...this.map.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key})),truncated:false};}
}
const fakeResponse=data=>Response.json(data);
const captainSessionCount=bucket=>[...bucket.map.keys()]
  .filter(key=>key.startsWith(CAPTAIN_PREFIX)).length;
function setup(fetchImpl=async()=>{throw Error("No network expected");}){
  const bucket=new Bucket(), objects=new Map();
  const env={
    SCOPELY_CLIENT_ID:"test-client",SCOPELY_CLIENT_SECRET:"test-secret",
    CAPTAIN_SESSIONS_ENABLED:"true",CAPTAIN_BUCKET:bucket,
    CAPTAIN_ENCRYPTION_KEY_HEX:secret
  };
  env.CAPTAIN_REFRESH_COORDINATOR={
    idFromName:key=>key,
    get:key=>{
      if(!objects.has(key)){
        const state=new Map();
        const storage={get:async k=>state.get(k),put:async(k,v)=>state.set(k,v),
          delete:async k=>state.delete(k)};
        objects.set(key,new CaptainRefreshCoordinator({storage},env));
      }
      return {fetch:req=>objects.get(key).fetch(req,fetchImpl)};
    }
  };
  return {env,bucket,objects};
}
async function store(env,id,auth=token("PRIVATE_ACCESS_A","PRIVATE_REFRESH_A"),expiresIn=3600){
  const key=await captainSessionKey(id);
  const obj=env.CAPTAIN_REFRESH_COORDINATOR.get(key);
  const res=await obj.fetch(new Request("https://internal/",{
    method:"POST",body:JSON.stringify({action:"store",key,record:{
      accessToken:auth.access_token,refreshToken:auth.refresh_token,
      expiresIn,scope:auth.scope
    }})
  }));
  return {res,key};
}
const req=(path,sessionId,extra={})=>new Request(origin+path,{
  headers:{Cookie:"__Host-losp_captain_session="+sessionId,...extra}
});

test("captain keys are opaque, vault is encrypted, wrong secrets cannot delete grants",async()=>{
  const bucket=new Bucket(),id=newCaptainSessionId(),key=await captainSessionKey(id);
  assert.match(id,/^[A-Za-z0-9_-]{43}$/);
  assert.match(key,/^oauth-captains\/v1\/[a-f0-9]{64}$/);
  assert.doesNotMatch(key,new RegExp(id));
  const now=Date.now();
  const record={version:2,createdAt:now,expiresAt:now+CAPTAIN_MAX_AGE,
    accessExpiresAt:now+3600000,accessToken:"PRIVATE_ACCESS",
    refreshToken:"PRIVATE_REFRESH",scope:scopes};
  await putCaptainRecord(bucket,secret,key,record);
  const cipher=bucket.map.get(key);
  assert.doesNotMatch(cipher,/PRIVATE_ACCESS|PRIVATE_REFRESH/);
  assert.deepEqual(await getCaptainRecord(bucket,secret,key),record);
  assert.equal(await getCaptainRecord(bucket,"bc".repeat(32),key),null);
  assert.ok(bucket.map.has(key));
  assert.equal(await getCaptainRecord(bucket,secret,key,now+CAPTAIN_MAX_AGE+1),null);
  assert.ok(bucket.map.has(key));
});

test("feature disabled, invalid secret and missing R2 block persistence",async()=>{
  const {env}=setup();
  assert.equal(captainConfigReady(env),true);
  const disabled={...env,CAPTAIN_SESSIONS_ENABLED:"false"};
  assert.equal(captainConfigReady(disabled),false);
  const noR2={...env,CAPTAIN_BUCKET:undefined};
  assert.equal(captainConfigReady(noR2),false);
  const invalid={...env,CAPTAIN_ENCRYPTION_KEY_HEX:"not-hex"};
  assert.equal(captainConfigReady(invalid),false);
  const res=await worker.fetch(new Request(origin+"/login/captain"),noR2);
  assert.equal(res.status,503);
  assert.equal(res.headers.get("location"),null);
  const ephemeral=await worker.fetch(new Request(origin+"/login/captain"),disabled);
  assert.equal(ephemeral.status,302);
});

test("captain consent sets only HttpOnly cookie after successful encrypted storage",async()=>{
  const {env,bucket}=setup();
  const res=await saveCaptainConsent(new Response("ok"),token("PRIVATE_ACCESS","PRIVATE_REFRESH"),env,
    new Request(origin+"/oauth/callback"));
  assert.equal(res.status,200);
  const cookies=res.headers.getSetCookie();
  assert.equal(cookies.length,1);
  assert.match(cookies[0],/Max-Age=15552000; Path=\/; Secure; HttpOnly; SameSite=Lax/);
  assert.doesNotMatch(JSON.stringify([...res.headers]),/PRIVATE_ACCESS|PRIVATE_REFRESH/);
  assert.equal(captainSessionCount(bucket),1);
  assert.doesNotMatch([...bucket.map.values()][0],/PRIVATE_ACCESS|PRIVATE_REFRESH/);
  const id=cookies[0].match(/__Host-losp_captain_session=([^;]+)/)[1];
  const state=await handleCaptainSession(req("/session",id),env);
  assert.deepEqual(await state.json(),{status:"connected"});
  assert.equal((await worker.fetch(req("/login/captain",id),env)).status,302);
  assert.equal((await worker.fetch(req("/login/captain",id),env)).headers.get("location"),origin+"/captain");
  const landing=await handleCaptainLanding(req("/captain",id),env);
  assert.match(await landing.text(),/Autorisation Scopely maintenue automatiquement/);
  assert.doesNotMatch(JSON.stringify([...landing.headers]),/PRIVATE_REFRESH/);
});

test("planner reauthorization is owner-only and round-trips only opaque session cookies",async()=>{
  const {env,bucket}=setup();
  Object.assign(env,{EVENT_PLANNER_ENABLED:"true",PERSONAL_EVENT_LAB_ADMIN_EMAIL:ACCESS_OWNER,
    MSF_ADMIN_ENABLED:"true",CF_ACCESS_TEAM_DOMAIN:"planner-test.cloudflareaccess.com",CF_ACCESS_AUD:"a".repeat(32),
    MSF_ADMIN_EMAILS:ACCESS_OWNER});
  const prior=newCaptainSessionId();await store(env,prior);
  const ownerJwt=await accessJwt(ACCESS_OWNER);
  const previousFetch=globalThis.fetch;globalThis.fetch=accessFetch();
  let start;
  try{start=await worker.fetch(req("/admin/login/captain?returnTo=events-planner&reauthorize=1",prior,{
    "Cf-Access-Jwt-Assertion":ownerJwt}),env);}finally{globalThis.fetch=previousFetch;}
  assert.equal(start.status,302);
  const authorize=new URL(start.headers.get("location"));
  assert.equal(authorize.hostname,"hydra-public.prod.m3.scopelypv.com");
  assert.match(authorize.searchParams.get("scope"),/m3p\.f\.pr\.act/);
  assert.match(authorize.searchParams.get("scope"),/m3p\.f\.pr\.ros/);
  assert.match(authorize.searchParams.get("scope"),/m3p\.f\.pr\.inv/);
  const state=authorize.searchParams.get("state"),cookies=start.headers.getSetCookie();
  const cookieValue=name=>cookies.find(value=>value.startsWith(name+"="))?.split(";",1)[0];
  const callbackCookies=["__Host-losp_oauth_state","__Host-losp_oauth_verifier","__Host-losp_oauth_captain","__Host-losp_oauth_captain_return"]
    .map(name=>cookieValue(name)).concat("__Host-losp_captain_session="+prior).join("; ");
  assert.ok(callbackCookies.includes("__Host-losp_oauth_captain_return="+state));
  const callback=await handleCallback(new Request(origin+"/oauth/callback?state="+state+"&code=PRIVATE_CODE",{
    headers:{Cookie:callbackCookies}
  }),env,async url=>{
    if(url.endsWith("/oauth2/token"))return fakeResponse({...token("PRIVATE_PLANNER_ACCESS","PRIVATE_PLANNER_REFRESH"),
      scope:scopes+" m3p.f.pr.act m3p.f.pr.inv"});
    if(url.endsWith("/player/v1/alliance/card"))return fakeResponse({data:{id:"test-alliance",name:"Test Alliance"}});
    if(url.endsWith("/player/v1/alliance/members"))return fakeResponse({data:[]});
    throw Error("Unexpected provider request");
  });
  assert.equal(callback.status,303);assert.equal(callback.headers.get("location"),origin+"/admin/events-planner");
  const responseCookies=callback.headers.getSetCookie();
  assert.ok(responseCookies.some(value=>value.startsWith("__Host-losp_captain_session=")));
  assert.ok(responseCookies.some(value=>value.startsWith("__Host-losp_oauth_captain_return=; Max-Age=0")));
  assert.doesNotMatch(JSON.stringify([...callback.headers]),/PRIVATE_PLANNER_(ACCESS|REFRESH)|PRIVATE_CODE/);
  assert.equal(captainSessionCount(bucket),1); // replacement keeps one active consent
});

test("personal planner consent is owner-only, uses only personal scopes and preserves captain grants",async()=>{
  const {env,bucket}=setup();
  Object.assign(env,{EVENT_PLANNER_ENABLED:"true",PERSONAL_EVENT_LAB_ADMIN_EMAIL:ACCESS_OWNER,
    MSF_ADMIN_ENABLED:"true",CF_ACCESS_TEAM_DOMAIN:"planner-test.cloudflareaccess.com",CF_ACCESS_AUD:"a".repeat(32),
    MSF_ADMIN_EMAILS:ACCESS_OWNER});
  const prior=newCaptainSessionId();await store(env,prior);
  const ownerJwt=await accessJwt(ACCESS_OWNER),previousFetch=globalThis.fetch;
  globalThis.fetch=accessFetch();
  let start;
  try{
    start=await worker.fetch(new Request(origin+"/admin/login/planner?returnTo=events-planner",{
      headers:{"Cf-Access-Jwt-Assertion":ownerJwt,"Cookie":"__Host-losp_captain_session="+prior}
    }),env);
  }finally{globalThis.fetch=previousFetch;}
  assert.equal(start.status,302);
  const authorize=new URL(start.headers.get("location"));
  assert.equal(authorize.hostname,"hydra-public.prod.m3.scopelypv.com");
  assert.equal(authorize.searchParams.get("scope"),PLANNER_SCOPE_STRING);
  assert.doesNotMatch(authorize.searchParams.get("scope"),/m3p\.f\.ar\./);
  const state=authorize.searchParams.get("state"),cookies=start.headers.getSetCookie();
  const cookieValue=name=>cookies.find(value=>value.startsWith(name+"="))?.split(";",1)[0];
  const callbackCookies=["__Host-losp_oauth_state","__Host-losp_oauth_verifier",
    "__Host-losp_oauth_planner","__Host-losp_oauth_planner_return"]
    .map(name=>cookieValue(name)).concat("__Host-losp_captain_session="+prior).join("; ");
  assert.ok(callbackCookies.includes("__Host-losp_oauth_planner_return="+state));
  const providerCalls=[];
  const callback=await handleCallback(new Request(origin+"/oauth/callback?state="+state+"&code=PRIVATE_CODE",{
    headers:{Cookie:callbackCookies}
  }),env,async url=>{
    providerCalls.push(new URL(url).pathname);
    if(url.endsWith("/oauth2/token"))return fakeResponse({...token("PRIVATE_PERSONAL_ACCESS","PRIVATE_PERSONAL_REFRESH"),
      scope:"openid offline m3p.f.pr.act m3p.f.pr.ros m3p.f.pr.inv"});
    throw Error("Personal planner OAuth must not call alliance APIs or collect data");
  });
  assert.equal(callback.status,303);assert.equal(callback.headers.get("location"),origin+"/admin/events-planner");
  const responseCookies=callback.headers.getSetCookie();
  const plannerCookie=responseCookies.find(value=>value.startsWith("__Host-losp_planner_session="));
  assert.ok(plannerCookie);assert.equal(responseCookies.some(value=>value.startsWith("__Host-losp_captain_session=")),false);
  assert.match(plannerCookie,/HttpOnly; SameSite=Lax/);
  assert.ok(responseCookies.some(value=>value.startsWith("__Host-losp_oauth_planner_return=; Max-Age=0")));
  assert.deepEqual(providerCalls,["/oauth2/token"]);
  assert.doesNotMatch(JSON.stringify([...callback.headers]),/PRIVATE_PERSONAL_(ACCESS|REFRESH)|PRIVATE_CODE/);
  assert.equal([...bucket.map.keys()].filter(key=>key.startsWith(PLANNER_PREFIX)).length,1);
  assert.equal(captainSessionCount(bucket),2,"the new planner grant coexists with the existing captain grant");
  assert.equal([...bucket.map.keys()].some(key=>key.startsWith(PLANNER_PREFIX)&&/^oauth-captains\/v1\/planner\/[a-f0-9]{64}$/.test(key)),true);

  globalThis.fetch=accessFetch();
  let returning;
  try{returning=await worker.fetch(new Request(origin+"/admin/login/planner?returnTo=events-planner",{
    headers:{"Cf-Access-Jwt-Assertion":ownerJwt,
      Cookie:plannerCookie.split(";",1)[0]}
  }),env);}finally{globalThis.fetch=previousFetch;}
  assert.equal(returning.status,302);
  assert.equal(returning.headers.get("location"),origin+"/admin/events-planner",
    "a durable personal planner session returns without another OAuth authorization");
  assert.equal(returning.headers.getSetCookie().some(value=>value.startsWith("__Host-losp_oauth_state=")),false);

  const intruderJwt=await accessJwt("intruder@example.com"),before=bucket.map.size;
  globalThis.fetch=accessFetch();
  let denied;
  try{denied=await worker.fetch(new Request(origin+"/admin/login/planner",{
    headers:{"Cf-Access-Jwt-Assertion":intruderJwt}
  }),env);}finally{globalThis.fetch=previousFetch;}
  assert.equal(denied.status,403);assert.equal(bucket.map.size,before);
});

test("external captain login archives SELF roster only; never requests another member",async()=>{
  const calls=[];
  const {env,bucket}=setup();
  const granted={...token("ACCESS_OUTSIDE","REFRESH_OUTSIDE"),
    scope:scopes+" m3p.f.pr.ros"};
  const result=await saveCaptainConsent(new Response("ok"),granted,env,
    new Request(origin+"/oauth/callback"),async url=>{
      const pathname=new URL(url).pathname;
      calls.push(pathname);
      if(pathname.endsWith("/alliance/card"))return Response.json({
        data:{id:"outside:v1",name:"Alliance externe"}
      });
      if(pathname.endsWith("/alliance/members"))return Response.json({data:[
        {id:"mine",isSelf:true,card:{name:"Mon compte",rosterShare:false}},
        {id:"ally",isSelf:false,card:{name:"Autre joueur",rosterShare:true}}
      ]});
      if(pathname==="/player/v1/roster")return Response.json({data:[
        {id:"char1",power:123,info:{name:"One"}}
      ],meta:{perTotal:1,asOf:"now"}});
      throw Error("No shared member or other family should be fetched");
    });
  const cookie=result.headers.getSetCookie().join(" ");
  const id=cookie.match(/__Host-losp_captain_session=([^;]+)/)[1];
  const key=await captainSessionKey(id);
  const saved=await readConnectedPersonalRoster(env,key);
  assert.equal(saved.allianceName,"Alliance externe");
  assert.equal(saved.characters.length,1);
  assert.ok(calls.includes("/player/v1/roster"));
  assert.ok(!calls.some(p=>p.includes("/roster/member/")||p.includes("/inventory")||p.includes("/squads")));
  const externalSource=[...bucket.map.entries()]
    .filter(([k])=>k.startsWith("roster-batches/v1/connected-personal-rosters/")&&
      k.endsWith("/source.json")).map(([,value])=>value).join("");
  assert.ok(externalSource.includes("char1"),"Only authorized own roster source archived");
  assert.ok(!externalSource.includes('"ally"')&&!externalSource.includes('"membersBefore"'));
  assert.ok(!JSON.stringify([...result.headers]).includes("ACCESS_OUTSIDE"));
});

test("approved LoSP alliance keeps full scheduler, not duplicate personal OAuth capture",async()=>{
  const {env,bucket}=setup();
  const fp=createHash("sha256").update("zeus").digest("hex");
  bucket.map.set(ROSTER_APPROVAL_KEY,JSON.stringify({
    version:1,alliances:[{fingerprint:fp,name:"Zeus"}]
  }));
  const endpoints=[];
  await saveCaptainConsent(new Response("ok"),{
    ...token("ACCESS_Z","REFRESH_Z"),scope:scopes+" m3p.f.pr.ros"
  },env,new Request(origin+"/oauth/callback"),async url=>{
    endpoints.push(new URL(url).pathname);
    return Response.json({data:{id:"zeus:v1",name:"Zeus"}});
  });
  assert.deepEqual(endpoints,[
    "/player/v1/alliance/card","/player/v1/alliance/card"
  ]);
  assert.ok(![...bucket.map.keys()].some(k=>
    k.startsWith("roster-batches/v1/connected-personal-rosters/")));
});

test("refresh token rotates once under concurrent browser and scheduled requests",async()=>{
  let calls=0,release,started;
  const pending=new Promise(resolve=>{started=resolve;});
  const {env,bucket}=setup(async(url,options)=>{
    calls++;
    assert.ok(url.endsWith("/oauth2/token"));
    assert.equal(new URLSearchParams(options.body).get("refresh_token"),"PRIVATE_REFRESH_A");
    started();
    await new Promise(resolve=>{release=resolve;});
    return fakeResponse(token("PRIVATE_ACCESS_B","PRIVATE_REFRESH_B"));
  });
  const id=newCaptainSessionId();
  const {key}=await store(env,id);
  const old=await getCaptainRecord(bucket,secret,key);
  assert.equal(old.observedRotations,0);
  assert.equal(old.lastRotatedAt,null);
  await putCaptainRecord(bucket,secret,key,{...old,accessExpiresAt:Date.now()-1000});
  const status1=handleCaptainSession(req("/session",id),env);
  // Deterministically wait until the provider call starts (crypto is async).
  await pending;
  assert.equal(calls,1);
  const status2=handleCaptainSession(req("/session",id),env);
  assert.equal(calls,1);
  release();
  const [a,b]=await Promise.all([status1,status2]);
  assert.deepEqual(await a.json(),{status:"connected"});
  assert.deepEqual(await b.json(),{status:"connected"});
  assert.equal(calls,1);
  const updated=await getCaptainRecord(bucket,secret,key);
  assert.equal(updated.refreshToken,"PRIVATE_REFRESH_B");
  assert.equal(updated.accessToken,"PRIVATE_ACCESS_B");
  assert.equal(updated.observedRotations,1);
  assert.ok(Number.isSafeInteger(updated.lastRotatedAt));
  assert.ok(updated.lastRotatedAt>=old.createdAt);
  assert.doesNotMatch(bucket.map.get(key),/PRIVATE_ACCESS_B|PRIVATE_REFRESH_B/);
});

test("invalid_grant deletes grant, transient failures preserve encrypted grant",async()=>{
  for(const [apiBody,status,expected,deleted] of [
    [{error:"invalid_grant"},400,"disconnected",true],
    [{error:"temporarily_unavailable"},503,"temporarily-unavailable",false]
  ]){
    const {env,bucket}=setup(async()=>Response.json(apiBody,{status}));
    const id=newCaptainSessionId(),{key}=await store(env,id);
    const record=await getCaptainRecord(bucket,secret,key);
    await putCaptainRecord(bucket,secret,key,{...record,accessExpiresAt:Date.now()-1000});
    const res=await handleCaptainSession(req("/session",id),env);
    assert.deepEqual(await res.json(),{status:expected});
    assert.equal(bucket.map.has(key),!deleted);
  }
});

test("logout requires same origin and revokes local storage even if provider unreachable",async()=>{
  const {env,bucket}=setup(async()=>{throw Error("provider offline");});
  const id=newCaptainSessionId(),{key}=await store(env,id);
  const invalid=await handleCaptainLogout(new Request(origin+"/logout",{
    method:"POST",headers:{Cookie:"__Host-losp_captain_session="+id,
      Origin:"https://attacker.example"}
  }),env);
  assert.equal(invalid.status,403);
  assert.equal(captainSessionCount(bucket),1);
  const valid=await handleCaptainLogout(new Request(origin+"/logout",{
    method:"POST",headers:{Cookie:"__Host-losp_captain_session="+id,
      Origin:origin,Accept:"text/html"}
  }),env);
  assert.equal(valid.status,303);
  assert.equal(valid.headers.get("location"),origin+"/captain");
  assert.match(valid.headers.getSetCookie()[0],/Max-Age=0/);
  assert.equal(captainSessionCount(bucket),0);
  assert.deepEqual(await (await handleCaptainSession(req("/session",id),env)).json(),{
    status:"disconnected"
  });
});

test("cron touches only private refresh endpoint and no game/roster data",async()=>{
  let calls=0;
  const {env,bucket}=setup(async(url)=>{
    calls++;
    assert.ok(url.endsWith("/oauth2/token"));
    return fakeResponse(token("PRIVATE_NEW","PRIVATE_NEW_REFRESH"));
  });
  const id=newCaptainSessionId(),{key}=await store(env,id);
  const record=await getCaptainRecord(bucket,secret,key);
  await putCaptainRecord(bucket,secret,key,{...record,accessExpiresAt:Date.now()-2000});
  const report=await renewCaptainGrants(env);
  assert.equal(report.checked,1);
  assert.equal(report.rotated,1);
  assert.equal(report.failed,0);
  assert.equal(calls,1);
  assert.equal((await getCaptainRecord(bucket,secret,key)).refreshToken,"PRIVATE_NEW_REFRESH");
  assert.deepEqual(report.oauthObservation,{status:"available",successfulRefreshes:1,
    idTokenPresent:0,idTokenAbsent:1,jwtReadable:0,issPresent:0,subPresent:0,
    unknownFormats:0,unknownAlgorithms:0,algorithms:{RS256:0,PS256:0,ES256:0},
    signatureVerified:0,identityValidated:0,validationFailed:0,validationUnavailable:0,
    observationUnavailable:0});
});

test("natural refresh observation counts JWT structure and allowed algorithm without retaining claims",async()=>{
  const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
  const jwk={...publicKey.export({format:"jwk"}),kid:"private-kid",alg:"RS256",use:"sig",key_ops:["verify"]};
  const now=Date.now(),encode=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
  const refreshAccess="PRIVATE_NEW";
  const atHash=createHash("sha256").update(refreshAccess).digest()
    .subarray(0,16).toString("base64url");
  const input=encode({alg:"RS256",kid:jwk.kid,typ:"JWT"})+"."+
    encode({iss:"https://hydra-public.prod.m3.scopelypv.com/",sub:"private-subject",
      aud:"test-client",iat:Math.floor(now/1000)-5,exp:Math.floor(now/1000)+300,at_hash:atHash});
  const jwt=input+"."+createSign("RSA-SHA256").update(input).end().sign(privateKey).toString("base64url");
  const calls=[];
  const {env,bucket}=setup(async url=>{
    const address=String(url);calls.push(address);
    if(address.endsWith("/oauth2/token"))
      return fakeResponse({...token(refreshAccess,"PRIVATE_NEW_REFRESH"),id_token:jwt});
    if(address.endsWith("/.well-known/openid-configuration"))return fakeResponse({
      issuer:"https://hydra-public.prod.m3.scopelypv.com/",
      authorization_endpoint:"https://hydra-public.prod.m3.scopelypv.com/oauth2/auth",
      token_endpoint:"https://hydra-public.prod.m3.scopelypv.com/oauth2/token",
      jwks_uri:"https://hydra-public.prod.m3.scopelypv.com/.well-known/jwks.json",
      response_types_supported:["code"],id_token_signing_alg_values_supported:["RS256"]
    });
    if(address.endsWith("/.well-known/jwks.json"))return fakeResponse({keys:[jwk]});
    throw Error("unexpected Scopely request");
  });
  const id=newCaptainSessionId(),{key}=await store(env,id);
  const record=await getCaptainRecord(bucket,secret,key);
  await putCaptainRecord(bucket,secret,key,{...record,accessExpiresAt:Date.now()-1});
  const report=await renewCaptainGrants(env);
  assert.deepEqual(report.oauthObservation,{status:"available",successfulRefreshes:1,
    idTokenPresent:1,idTokenAbsent:0,jwtReadable:1,issPresent:1,subPresent:1,
    unknownFormats:0,unknownAlgorithms:0,algorithms:{RS256:1,PS256:0,ES256:0},
    signatureVerified:1,identityValidated:1,validationFailed:0,validationUnavailable:0,
    observationUnavailable:0});
  assert.deepEqual(calls,["https://hydra-public.prod.m3.scopelypv.com/oauth2/token",
    "https://hydra-public.prod.m3.scopelypv.com/.well-known/openid-configuration",
    "https://hydra-public.prod.m3.scopelypv.com/.well-known/jwks.json"]);
  assert.doesNotMatch(JSON.stringify(report),/private-issuer|private-subject|private-audience|private-kid|private-signature/);
  const captainRecord=await getCaptainRecord(bucket,secret,key);
  assert.equal(captainRecord.id_token,undefined);
  assert.equal(captainRecord.refreshToken,"PRIVATE_NEW_REFRESH");
});

test("ID-token verification outage never fails or undoes a successful natural rotation",async()=>{
  const claims={iss:"private-issuer",sub:"private-subject",aud:"private-audience"};
  const idToken=[{alg:"RS256",kid:"private-kid"},claims,{sig:"private-signature"}]
    .map(value=>Buffer.from(JSON.stringify(value)).toString("base64url")).join(".");
  const calls=[];
  const {env,bucket}=setup(async url=>{
    calls.push(String(url));
    if(String(url).endsWith("/oauth2/token"))
      return fakeResponse({...token("PRIVATE_NEW","PRIVATE_NEW_REFRESH"),id_token:idToken});
    throw Error("OIDC metadata source unavailable");
  });
  const id=newCaptainSessionId(),{key}=await store(env,id);
  const record=await getCaptainRecord(bucket,secret,key);
  await putCaptainRecord(bucket,secret,key,{...record,accessExpiresAt:Date.now()-1});
  const report=await renewCaptainGrants(env);
  assert.equal(report.rotated,1);assert.equal(report.failed,0);
  assert.equal((await getCaptainRecord(bucket,secret,key)).refreshToken,"PRIVATE_NEW_REFRESH");
  assert.equal(report.oauthObservation.validationUnavailable,1);
  assert.equal(report.oauthObservation.identityValidated,0);
  assert.deepEqual(calls,["https://hydra-public.prod.m3.scopelypv.com/oauth2/token",
    "https://hydra-public.prod.m3.scopelypv.com/.well-known/openid-configuration"]);
  assert.deepEqual([...bucket.map.keys()].filter(key=>key.startsWith("oauth-monitoring/")),[],
    "verification creates no monitoring R2 object during an individual rotation");
  assert.equal([...bucket.map.keys()].filter(key=>key.startsWith(CAPTAIN_PREFIX)).length,1,
    "only the existing encrypted captain grant is persisted");
  assert.doesNotMatch(JSON.stringify(report),/private-issuer|private-subject|private-audience|private-kid|private-signature/);
});

test("malformed and unknown-algorithm ID tokens are counted only as unknown categories",async()=>{
  for(const idToken of ["bad.jwt",["HS256",{}]]){
    const tokenValue=typeof idToken==="string"?idToken:[{alg:idToken[0]},{iss:"i",sub:"s"},{}]
      .map(value=>Buffer.from(JSON.stringify(value)).toString("base64url")).join(".");
    const {env,bucket}=setup(async()=>fakeResponse({...token("PRIVATE_NEW","PRIVATE_NEW_REFRESH"),id_token:tokenValue}));
    const id=newCaptainSessionId(),{key}=await store(env,id);
    const record=await getCaptainRecord(bucket,secret,key);
    await putCaptainRecord(bucket,secret,key,{...record,accessExpiresAt:Date.now()-1});
    const report=await renewCaptainGrants(env);
    assert.equal(report.rotated,1,"observation must not make a valid refresh fail");
    assert.equal(report.oauthObservation.idTokenPresent,1);
    assert.equal(report.oauthObservation.jwtReadable,typeof idToken==="string"?0:1);
    assert.equal(report.oauthObservation.unknownFormats,typeof idToken==="string"?1:0);
    assert.equal(report.oauthObservation.unknownAlgorithms,typeof idToken==="string"?0:1);
    assert.equal(report.oauthObservation.algorithms.RS256,0);
    assert.equal(report.oauthObservation.validationFailed,1);
    assert.equal(report.oauthObservation.validationUnavailable,0);
  }
});

test("campaign with no natural renewals reports observations unavailable, not no-token",async()=>{
  const {env}=setup();
  const id=newCaptainSessionId(),{key}=await store(env,id);
  const report=await renewCaptainGrants(env);
  assert.equal(report.oauthObservation.status,"unavailable");
  assert.equal(report.oauthObservation.reason,"no-natural-renewals");
  assert.equal(report.oauthObservation.successfulRefreshes,0);
  assert.equal(report.oauthObservation.idTokenAbsent,0);
});

test("malformed cookie, missing binding and no persistence do not leak access",async()=>{
  const {env}=setup();
  const bad=await handleCaptainSession(new Request(origin+"/session",{
    headers:{Cookie:"__Host-losp_captain_session=BAD"}
  }),env);
  assert.deepEqual(await bad.json(),{status:"disconnected"});
  const missing=await handleCaptainSession(req("/session","a".repeat(43)),{...env,CAPTAIN_BUCKET:null});
  assert.equal(missing.status,503);
  const invalid=await handleCaptainRosters(req("/captain/rosters","a".repeat(43)),env);
  assert.equal(invalid.status,303);
  assert.equal(invalid.headers.get("location"),origin+"/captain");
});

test("captain OAuth callback persists only after validated offline token grant",async()=>{
  const {env,bucket}=setup();
  const marker="a".repeat(43),verifier="b".repeat(43);
  const cb=new Request(origin+"/oauth/callback?state="+marker+"&code=PRIVATE_CODE",{
    headers:{Cookie:[
      "__Host-losp_oauth_state="+marker,
      "__Host-losp_oauth_verifier="+verifier,
      "__Host-losp_oauth_captain="+marker
    ].join("; ")}
  });
  const scopesFull="openid m3p.f.pr.pro m3p.f.pr.ros m3p.f.pr.inv m3p.f.pr.act m3p.f.pr.buy m3p.f.ar.pro m3p.f.ar.ros offline";
  let calls=[];
  const success=await handleCallback(cb,env,async url=>{
    calls.push(url);
    if(url.endsWith("/oauth2/token"))return fakeResponse({...token("PRIVATE_ACCESS","PRIVATE_REFRESH"),scope:scopesFull});
    if(url.endsWith("/alliance/members"))return fakeResponse({data:[]});
    if(url.endsWith("/alliance/card"))return fakeResponse({
      data:{id:"had-es:v1",name:"Hadès"}
    });
    throw Error("Unexpected URL");
  });
  assert.equal(success.status,200);
  assert.equal(captainSessionCount(bucket),1);
  assert.equal([...bucket.map.keys()].filter(key=>key.startsWith(CONNECTED_ALLIANCE_PREFIX)).length,1);
  const headers=success.headers.getSetCookie();
  assert.ok(headers.some(row=>row.startsWith("__Host-losp_captain_session=")));
  const html=await success.text();
  assert.match(html,/connexion du capitaine est conservée/);
  assert.match(html,/Votre roster personnel est le seul roster archivé/);
  assert.doesNotMatch(html+JSON.stringify([...success.headers]),/PRIVATE_(ACCESS|REFRESH)/);
  assert.deepEqual(calls,[
    "https://hydra-public.prod.m3.scopelypv.com/oauth2/token",
    "https://api.marvelstrikeforce.com/player/v1/alliance/card",
    "https://api.marvelstrikeforce.com/player/v1/alliance/card",
    "https://api.marvelstrikeforce.com/player/v1/alliance/card",
    "https://api.marvelstrikeforce.com/player/v1/alliance/members"
  ]);
  assert.ok(!calls.some(u=>u.includes("/roster/member/")));
});

test("new OAuth connections automatically register distinct alliances in private Admin R2",async()=>{
  const {env,bucket}=setup();
  const source=async name=>async url=>{
    assert.ok(url.endsWith("/player/v1/alliance/card"));
    return Response.json({data:{id:name+":v2",name}});
  };
  await saveCaptainConsent(new Response("ok"),token("ACCESS_Z","REFRESH_Z"),
    env,new Request(origin+"/oauth/callback"),await source("Zeus"));
  await saveCaptainConsent(new Response("ok"),token("ACCESS_H","REFRESH_H"),
    env,new Request(origin+"/oauth/callback"),await source("Hadès"));
  assert.equal([...bucket.map.keys()].filter(k=>k.startsWith(CONNECTED_ALLIANCE_PREFIX)).length,2);
  const listed=await listConnectedAlliances(env,async()=>{
    throw Error("Indexed alliances must not call Scopely again");
  });
  assert.equal(listed.status,"ok");
  assert.equal(listed.connectedSessions,2);
  assert.deepEqual(listed.alliances.map(a=>a.name),["Hadès","Zeus"]);
  assert.ok(listed.alliances.every(a=>a.approved===false));
  assert.doesNotMatch(JSON.stringify(listed),/ACCESS_|REFRESH_|oauth-captains/);
});
test("older connected Hadès account appears without new OAuth via one-time index backfill",async()=>{
  const {env,bucket}=setup();
  const id=newCaptainSessionId();
  await store(env,id,token("HADES_ACCESS","HADES_REFRESH"));
  let cardReads=0;
  const api=async url=>{
    cardReads++;
    assert.ok(url.endsWith("/player/v1/alliance/card"));
    return Response.json({data:{id:"alliance-hades:version-17",name:"Hadès"}});
  };
  const first=await handleConnectedAlliances(new Request(origin+
    "/admin/api/connected-alliances"),env,api);
  assert.equal(first.status,200);
  const data=await first.json();
  assert.deepEqual(data.alliances.map(a=>a.name),["Hadès"]);
  assert.equal(data.connectedSessions,1);
  assert.equal(cardReads,1);
  assert.equal([...bucket.map.keys()].filter(k=>k.startsWith(CONNECTED_ALLIANCE_PREFIX)).length,1);
  const second=await listConnectedAlliances(env,async()=>{
    throw Error("A registered session must not re-fetch its alliance");
  });
  assert.equal(second.alliances.length,1);
  assert.equal(cardReads,1);
});
test("Admin refresh follows a captain moving alliances without altering approvals",async()=>{
  const {env,bucket}=setup();
  const id=newCaptainSessionId();
  await store(env,id,token("MOVE_ACCESS","MOVE_REFRESH"));
  const oldAid="endgame-red",newAid="questionable-propriety";
  const fingerprint=aid=>createHash("sha256").update(aid).digest("hex");
  const guestKey="roster-sync/v1/approved-guest-alliances.json";
  const approval={version:1,alliances:[{fingerprint:fingerprint(oldAid),
    allianceKey:"endgame-red"}]};
  await bucket.put(guestKey,JSON.stringify(approval));
  let current=oldAid;
  const api=async url=>{
    assert.ok(url.endsWith("/player/v1/alliance/card"));
    return Response.json({data:{id:current+":v7",name:current}});
  };
  const request=()=>new Request(origin+"/admin/api/connected-alliances");
  const first=await (await handleConnectedAlliances(request(),env,api)).json();
  assert.deepEqual(first.alliances.map(a=>a.name),[oldAid]);
  assert.equal(first.alliances[0].guestApproved,true);
  current=newAid;
  const second=await (await handleConnectedAlliances(request(),env,api)).json();
  assert.deepEqual(second.alliances.map(a=>a.name),[newAid]);
  assert.equal(second.alliances[0].guestApproved,false);
  assert.equal(second.alliances[0].fingerprint,fingerprint(newAid));
  assert.deepEqual(JSON.parse(bucket.map.get(guestKey)),approval);
  const entries=[...bucket.map.keys()].filter(k=>k.startsWith(CONNECTED_ALLIANCE_PREFIX));
  assert.equal(entries.length,1);
  assert.equal(JSON.parse(bucket.map.get(entries[0])).fingerprint,fingerprint(newAid));
});

test("Admin refresh never shows a stale alliance when current Scopely verification fails",async()=>{
  const {env}=setup();
  await store(env,newCaptainSessionId());
  const good=async()=>Response.json({data:{id:"old-alliance:v1",name:"Old"}});
  const request=()=>new Request(origin+"/admin/api/connected-alliances");
  const first=await (await handleConnectedAlliances(request(),env,good)).json();
  assert.equal(first.alliances.length,1);
  const failed=await (await handleConnectedAlliances(request(),env,
    async()=>Response.json({error:"unavailable"},{status:503}))).json();
  assert.equal(failed.alliances.length,0);
  assert.equal(failed.unresolvedSessions,1);
  assert.equal(failed.complete,false);
});

test("logout removes visible alliance session without modifying other approved alliances",async()=>{
  const {env}=setup();
  const login=await saveCaptainConsent(new Response("ok"),token("A","R"),env,
    new Request(origin+"/oauth/callback"),
    async()=>Response.json({data:{id:"hades:v1",name:"Hadès"}}));
  const id=login.headers.getSetCookie()[0].match(/__Host-losp_captain_session=([^;]+)/)[1];
  const before=await listConnectedAlliances(env);
  assert.equal(before.alliances[0].name,"Hadès");
  const logout=await handleCaptainLogout(new Request(origin+"/logout",{
    method:"POST",headers:{Cookie:"__Host-losp_captain_session="+id,
      Origin:origin}
  }),env);
  assert.equal(logout.status,200);
  const after=await listConnectedAlliances(env);
  assert.equal(after.alliances.length,0);
  assert.equal(after.connectedSessions,0);
});
test("no granted offline scope means no durable cookie or R2 grant",async()=>{
  const {env,bucket}=setup();
  const state="c".repeat(43),verifier="d".repeat(43);
  const res=await handleCallback(new Request(origin+"/oauth/callback?state="+state+"&code=PRIVATE_CODE",{
    headers:{Cookie:[
      "__Host-losp_oauth_state="+state,
      "__Host-losp_oauth_verifier="+verifier,
      "__Host-losp_oauth_captain="+state
    ].join("; ")}
  }),env,async url=>{
    if(url.endsWith("/oauth2/token"))return fakeResponse({
      ...token("PRIVATE_ACCESS","PRIVATE_REFRESH"),
      scope:"openid m3p.f.pr.pro m3p.f.ar.pro m3p.f.ar.ros"
    });
    if(url.endsWith("/alliance/members"))return fakeResponse({data:[]});
    throw Error("Unexpected API access");
  });
  assert.equal(res.status,200);
  assert.equal(captainSessionCount(bucket),0);
  assert.ok(!res.headers.getSetCookie().some(row=>row.startsWith("__Host-losp_captain_session=")));
  assert.match(await res.text(),/connexion durable impossible/i);
});

test("temporary provider outage must not redirect a returning captain into email login",async()=>{
  const {env,bucket}=setup(async()=>Response.json({error:"temporarily_unavailable"},{status:503}));
  const id=newCaptainSessionId(),{key}=await store(env,id);
  const record=await getCaptainRecord(bucket,secret,key);
  await putCaptainRecord(bucket,secret,key,{...record,accessExpiresAt:Date.now()-1000});
  const login=await worker.fetch(req("/login/captain",id),env);
  assert.equal(login.status,503);
  assert.equal(login.headers.get("location"),null);
  assert.equal(bucket.map.has(key),true);
  const landing=await handleCaptainLanding(req("/captain",id),env);
  const body=await landing.text();
  assert.match(body,/Votre autorisation n.a pas été supprimée/);
  assert.doesNotMatch(body,/href="\/login\/captain"/);
});

test("verified browser visits renew the 180-day cookie, never the access token cookie",async()=>{
  const {env}=setup();
  const id=newCaptainSessionId();
  await store(env,id);
  const expected=/__Host-losp_captain_session=[A-Za-z0-9_-]{43}; Max-Age=15552000; Path=[/]; Secure; HttpOnly; SameSite=Lax/;
  const status=await handleCaptainSession(req("/session",id),env);
  assert.match(status.headers.getSetCookie().join(" "),expected);
  assert.deepEqual(await status.json(),{status:"connected"});
  const landing=await handleCaptainLanding(req("/captain",id),env);
  assert.match(landing.headers.getSetCookie().join(" "),expected);
  assert.match(await landing.text(),/maintenue automatiquement/);
  const returning=await worker.fetch(req("/login/captain",id),env);
  assert.equal(returning.status,302);
  assert.equal(returning.headers.get("location"),origin+"/captain");
  assert.match(returning.headers.getSetCookie().join(" "),expected);
  assert.equal(returning.headers.get("cache-control"),"no-store");
});

test("revoked and absent sessions never extend their browser cookies",async()=>{
  const {env,bucket}=setup();
  const id=newCaptainSessionId(),{key}=await store(env,id);
  await bucket.delete(key);
  const session=await handleCaptainSession(req("/session",id),env);
  assert.deepEqual(await session.json(),{status:"disconnected"});
  assert.equal(session.headers.getSetCookie().length,0);
  const landing=await handleCaptainLanding(req("/captain",id),env);
  assert.equal(landing.headers.getSetCookie().length,0);
});

test("temporary refresh errors never extend a browser cookie nor erase its grant",async()=>{
  const {env,bucket}=setup(async()=>Response.json({error:"temporarily_unavailable"},{status:503}));
  const id=newCaptainSessionId(),{key}=await store(env,id);
  const record=await getCaptainRecord(bucket,secret,key);
  await putCaptainRecord(bucket,secret,key,{...record,accessExpiresAt:Date.now()-1000});
  const result=await handleCaptainSession(req("/session",id),env);
  assert.deepEqual(await result.json(),{status:"temporarily-unavailable"});
  assert.equal(result.headers.getSetCookie().length,0);
  const landing=await handleCaptainLanding(req("/captain",id),env);
  assert.equal(landing.headers.getSetCookie().length,0);
  assert.equal(bucket.map.has(key),true);
});

test("current alliance is resolved again after every move; never read a previous alliance roster",async()=>{
  const {env}=setup();
  const id=newCaptainSessionId();
  await store(env,id);
  let members=[
    {id:"self-old",isSelf:true,card:{name:"Captain",rosterShare:true}},
    {id:"old-member",isSelf:false,card:{name:"Former ally",rosterShare:true}}
  ];
  const calls=[];
  const gameFetch=async url=>{
    calls.push(url);
    if(url.endsWith("/alliance/members"))return Response.json({data:members});
    if(url.includes("/roster/member/")){
      const member=decodeURIComponent(url.split("/roster/member/")[1].split("?")[0]);
      return Response.json({data:[{id:"hero-"+member,info:{name:member},power:9000}],
        meta:{page:1,perPage:100,perTotal:1}});
    }
    throw Error("Unexpected game endpoint");
  };
  let response=await handleCaptainRosters(req("/captain/rosters",id),env,gameFetch);
  assert.equal(response.status,200);
  assert.match(response.headers.getSetCookie().join(" "),/Max-Age=15552000/);
  const oldHtml=await response.text();
  assert.match(oldHtml,/Former ally/);
  assert.ok(calls.some(x=>x.includes("/roster/member/old-member")));
  calls.length=0;
  members=[
    {id:"self-new",isSelf:true,card:{name:"Captain",rosterShare:true}},
    {id:"new-member",isSelf:false,card:{name:"New ally",rosterShare:true}}
  ];
  response=await handleCaptainRosters(req("/captain/rosters",id),env,gameFetch);
  assert.equal(response.status,200);
  const newHtml=await response.text();
  assert.match(newHtml,/New ally/);
  assert.doesNotMatch(newHtml,/Former ally|old-member/);
  assert.deepEqual(calls.filter(x=>x.includes("/roster/member/")).map(x=>x.split("/roster/member/")[1].split("?")[0]),["new-member"]);
  assert.match(response.headers.get("cache-control"),/no-store/);
});

test("persistent roster access denies unknown or ambiguous CURRENT alliance membership",async()=>{
  const {env}=setup();
  const id=newCaptainSessionId();
  await store(env,id);
  for(const members of [
    [{id:"colleague",isSelf:false,card:{name:"Colleague",rosterShare:true}}],
    [{id:"a",isSelf:true,card:{}},{id:"b",isSelf:true,card:{}}]
  ]){
    let rosterCalls=0;
    const res=await handleCaptainRosters(req("/captain/rosters",id),env,async url=>{
      if(url.endsWith("/alliance/members"))return Response.json({data:members});
      rosterCalls++;
      throw Error("Private roster must not be read");
    });
    assert.equal(res.status,403);
    assert.deepEqual(await res.json(),{status:"current-alliance-unverified"});
    assert.equal(res.headers.getSetCookie().length,0);
    assert.equal(rosterCalls,0);
  }
});

test("no browser cookie after a long absence cannot be recovered merely from an R2 grant",async()=>{
  const {env,bucket}=setup();
  const id=newCaptainSessionId();
  await store(env,id);
  assert.equal(captainSessionCount(bucket),1);
  const res=await handleCaptainSession(new Request(origin+"/session"),env);
  assert.deepEqual(await res.json(),{status:"disconnected"});
  assert.equal(res.headers.getSetCookie().length,0);
});

test("captain coverage page reads CURRENT alliance only and never exposes OAuth or player IDs",async()=>{
  const {env,bucket}=setup();
  const id=newCaptainSessionId();
  await store(env,id);
  const requests=[];
  const res=await handleCaptainCoverage(req("/captain/coverage",id),env,async(url,options)=>{
    requests.push(url);
    assert.ok(options.headers.Authorization.startsWith("Bearer PRIVATE_ACCESS"));
    if(url.endsWith("/alliance/card"))return Response.json({
      data:{id:"aid:v1",name:"<LoSP & Zeus>",warRank:189}
    });
    if(url.endsWith("/alliance/members"))return Response.json({data:[
      {id:"secret-self",isSelf:true,card:{name:"Captain",rosterShare:true}},
      {id:"secret-1",isSelf:false,card:{name:"Private player",rosterShare:false}},
      {id:"secret-2",isSelf:false,card:{name:"Private player 2",rosterShare:true}}
    ]});
    throw Error("Only card and members endpoints are allowed");
  });
  assert.equal(res.status,200);
  assert.match(res.headers.get("cache-control"),/no-store/);
  assert.match(res.headers.getSetCookie().join(" "),/Max-Age=15552000/);
  const html=await res.text();
  assert.match(html,/&lt;LoSP &amp; Zeus&gt;/);
  assert.match(html,/Rosters partagés : <strong>2<\/strong>/);
  assert.match(html,/Partage non activé : <strong>1<\/strong>/);
  assert.doesNotMatch(html,/secret-self|secret-1|secret-2|PRIVATE_ACCESS|Private player/);
  assert.deepEqual(requests,[
    "https://api.marvelstrikeforce.com/player/v1/alliance/card",
    "https://api.marvelstrikeforce.com/player/v1/alliance/members"
  ]);
  const key=await captainSessionKey(id);
  const indexKey=CONNECTED_ALLIANCE_PREFIX+key.slice(CAPTAIN_PREFIX.length);
  const index=JSON.parse(bucket.map.get(indexKey));
  const context=await memberContextTag(secret,"aid","v1",[
    {id:"secret-self",isSelf:true,card:{name:"Captain",rosterShare:true}},
    {id:"secret-1",isSelf:false,card:{name:"Private player",rosterShare:false}},
    {id:"secret-2",isSelf:false,card:{name:"Private player 2",rosterShare:true}}
  ]);
  assert.equal(index.memberBindingVersion,2);
  assert.equal(index.membershipVersion,"v1");
  assert.equal(index.memberTag,await memberBindingTag(secret,context,"secret-self"));
  assert.equal(validAccountLinkTag(index.memberTag),true);
  assert.doesNotMatch(JSON.stringify(index),/secret-self|secret-1|secret-2/);
});

test("ordinary alliance refresh preserves member proof only for the same provider membership version",async()=>{
  const {env,bucket}=setup();
  const sessionKey=CAPTAIN_PREFIX+"d".repeat(64);
  const members=[
    {id:"private-self",isSelf:true,card:{rosterShare:true}},
    {id:"private-other",isSelf:false,card:{rosterShare:true}}
  ];
  const context=await memberContextTag(secret,"same-alliance","v1",members);
  const withVersion=(version,extra={})=>{
    const card={ok:true,aid:"same-alliance",name:"Zeus",...extra};
    Object.defineProperty(card,"_membershipVersion",{value:version});
    return card;
  };
  await saveConnectedAlliance(env,sessionKey,withVersion("v1",{
    selfMemberId:"private-self",memberContextTag:context
  }));
  const indexKey=CONNECTED_ALLIANCE_PREFIX+sessionKey.slice(CAPTAIN_PREFIX.length);
  const original=JSON.parse(bucket.map.get(indexKey));
  const originalWriteCount=bucket.writes;
  assert.equal(original.membershipVersion,"v1");
  assert.equal(validAccountLinkTag(original.memberTag),true);

  await saveConnectedAlliance(env,sessionKey,withVersion("v1"));
  const sameVersion=JSON.parse(bucket.map.get(indexKey));
  assert.equal(sameVersion.memberTag,original.memberTag);
  assert.equal(sameVersion.memberObservedAt,original.memberObservedAt);
  assert.equal(bucket.writes,originalWriteCount,
    "an ordinary card refresh must not restart the R2 retention timer for proof metadata");

  await saveConnectedAlliance(env,sessionKey,withVersion("v2"));
  const changedVersion=JSON.parse(bucket.map.get(indexKey));
  assert.equal(changedVersion.membershipVersion,undefined);
  assert.equal(changedVersion.memberTag,undefined,
    "an old member tag cannot survive a provider membership-version change");
});

test("captain coverage denies ambiguous membership without setting a new cookie",async()=>{
  const {env}=setup();
  const id=newCaptainSessionId();
  await store(env,id);
  const res=await handleCaptainCoverage(req("/captain/coverage",id),env,async url=>{
    if(url.endsWith("/alliance/card"))return Response.json({data:{id:"aid:v2",name:"Zeus"}});
    if(url.endsWith("/alliance/members"))return Response.json({data:[
      {id:"member",isSelf:false,card:{rosterShare:true}}
    ]});
    throw Error("unexpected");
  });
  assert.equal(res.status,503);
  assert.deepEqual(await res.json(),{status:"alliance-unavailable"});
  assert.equal(res.headers.getSetCookie().length,0);
});

test("captain coverage without session redirects, without attempting a game API call",async()=>{
  const {env}=setup();
  let touched=false;
  const res=await handleCaptainCoverage(new Request(origin+"/captain/coverage"),env,
    async()=>{touched=true;throw Error("should not call API");});
  assert.equal(res.status,303);
  assert.equal(res.headers.get("location"),origin+"/captain");
  assert.equal(touched,false);
});

test("hourly cron writes only one private aggregate summary without tokens or identities",async()=>{
  const {env,bucket}=setup();
  const id=newCaptainSessionId();
  await store(env,id);
  await worker.scheduled({cron:"15 * * * *"},env);
  const raw=bucket.map.get("oauth-monitoring/v1/last-refresh-check.json");
  assert.equal(typeof raw,"string");
  const report=JSON.parse(raw);
  assert.equal(report.version,1);
  assert.equal(report.status,"ok");
  assert.equal(report.checked,1);
  assert.equal(report.rotated,0);
  assert.equal(report.failed,0);
  assert.equal(report.oauthObservation.status,"unavailable");
  assert.equal(report.oauthObservation.reason,"no-natural-renewals");
  assert.ok(Date.parse(report.oauthObservation.expiresAt)-Date.parse(report.oauthObservation.observedAt)<=86400000);
  assert.ok(!Number.isNaN(Date.parse(report.checkedAt)));
  assert.doesNotMatch(raw,/PRIVATE_ACCESS|PRIVATE_REFRESH|oauth-captains|session|member|player/i);
  assert.ok([...bucket.map.keys()].some(k=>k.startsWith(CAPTAIN_PREFIX)));
});


test("a natural-refresh campaign with no refresh preserves only a still-valid aggregate OAuth observation",async()=>{
  const makePrior=(now,expiresAt)=>({
    version:1,checkedAt:new Date(now-3600000).toISOString(),status:"ok",
    checked:18,failed:0,rotated:18,
    oauthObservation:{version:1,status:"available",
      observedAt:new Date(now-3600000).toISOString(),
      expiresAt:new Date(expiresAt).toISOString(),successfulRefreshes:18,
      idTokenPresent:18,idTokenAbsent:0,jwtReadable:18,issPresent:18,subPresent:18,
      unknownFormats:0,unknownAlgorithms:0,observationUnavailable:0,
      algorithms:{RS256:18,PS256:0,ES256:0}}
  });
  const now=Date.now();
  const {env,bucket}=setup();
  await store(env,newCaptainSessionId());
  const prior=makePrior(now,now+23*60*60*1000);
  await bucket.put("oauth-monitoring/v1/last-refresh-check.json",JSON.stringify(prior));
  await worker.scheduled({cron:"15 * * * *",scheduledTime:now},env);
  const report=JSON.parse(bucket.map.get("oauth-monitoring/v1/last-refresh-check.json"));
  assert.equal(report.status,"ok");
  assert.equal(report.checked,1);
  assert.equal(report.rotated,0);
  assert.equal(report.oauthObservation.status,"available");
  assert.equal(report.oauthObservation.successfulRefreshes,18);
  assert.equal(report.oauthObservation.observedAt,prior.oauthObservation.observedAt);
  assert.equal(report.oauthObservation.expiresAt,prior.oauthObservation.expiresAt);
  assert.equal([...bucket.map.keys()].filter(key=>key==="oauth-monitoring/v1/last-refresh-check.json").length,1);
  assert.doesNotMatch(JSON.stringify(report),/PRIVATE_ACCESS|PRIVATE_REFRESH|player|session/i);

  const expired=setup();
  await store(expired.env,newCaptainSessionId());
  const stale=makePrior(now,now-1);
  await expired.bucket.put("oauth-monitoring/v1/last-refresh-check.json",JSON.stringify(stale));
  await worker.scheduled({cron:"15 * * * *",scheduledTime:now},expired.env);
  const staleReport=JSON.parse(expired.bucket.map.get("oauth-monitoring/v1/last-refresh-check.json"));
  assert.equal(staleReport.oauthObservation.status,"unavailable");
  assert.equal(staleReport.oauthObservation.reason,"no-natural-renewals");
});

test("private audit records only timestamp, opaque session key, event and reason",async()=>{
  const {env,bucket}=setup();
  const key=await captainSessionKey(newCaptainSessionId());
  assert.equal(await auditCaptainEvent(env,key,"created","stored"),true);
  assert.equal(await auditCaptainEvent(env,key,"created","PRIVATE_ACCESS"),false);
  assert.equal(await auditCaptainEvent(env,"raw-player-name","created","stored"),false);
  const entries=[...bucket.map.entries()].filter(([k])=>k.startsWith(AUDIT_PREFIX));
  assert.equal(entries.length,1);
  const [objectKey,json]=entries[0];
  assert.match(objectKey,/^oauth-audit\/v1\/\d{4}-\d{2}-\d{2}\/\d+-[a-f0-9]{24}\.json$/);
  assert.deepEqual(Object.keys(JSON.parse(json)).sort(),["at","event","reason","sessionKey","version"]);
  assert.equal(JSON.parse(json).sessionKey,key);
  assert.ok(!json.includes("PRIVATE_ACCESS"));
});

test("captain coordinator records creation and explicit deletion without exposing credentials",async()=>{
  const {env,bucket}=setup();
  const id=newCaptainSessionId();
  const {key,res}=await store(env,id);
  assert.equal((await res.json()).status,"stored");
  const logout=await env.CAPTAIN_REFRESH_COORDINATOR.get(key).fetch(new Request("https://internal/",{
    method:"POST",body:JSON.stringify({action:"logout",key})
  }));
  assert.equal((await logout.json()).status,"disconnected");
  const events=[...bucket.map.entries()].filter(([k])=>k.startsWith(AUDIT_PREFIX)).map(([,v])=>JSON.parse(v));
  assert.ok(events.some(e=>e.event==="created"&&e.reason==="stored"));
  assert.ok(events.some(e=>e.event==="deleted"&&e.reason==="logout"));
  assert.ok(events.some(e=>e.event==="failed"&&e.reason==="revoke-error"));
  assert.ok(events.every(e=>!JSON.stringify(e).includes("PRIVATE_REFRESH")));
});

test("revocation compare-and-swap never overwrites a newer roster manifest",async()=>{
  const {env,bucket}=setup();
  const key=await captainSessionKey(newCaptainSessionId());
  const fingerprint="b".repeat(64),indexKey=CONNECTED_ALLIANCE_PREFIX+
    key.slice(CAPTAIN_PREFIX.length);
  const manifestKey="roster-batches/v1/"+fingerprint+"/latest-complete.json";
  const collectorTag=await accountLinkTag(secret,"collector-session",key);
  const newerCollectorKey=await captainSessionKey(newCaptainSessionId());
  const newerTag=await accountLinkTag(secret,"collector-session",newerCollectorKey);
  const base={version:1,fingerprint,runId:"11111111-2222-4333-8444-555555555555",
    membershipDigest:"d".repeat(64),total:1,coMembers:0,observedMembers:1,
    includesPersonal:true,coverage:"all-members",notSharedCount:0,
    capturedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+3600000).toISOString()};
  const oldManifest={...base,collectorSessionTag:collectorTag};
  const newerManifest={...base,runId:"22222222-3333-4444-8555-666666666666",
    collectorSessionTag:newerTag};
  await bucket.put(indexKey,JSON.stringify({version:1,fingerprint,name:"Synthetic",
    observedAt:new Date().toISOString()}));
  await bucket.put(manifestKey,JSON.stringify(oldManifest));

  const originalGet=bucket.get.bind(bucket);
  let raced=false;
  bucket.get=async objectKey=>{
    const observed=await originalGet(objectKey);
    if(objectKey===manifestKey&&!raced){
      raced=true;
      await bucket.put(manifestKey,JSON.stringify(newerManifest));
    }
    return observed;
  };
  await removeConnectedAlliance(env,key);
  assert.equal(raced,true);
  assert.deepEqual(JSON.parse(bucket.map.get(manifestKey)),newerManifest);
  assert.equal(bucket.map.has(indexKey),false);
});

test("gated refresh preserves the grant and can be retried",async()=>{
  let calls=0;
  const {env,bucket}=setup(async()=>{
    calls++;
    return calls===1?Response.json({error:"gated"},{status:473}):
      Response.json(token("NEW_ACCESS","NEW_REFRESH"));
  });
  const id=newCaptainSessionId(),{key}=await store(env,id);
  const record=await getCaptainRecord(bucket,secret,key);
  await putCaptainRecord(bucket,secret,key,{...record,accessExpiresAt:Date.now()-1});
  const coordinate=()=>env.CAPTAIN_REFRESH_COORDINATOR.get(key).fetch(new Request("https://internal/",{
    method:"POST",body:JSON.stringify({action:"status",key})}));
  const gated=await coordinate();
  assert.equal(gated.status,503);assert.equal((await gated.json()).reason,"gated-refresh");
  assert.equal((await getCaptainRecord(bucket,secret,key)).refreshToken,record.refreshToken);
  assert.equal((await (await coordinate()).json()).status,"active");assert.equal(calls,2);
});

test("interrupted rotation is never replayed after failed persistence",async()=>{
  let calls=0;
  const {env,bucket}=setup(async()=>{calls++;return Response.json(token("NEW_ACCESS","NEW_REFRESH"));});
  const id=newCaptainSessionId(),{key}=await store(env,id);
  const record=await getCaptainRecord(bucket,secret,key);
  await putCaptainRecord(bucket,secret,key,{...record,accessExpiresAt:Date.now()-1});
  const put=bucket.put.bind(bucket);let attempts=0;
  bucket.put=async(k,v,o)=>{
    if(k===key){attempts++;throw Error("R2 unavailable");}
    return put(k,v,o);
  };
  const coordinate=()=>env.CAPTAIN_REFRESH_COORDINATOR.get(key).fetch(new Request("https://internal/",{
    method:"POST",body:JSON.stringify({action:"status",key})}));
  assert.equal((await (await coordinate()).json()).reason,"rotation-not-persisted");
  assert.equal(attempts,3);
  bucket.put=put;
  assert.equal((await (await coordinate()).json()).reason,"rotation-uncertain");
  assert.equal(calls,1);
  assert.ok(await bucket.get(key));
});

test("a long series of rotations retains only the latest encrypted grant",async()=>{
  const realNow=Date.now;let time=realNow(),calls=0;
  Date.now=()=>time;
  try{
    const {env,bucket}=setup(async()=>{calls++;return Response.json(token("access-"+calls,"refresh-"+calls));});
    const id=newCaptainSessionId(),{key}=await store(env,id);
    for(let i=0;i<30;i++){
      time+=29*86400000;
      const response=await env.CAPTAIN_REFRESH_COORDINATOR.get(key).fetch(new Request("https://internal/",{
        method:"POST",body:JSON.stringify({action:"status",key})}));
      assert.equal((await response.json()).status,"active");
    }
    const record=await getCaptainRecord(bucket,secret,key);
    assert.equal(calls,30);assert.equal(record.observedRotations,30);
    assert.equal(record.refreshToken,"refresh-30");
    assert.equal([...bucket.map.keys()].filter(k=>k===key).length,1);
  }finally{Date.now=realNow;}
});

test("the hourly renewal includes planner-only grants as well as captain grants",async()=>{
  let calls=0;
  const {env,bucket}=setup(async()=>{calls++;return Response.json({...token("NEW_ACCESS","NEW_REFRESH"),scope:PLANNER_SCOPE_STRING});});
  const key=await plannerSessionKey(newCaptainSessionId());
  const stub=env.CAPTAIN_REFRESH_COORDINATOR.get(key);
  const stored=await stub.fetch(new Request("https://internal/",{method:"POST",
    body:JSON.stringify({action:"store",key,record:{accessToken:"OLD_ACCESS",
      refreshToken:"OLD_REFRESH",expiresIn:3600,scope:PLANNER_SCOPE_STRING}})}));
  assert.equal((await stored.json()).status,"stored");
  const record=await getCaptainRecord(bucket,secret,key);
  await putCaptainRecord(bucket,secret,key,{...record,accessExpiresAt:Date.now()-1});
  const result=await renewCaptainGrants(env);
  assert.equal(result.checked,1);assert.equal(result.rotated,1);assert.equal(calls,1);
  assert.equal((await getCaptainRecord(bucket,secret,key)).refreshToken,"NEW_REFRESH");
});
