import {mergeLivePages} from "../public/scopely-pagination.js";
import {resourceBusyRetryDelay} from "../public/admin-scopely-explorer.js";
import {handleAdmin} from "../src/admin-routes.js";
import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {SCOPELY_PLAYER_ENDPOINTS,redactScopelySecrets,handleAdminScopelyExplorer,
  handleScopelyExplorerConsent,publicExplorerCatalog,publicRoute} from "../src/admin-scopely-explorer.js";
import {CAPTAIN_PREFIX,PLANNER_PREFIX,captainSessionKey,plannerSessionKey,putCaptainRecord} from "../src/captain-vault.js";
import {listIdentifiedPlayerDirectory} from "../src/player-identity-links.js";
import {CaptainRefreshCoordinator} from "../src/captain-refresh-coordinator.js";
import {normalizeNumericInput,searchExplorer,explorerLoadErrorMessage,inventoryResourceRows} from "../public/admin-scopely-explorer.js";

const ORIGIN="https://losp-roster-service.deliriousfan7.workers.dev";
const OWNER="owner@example.test";
const encode=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
async function authFixture(){
  const keyPair=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,
    publicExponent:Uint8Array.of(1,0,1),hash:"SHA-256"},true,["sign","verify"]);
  const kid="scopely-explorer-test-key";
  const jwk=await crypto.subtle.exportKey("jwk",keyPair.publicKey);Object.assign(jwk,{kid,kty:"RSA",alg:"RS256",use:"sig"});
  const domain=`scopely-test-${crypto.randomUUID().slice(0,8)}.cloudflareaccess.com`,aud="a".repeat(32),now=Math.floor(Date.now()/1000);
  const header=encode({alg:"RS256",typ:"JWT",kid});
  const claims=encode({iss:"https://"+domain,aud:[aud],email:OWNER,iat:now-1,exp:now+300});
  const message=header+"."+claims;
  const signature=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",keyPair.privateKey,new TextEncoder().encode(message));
  const token=message+"."+Buffer.from(signature).toString("base64url");
  const env={MSF_ADMIN_ENABLED:"true",MSF_ADMIN_EMAILS:OWNER,CF_ACCESS_TEAM_DOMAIN:domain,
    CF_ACCESS_AUD:aud,PERSONAL_EVENT_LAB_ADMIN_EMAIL:OWNER,
    CAPTAIN_SESSIONS_ENABLED:"true",CAPTAIN_ENCRYPTION_KEY_HEX:"ab".repeat(32)};
  const objects=new Map();env.CAPTAIN_BUCKET={
    get:async key=>objects.has(key)?{text:async()=>String(objects.get(key))}:null,
    put:async(key,value)=>{objects.set(key,String(value));},delete:async key=>objects.delete(key),
    list:async({prefix="",limit=100}={})=>({objects:[...objects.keys()].filter(key=>key.startsWith(prefix)).slice(0,limit).map(key=>({key})),truncated:false})
  };
  const offerWindows=new Map(),coordinatorActions=[];
  env.CAPTAIN_REFRESH_COORDINATOR={idFromName:key=>key,get:key=>({fetch:async request=>{
    const payload=await request.json();coordinatorActions.push({key,action:payload.action});
    if(payload.action==="access"||payload.action==="cache-access")return Response.json({status:"active",
      accessToken:"mock_access_token_12345678901234567890",scope:"m3p.f.pr.pro m3p.f.pr.ros m3p.f.pr.inv m3p.f.pr.act m3p.f.pr.buy m3p.f.ar.pro m3p.f.ar.ros m3p.f.ar.raid m3p.f.ar.war",
      accessExpiresAt:Date.now()+3600000});
    const current=offerWindows.get(payload.key)||0;
    if(payload.action==="reserve-offers-read"){
      if(current>Date.now())return Response.json({status:"cooldown",nextAllowedAt:current},{status:429});
      const nextAllowedAt=Date.now()+60000;offerWindows.set(payload.key,nextAllowedAt);
      return Response.json({status:"reserved",nextAllowedAt});
    }
    if(payload.action==="extend-offers-read"){
      if(current<=Date.now())return Response.json({status:"reservation-expired"},{status:409});
      const nextAllowedAt=Math.max(current,payload.nextAllowedAt);offerWindows.set(payload.key,nextAllowedAt);
      return Response.json({status:"extended",nextAllowedAt});
    }
    return Response.json({status:"invalid"},{status:400});
  }})};
  const calls=[];
  const fetchImpl=async(url,options={})=>{
    calls.push({url:String(url),options});
    if(String(url)==="https://"+domain+"/cdn-cgi/access/certs")return Response.json({keys:[jwk]});
    if(String(url)==="https://keryas777.github.io/msf/data/joueurs.json")return Response.json([
      {player:"Example Player",alliance:"Zeus"}]);
    if(String(url).startsWith("https://api.marvelstrikeforce.com/"))return Response.json({data:[],meta:{page:1,perPage:100,perTotal:0}});
    throw Error("unexpected-fetch:"+url);
  };
  const request=(path,body,method="GET",cookie="")=>new Request(ORIGIN+path,{method,
    headers:{"Cf-Access-Jwt-Assertion":token,...(cookie?{Cookie:cookie}:{}),...(body?{"Origin":ORIGIN,"Content-Type":"application/json"}:{})},
    ...(body?{body:JSON.stringify(body)}:{})});
  const addConsent=(_placeholder=null,hash="a".repeat(64),expiry=Date.now()+86400000)=>{
    const playerRef=createHmac("sha256",Buffer.from(env.CAPTAIN_ENCRYPTION_KEY_HEX,"hex"))
      .update("losp-scopely-explorer-v1|"+CAPTAIN_PREFIX+hash).digest("base64url");
    const record={version:1,permission:"player-v1-get",playerRef,grantedAt:Date.now()-1000,expiresAt:expiry,playerName:"Example Player"};
    objects.set(`scopely-explorer-consents/v1/${hash}.json`,JSON.stringify(record));
    objects.set(`scopely-explorer-consent-index/v1/${playerRef}.json`,JSON.stringify({version:1,sessionHash:hash}));
    return {playerRef,hash,key:CAPTAIN_PREFIX+hash};
  };
  const addVault=async(key,accessExpiresAt=Date.now()+3600000,scope=
    "offline m3p.f.ar.ros m3p.f.pr.pro m3p.f.pr.ros m3p.f.pr.inv m3p.f.pr.act")=>{
    const now=Date.now();
    await putCaptainRecord(env.CAPTAIN_BUCKET,env.CAPTAIN_ENCRYPTION_KEY_HEX,key,{
      version:2,createdAt:now-1000,expiresAt:now+86400000,accessExpiresAt,scope,
      accessToken:"test_access_token_1234567890",refreshToken:"test_refresh_token_1234567890"});
  };
  return {env,objects,calls,fetchImpl,request,addConsent,addVault,jwk,domain,offerWindows,coordinatorActions};
}

test("catalogue covers every current OpenAPI player GET route, serializes route modes, and fails closed on missing modes",async()=>{
  const expected=[
    "/player/v1/events","/player/v1/events/{eventId}","/player/v1/card",
    "/player/v1/card/member/{memberId}","/player/v1/card/applicant/{applicantId}",
    "/player/v1/card/requester/{requesterId}","/player/v1/roster",
    "/player/v1/roster/applicant/{applicantId}","/player/v1/roster/member/{memberId}",
    "/player/v1/roster/requester/{requesterId}","/player/v1/inventory","/player/v1/itemWishlist",
    "/player/v1/squads","/player/v1/squads/applicant/{applicantId}",
    "/player/v1/squads/member/{memberId}","/player/v1/squads/requester/{requesterId}",
    "/player/v1/alliance/card","/player/v1/alliance/{allianceId}/card",
    "/player/v1/alliance/members","/player/v1/alliance/{allianceId}/members",
    "/player/v1/alliance/history","/player/v1/alliance/history/{allianceHistoryMode}",
    "/player/v1/alliance/history/{allianceHistoryMode}/{historyId}",
    "/player/v1/alliance/recruiting/applications","/player/v1/timeheists/{itemId}/tcp","/player/v1/offers"
  ];
  const official=SCOPELY_PLAYER_ENDPOINTS.filter(route=>route.source!=="manuel-2026-11-05").map(route=>route.path).sort();
  assert.deepEqual(official,[...expected].sort());
  const serialized=publicExplorerCatalog();
  assert.equal(serialized.endpoints.length,SCOPELY_PLAYER_ENDPOINTS.length);
  assert.equal(serialized.endpoints.filter(route=>route.source==="openapi-beta-0.2.1").length,26);
  assert.ok(serialized.endpoints.filter(route=>route.path.includes("{")).every(route=>route.mode),
    "the server serializer must transmit authorization modes for every dynamic route");
  const exposedWithoutMode=publicRoute({id:"unclassified",label:"Unclassified",category:"Test",
    path:"/player/v1/test/{id}",scope:null,params:[]});
  assert.equal(exposedWithoutMode.mode,"");
  assert.equal(exposedWithoutMode.available,false,"unknown modes must remain blocked");
  assert.equal(exposedWithoutMode.availabilityReason,"route-mode-unavailable");
  assert.ok(SCOPELY_PLAYER_ENDPOINTS.some(route=>route.path==="/player/v1/alliance/history/{allianceHistoryMode}"));
  const inventory=SCOPELY_PLAYER_ENDPOINTS.find(route=>route.id==="personal-inventory");
  assert.deepEqual(inventory.params.includes("itemType"),true);
  assert.equal(inventory.scope,"m3p.f.pr.inv");
  const fixture=await authFixture();
  const catalog=await handleAdminScopelyExplorer(fixture.request("/admin/api/scopely-explorer/catalog"),fixture.env,fixture.fetchImpl);
  const catalogBody=await catalog.json();
  const exposed=catalogBody.endpoints.find(route=>route.id==="personal-inventory");
  assert.deepEqual(exposed.parameterOptions.itemType,[null,"GEAR","ISOITEM","SHARD","RS","COSTUME","CONSUMABLE","ABILITY_MATERIAL"]);
  assert.equal(exposed.mode,"self","the authenticated catalog endpoint must serialize the mode field");
  const liveDynamic=catalogBody.endpoints.find(route=>route.id==="personal-event");
  assert.equal(liveDynamic.mode,"event-detail");
  assert.deepEqual(SCOPELY_PLAYER_ENDPOINTS.find(route=>route.id==="alliance-members").params,[]);
  assert.deepEqual(SCOPELY_PLAYER_ENDPOINTS.find(route=>route.id==="alliance-applications").params,[]);
  assert.deepEqual(SCOPELY_PLAYER_ENDPOINTS.find(route=>route.id==="player-card").params,[]);
  assert.equal(SCOPELY_PLAYER_ENDPOINTS.filter(route=>route.source==="manuel-2026-11-05").length>0,true);
  assert.equal(SCOPELY_PLAYER_ENDPOINTS.some(route=>/auth\/consents|promocode|alliance\/action|alliance\/invite/.test(route.path)),false);
});

test("browser load errors distinguish JavaScript rendering failures from authentication refusals",()=>{
  assert.match(explorerLoadErrorMessage(new TypeError("cannot render route"),"render"),/Erreur JavaScript/);
  assert.match(explorerLoadErrorMessage(Object.assign(new Error("owner-only"),{status:403})),
    /Accès administrateur refusé \(HTTP 403\)/);
  assert.doesNotMatch(explorerLoadErrorMessage(Object.assign(new Error("owner-only"),{status:403})),/Erreur JavaScript/);
});

test("manual-only and other-player private routes are visible but blocked from live requests",async()=>{
  const fixture=await authFixture();const account=fixture.addConsent();
  const catalogResponse=await handleAdminScopelyExplorer(fixture.request("/admin/api/scopely-explorer/catalog"),fixture.env,fixture.fetchImpl);
  const catalog=(await catalogResponse.json()).endpoints;
  for(const endpoint of ["recruiting-recruits","alliance-applications-manual","player-card-member","player-card-applicant","roster-member"]){
    const route=catalog.find(item=>item.id===endpoint);
    const response=await handleAdminScopelyExplorer(fixture.request("/admin/api/scopely-explorer/read",{
      playerRef:account.playerRef,endpoint,confirmed:true,params:{}},"POST"),fixture.env,fixture.fetchImpl);
    assert.equal(route.available,false,endpoint);
    assert.equal(response.status,403,endpoint);
  }
  assert.equal(fixture.calls.filter(call=>call.url.startsWith("https://api.marvelstrikeforce.com/")).length,0);
});

test("server redacts secrets recursively while preserving unknown business fields",()=>{
  const redacted=[];const output=redactScopelySecrets({unknownMetric:7,items:[{id:"SC",quantity:1234,
    nested:{refresh_token:"secret",authHeader:"Bearer secret",note:"kept"}}]},"$",redacted);
  assert.equal(output.unknownMetric,7);assert.equal(output.items[0].quantity,1234);
  assert.equal(output.items[0].nested.note,"kept");
  assert.equal("refresh_token" in output.items[0].nested,false);
  assert.equal("authHeader" in output.items[0].nested,false);
  assert.ok(redacted.some(path=>path.includes("refresh_token")));
});

test("cross-endpoint search parses French numbers and finds nested exact, approximate, range, field and item ID matches",()=>{
  assert.equal(normalizeNumericInput("1 234 567"),1234567);
  assert.equal(normalizeNumericInput("1 234 567,5"),1234567.5);
  const responses=new Map([["inventory",{category:"Inventaire et ressources",retrievedAt:"2026-12-15T10:00:00.000Z",
    searchData:{pages:[{payload:{data:[{id:"SC",item:{id:"SC",name:"Unknown"},quantity:1234567.5,bonus:{goldAmount:1234568}}]}}]}}]]);
  assert.equal(searchExplorer(responses,{mode:"exact",value:"1 234 567,5"}).matches[0].key,"quantity");
  assert.equal(searchExplorer(responses,{mode:"approx",value:"1 234 567",tolerance:"1"}).matches.length,2);
  assert.equal(searchExplorer(responses,{mode:"range",minimum:"1 234 568",maximum:"1 234 568"}).matches[0].key,"goldAmount");
  assert.equal(searchExplorer(responses,{mode:"field",value:"quantity"}).matches[0].key,"quantity");
  assert.equal(searchExplorer(responses,{mode:"item",value:"SC"}).matches.filter(row=>row.value==="SC").length,2);
  const nested=searchExplorer(responses,{mode:"exact",value:"1 234 567,5"}).matches[0];
  assert.match(nested.path,/pages\[0\].payload.data\[0\].quantity$/);assert.ok(nested.parentContext);
  assert.ok(nested.ancestors.includes('$["inventory"].pages[0].payload.data[0]'),
    "the array element path must be opened for direct JSON navigation");
});

test("direct access without Cloudflare Access is rejected before player resolution",async()=>{
  const fixture=await authFixture();
  const request=new Request(ORIGIN+"/admin/api/scopely-explorer/read",{method:"POST",
    headers:{Origin:ORIGIN,"Content-Type":"application/json"},
    body:JSON.stringify({playerRef:"R".repeat(43),endpoint:"personal-inventory",confirmed:true,params:{}})});
  const response=await handleAdminScopelyExplorer(request,fixture.env,fixture.fetchImpl);
  assert.equal(response.status,403);assert.equal(fixture.calls.filter(call=>call.url.startsWith("https://api.marvelstrikeforce.com/")).length,0);
});

test("an unlinked or unconsented account reference cannot be queried directly",async()=>{
  const fixture=await authFixture();
  const response=await handleAdminScopelyExplorer(fixture.request("/admin/api/scopely-explorer/read",{
    playerRef:"X".repeat(43),endpoint:"personal-inventory",confirmed:true,params:{}},"POST"),
    fixture.env,fixture.fetchImpl);
  assert.equal(response.status,403);
  assert.equal(fixture.calls.filter(call=>call.url.startsWith("https://api.marvelstrikeforce.com/")).length,0);
});

test("explicit full inventory request omits itemType and preserves unknown fields after redaction",async()=>{
  const fixture=await authFixture();const account=fixture.addConsent();
  fixture.fetchImpl=async(url,options={})=>{
    fixture.calls.push({url:String(url),options});
    if(String(url)===`https://${fixture.domain}/cdn-cgi/access/certs`)return Response.json({keys:[fixture.jwk]});
    if(String(url).startsWith("https://api.marvelstrikeforce.com/"))return Response.json({data:[{
      id:"SC",item:{id:"SC",name:"Unknown currency"},quantity:9876543,unmodeledField:{futureValue:"kept",access_token:"private"}
    }],meta:{page:1,perPage:100,perTotal:1,extraMeta:"preserved"}});
    throw Error("unexpected-fetch:"+url);
  };
  const response=await handleAdminScopelyExplorer(fixture.request("/admin/api/scopely-explorer/read",{
    playerRef:account.playerRef,endpoint:"personal-inventory",confirmed:true,params:{}} ,"POST"),fixture.env,fixture.fetchImpl);
  assert.equal(response.status,200);const data=await response.json();
  assert.equal(data.complete,true);assert.equal(data.pages[0].payload.data[0].quantity,9876543);
  assert.equal(data.pages[0].payload.data[0].unmodeledField.futureValue,"kept");
  assert.equal("access_token" in data.pages[0].payload.data[0].unmodeledField,false);
  const request=fixture.calls.find(call=>call.url.startsWith("https://api.marvelstrikeforce.com/"));
  assert.ok(request);assert.equal(new URL(request.url).searchParams.has("itemType"),false);
  assert.equal(data.pages[0].payload.meta.extraMeta,"preserved");
});

test("pagination continues in bounded batches and keeps every unknown response field",async()=>{
  const fixture=await authFixture();const account=fixture.addConsent();
  fixture.fetchImpl=async(url,options={})=>{
    fixture.calls.push({url:String(url),options});
    if(String(url)===`https://${fixture.domain}/cdn-cgi/access/certs`)return Response.json({keys:[fixture.jwk]});
    if(String(url).startsWith("https://api.marvelstrikeforce.com/")){
      const page=Number(new URL(url).searchParams.get("page"));
      const data=page<3?[{id:"SC"+page,quantity:page}]:[];
      return Response.json({data,meta:{page,perPage:1,extraPageField:"kept"}});
    }
    throw Error("unexpected-fetch:"+url);
  };
  const read=(startPage)=>fixture.request("/admin/api/scopely-explorer/read",{
    playerRef:account.playerRef,endpoint:"personal-inventory",confirmed:true,params:{perPage:1},
    batchPages:2,...(startPage?{startPage}:{})},"POST");
  const first=await handleAdminScopelyExplorer(read(),fixture.env,fixture.fetchImpl);
  assert.equal(first.status,200);const batch1=await first.json();
  assert.equal(batch1.pageCount,2);assert.equal(batch1.rowCount,2);assert.equal(batch1.complete,false);
  assert.equal(batch1.completenessReason,"batch-limit-reached");assert.equal(batch1.nextPage,3);
  assert.equal(batch1.pages[0].payload.meta.extraPageField,"kept");
  const second=await handleAdminScopelyExplorer(read(3),fixture.env,fixture.fetchImpl);
  const batch2=await second.json();
  assert.equal(batch2.pageCount,1);assert.equal(batch2.rowCount,0);assert.equal(batch2.complete,false);
  assert.equal(batch2.completenessReason,"provider-total-not-announced-empty-terminator");
  assert.equal(batch2.nextPage,undefined);
  assert.deepEqual([...batch1.pages,...batch2.pages].map(row=>row.page),[1,2,3]);
});

test("cache consultation does not call Scopely and expiry invalidates access",async()=>{
  const fixture=await authFixture();const account=fixture.addConsent();
  await fixture.addVault(account.key,Date.now()-1000);
  const cached=await handleAdminScopelyExplorer(fixture.request(`/admin/api/scopely-explorer/cache?endpoint=personal-inventory&playerRef=${account.playerRef}`),fixture.env,fixture.fetchImpl);
  assert.equal(cached.status,200);assert.equal(fixture.calls.filter(call=>call.url.startsWith("https://api.marvelstrikeforce.com/")).length,0);
  const expired=fixture.addConsent("E".repeat(43),"b".repeat(64),Date.now()-1);
  const denied=await handleAdminScopelyExplorer(fixture.request(`/admin/api/scopely-explorer/access?playerRef=${expired.playerRef}`),fixture.env,fixture.fetchImpl);
  assert.equal(denied.status,403);
});

test("identified directory includes outside guests without linking by display name",async()=>{
  const files={
    "alliances.json":[
      {key:"zeus",name:"Zeus",group:"losp",sourceKey:"zeus"},
      {key:"external-alliance",name:"External Alliance",group:"guests",sourceKey:"external-alliance"}
    ],
    "access-groups.json":{groups:[{key:"losp"},{key:"guests"}]},
    "joueurs.json":[{player:"Public LoSP Player",alliance:"Zeus"}],
    "rosters_external-alliance.json":[{player:"Guest Roster Player",alliance:"external-alliance"}]
  };
  const fetchImpl=async url=>{
    const file=new URL(String(url)).pathname.split("/").pop();
    if(!Object.hasOwn(files,file))throw Error("unexpected-public-file:"+file);
    return Response.json(files[file]);
  };
  const result=await listIdentifiedPlayerDirectory({},fetchImpl);
  assert.equal(result.complete,true);
  assert.deepEqual(result.players.map(row=>row.name).sort(),["Guest Roster Player","Public LoSP Player"]);
  assert.ok(result.players.every(row=>row.status==="identified-no-account-link"&&
    row.dataAvailability==="not-authorized-by-identity-alone"));
});

test("player listing uses only real vault records without refreshing or joining names",async()=>{
  const fixture=await authFixture(),sessionId="T".repeat(43);
  const key=await captainSessionKey(sessionId),hash=key.slice(CAPTAIN_PREFIX.length);
  const account=fixture.addConsent("R".repeat(43),hash);
  await fixture.addVault(key);
  const second=CAPTAIN_PREFIX+"b".repeat(64);
  await fixture.addVault(second,Date.now()-1000);
  const memberIndex={version:1,fingerprint:"d".repeat(64),memberBindingVersion:2,
    memberTag:"e".repeat(64),membershipVersion:"snapshot-1",memberObservedAt:new Date().toISOString()};
  for(const sid of [hash,"b".repeat(64)])
    fixture.objects.set("roster-batches/v1/connected-alliances/sessions/"+sid,JSON.stringify(memberIndex));
  fixture.objects.set("scopely-explorer-consents/v1/"+ "c".repeat(64)+".json",
    JSON.stringify({playerName:"Unlinked directory name"}));
  fixture.coordinatorActions.length=0;
  const response=await handleAdminScopelyExplorer(
    fixture.request("/admin/api/scopely-explorer/players",null,"GET","__Host-losp_captain_session="+sessionId),
    fixture.env,fixture.fetchImpl);
  assert.equal(response.status,200);
  assert.equal(fixture.coordinatorActions.length,0);
  const body=await response.json();
  assert.equal(body.accounts.length,2);
  assert.equal(body.accounts[0].isCurrentBrowserAccount,true);
  assert.equal(body.accounts[1].explorerConsentStatus,"not-authorized");
  assert.equal(body.accounts[1].oauthStatus,"refresh-required");
  assert.equal(body.accounts[1].canReadCache,false);
  assert.ok(body.accounts[0].msfGroup);
  assert.equal(body.accounts[0].msfGroup,body.accounts[1].msfGroup);
  assert.equal(body.accounts[0].msfIdentityStatus,"verified-membership-snapshot");
  assert.deepEqual(body.counts,{connected:2,usable:1,refreshRequired:1,unavailable:0,consented:1});
  assert.equal(fixture.calls.filter(call=>call.url.startsWith("https://api.marvelstrikeforce.com/")).length,0);
  assert.ok(account.playerRef);
});

test("an existing personal planner session can grant its own explorer consent",async()=>{
  const fixture=await authFixture(),sessionId="P".repeat(43);
  const key=await plannerSessionKey(sessionId),hash=key.slice(PLANNER_PREFIX.length);
  await fixture.addVault(key,Date.now()+3600000,"offline m3p.f.pr.ros m3p.f.pr.act m3p.f.pr.inv");
  fixture.fetchImpl=async(url,options={})=>{
    fixture.calls.push({url:String(url),options});
    if(String(url)===`https://${fixture.domain}/cdn-cgi/access/certs`)return Response.json({keys:[fixture.jwk]});
    if(String(url).startsWith("https://api.marvelstrikeforce.com/player/v1/card"))
      return Response.json({data:{name:"Planner Owner"},meta:{}});
    if(String(url).startsWith("https://api.marvelstrikeforce.com/player/v1/inventory"))
      return Response.json({data:[{id:"HC",quantity:17}],meta:{page:1,perPage:100,perTotal:1}});
    throw Error("unexpected-fetch:"+url);
  };
  const cookie="__Host-losp_planner_session="+sessionId;
  const consent=await handleScopelyExplorerConsent(
    fixture.request("/scopely-explorer/api/consent",{accept:true},"POST",cookie),fixture.env,fixture.fetchImpl);
  assert.equal(consent.status,200);assert.equal((await consent.json()).status,"authorized");
  assert.equal(fixture.calls.filter(c=>c.url.startsWith("https://api.marvelstrikeforce.com/")).length,0,
    "consent must not require a profile scope or a provider call");
  const index=[...fixture.objects.entries()].find(([path])=>path.startsWith("scopely-explorer-consent-index/v1/"));
  assert.equal(JSON.parse(index[1]).sessionType,"planner");
  assert.equal(fixture.objects.has(`scopely-explorer-consents/v1/planner/${hash}.json`),true);
  const accountRef=JSON.parse(index[1])&&index[0].split("/").pop().replace(".json","");
  const response=await handleAdminScopelyExplorer(fixture.request("/admin/api/scopely-explorer/read",{
    playerRef:accountRef,endpoint:"personal-inventory",confirmed:true,params:{}},"POST"),fixture.env,fixture.fetchImpl);
  const data=await response.json();assert.equal(response.status,200);
  assert.equal(data.pages[0].payload.data[0].id,"HC");
});

test("revoked consent stops a multi-page campaign before the next Scopely request",async()=>{
  const fixture=await authFixture(),account=fixture.addConsent();let providerCalls=0;
  fixture.fetchImpl=async(url,options={})=>{
    fixture.calls.push({url:String(url),options});
    if(String(url)===`https://${fixture.domain}/cdn-cgi/access/certs`)return Response.json({keys:[fixture.jwk]});
    if(String(url).startsWith("https://api.marvelstrikeforce.com/")){
      providerCalls++;
      fixture.objects.delete(`scopely-explorer-consent-index/v1/${account.playerRef}.json`);
      return Response.json({data:[{id:"SC",quantity:5}],meta:{page:1,perPage:1}});
    }
    throw Error("unexpected-fetch:"+url);
  };
  const response=await handleAdminScopelyExplorer(fixture.request("/admin/api/scopely-explorer/read",{
    playerRef:account.playerRef,endpoint:"personal-inventory",confirmed:true,params:{perPage:1},batchPages:2},"POST"),
    fixture.env,fixture.fetchImpl);
  const data=await response.json();
  assert.equal(response.status,403);assert.equal(data.status,"unavailable");
  assert.equal(data.reason,"player-consent-revoked-or-expired");
  assert.equal(providerCalls,1,"the campaign must stop before requesting another page after revocation");
});

test("consent write rejects cross-origin requests and unauthenticated status is safe",async()=>{
  const fixture=await authFixture();
  const bad=new Request(ORIGIN+"/scopely-explorer/api/consent",{method:"POST",
    headers:{Origin:"https://attacker.invalid","Content-Type":"application/json"},body:JSON.stringify({accept:true})});
  const rejected=await handleScopelyExplorerConsent(bad,fixture.env,fixture.fetchImpl);
  assert.equal(rejected.status,403);
  const status=await handleScopelyExplorerConsent(new Request(ORIGIN+"/scopely-explorer/api/consent"),fixture.env,fixture.fetchImpl);
  assert.equal(status.status,200);assert.equal((await status.json()).status,"not-connected");
});

test("player consent is separately saved and can be revoked from that player session",async()=>{
  const fixture=await authFixture(),sessionId="S".repeat(43);
  await fixture.addVault(await captainSessionKey(sessionId));
  fixture.fetchImpl=async(url,options={})=>{
    fixture.calls.push({url:String(url),options});
    if(String(url).startsWith("https://api.marvelstrikeforce.com/player/v1/card"))
      return Response.json({data:{name:"Authorized Owner",id:"verified-player-id"},meta:{}});
    throw Error("unexpected-fetch:"+url);
  };
  const makeRequest=accept=>new Request(ORIGIN+"/scopely-explorer/api/consent",{method:"POST",
    headers:{Origin:ORIGIN,"Content-Type":"application/json",Cookie:"__Host-losp_captain_session="+sessionId},
    body:JSON.stringify({accept})});
  const granted=await handleScopelyExplorerConsent(makeRequest(true),fixture.env,fixture.fetchImpl);
  assert.equal(granted.status,200);assert.equal((await granted.json()).status,"authorized");
  assert.equal(fixture.calls.length,0,"consent uses the verified local session without a provider request");
  const records=[...fixture.objects.entries()].filter(([key])=>key.startsWith("scopely-explorer-consents/v1/"));
  assert.equal(records.length,1);const consent=JSON.parse(records[0][1]);
  assert.equal(consent.playerName,null);assert.equal(consent.permission,"player-v1-get");
  const revoked=await handleScopelyExplorerConsent(makeRequest(false),fixture.env,fixture.fetchImpl);
  assert.equal((await revoked.json()).status,"revoked");
  const refusal=JSON.parse([...fixture.objects.entries()].find(([key])=>key.startsWith("scopely-explorer-consents/v1/"))[1]);
  assert.ok(refusal.revokedAt);
  const denied=await handleAdminScopelyExplorer(fixture.request("/admin/api/scopely-explorer/access?playerRef="+consent.playerRef),fixture.env,fixture.fetchImpl);
  assert.equal(denied.status,403);
});

test("offer reads honor Scopely refreshAt and do not repeat upstream calls early",async()=>{
  const fixture=await authFixture();const account=fixture.addConsent("O".repeat(43),"c".repeat(64));
  let providerCalls=0;
  fixture.fetchImpl=async(url,options={})=>{
    fixture.calls.push({url:String(url),options});
    if(String(url)===`https://${fixture.domain}/cdn-cgi/access/certs`)return Response.json({keys:[fixture.jwk]});
    if(String(url).startsWith("https://api.marvelstrikeforce.com/")){
      providerCalls++;return Response.json({data:[],meta:{page:1,perPage:100,perTotal:0,
        refreshAt:new Date(Date.now()+5*60_000).toISOString()}});
    }
    throw Error("unexpected-fetch:"+url);
  };
  const request=()=>fixture.request("/admin/api/scopely-explorer/read",{
    playerRef:account.playerRef,endpoint:"personal-offers",confirmed:true,params:{}},"POST");
  const first=await handleAdminScopelyExplorer(request(),fixture.env,fixture.fetchImpl);
  assert.equal(first.status,200);assert.equal(providerCalls,1);
  const second=await handleAdminScopelyExplorer(request(),fixture.env,fixture.fetchImpl);
  assert.equal(second.status,429);assert.equal(providerCalls,1);
});

test("offer throttles are serialized per existing player Durable Object and store only a timestamp",async()=>{
  const storage=new Map(),ctx={storage:{get:async key=>storage.get(key),put:async(key,value)=>storage.set(key,value)}};
  const env={CAPTAIN_BUCKET:{get(){},put(){},delete(){}},CAPTAIN_ENCRYPTION_KEY_HEX:"ab".repeat(32)};
  const coordinator=new CaptainRefreshCoordinator(ctx,env),key=CAPTAIN_PREFIX+"d".repeat(64);
  const request=action=>coordinator.fetch(new Request("https://captain-coordinator.internal/",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,key,
      ...(action==="extend-offers-read"?{nextAllowedAt:Date.now()+5*60_000}:{})})}));
  const reserved=await request("reserve-offers-read"),reservedBody=await reserved.json();
  assert.equal(reservedBody.status,"reserved");
  const blocked=await request("reserve-offers-read"),blockedBody=await blocked.json();
  assert.equal(blocked.status,429);assert.equal(blockedBody.status,"cooldown");
  const extended=await request("extend-offers-read");assert.equal((await extended.json()).status,"extended");
  const blockedAfterExtend=await request("reserve-offers-read"),extendedBody=await blockedAfterExtend.json();
  assert.equal(blockedAfterExtend.status,429);assert.ok(extendedBody.nextAllowedAt>=blockedBody.nextAllowedAt);
  assert.deepEqual([...storage.values()].every(value=>Number.isSafeInteger(value)),true);
});

test("cache-access returns a still-valid token without refreshing it",async()=>{
  const objects=new Map(),bucket={get:async key=>objects.has(key)?{text:async()=>objects.get(key)}:null,
    put:async(key,value)=>objects.set(key,String(value)),delete:async key=>objects.delete(key)};
  const env={CAPTAIN_BUCKET:bucket,
    CAPTAIN_ENCRYPTION_KEY_HEX:"ab".repeat(32)};
  const coordinator=new CaptainRefreshCoordinator({storage:{get:async()=>undefined,put:async()=>{}}},env);
  const key=CAPTAIN_PREFIX+"e".repeat(64);
  const stored=await coordinator.fetch(new Request("https://captain-coordinator.internal/",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"store",key,
      record:{accessToken:"cache_access_token_123456789",refreshToken:"cache_refresh_token_123456789",
        expiresIn:60,scope:"m3p.f.pr.pro m3p.f.ar.ros offline"}})}),async()=>{throw Error("unexpected OAuth refresh");});
  assert.equal(stored.status,200);
  let providerCalls=0;
  const response=await coordinator.fetch(new Request("https://captain-coordinator.internal/",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"cache-access",key})}),
    async()=>{providerCalls++;throw Error("cache-only must not refresh OAuth");});
  assert.equal(response.status,200);assert.equal((await response.json()).status,"active");
  assert.equal(providerCalls,0);
});

test("R2 personal inventory returns original pages progressively without OAuth or provider calls",async()=>{
  const fixture=await authFixture(),account=fixture.addConsent();
  await fixture.addVault(account.key,Date.now()-1000);
  const now=Date.now(),capturedAt=new Date(now-1000).toISOString();
  const expiresAt=new Date(now+86400000).toISOString();
  const prefix="roster-batches/v1/player-extras/"+account.hash+"/personal-inventory/self/";
  const pages=[],run="12345678-1234-1234-1234-123456789abc";
  for(let page=1;page<=3;page++){
    const key=prefix+run+"/page-"+page+".json";pages.push({key,page,count:1});
    fixture.objects.set(key,JSON.stringify({version:1,resource:"personal-inventory",scope:"m3p.f.pr.inv",capturedAt,
      endpoint:"/player/v1/inventory",httpStatus:200,providerResponse:{
        data:[{id:"SC",quantity:1234567,unknown:null,accessToken:"secret"}],meta:{page}}}));
  }
  const manifest=JSON.stringify({version:1,resource:"personal-inventory",scope:"m3p.f.pr.inv",
    mode:"oauth-personal",complete:true,capturedAt,expiresAt,total:3,pages});
  fixture.objects.set(prefix+"latest.json",manifest);fixture.objects.set(prefix+run+"/manifest.json",manifest);
  const read=async page=>handleAdminScopelyExplorer(fixture.request(
    "/admin/api/scopely-explorer/cache?endpoint=personal-inventory&playerRef="+account.playerRef+"&archivePage="+page+(page>1?"&archiveRun="+run:"")),
    fixture.env,fixture.fetchImpl);
  const first=await (await read(1)).json(),second=await (await read(3)).json();
  assert.equal(first.sources[0].nextArchivePage,3);
  assert.equal(first.sources[0].pages.length,2);
  assert.equal(second.sources[0].pages[0].page,3);
  assert.equal(second.sources[0].nextArchivePage,null);
  assert.equal(first.sources[0].pages[0].payload.data[0].unknown,null);
  assert.equal("accessToken" in first.sources[0].pages[0].payload.data[0],false);
  assert.equal(fixture.coordinatorActions.length,0);
  assert.equal(fixture.calls.filter(c=>c.url.startsWith("https://api.marvelstrikeforce.com/")).length,0);
});

test("R2 access requires both the selected account consent and its own granted scope",async()=>{
  const fixture=await authFixture(),account=fixture.addConsent();
  await fixture.addVault(account.key,Date.now()+3600000,"offline m3p.f.ar.ros");
  const response=await handleAdminScopelyExplorer(fixture.request(
    "/admin/api/scopely-explorer/cache?endpoint=personal-inventory&playerRef="+account.playerRef),
    fixture.env,fixture.fetchImpl);
  assert.equal(response.status,403);
  assert.equal((await response.json()).reason,"scope-insufficient");
  fixture.objects.delete("scopely-explorer-consent-index/v1/"+account.playerRef+".json");
  const denied=await handleAdminScopelyExplorer(fixture.request(
    "/admin/api/scopely-explorer/cache?endpoint=personal-roster&playerRef="+account.playerRef),
    fixture.env,fixture.fetchImpl);
  assert.equal(denied.status,403);
});

test("owner session can explore without redundant consent; other accounts remain archive-only",async()=>{
  const f=await authFixture(),sessionId="O".repeat(43),key=await captainSessionKey(sessionId);
  const hash=key.slice(CAPTAIN_PREFIX.length);
  const ref=createHmac("sha256",Buffer.from(f.env.CAPTAIN_ENCRYPTION_KEY_HEX,"hex"))
    .update("losp-scopely-explorer-v1|"+key).digest("base64url");
  await f.addVault(key);
  const cookie="__Host-losp_captain_session="+sessionId;
  const players=await (await handleAdminScopelyExplorer(f.request("/admin/api/scopely-explorer/players",null,"GET",cookie),f.env,f.fetchImpl)).json();
  assert.equal(players.accounts[0].canExploreLive,true);
  assert.equal(players.counts.consented,0);
  const read={playerRef:ref,endpoint:"personal-inventory",confirmed:true};
  assert.equal((await handleAdminScopelyExplorer(f.request("/admin/api/scopely-explorer/read",read,"POST"),f.env,f.fetchImpl)).status,403);
  assert.equal((await handleAdminScopelyExplorer(f.request("/admin/api/scopely-explorer/read",read,"POST",cookie),f.env,f.fetchImpl)).status,200);
  const capturedAt=new Date(Date.now()-1000).toISOString(),expiresAt=new Date(Date.now()+86400000).toISOString();
  const prefix="roster-batches/v1/player-extras/"+hash+"/personal-inventory/self/";
  const page=prefix+"run/page-1.json";
  f.objects.set(prefix+"latest.json",JSON.stringify({version:1,resource:"personal-inventory",scope:"m3p.f.pr.inv",
    mode:"oauth-personal",complete:true,capturedAt,expiresAt,total:1,pages:[{key:page,page:1,count:1}]}));
  f.objects.set(page,JSON.stringify({version:1,resource:"personal-inventory",scope:"m3p.f.pr.inv",
    capturedAt,providerResponse:{data:[{id:"SC",quantity:123}],unknown:null}}));
  const before=f.calls.filter(c=>c.url.startsWith("https://api.marvelstrikeforce.com/")).length;
  const cache=await handleAdminScopelyExplorer(f.request("/admin/api/scopely-explorer/cache?endpoint=personal-inventory&playerRef="+ref),f.env,f.fetchImpl);
  const data=await cache.json();
  assert.equal(data.sources[0].representation,"original-archive");
  assert.equal(data.sources[0].pages[0].payload.unknown,null);
  assert.equal(f.calls.filter(c=>c.url.startsWith("https://api.marvelstrikeforce.com/")).length,before);
  const access=await (await handleAdminScopelyExplorer(f.request("/admin/api/scopely-explorer/access?playerRef="+ref),f.env,f.fetchImpl)).json();
  assert.equal(access.status,"archive-only");assert.equal(access.canExploreLive,false);
  assert.equal((await handleAdminScopelyExplorer(f.request("/admin/api/scopely-explorer/cache?endpoint=personal-roster&playerRef="+ref),f.env,f.fetchImpl)).status,403);
  await handleScopelyExplorerConsent(f.request("/scopely-explorer/api/consent",{accept:false},"POST",cookie),f.env,f.fetchImpl);
  assert.equal((await handleAdminScopelyExplorer(f.request("/admin/api/scopely-explorer/cache?endpoint=personal-inventory&playerRef="+ref),f.env,f.fetchImpl)).status,403);
  assert.equal((await handleAdminScopelyExplorer(f.request("/admin/api/scopely-explorer/read",read,"POST",cookie),f.env,f.fetchImpl)).status,403);
});

test("legacy partial inventory stays within one run and redacts secrets",async()=>{
  const {partialArchive}=await import("../src/admin-scopely-explorer.js");
  const now=Date.now(),hash="a".repeat(64),run="11111111-1111-4111-8111-111111111111",
    other="22222222-2222-4222-8222-222222222222";
  const prefix="roster-batches/v1/player-extras/"+hash+"/personal-inventory/self/";
  const db=new Map();
  for(const [id,pages,offset] of [[run,3,0],[other,2,-10000]]){
    for(let page=1;page<=pages;page++){
      const at=now+offset-1000;
      db.set(prefix+id+"/page-"+page+".json",JSON.stringify({version:1,
        resource:"personal-inventory",scope:"m3p.f.pr.inv",capturedAt:new Date(at).toISOString(),
        expiresAt:new Date(at+7*86400000).toISOString(),
        providerResponse:{data:[{id:"item",accessToken:"secret"}],meta:{page,perTotal:10,asOf:"a"}}}));
    }
  }
  const bucket={list:async()=>({objects:[...db.keys()].map(key=>({key})),truncated:false}),
    get:async key=>db.has(key)?{text:async()=>db.get(key)}:null};
  const result=await partialArchive(bucket,hash,"personal-inventory",now);
  assert.equal(result.runId,run);assert.equal(result.complete,false);
  assert.equal(result.pageCount,3);assert.equal(result.rowCount,3);
  assert.equal(result.pages.length,2);assert.equal(result.nextArchivePage,3);
  assert.ok(!JSON.stringify(result).includes('"secret"'));
  const next=await partialArchive(bucket,hash,"personal-inventory",now,3,run);
  assert.equal(next.pages[0].page,3);assert.equal(next.nextArchivePage,null);
  assert.equal(await partialArchive(bucket,hash,"personal-inventory",now+8*86400000),null);
});

test("filtered R2 inventories are isolated and cannot fall back to global or live data",async()=>{
  const f=await authFixture(),a=f.addConsent();await f.addVault(a.key);
  const capturedAt=new Date(Date.now()-1000).toISOString(),expiresAt=new Date(Date.now()+86400000).toISOString();
  const prefix="roster-batches/v1/player-extras/"+a.hash+"/personal-inventory-type-CONSUMABLE/self/";
  const page=prefix+"run/page-1.json";
  f.objects.set(prefix+"latest.json",JSON.stringify({version:1,resource:"personal-inventory",itemType:"CONSUMABLE",
    scope:"m3p.f.pr.inv",mode:"oauth-personal",complete:true,capturedAt,expiresAt,total:1,pages:[{key:page,page:1}]}));
  f.objects.set(page,JSON.stringify({version:1,resource:"personal-inventory",scope:"m3p.f.pr.inv",capturedAt,
    providerResponse:{data:[{item:"SC",quantity:7}],meta:{}}}));
  const read=type=>handleAdminScopelyExplorer(f.request("/admin/api/scopely-explorer/cache?endpoint=personal-inventory&playerRef="+a.playerRef+
    (type?"&inventoryType="+type:"")),f.env,f.fetchImpl);
  assert.equal((await (await read("CONSUMABLE")).json()).sources[0].pages[0].payload.data[0].item,"SC");
  assert.equal((await (await read("GEAR")).json()).status,"not-requested");
  assert.equal((await read("INVALID")).status,400);
  assert.equal(f.calls.filter(c=>c.url.startsWith("https://api.marvelstrikeforce.com/")).length,0);
});

test("resource view preserves zero, unknown, duplicates and provenance",()=>{
  const entry={route:{id:"personal-inventory",path:"/player/v1/inventory"},source:"cache",
    data:{sources:[{provenance:"private-r2",retrievedAt:"2026-12-18T10:00:00Z",
      pages:[{payload:{data:[{item:"SC",quantity:0},{item:{id:"HC"},quantity:null},
        {item:"SC",quantity:12},{item:"UNKNOWN"}]}}]}]}};
  const rows=inventoryResourceRows([entry]);
  assert.deepEqual(rows.map(x=>x.quantity),[0,null,12,null]);
  assert.deepEqual(rows.map(x=>x.id),["SC","HC","SC","UNKNOWN"]);
  assert.ok(rows.every(x=>x.source==="private-r2"&&x.retrievedAt==="2026-12-18T10:00:00Z"));
});

test("resource lookup requires owner, inventory scope, same origin and explicit live confirmation",async()=>{
  const f=await authFixture(),key=CAPTAIN_PREFIX+"a".repeat(64);
  const {playerRef}=f.addConsent(null,"a".repeat(64));await f.addVault(key);
  const path="/admin/api/scopely-explorer/resources";
  const call=body=>handleAdminScopelyExplorer(f.request(path,body,"POST"),f.env,f.fetchImpl);
  assert.equal((await call({playerRef,ids:["../secret"],mode:"archive"})).status,400);
  assert.equal((await call({playerRef,ids:["SC"],mode:"fr"})).status,400);
  assert.equal((await call({playerRef:"Z".repeat(43),ids:["SC"],mode:"archive"})).status,403);
  const r=await call({playerRef,ids:["SC"],mode:"archive"});
  assert.equal(r.status,200);const item=(await r.json()).items[0];
  assert.equal(item.status,"found");assert.equal(item.resource.names.fr,"Or");
  assert.equal(f.calls.filter(x=>x.url.startsWith("https://api.marvelstrikeforce.com/")).length,0);
  const req=f.request(path,{playerRef,ids:["SC"],mode:"archive"},"POST");
  const headers=new Headers(req.headers);headers.set("Origin","https://other.invalid");
  assert.equal((await handleAdminScopelyExplorer(new Request(req,{headers}),f.env,f.fetchImpl)).status,403);
});

test("administration routes resource lookups through owner and consent controls",async()=>{
  const fixture=await authFixture(),account=fixture.addConsent();
  await fixture.addVault(account.key);
  const body={playerRef:account.playerRef,ids:["PD_BLASTAAR_5"],mode:"archive"};
  const response=await handleAdmin(fixture.request("/admin/api/scopely-explorer/resources",body,"POST"),fixture.env,fixture.fetchImpl);
  assert.equal(response.status,200);
  assert.equal((await response.json()).items[0].id,"PD_BLASTAAR_5");
  const denied=await handleAdmin(fixture.request("/admin/api/scopely-explorer/resources",{...body,playerRef:"x".repeat(43)},"POST"),fixture.env,fixture.fetchImpl);
  assert.equal(denied.status,403);
  const invalid=await handleAdmin(fixture.request("/admin/api/scopely-explorer/unknown",body,"POST"),fixture.env,fixture.fetchImpl);
  assert.equal(invalid.status,405);
});

test("resource reference retries are bounded and apply only to lock contention",()=>{
  assert.equal(resourceBusyRetryDelay(0,0),2000);
  assert.equal(resourceBusyRetryDelay(8,10000),12000);
  assert.equal(resourceBusyRetryDelay(3,119000),1000);
  assert.equal(resourceBusyRetryDelay(1,120000),null);
  assert.equal(resourceBusyRetryDelay(-1,0),null);
});


test("live inventory follows provider-clamped pages to the announced total",async()=>{
  const f=await authFixture(),account=f.addConsent();let calls=[];
  const fetchImpl=async url=>{
    if(String(url)===`https://${f.domain}/cdn-cgi/access/certs`)return Response.json({keys:[f.jwk]});
    const u=new URL(url),page=Number(u.searchParams.get("page")),size=Number(u.searchParams.get("perPage"));
    calls.push({page,size});
    const count=Math.max(0,Math.min(100,1424-(page-1)*100));
    return Response.json({data:Array.from({length:count},(_,i)=>({item:"ITEM_"+((page-1)*100+i),quantity:i})),
      meta:{page,perPage:100,perTotal:1424,asOf:"snapshot"}});
  };
  let result=null,next=1;
  while(next){
    const response=await handleAdminScopelyExplorer(f.request("/admin/api/scopely-explorer/read",{
      playerRef:account.playerRef,endpoint:"personal-inventory",confirmed:true,params:{perPage:10000},
      batchPages:2,...(next>1?{startPage:next}:{})},"POST"),f.env,fetchImpl);
    assert.equal(response.status,200);
    result=mergeLivePages(result,await response.json(),next);next=result.nextPage;
  }
  assert.equal(result.complete,true);assert.equal(result.rowCount,1424);
  assert.equal(result.distinctIdCount,1424);assert.equal(calls.length,15);
  assert.equal(calls[0].size,10000);assert.equal(calls[1].size,100);
});

test("a rate limit inside a batch retains pages and the provider retry instruction",async()=>{
  const f=await authFixture(),account=f.addConsent();let limited=true;const calls=[];
  const fetchImpl=async url=>{
    if(String(url)===`https://${f.domain}/cdn-cgi/access/certs`)
      return Response.json({keys:[f.jwk]});
    const page=Number(new URL(url).searchParams.get("page"));calls.push(page);
    if(page===2&&limited){limited=false;return new Response(null,{status:429,headers:{"Retry-After":"17"}});}
    return Response.json({data:[{item:"ITEM_"+page,quantity:page}],
      meta:{page,perPage:1,perTotal:3,asOf:"same-snapshot"}});
  };
  const read=startPage=>f.request("/admin/api/scopely-explorer/read",{
    playerRef:account.playerRef,endpoint:"personal-inventory",confirmed:true,
    params:{perPage:1},batchPages:2,...(startPage?{startPage}:{})},"POST");
  const first=await (await handleAdminScopelyExplorer(read(),f.env,fetchImpl)).json();
  assert.equal(first.status,"partial");assert.equal(first.reason,"rate-limited");
  assert.equal(first.providerHttpStatus,429);assert.equal(first.retryAfterSeconds,"17");
  assert.equal(first.nextPage,2);assert.equal(first.pages.length,1);
  const second=await (await handleAdminScopelyExplorer(read(first.nextPage),f.env,fetchImpl)).json();
  const merged=mergeLivePages(mergeLivePages(null,first,1),second,2);
  assert.equal(merged.complete,true);assert.equal(merged.rowCount,3);
  assert.deepEqual(merged.pages.map(p=>p.page),[1,2,3]);
  assert.deepEqual(calls,[1,2,2,3]);
});
