import {test} from "node:test";
import assert from "node:assert/strict";
import {putCaptainRecord,CAPTAIN_PREFIX} from "../src/captain-vault.js";
import {startPlayerCampaign,runPlayerCampaignTick,
  getPlayerCampaignStatus,handlePlayerCampaignAdmin} from "../src/player-campaign.js";
import {handleAdmin} from "../src/admin-routes.js";
import {ROSTER_APPROVAL_KEY} from "../src/roster-sync-preflight.js";
import {CONNECTED_ALLIANCE_PREFIX} from "../src/connected-alliance-index.js";

const ORIGIN="https://losp-roster-service.deliriousfan7.workers.dev";
const URL=ORIGIN+"/admin/api/player-campaign";
const prefix="roster-batches/v1/";
const scope="offline m3p.f.pr.pro m3p.f.pr.ros m3p.f.pr.inv m3p.f.pr.act m3p.f.ar.pro m3p.f.ar.ros";
async function fixture({scopes=scope,memberShare=true,providerStatus=200,outside=false}={}){
  const db=new Map(),calls=[],leases=new Set();
  const id="d".repeat(64),now=Date.now();
  const bucket={
    get:async key=>db.has(key)?{text:async()=>db.get(key)}:null,
    head:async key=>db.has(key)?{key}:null,
    put:async(key,value)=>{
      assert.ok(key.startsWith(prefix)||key.startsWith(CAPTAIN_PREFIX));
      db.set(key,String(value));
    },
    delete:async key=>{db.delete(key);},
    list:async ({prefix:search})=>({
      objects:[...db.keys()].filter(key=>key.startsWith(search)).map(key=>({key})),
      truncated:false
    })
  };
  const env={CAPTAIN_SESSIONS_ENABLED:"true",CAPTAIN_BUCKET:bucket,
    CAPTAIN_ENCRYPTION_KEY_HEX:"ab".repeat(32),
    CAPTAIN_REFRESH_COORDINATOR:{
      idFromName:s=>s,
      get:()=>({fetch:async r=>{
        assert.equal((await r.json()).action,"access");
        return Response.json({status:"active",accessToken:"TOKEN"});
      }})
    },
    ROSTER_BATCH_LOCK:{
      idFromName:s=>s,
      get:key=>({fetch:async r=>{
        const body=await r.json();
        if(body.action==="acquire"){
          if(leases.has(key))return Response.json({status:"busy"},{status:409});
          leases.add(key);return Response.json({status:"acquired"});
        }
        leases.delete(key);return Response.json({status:"released"});
      }})
    }
  };
  await putCaptainRecord(bucket,env.CAPTAIN_ENCRYPTION_KEY_HEX,CAPTAIN_PREFIX+id,{
    version:2,createdAt:now,expiresAt:now+100*86400000,
    accessExpiresAt:now+3600000,accessToken:"TOKEN",refreshToken:"REFRESH",
    scope:scopes
  });
  const fp=outside?"b".repeat(64):"a".repeat(64);
  db.set(CONNECTED_ALLIANCE_PREFIX+id,JSON.stringify({
    version:1,fingerprint:fp,name:outside?"Externe":"Zeus",
    observedAt:new Date(now).toISOString()
  }));
  db.set(ROSTER_APPROVAL_KEY,JSON.stringify({
    version:1,alliances:[{fingerprint:"a".repeat(64),name:"Zeus"}]
  }));
  const provider=async(url,options)=>{
    calls.push(url);
    assert.equal(options.method,"GET");
    assert.equal(options.headers.Authorization,"Bearer TOKEN");
    if(providerStatus!==200)
      return new Response(null,{status:providerStatus});
    if(url.endsWith("/alliance/members"))
      return Response.json({data:[
        {id:"self",isSelf:true,card:{rosterShare:false}},
        {id:"shared:1",isSelf:false,card:{rosterShare:memberShare}}
      ],meta:{asOf:"t1"}});
    if(url.includes("/squads/member/"))
      return Response.json({data:{war:[["A","B"]]},meta:{asOf:"t1"}});
    if(url.endsWith("/squads"))
      return Response.json({data:{war:[["C"]]},meta:{asOf:"t1"}});
    return Response.json({data:[{id:"item",nested:{unknown:true}}],
      meta:{page:1,perTotal:1,asOf:"t1"},otherUnknownField:true});
  };
  return {env,db,calls,provider,id,now};
}
async function loop(f,num=15){
  const statuses=[];
  for(let i=0;i<num;i++){
    const next=await runPlayerCampaignTick(f.env,f.provider,f.now+i*60000);
    statuses.push(next.status);
    const current=await (await getPlayerCampaignStatus(f.env)).json();
    if(["complete","partial"].includes(current.status))break;
  }
  return {statuses,state:await (await getPlayerCampaignStatus(f.env)).json()};
}
test("an outside OAuth account never enters LoSP /player extras or member squads",async()=>{
  const f=await fixture({outside:true});
  const res=await startPlayerCampaign(f.env,f.now);
  assert.equal(res.status,200);
  const outcome=await runPlayerCampaignTick(f.env,f.provider,f.now);
  assert.equal(outcome.status,"external-personal-roster-only");
  assert.equal(f.calls.length,0);
  assert.ok(![...f.db.keys()].some(x=>x.includes("/personal-inventory/self/latest.json")));
});

test("one click starts for all connected grants without calling Scopely",async()=>{
  const f=await fixture();
  const r=await startPlayerCampaign(f.env,f.now);
  assert.equal(r.status,200);
  const started=await r.json();
  assert.equal(started.status,"running");
  assert.equal(started.connectedAccounts,1);
  assert.equal(f.calls.length,0);
  assert.ok(f.db.has(prefix+"player-campaign/current.json"));
});
test("cron captures all personal families, checks sharing, and reaches complete",async()=>{
  const f=await fixture();
  await startPlayerCampaign(f.env,f.now);
  const {statuses,state}=await loop(f);
  assert.equal(state.status,"complete",JSON.stringify({statuses,state}));
  assert.equal(state.saved,5,"Four personal families plus one shared member");
  assert.equal(state.sharedSquads,1);
  assert.equal(state.accountsProcessed,1);
  assert.equal(f.calls.filter(x=>x.endsWith("/alliance/members")).length,3);
  assert.ok(f.calls.some(x=>x.includes("/squads/member/shared%3A1")));
  const keys=[...f.db.keys()];
  assert.ok(keys.some(x=>x.includes("/personal-inventory/self/latest.json")));
  assert.ok(keys.some(x=>x.includes("/shared-member-squads/")&&x.endsWith("/latest.json")));
  const source=[...f.db.values()].filter(v=>v.includes('"providerResponse"')).join("");
  assert.ok(source.includes("otherUnknownField"));
  assert.ok(!source.includes('"TOKEN"'));
  const publicStatus=JSON.stringify(state);
  assert.ok(!publicStatus.includes("shared:1"));
  assert.ok(!publicStatus.includes(f.id));
  assert.ok(!publicStatus.includes("TOKEN"));
  const prior=f.calls.length;
  assert.equal((await (await getPlayerCampaignStatus(f.env)).json()).status,"complete");
  assert.equal(f.calls.length,prior,"R2 status never calls Scopely");
});
test("no private inventory or progression without personal grant",async()=>{
  const s="offline m3p.f.pr.pro m3p.f.pr.ros m3p.f.ar.pro m3p.f.ar.ros";
  const f=await fixture({scopes:s});
  await startPlayerCampaign(f.env,f.now);
  const {state}=await loop(f);
  assert.equal(state.status,"complete");
  assert.equal(state.saved,2); // self squads + shared squad
  assert.equal(state.skipped,3); // inventory, wishlist, events
  assert.ok(f.calls.every(x=>!x.includes("/inventory")&&
    !x.includes("/itemWishlist")&&!x.includes("/events")));
});
test("no shared squads fetched after revocation and no private member inventory",async()=>{
  const f=await fixture({memberShare:false});
  await startPlayerCampaign(f.env,f.now);
  const {state}=await loop(f);
  assert.equal(state.status,"complete");
  assert.equal(state.saved,4);
  assert.equal(state.sharedSquads,0);
  assert.ok(f.calls.every(x=>!x.includes("/squads/member/")));
});
test("provider rate limit pauses campaign, without rapid retries",async()=>{
  const f=await fixture({providerStatus:429});
  await startPlayerCampaign(f.env,f.now);
  const a=await runPlayerCampaignTick(f.env,f.provider,f.now);
  assert.equal(a.status,"incomplete");
  const calls=f.calls.length;
  const b=await runPlayerCampaignTick(f.env,f.provider,f.now+60_000);
  assert.equal(b.status,"cooldown");
  assert.equal(f.calls.length,calls);
  const state=await (await getPlayerCampaignStatus(f.env)).json();
  assert.equal(state.status,"running");
  assert.equal(state.nextAttemptAt,new Date(f.now+3600000).toISOString());
});
test("player instrumentation records actual GETs, not pessimistic 10-request reservation",async()=>{
  const f=await fixture();
  await startPlayerCampaign(f.env,f.now);
  const r=await runPlayerCampaignTick(f.env,f.provider,f.now);
  assert.equal(r.status,"archived");
  const status=await (await getPlayerCampaignStatus(f.env)).json();
  const p=status.performance;
  assert.equal(p.status,"recorded");
  assert.equal(p.coverage,"full");
  assert.equal(p.provider.gets,f.calls.length);
  assert.ok(p.provider.gets>0&&p.provider.gets<status.requestsToday);
  assert.ok(p.provider.fetchMs>=0);
  assert.ok(p.archive.calls>=1);
  assert.ok(p.archive.workMs>=0);
  assert.ok(p.last15Minutes.gets>0);
  assert.ok(!JSON.stringify(p).includes("TOKEN"));
  const raw=JSON.parse(f.db.get(prefix+"player-campaign/current.json"));
  assert.equal(raw.performance.provider.gets,p.provider.gets,
    "metrics are stored in the existing checkpoint");
});

test("player instrumentation tracks 429 pause without rerunning during cooldown",async()=>{
  const f=await fixture({providerStatus:429});
  await startPlayerCampaign(f.env,f.now);
  await runPlayerCampaignTick(f.env,f.provider,f.now);
  const count=f.calls.length;
  const current=await (await getPlayerCampaignStatus(f.env)).json();
  assert.equal(current.performance.provider.http429,1);
  assert.equal(current.performance.rateLimit.events,1);
  assert.equal(current.performance.rateLimit.activeUntil,
    new Date(f.now+3600000).toISOString());
  await runPlayerCampaignTick(f.env,f.provider,f.now+60_000);
  assert.equal(f.calls.length,count);
  const again=await (await getPlayerCampaignStatus(f.env)).json();
  assert.equal(again.performance.provider.gets,1);
  await runPlayerCampaignTick(f.env,f.provider,f.now+3600000);
  const next=await (await getPlayerCampaignStatus(f.env)).json();
  assert.equal(next.performance.rateLimit.waitMs,3600000);
  assert.ok(next.performance.provider.gets>1);
});

test("admin one-button endpoint rejects cross-origin and unauthorized clients",async()=>{
  const f=await fixture();
  const bad=new Request(URL,{method:"POST",headers:{
    "Content-Type":"application/json"
  },body:'{"action":"start"}'});
  const res=await handlePlayerCampaignAdmin(bad,f.env,f.now);
  assert.equal(res.status,403);
  const adminEnv={...f.env,MSF_ADMIN_ENABLED:"true",
    CF_ACCESS_TEAM_DOMAIN:"sample.cloudflareaccess.com",
    CF_ACCESS_AUD:"a".repeat(64),MSF_ADMIN_EMAILS:"admin@example.test"};
  const blocked=await handleAdmin(new Request(URL),adminEnv);
  assert.equal(blocked.status,403);
  assert.equal(f.calls.length,0);
});


test("automatic Cron starts a first /player campaign without an admin click",async()=>{
  const f=await fixture();
  f.env.PLAYER_AUTO_ENABLED="true";
  const prior=await (await getPlayerCampaignStatus(f.env)).json();
  assert.equal(prior.status,"not-started");
  assert.equal(prior.autoEnabled,true);
  assert.equal(prior.intervalHours,24);
  assert.equal(f.calls.length,0,"Status checks are R2-only");
  const result=await runPlayerCampaignTick(f.env,f.provider,f.now);
  assert.equal(result.status,"archived");
  const active=await (await getPlayerCampaignStatus(f.env)).json();
  assert.equal(active.status,"running");
  assert.equal(active.mode,"automatic-daily");
  assert.ok(f.db.has(prefix+"player-campaign/current.json"));
  assert.ok(f.db.has(prefix+"player-campaign/auto-state.json"));
});
test("finished /player campaigns restart after 24h and remain idle in between",async()=>{
  const f=await fixture();
  f.env.PLAYER_AUTO_ENABLED="true";
  const one=await loop(f);
  assert.equal(one.state.status,"complete");
  assert.equal(one.state.mode,"automatic-daily");
  assert.equal(one.state.saved,5);
  const completed=Date.parse(one.state.completedAt);
  const count=f.calls.length;
  const idle=await runPlayerCampaignTick(f.env,f.provider,completed+23*3600000);
  assert.equal(idle.status,"up-to-date");
  assert.equal(f.calls.length,count);
  const fresh=await runPlayerCampaignTick(f.env,f.provider,completed+24*3600000);
  assert.equal(fresh.status,"archived");
  const active=await (await getPlayerCampaignStatus(f.env)).json();
  assert.equal(active.status,"running");
  assert.equal(active.mode,"automatic-daily");
  assert.ok(f.calls.length>count);
});
test("empty OAuth vault is throttled and never starts fake campaigns",async()=>{
  const f=await fixture();
  f.env.PLAYER_AUTO_ENABLED="true";
  f.db.delete(CAPTAIN_PREFIX+f.id);
  const first=await runPlayerCampaignTick(f.env,f.provider,f.now);
  assert.equal(first.status,"awaiting-oauth");
  const retry=await runPlayerCampaignTick(f.env,f.provider,f.now+60000);
  assert.equal(retry.status,"awaiting-oauth");
  assert.equal(f.calls.length,0);
  assert.ok(!f.db.has(prefix+"player-campaign/current.json"));
  const status=await (await getPlayerCampaignStatus(f.env)).json();
  assert.equal(status.status,"not-started");
  assert.equal(status.autoEnabled,true);
  assert.ok(status.nextRunAt);
});
test("disabled auto option leaves existing manual and Cron behavior unchanged",async()=>{
  const f=await fixture();
  assert.equal((await runPlayerCampaignTick(f.env,f.provider,f.now)).status,"idle");
  const manual=await (await startPlayerCampaign(f.env,f.now)).json();
  assert.equal(manual.status,"running");
  assert.equal(manual.mode,"admin-manual");
  assert.equal((await runPlayerCampaignTick(f.env,f.provider,f.now)).status,"archived");
});
test("daily global /player budget survives manually forced and automatic campaigns",async()=>{
  const f=await fixture();
  f.env.PLAYER_AUTO_ENABLED="true";
  const completed=await loop(f);
  assert.equal(completed.state.status,"complete");
  const prefixBudget=prefix+"player-campaign/budget/";
  const sumBudget=()=>[...f.db.entries()].filter(([k])=>
    k.startsWith(prefixBudget)).reduce((n,[,raw])=>n+JSON.parse(raw).used,0);
  const first=sumBudget();
  assert.ok(first>0&&first<=1000);
  const later=Date.parse(completed.state.completedAt)+12*60000;
  const manual=await (await startPlayerCampaign(f.env,later)).json();
  assert.equal(manual.mode,"admin-manual");
  await runPlayerCampaignTick(f.env,f.provider,later);
  const after=sumBudget();
  assert.equal(after,first+26,"Manual rerun does not reset UTC budget");
});
test("old 1000-call daily ceiling no longer blocks authorized player collection",async()=>{
  const f=await fixture();
  const date=new Date(f.now).toISOString().slice(0,10);
  const key=prefix+"player-campaign/budget/"+date+".json";
  f.db.set(key,JSON.stringify({version:1,date,used:1010}));
  const started=await (await startPlayerCampaign(f.env,f.now)).json();
  assert.equal(started.status,"running");
  const result=await runPlayerCampaignTick(f.env,f.provider,f.now);
  assert.equal(result.status,"archived");
  assert.equal(JSON.parse(f.db.get(key)).used,1036);
  assert.ok(f.calls.length>0);
});
test("player daily campaign reuses the existing minute Cron without adding a fifth trigger",async()=>{
  const {readFile}=await import("node:fs/promises");
  const wrangler=JSON.parse(await readFile(
    new globalThis.URL("../wrangler.jsonc",import.meta.url),"utf8"));
  assert.equal(wrangler.vars.PLAYER_AUTO_ENABLED,"true");
  assert.ok(wrangler.triggers.crons.includes("* * * * *"));
  assert.equal(wrangler.triggers.crons.length,4);
  const index=await readFile(new globalThis.URL("../src/index.js",import.meta.url),"utf8");
  assert.match(index,/action<3/);
  assert.match(index,/runPlayerCampaignTick/);
  const frontend=await readFile(new globalThis.URL("../public/admin-player-campaign.js",import.meta.url),"utf8");
  assert.match(frontend,/autoEnabled/);
  assert.match(frontend,/Prochaine vérification prévue/);
  assert.match(frontend,/void work\("GET"\)/);
  assert.doesNotMatch(frontend,/setInterval|\/admin\/api\/sessions|\/player\/v1/);
});

test("completed daily /player run avoids DO locks but a manual restart resumes",async()=>{
  const f=await fixture();
  f.env.PLAYER_AUTO_ENABLED="true";
  const one=await loop(f);
  assert.equal(one.state.status,"complete");
  const completed=Date.parse(one.state.completedAt);
  const original=f.env.ROSTER_BATCH_LOCK.get;
  let leases=0;
  f.env.ROSTER_BATCH_LOCK.get=id=>{leases++;return original(id);};
  const calls=f.calls.length;
  for(let i=1;i<=40;i++){
    const r=await runPlayerCampaignTick(f.env,f.provider,completed+i*60_000);
    assert.equal(r.status,"up-to-date");
  }
  assert.equal(leases,0,"24-hour idle time needs no DO lock");
  assert.equal(f.calls.length,calls);
  const forced=await (await startPlayerCampaign(f.env,completed+41*60_000)).json();
  assert.equal(forced.status,"running");
  const previous=leases;
  const tick=await runPlayerCampaignTick(f.env,f.provider,completed+42*60_000);
  assert.notEqual(tick.status,"up-to-date");
  assert.ok(leases>previous,"manual campaign resumes without waiting 24 hours");
});

test("missing OAuth grants reuse the daily R2 retry without a DO lease",async()=>{
  const f=await fixture();
  f.env.PLAYER_AUTO_ENABLED="true";
  f.db.delete(CAPTAIN_PREFIX+f.id);
  assert.equal((await runPlayerCampaignTick(f.env,f.provider,f.now)).status,
    "awaiting-oauth");
  const original=f.env.ROSTER_BATCH_LOCK.get;
  let leases=0;
  f.env.ROSTER_BATCH_LOCK.get=id=>{leases++;return original(id);};
  for(let i=1;i<=25;i++)
    assert.equal((await runPlayerCampaignTick(f.env,f.provider,f.now+i*60_000)).status,
      "awaiting-oauth");
  assert.equal(leases,0);
  assert.equal(f.calls.length,0);
});

test("inventory repair skips valid archives and never collects other families",async()=>{
  const f=await fixture();
  await startPlayerCampaign(f.env,f.now,"inventory-repair");
  const {state}=await loop(f);
  assert.equal(state.status,"complete");
  assert.equal(f.calls.length,1);
  assert.ok(f.calls[0].includes("/player/v1/inventory?"));
  const later=f.now+11*60000;
  await startPlayerCampaign(f.env,later,"inventory-repair");
  const next=await runPlayerCampaignTick(f.env,f.provider,later);
  assert.equal(next.status,"already-archived");
  assert.equal(f.calls.length,1);
});
test("inventory repair preserves external alliance restrictions",async()=>{
  const f=await fixture({outside:true});
  await startPlayerCampaign(f.env,f.now,"inventory-repair");
  const r=await runPlayerCampaignTick(f.env,f.provider,f.now);
  assert.equal(r.status,"external-personal-roster-only");
  assert.equal(f.calls.length,0);
});

test("identity refresh binds only a verified current self, including external accounts",async()=>{
  const f=await fixture({outside:true});
  const bytes=new TextEncoder().encode("alliance-id");
  const fp=[...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(x=>x.toString(16).padStart(2,"0")).join("");
  const key=CONNECTED_ALLIANCE_PREFIX+f.id;
  f.db.set(key,JSON.stringify({version:1,fingerprint:fp,name:"External",observedAt:new Date(f.now).toISOString()}));
  const calls=[];
  f.provider=async url=>{
    calls.push(url);
    if(url.endsWith("/alliance/card"))return Response.json({data:{id:"alliance-id:v1",name:"External"}});
    if(url.endsWith("/alliance/members"))return Response.json({data:[
      {id:"self-volatile",isSelf:true,card:{rosterShare:false}},
      {id:"other-volatile",isSelf:false,card:{rosterShare:true}}
    ]});
    throw Error("unexpected provider");
  };
  await startPlayerCampaign(f.env,f.now,"identity-refresh");
  const tick=await runPlayerCampaignTick(f.env,f.provider,f.now);
  assert.equal(tick.status,"identity-proof-saved");
  const saved=JSON.parse(f.db.get(key));
  assert.equal(saved.memberBindingVersion,2);
  assert.match(saved.memberTag,/^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(saved).includes("volatile"));
  assert.equal(calls.length,3);
});
test("identity refresh rejects membership changes and missing scopes",async()=>{
  const f=await fixture({scopes:"offline m3p.f.ar.ros m3p.f.pr.inv"});
  await startPlayerCampaign(f.env,f.now,"identity-refresh");
  assert.equal((await runPlayerCampaignTick(f.env,f.provider,f.now)).status,"scope-not-granted");
  assert.equal(f.calls.length,0);
});

test("identity refresh cannot publish when membership version changes",async()=>{
  const f=await fixture(),bytes=new TextEncoder().encode("alliance-id");
  const fp=[...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(x=>x.toString(16).padStart(2,"0")).join("");
  const key=CONNECTED_ALLIANCE_PREFIX+f.id;
  f.db.set(key,JSON.stringify({version:1,fingerprint:fp,name:"Alliance",observedAt:new Date(f.now).toISOString()}));
  let cards=0;
  f.provider=async url=>{
    if(url.endsWith("/alliance/card"))return Response.json({data:{id:"alliance-id:v"+(++cards),name:"Alliance"}});
    if(url.endsWith("/alliance/members"))return Response.json({data:[
      {id:"self",isSelf:true,card:{rosterShare:false}}
    ]});
    throw Error("unexpected provider");
  };
  await startPlayerCampaign(f.env,f.now,"identity-refresh");
  assert.equal((await runPlayerCampaignTick(f.env,f.provider,f.now)).status,"identity-proof-unavailable");
  assert.equal(JSON.parse(f.db.get(key)).memberTag,undefined);
});
