import {accessJwt,accessFetch,ACCESS_OWNER} from "./event-planner/access-fixtures.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {handleEventPlannerApi} from "../src/event-planner-api.js";
import {PersonalEventProgressCache} from "../src/personal-event-progress.js";
import {captainSessionKey,plannerSessionKey} from "../src/captain-vault.js";
import {analyzeMilestoneEvent} from "../public/event-planner/lib/event-analysis.js";
import {personalEventEligibility} from "../public/event-planner/lib/calendar.js";
import {observeIdToken,attachOAuthObservationCookie} from "../src/oauth-identity-observation.js";
import {GAME_ARCHIVE_ROOT} from "../src/game-catalog-archive.js";
import {plannerGamePathHash} from "../src/event-planner-upgrade-costs.js";
import {createHash} from "node:crypto";

const ORIGIN="https://losp-roster-service.deliriousfan7.workers.dev";
const OWNER_JWT=await accessJwt(ACCESS_OWNER);
const accessFetcher=accessFetch();globalThis.fetch=accessFetcher;
const ID="a".repeat(43),COOKIE="__Host-losp_captain_session="+ID;
const OTHER_ID="b".repeat(43),OTHER_COOKIE="__Host-losp_captain_session="+OTHER_ID;
const PERSONAL_SCOPES="openid offline m3p.f.pr.act m3p.f.pr.ros m3p.f.pr.inv";
const event={id:"event-1",type:"milestone",milestone:{scoring:{methods:[],brackets:[]},brackets:[]}};

function setup(provider,scopeForKey=()=>PERSONAL_SCOPES,tokenForKey=()=>"private-test-token"){
  const calls=[],instances=new Map(),storageByKey=new Map(),storageCalls=[],r2Reads=[];let internalCalls=0;
  const env={EVENT_PLANNER_ENABLED:"true",PERSONAL_EVENT_LAB_ADMIN_EMAIL:ACCESS_OWNER,MSF_ADMIN_ENABLED:"true",
    CF_ACCESS_TEAM_DOMAIN:"planner-test.cloudflareaccess.com",CF_ACCESS_AUD:"a".repeat(32),MSF_ADMIN_EMAILS:ACCESS_OWNER,
    CAPTAIN_SESSIONS_ENABLED:"true",CAPTAIN_ENCRYPTION_KEY_HEX:"a".repeat(64),
    CAPTAIN_BUCKET:{put(){},get:async key=>{r2Reads.push(key);return null;},delete(){}},
    CAPTAIN_REFRESH_COORDINATOR:{idFromName:key=>key,get:key=>({fetch:async()=>Response.json({
      status:"active",scope:scopeForKey(key),accessToken:tokenForKey(key)})})},
    PERSONAL_EVENT_CACHE:{idFromName:key=>key,get:key=>({fetch:request=>{
      internalCalls++;
      if(!instances.has(key)){
        const values=new Map();storageByKey.set(key,values);
        const storage={get:async name=>{storageCalls.push({operation:"get",name});return values.get(name);},
          put:async(name,value)=>{storageCalls.push({operation:"put",name});values.set(name,value);},
          list:async({prefix=""}={})=>new Map([...values].filter(([name])=>name.startsWith(prefix))),
          setAlarm:async()=>{},deleteAlarm:async()=>{},delete:async name=>values.delete(name)};
        instances.set(key,new PersonalEventProgressCache({storage},{}));
      }
      return instances.get(key).fetch(request,async(url,options)=>{
        calls.push({url:new URL(url),options,identity:key});
        if(!provider)throw Error("No provider request expected");
        return provider(url,options,calls);
      });
    }})}
  };
  const request=(path,origin=ORIGIN,cookie=COOKIE,access=true)=>new Request(ORIGIN+path,{
    headers:{...(access?{"Cf-Access-Jwt-Assertion":OWNER_JWT}:{}),...(origin?{Origin:origin}:{}),...(cookie?{Cookie:cookie}:{})}});
  return {env,calls,request,storageByKey,storageCalls,r2Reads,get internalCalls(){return internalCalls;}};
}
const payload=(data,meta={})=>Response.json({data,meta:{page:1,perPage:100,
  ...(Array.isArray(data)?{perTotal:data.length}:{}),asOf:"version-1",...meta}});
const char=(id,extra={})=>({id,power:123456,level:90,gearTier:19,activeYellow:7,activeRed:4,
  basic:7,special:7,ultimate:7,passive:5,iso8:{active:"raider",raider:15},...extra});

test("anonymous and cross-origin reads are denied before provider access",async()=>{
  const f=setup(()=>{throw Error("provider must not be reached");});
  const anonymous=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=events",ORIGIN,null,false),f.env);
  assert.equal(anonymous.status,403);
  const cross=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=events","https://attacker.example"),f.env);
  assert.equal(cross.status,403);assert.equal(f.calls.length,0);
});

test("gear-cost estimates use only receipt-verified public R2 data and no extra OAuth scope",async()=>{
  const f=setup(()=>{throw Error("upgrade costs must not call Scopely");},()=>"openid offline");
  const now=10_000,run="11111111-2222-4333-8444-555555555555";
  const path="/game/v1/characters/Hero?abilityKits=none&costumes=none&gearTiers=full&pieceInfo=none&pieceDirectCost=none&pieceFlatCost=full";
  const data={gearTiers:{"1":{slots:Array.from({length:6},(_,i)=>({level:50,piece:{id:"MATERIAL_"+i}}))}}};
  const raw=JSON.stringify({data}),sha=createHash("sha256").update(raw).digest("hex");
  const objectKey=GAME_ARCHIVE_ROOT+`diff/runs/${run}/objects/${sha}.json`;
  const receiptKey=GAME_ARCHIVE_ROOT+`diff/runs/${run}/checks/00000001.json`;
  const stamp=new Date(now).toISOString(),receipt={version:2,path,status:"changed",checkedAt:stamp,storedAt:stamp,
    sha256:sha,observedSha256:sha,objectKey,sourceRun:run};
  const records=new Map([[objectKey,raw],[receiptKey,JSON.stringify(receipt)],
    [GAME_ARCHIVE_ROOT+"diff/latest/"+await plannerGamePathHash(path)+".json",JSON.stringify({...receipt,receiptKey,runId:run})]]);
  const reads=[];f.env.CAPTAIN_BUCKET.get=async key=>{reads.push(key);const value=records.get(key);return value===undefined?null:{size:new TextEncoder().encode(value).length,text:async()=>value};};
  const targets=encodeURIComponent(JSON.stringify([{id:"Hero",from:1,to:2,gearSlots:[true,false,false,false,false,false],characterLevel:90}]));
  const response=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=upgrade-costs&targets="+targets),f.env,accessFetcher,now);
  const body=await response.json();
  assert.equal(response.status,200);assert.equal(body.results[0].status,"known");
  assert.equal(body.results[0].costQuality,"exact");
  assert.equal(body.results[0].prerequisite.status,"met");
  assert.equal(body.results[0].costs.length,5);assert.equal(reads.length,3);assert.equal(f.calls.length,0);
  assert.match(response.headers.get("Cache-Control"),/private, no-store/);
});

test("English character names use only archived public game data and do not require a player OAuth session",async()=>{
  const f=setup(()=>{throw Error("public catalog reads must not call Scopely");},()=>"openid offline");
  const now=10_000,run="11111111-2222-4333-8444-555555555555";
  const path="/game/v1/characters?page=1&perPage=100";
  const stamp=new Date(now).toISOString();
  const data=[{id:"AbsorbingMan",name:"Absorbing Man"}];
  const raw=JSON.stringify({data,meta:{page:1,perPage:100,perTotal:1}});
  const sha=createHash("sha256").update(raw).digest("hex");
  const objectKey=GAME_ARCHIVE_ROOT+`diff/runs/${run}/objects/${sha}.json`;
  const receiptKey=GAME_ARCHIVE_ROOT+`diff/runs/${run}/checks/00000001.json`;
  const receipt={version:2,path,status:"changed",checkedAt:stamp,storedAt:stamp,
    sha256:sha,observedSha256:sha,objectKey,sourceRun:run};
  const records=new Map([[objectKey,raw],[receiptKey,JSON.stringify(receipt)],
    [GAME_ARCHIVE_ROOT+"diff/latest/"+await plannerGamePathHash(path)+".json",
      JSON.stringify({...receipt,receiptKey,runId:run})]]);
  f.env.CAPTAIN_BUCKET.get=async key=>{
    f.r2Reads.push(key);const value=records.get(key);
    return value===undefined?null:{size:new TextEncoder().encode(value).length,text:async()=>value};
  };
  const response=await handleEventPlannerApi(
    f.request("/admin/api/event-planner?resource=character-names",ORIGIN,null,true),f.env,accessFetcher,now);
  const body=await response.json();
  assert.equal(response.status,200);assert.equal(body.status,"ok");
  assert.deepEqual(body.characters,[{id:"AbsorbingMan",nameEn:"Absorbing Man"}]);
  assert.equal(f.r2Reads.length,3);assert.equal(f.calls.length,0);assert.equal(f.internalCalls,0);
});

test("status exposes an opaque per-session namespace without credentials",async()=>{
  const f=setup();
  const first=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=status"),f.env);
  const firstBody=await first.json();
  assert.equal(first.status,200);assert.match(firstBody.storageNamespace,/^[a-f0-9]{64}$/);
  assert.doesNotMatch(JSON.stringify(firstBody),new RegExp(ID));
  assert.doesNotMatch(JSON.stringify(firstBody),/private-test-token|Bearer|accessToken/i);
  const second=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=status",ORIGIN,OTHER_COOKIE),f.env);
  assert.notEqual((await second.json()).storageNamespace,firstBody.storageNamespace);
  assert.equal(f.calls.length,0);
});

test("personal roster scope is required and alliance scopes are not",async()=>{
  const f=setup(()=>{throw Error("provider must not be reached");},()=>"openid offline m3p.f.pr.act");
  const response=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=roster"),f.env);
  assert.equal(response.status,403);assert.equal((await response.json()).requiredScope,"m3p.f.pr.ros");
  assert.equal(f.calls.length,0);
});

test("a personal-only member session reads its complete roster without alliance access or R2",async()=>{
  const roster=[char("CaptainAmerica",{gearSlots:[true,false,true,false,true,false]}),{id:"IronMan",activeYellow:6,gearTier:5}];
  const f=setup((url,options)=>{
    const parsed=new URL(url);assert.equal(parsed.pathname,"/player/v1/roster");
    assert.equal(options.headers.Authorization,"Bearer private-test-token");
    assert.equal(parsed.searchParams.get("statsFormat"),"csv");
    assert.equal(parsed.searchParams.get("lang"),"fr");assert.equal(parsed.searchParams.get("charInfo"),"full");
    assert.equal(parsed.searchParams.has("page"),false);assert.equal(parsed.searchParams.has("perPage"),false);
    return payload(roster,{perPage:2,perTotal:2,asOf:"roster-v7"});
  });
  const response=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=roster&lang=fr"),f.env,accessFetcher,10_000);
  const body=await response.json();
  assert.equal(response.status,200);assert.equal(body.retrievedAt,new Date(10_000).toISOString());
  assert.equal(body.upstream.endpoint,"/player/v1/roster");assert.equal(body.upstream.calls,1);
  assert.equal(body.data.length,2);assert.equal(body.data[0].gearTier,19);assert.equal(body.data[0].iso8.raider,15);
  assert.deepEqual(body.data[0].gearSlots,[true,false,true,false,true,false]);
  assert.equal(Object.hasOwn(body.data[1],"power"),false,"an optional combat-power field cannot drop an owned character");
  assert.equal(f.calls.length,1);assert.deepEqual(f.r2Reads,[]);
  assert.equal(f.calls.some(({url})=>url.pathname.includes("/alliance/")||url.pathname.includes("/roster/member/")),false);
  assert.doesNotMatch(JSON.stringify(body),/private-test-token|Bearer|sessionKey|memberTag|HMAC/);
  assert.equal([...f.storageByKey.values()].flatMap(values=>[...values.keys()]).some(key=>key.includes("roster")),false,
    "the personal roster stays only in the DO instance memory");
});

test("personal roster fallback paginates all characters and discards the incomplete unpaged response",async()=>{
  const all=Array.from({length:201},(_,index)=>char("char-"+String(index).padStart(3,"0")));
  const f=setup((url)=>{
    const parsed=new URL(url),page=parsed.searchParams.get("page");
    if(!page)return payload(all.slice(0,2),{perPage:200,perTotal:201});
    assert.equal(parsed.searchParams.get("perPage"),"200");
    if(page==="1")return payload(all.slice(0,200),{page:1,perPage:200,perTotal:201,asOf:"roster-v8"});
    assert.equal(page,"2");return payload(all.slice(200),{page:2,perPage:200,perTotal:201,asOf:"roster-v8"});
  });
  const response=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=roster"),f.env,accessFetcher,20_000);
  const body=await response.json();
  assert.equal(response.status,200);assert.equal(body.data.length,201);assert.equal(body.data.at(-1).id,"char-200");
  assert.equal(body.upstream.pages,2);assert.equal(body.upstream.calls,3);assert.equal(f.calls.length,3);
  assert.deepEqual(f.r2Reads,[]);
});

test("normalized direct roster reaches the Maddoxx analysis with owned-character requirements evaluable",async()=>{
  const f=setup(()=>payload([char("CaptainAmerica")],{perPage:1,perTotal:1}));
  const response=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=roster"),f.env,accessFetcher,30_000);
  const roster=(await response.json()).data;
  const event={id:"e",endTime:2_000_000_000,milestone:{scoring:{methods:[],cappedScorings:[{
    cap:5,soFar:0,methods:[{description:"Play Blitz with Captain America at 7 Yellow Stars",points:5}]}]},
    brackets:[{objective:{progress:{points:0},tiers:{}}}]}};
  const analysis=analyzeMilestoneEvent({eventEn:event,eventFr:event,roster,rosterKnown:true,
    characters:[{id:"CaptainAmerica",nameEn:"Captain America",traits:[]}],now:1_900_000_000});
  assert.equal(analysis.supported,true);assert.equal(analysis.actions[0].status,"doable");
  assert.equal(analysis.actions[0].doablePoints,5);assert.equal(analysis.actions[0].reason,null);
});

test("same-player roster is cached; diagnostics read only public XP pointers; explicit refresh refetches",async()=>{
  let call=0;
  const f=setup(()=>{call++;return payload([char("CaptainAmerica")],{perPage:1,perTotal:1,asOf:"v"+call});});
  const path="/admin/api/event-planner?resource=roster&lang=fr";
  const first=await handleEventPlannerApi(f.request(path),f.env,accessFetcher,10_000);
  const second=await handleEventPlannerApi(f.request(path),f.env,accessFetcher,10_001);
  assert.equal((await first.json()).cache.hit,false);assert.equal((await second.json()).cache.hit,true);
  assert.equal(f.calls.length,1);
  const diagnostics=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=diagnostics"),f.env,accessFetcher,10_002);
  const report=await diagnostics.json();assert.equal(report.roster.status,"available");
  assert.equal(report.roster.characterCount,1);assert.equal(f.calls.length,1);
  const refreshed=await handleEventPlannerApi(f.request(path+"&refresh=1"),f.env,accessFetcher,310_001);
  const refreshedBody=await refreshed.json();assert.equal(refreshed.status,200);
  assert.equal(refreshedBody.cache.hit,false);assert.equal(refreshedBody.upstream.asOf,"v2");assert.equal(f.calls.length,2);
  assert.equal(f.r2Reads.length,2);assert.ok(f.r2Reads.every(key=>key.startsWith(GAME_ARCHIVE_ROOT+"diff/latest/")));
});

test("simultaneous roster requests share one upstream read",async()=>{
  let resolve;const gate=new Promise(done=>{resolve=done;});
  const f=setup(async()=>{await gate;return payload([char("CaptainAmerica")],{perPage:1,perTotal:1});});
  const path="/admin/api/event-planner?resource=roster";
  const first=handleEventPlannerApi(f.request(path),f.env,accessFetcher,1000);
  const second=handleEventPlannerApi(f.request(path),f.env,accessFetcher,1000);
  await new Promise(done=>setTimeout(done,0));resolve();
  const [a,b]=await Promise.all([first,second]);
  assert.equal(a.status,200);assert.equal(b.status,200);assert.equal(f.calls.length,1);
});

test("different OAuth sessions can never receive each other's personal roster",async()=>{
  const firstKey=await captainSessionKey(ID),secondKey=await captainSessionKey(OTHER_ID);
  const f=setup((url,options)=>payload([char(options.headers.Authorization==="Bearer token-a"?"PlayerACharacter":"PlayerBCharacter")],{perPage:1,perTotal:1}),
    ()=>PERSONAL_SCOPES,key=>key===firstKey?"token-a":"token-b");
  const path="/admin/api/event-planner?resource=roster";
  const [a,b]=await Promise.all([
    handleEventPlannerApi(f.request(path,ORIGIN,COOKIE),f.env,accessFetcher,1000),
    handleEventPlannerApi(f.request(path,ORIGIN,OTHER_COOKIE),f.env,accessFetcher,1000)
  ]);
  const [bodyA,bodyB]=await Promise.all([a.json(),b.json()]);
  assert.equal(bodyA.data[0].id,"PlayerACharacter");assert.equal(bodyB.data[0].id,"PlayerBCharacter");
  assert.notEqual(f.calls[0].identity,f.calls[1].identity);assert.equal(f.calls.length,2);
});

test("the personal roster route has no alliance-rank or collector-selection dependency",async()=>{
  const scenarios=["captain-selected","captain-not-selected","officer","ordinary-member",
    "LoSP-member","authorized-invited-member","first-time-personal-session","existing-durable-session"];
  const f=setup(()=>payload([char("OwnCharacter")],{perPage:1,perTotal:1}));
  for(let index=0;index<scenarios.length;index++){
    const id=String(index).repeat(43),cookie="__Host-losp_captain_session="+id;
    const response=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=roster",ORIGIN,cookie),
      f.env,accessFetcher,10_000+index);
    assert.equal(response.status,200,scenarios[index]);
    assert.equal((await response.json()).data[0].id,"OwnCharacter",scenarios[index]);
  }
  assert.equal(f.calls.length,scenarios.length);
  assert.equal(f.calls.some(({url})=>url.pathname.includes("/alliance/")),false);
  assert.deepEqual(f.r2Reads,[]);
});

test("inventory remains optional; missing inventory scope does not block the personal roster",async()=>{
  const scope="openid offline m3p.f.pr.act m3p.f.pr.ros";
  const f=setup(()=>payload([char("CaptainAmerica")],{perPage:1,perTotal:1}),()=>scope);
  const roster=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=roster"),f.env,accessFetcher,1000);
  assert.equal(roster.status,200);
  const inventory=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=inventory&itemType=ISOITEM"),f.env,accessFetcher,1001);
  assert.equal(inventory.status,403);assert.equal((await inventory.json()).requiredScope,"m3p.f.pr.inv");
  const diagnostics=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=diagnostics"),f.env,accessFetcher,1002);
  const report=await diagnostics.json();
  assert.equal(diagnostics.status,200);assert.equal(report.roster.status,"available");
  assert.deepEqual(report.inventories.map(row=>row.status),["scope-insufficient","scope-insufficient","session-only-not-in-cache"]);
  assert.ok(report.inventories.every(row=>!Object.hasOwn(row,"rows")));
  assert.equal(f.calls.length,1);
});

test("roster and event language/query parameters are validated before provider access",async()=>{
  const f=setup(()=>{throw Error("invalid requests must not reach Scopely");});
  for(const path of [
    "/admin/api/event-planner?resource=roster&lang=none",
    "/admin/api/event-planner?resource=events&lang=de",
    "/admin/api/event-planner?resource=detail&eventId=event-1&lang=de",
    "/admin/api/event-planner?resource=inventory&itemType=CONSUMABLE&lang=en",
    "/admin/api/event-planner?resource=roster&refresh=yes",
    "/admin/api/event-planner?resource=roster&extra=x"
  ])assert.equal((await handleEventPlannerApi(f.request(path),f.env)).status,400);
  assert.equal(f.calls.length,0);
});

test("diagnostics expose no ID-token claims and do not refetch the roster",async()=>{
  const f=setup();
  const token=`${Buffer.from(JSON.stringify({alg:"RS256",kid:"private-key"})).toString("base64url")}.${Buffer.from(JSON.stringify({iss:"private-issuer",sub:"private-subject",aud:"private-client"})).toString("base64url")}.synthetic-signature`;
  const signed=await attachOAuthObservationCookie(new Response(null),observeIdToken(token),f.env,ID);
  const cookie=signed.headers.getSetCookie().find(value=>value.startsWith("__Host-losp_oidc_observation="))
    .split(";",1)[0];
  const response=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=diagnostics",ORIGIN,
    COOKIE+"; __Host-losp_oidc_observation_session="+ID+"; "+cookie),f.env,accessFetcher,1000);
  const body=await response.json(),serialized=JSON.stringify(body);
  assert.equal(body.oauthObservation.idTokenReceived,"yes");
  assert.equal(body.oauthObservation.identityAvailable,"claims-present-unverified");
  assert.equal(body.oauthObservation.cryptographicallyVerified,false);
  assert.equal(body.roster.status,"cache-miss");assert.equal(body.roster.characterCount,0);
  assert.match(response.headers.getSetCookie().join(" "),/__Host-losp_oidc_observation=; Max-Age=0/);
  assert.doesNotMatch(serialized,/private-key|private-issuer|private-subject|private-client|synthetic-signature|accessToken/);
  assert.equal(f.calls.length,0);assert.equal(f.r2Reads.length,2);
  assert.ok(f.r2Reads.every(key=>key.startsWith(GAME_ARCHIVE_ROOT+"diff/latest/")));
});

test("event list follows provider pagination and caches the result",async()=>{
  const f=setup(url=>{
    const parsed=new URL(url);assert.equal(parsed.pathname,"/player/v1/events");
    assert.equal(parsed.searchParams.get("lang"),"fr");assert.equal(parsed.searchParams.get("eventInfo"),"full");
    assert.equal(parsed.searchParams.has("objRewards"),false);
    if(f.calls.length===1){assert.equal(parsed.searchParams.get("page"),"1");assert.equal(parsed.searchParams.get("perPage"),"10000");
      return payload([{...event,id:"000000000000000000000001"},{...event,id:"000000000000000000000002"}],{perPage:2,perTotal:3});}
    assert.equal(parsed.searchParams.get("page"),"2");assert.equal(parsed.searchParams.get("perPage"),"2");
    return payload([{...event,id:"000000000000000000000003"}],{page:2,perPage:2,perTotal:3});
  });
  const first=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=events&lang=fr"),f.env,accessFetcher,10_000);
  assert.equal((await first.json()).data.length,3);
  const second=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=events&lang=fr"),f.env,accessFetcher,10_001);
  assert.equal((await second.json()).cache.hit,true);assert.equal(f.calls.length,2);
});

test("paginated provider responses fail closed when a short page contradicts the reported total",async()=>{
  const f=setup(()=>payload([{...event,id:"000000000000000000000001"}],{page:1,perPage:2,perTotal:3}));
  const originalWarn=console.warn;console.warn=()=>{};
  try{
    const response=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=events&lang=fr"),f.env,accessFetcher,10_000);
    const body=await response.json();
    assert.equal(response.status,502);assert.equal(body.error,"incomplete-pagination");
    assert.equal(body.diagnostic.error,"incomplete-pagination");assert.equal(body.diagnostic.page,1);
  }finally{console.warn=originalWarn;}
});

test("English and French event lists use isolated language caches",async()=>{
  const f=setup(url=>{
    const parsed=new URL(url);assert.equal(parsed.pathname,"/player/v1/events");
    return payload([{...event,id:parsed.searchParams.get("lang")==="en"?"a".repeat(24):"b".repeat(24)}],{perTotal:1});
  });
  for(const lang of ["en","fr"]){
    const path=`/admin/api/event-planner?resource=events&lang=${lang}`;
    const first=await handleEventPlannerApi(f.request(path),f.env,accessFetcher,10_000);
    assert.equal(first.status,200);assert.equal((await first.json()).data[0].id,lang==="en"?"a".repeat(24):"b".repeat(24));
    const cached=await handleEventPlannerApi(f.request(path),f.env,accessFetcher,10_001);
    assert.equal((await cached.json()).cache.hit,true);
  }
  assert.deepEqual(f.calls.map(call=>call.url.searchParams.get("lang")),["en","fr"]);
});

test("event errors return safe provider diagnostics",async()=>{
  const f=setup(()=>Response.json({error:{code:"event-list-unavailable",message:"private account detail"}},{status:502}));
  const originalWarn=console.warn;console.warn=()=>{};
  try{
    const response=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=events&lang=fr"),f.env);
    const body=await response.json(),serialized=JSON.stringify(body);
    assert.equal(response.status,502);assert.equal(body.diagnostic.endpoint,"/player/v1/events");
    assert.equal(body.diagnostic.providerCode,"event-list-unavailable");
    assert.doesNotMatch(serialized,/private account detail|private-test-token|Authorization|Bearer/);
  }finally{console.warn=originalWarn;}
});

test("nested selected event details request full rewards",async()=>{
  const f=setup(url=>{
    const parsed=new URL(url);
    assert.equal(parsed.pathname,"/player/v1/events/event-1");
    assert.equal(parsed.searchParams.get("lang"),"fr");
    assert.equal(parsed.searchParams.get("objRewards"),"full");
    return Response.json({data:{data:event},meta:{asOf:"detail"}});
  });
  const response=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=detail&eventId=event-1&lang=fr"),f.env);
  assert.deepEqual((await response.json()).data,event);assert.equal(f.calls.length,1);
});

test("English and French detailed event responses use isolated cache entries",async()=>{
  const f=setup(url=>Response.json({data:{...event,name:new URL(url).searchParams.get("lang")==="en"?"Official English":"Nom français"},meta:{asOf:"detail-v1"}}));
  for(const [lang,name] of [["en","Official English"],["fr","Nom français"]]){
    const path=`/admin/api/event-planner?resource=detail&eventId=event-1&lang=${lang}`;
    const first=await handleEventPlannerApi(f.request(path),f.env,accessFetcher,10_000);
    assert.equal(first.status,200);assert.equal((await first.json()).data.name,name);
    const cached=await handleEventPlannerApi(f.request(path),f.env,accessFetcher,10_001);
    assert.equal((await cached.json()).cache.hit,true);
  }
  assert.equal(f.calls.length,2);
});

test("owner diagnostics expose inventory coverage without personal item IDs or quantities",async()=>{
  const f=setup(url=>{
    const parsed=new URL(url);
    if(parsed.pathname==="/player/v1/inventory"){
      const type=parsed.searchParams.get("itemType");
      const rows=type==="CONSUMABLE"?[
        {item:"PRIVATE_COMPONENT_123",quantity:987654},{item:"SC",quantity:250000},
        {item:"HC",quantity:5},{item:"CONSUMABLE_XPLVL40",quantity:4},{item:"CONSUMABLE_XPLVL80",quantity:41}
      ]:[{item:"ISO8-TIER-0-CURRENCY",quantity:2300},{item:"ISOITEM_GREEN_SUPPORT_HEALTH_1",quantity:2}];
      return payload(rows,{perPage:100,perTotal:rows.length});
    }
    if(parsed.pathname==="/player/v1/roster")return payload([char("PrivateCharacter")],{perPage:1,perTotal:1});
    throw Error("unexpected upstream request");
  });
  await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=roster"),f.env,accessFetcher,10_000);
  await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=inventory&itemType=CONSUMABLE"),f.env,accessFetcher,10_001);
  await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=inventory&itemType=ISOITEM"),f.env,accessFetcher,10_002);
  const response=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=diagnostics"),f.env,accessFetcher,10_003);
  const body=await response.json(),serialized=JSON.stringify(body);
  assert.equal(response.status,200);assert.equal(body.inventories[0].rowCount,5);
  assert.equal(body.inventories[0].totalVerified,true);assert.equal(body.inventories[2].status,"session-only-not-in-cache");
  assert.deepEqual(body.inventories[0].coverage,{goldPresent:true,coresPresent:true,
    trainingModules:{N1:false,N2:true,N3:false,N4:true},otherRows:1});
  assert.deepEqual(body.inventories[1].coverage,{ionCurrencyRows:1,crystalRows:1,unclassifiedRows:0});
  assert.doesNotMatch(serialized,/PRIVATE_COMPONENT_123|987654|250000|2300|PrivateCharacter/);
  assert.equal(f.calls.length,3);
});

test("inventory is allowlisted and explicit refresh can reuse Scopely 344",async()=>{
  let call=0;
  const f=setup(url=>{
    const parsed=new URL(url);assert.equal(parsed.pathname,"/player/v1/inventory");
    assert.equal(parsed.searchParams.get("itemType"),"CONSUMABLE");
    if(call++===0)return payload([{item:"SC",quantity:0}],{perTotal:1,asOf:"inventory-v1"});
    assert.equal(parsed.searchParams.get("since"),"inventory-v1");return new Response(null,{status:344});
  });
  const path="/admin/api/event-planner?resource=inventory&itemType=CONSUMABLE&lang=fr";
  const first=await handleEventPlannerApi(f.request(path),f.env,accessFetcher,10_000);
  const firstBody=await first.json();assert.equal(firstBody.data[0].quantity,0);
  assert.deepEqual({pages:firstBody.upstream.pages,total:firstBody.upstream.total,totalVerified:firstBody.upstream.totalVerified},
    {pages:1,total:1,totalVerified:true});
  const second=await handleEventPlannerApi(f.request(path+"&refresh=1"),f.env,accessFetcher,310_001);
  const body=await second.json();assert.equal(second.status,200);assert.equal(body.data[0].item,"SC");
  assert.equal(body.upstream.unchanged,true);assert.equal(body.upstream.pages,1);assert.equal(call,2);
  const bad=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=inventory&itemType=PLAYER"),f.env);
  assert.equal(bad.status,400);assert.equal(call,2);
});

test("SHARD inventory is fetched directly and is never read from or written to Durable Object storage",async()=>{
  const f=setup(url=>{
    const parsed=new URL(url);assert.equal(parsed.pathname,"/player/v1/inventory");
    assert.equal(parsed.searchParams.get("itemType"),"SHARD");
    assert.equal(parsed.searchParams.has("since"),false);
    return payload([{item:{id:"SHARD_HERO"},quantity:17}],{perTotal:1,asOf:"private-shards"});
  });
  const path="/admin/api/event-planner?resource=inventory&itemType=SHARD&lang=fr";
  const first=await handleEventPlannerApi(f.request(path),f.env,accessFetcher,10_000);
  const body=await first.json();
  assert.equal(first.status,200);assert.equal(body.data[0].quantity,17);
  assert.deepEqual(body.cache,{hit:false,persisted:false});
  assert.deepEqual(f.storageCalls,[]);
  assert.equal([...f.storageByKey.values()].every(storage=>storage.size===0),true);
  const second=await handleEventPlannerApi(f.request(path),f.env,accessFetcher,10_001);
  assert.equal(second.status,200);assert.equal(f.calls.length,2,"the personal shard balance is freshly read for each request");
  assert.deepEqual(f.storageCalls,[]);
  assert.equal([...f.storageByKey.values()].every(storage=>storage.size===0),true);
});

test("planner cookie session is accepted independently from the captain-cookie namespace",async()=>{
  const plannerId="p".repeat(43),plannerCookie="__Host-losp_planner_session="+plannerId;
  const plannerKey=await plannerSessionKey(plannerId);
  const f=setup(()=>payload([char("PlannerCharacter")],{perPage:1,perTotal:1}),
    key=>key===plannerKey?PERSONAL_SCOPES:"openid offline m3p.f.ar.ros");
  const response=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=roster",ORIGIN,plannerCookie),f.env,accessFetcher,1000);
  assert.equal(response.status,200);assert.equal((await response.json()).data[0].id,"PlannerCharacter");
});

test("production-shaped full event pages without asOf reach the shared eligibility engine in both languages",async()=>{
  const rows=Array.from({length:109},(_,i)=>({id:(i+1).toString(16).padStart(24,"0"),
    type:"milestone",startTime:1700000000,endTime:1900000000,name:"Fixture "+i,
    milestone:{scoring:{methods:[]}}}));
  const f=setup(url=>{
    const query=new URL(url).searchParams;
    assert.equal(query.get("page"),"1");assert.equal(query.get("perPage"),"10000");
    assert.equal(query.get("eventInfo"),"full");
    assert.equal(query.has("objRewards"),false);
    return Response.json({data:rows,meta:{version:1,hashes:{events:"synthetic"},page:1,perPage:10000,perTotal:109}});
  });
  const now=Date.now();
  for(const lang of ["fr","en"]){
    const res=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=events&lang="+lang),f.env,accessFetcher,now);
    assert.equal(res.status,200);
    const body=await res.json(),eligibility=personalEventEligibility(body,now);
    assert.equal(eligibility.status,"complete");assert.equal(eligibility.ids.size,109);
    assert.equal(body.upstream.asOf,null);
  }
  assert.equal(f.calls.length,2);
});

test("valid previous full caches migrate without a provider call and remain session-bound",async()=>{
  let failing=false;
  const f=setup(()=>{if(failing)throw Error("unexpected provider call");
    return payload([{id:"a".repeat(24)}]);});
  const now=Date.now(),path="/admin/api/event-planner?resource=events&lang=fr";
  const first=await handleEventPlannerApi(f.request(path),f.env,accessFetcher,now);
  assert.equal(first.status,200);
  const storage=[...f.storageByKey.values()][0],slot="planner:events:fr:full-v2";
  storage.set("planner:events:fr:full-v1",storage.get(slot));storage.delete(slot);
  failing=true;
  const migrated=await handleEventPlannerApi(f.request(path),f.env,accessFetcher,now+1);
  assert.equal((await migrated.json()).cache.hit,true);assert.equal(f.calls.length,1);
  const other=await handleEventPlannerApi(f.request(path,ORIGIN,OTHER_COOKIE),f.env,accessFetcher,now+1);
  assert.equal(other.status,502,"another account cannot read the previous selection");
});

test("manual refresh uses a dated complete fallback only for transient failures within the personal validity window",async()=>{
  let status=200;
  const f=setup(()=>status===200?payload([]):Response.json({error:"unavailable"},{status}));
  const now=Date.now(),path="/admin/api/event-planner?resource=events&lang=fr";
  let res=await handleEventPlannerApi(f.request(path),f.env,accessFetcher,now);
  let body=await res.json();assert.equal(personalEventEligibility(body,now).ids.size,0);
  status=503;
  const warn=console.warn;console.warn=()=>{};
  try{
    res=await handleEventPlannerApi(f.request(path+"&refresh=1"),f.env,accessFetcher,now+310000);
    body=await res.json();assert.equal(res.status,200);assert.equal(body.cache.stale,true);
    assert.equal(Date.parse(body.retrievedAt),now);
    res=await handleEventPlannerApi(f.request(path+"&refresh=1"),f.env,accessFetcher,now+310001);
    assert.equal(res.status,429);
    status=401;
    res=await handleEventPlannerApi(f.request(path+"&refresh=1"),f.env,accessFetcher,now+330000);
    assert.equal(res.status,502,"revoked access must not use a cached selection");
    res=await handleEventPlannerApi(f.request(path),f.env,accessFetcher,now+330001);
    assert.equal(res.status,502,"revoked access invalidates previous cached selections");
    status=503;
    res=await handleEventPlannerApi(f.request(path),f.env,accessFetcher,now+901000);
    assert.equal(res.status,502,"expired selection cannot be presented as complete");
  }finally{console.warn=warn;}
});

test("malformed previous caches and incomplete provider pages never become personal eligibility",async()=>{
  const f=setup(()=>payload([{id:"a".repeat(24)}],{perPage:2,perTotal:3}));
  const now=Date.now(),path="/admin/api/event-planner?resource=events&lang=fr";
  const ok=setup(()=>payload([{id:"a".repeat(24)}]));
  await handleEventPlannerApi(ok.request(path),ok.env,accessFetcher,now);
  const entry=[...ok.storageByKey.values()][0].get("planner:events:fr:full-v2");
  await handleEventPlannerApi(f.request(path),f.env,accessFetcher,now);
  const storage=[...f.storageByKey.values()][0];
  storage.set("planner:events:fr:full-v1",{...entry,response:{...entry.response,upstream:{...entry.response.upstream,totalVerified:false}}});
  const warn=console.warn;console.warn=()=>{};
  try{const res=await handleEventPlannerApi(f.request(path),f.env,accessFetcher,now+1);
    assert.equal(res.status,502);assert.equal((await res.json()).error,"incomplete-pagination");}
  finally{console.warn=warn;}
});

test("Scopely omits pagination fields without an explicit first page",async()=>{
  const rows=Array.from({length:109},(_,i)=>({id:(i+1).toString(16).padStart(24,"0")}));
  const provider=url=>{
    const params=new URL(url).searchParams;
    return Response.json({data:rows,meta:{version:1,hashes:{events:"synthetic"},perTotal:109,
      ...(params.has("page")?{page:1,perPage:10000}:{})}});
  };
  const f=setup(provider);
  const response=await handleEventPlannerApi(f.request("/admin/api/event-planner?resource=events&lang=fr"),f.env,accessFetcher);
  assert.equal(response.status,200);
  assert.equal((await response.json()).data.length,109);
  assert.equal(f.calls[0].url.searchParams.get("page"),"1");
});

test("a forced detail refresh follows an older in-flight request and coalesces other refreshes",async()=>{
  const {handleEventPlannerCache}=await import("../src/event-planner-cache.js");
  const values=new Map(),instance={ctx:{storage:{get:async k=>values.get(k),put:async(k,v)=>values.set(k,v)}}};
  let release,started;
  const gate=new Promise(resolve=>{release=resolve;}),ready=new Promise(resolve=>{started=resolve;});
  let calls=0;
  const provider=async()=>{
    const version=++calls;
    if(version===1){started();await gate;}
    return Response.json({data:{id:"event",milestone:{version}},meta:{asOf:String(version)}});
  };
  const request=refresh=>new Request("https://internal/planner",{method:"POST",
    body:JSON.stringify({resource:"detail",eventId:"event",lang:"en",token:"test",refresh})});
  const first=handleEventPlannerCache.call(instance,request(false),provider);
  await ready;
  const second=handleEventPlannerCache.call(instance,request(true),provider);
  const third=handleEventPlannerCache.call(instance,request(true),provider);
  release();
  const results=await Promise.all([first,second,third].map(async p=>(await p).json()));
  assert.deepEqual(results.map(r=>r.data.milestone.version),[1,2,2]);
  assert.equal(calls,2);
  assert.equal(values.get("planner:detail:event:en").response.data.milestone.version,2);
});

test("incremental inventory keeps untouched resources and replaces changed quantities",async()=>{
  const {handleEventPlannerCache}=await import("../src/event-planner-cache.js");
  const values=new Map(),instance={ctx:{storage:{get:async k=>values.get(k),put:async(k,v)=>values.set(k,v)}}};
  let calls=0;
  const provider=async url=>{
    const params=new URL(url).searchParams;
    if(++calls===1)return Response.json({data:[{item:"A",quantity:10},{item:"B",quantity:20}],
      meta:{perTotal:2,asOf:"v1"}});
    assert.equal(params.get("since"),"v1");
    return Response.json({data:[{item:"A",quantity:3}],meta:{perTotal:1,asOf:"v2"}});
  };
  const request=refresh=>new Request("https://internal/planner",{method:"POST",
    body:JSON.stringify({resource:"inventory",itemType:"CONSUMABLE",lang:"fr",token:"test",refresh})});
  await handleEventPlannerCache.call(instance,request(false),provider);
  const result=await (await handleEventPlannerCache.call(instance,request(true),provider)).json();
  assert.deepEqual(result.data,[{item:"A",quantity:3},{item:"B",quantity:20}]);
});
