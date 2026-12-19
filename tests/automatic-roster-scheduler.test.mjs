import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {RosterBatchLock} from "../src/roster-batch-lock.js";
import {CAPTAIN_PREFIX,putCaptainRecord} from "../src/captain-vault.js";
import {ROSTER_APPROVAL_KEY} from "../src/roster-sync-preflight.js";
import {GUEST_APPROVAL_KEY} from "../src/guest-alliance-approvals.js";
import {completeKey,trophyCardKey,BATCH_PREFIX} from "../src/private-roster-batches.js";
import {rosterAttemptKey,rosterCooldownKey} from "../src/roster-auto-diagnostics.js";
import {ROSTER_CRON,TICK_API_BUDGET,rosterWindow,manualRosterWindow,runRosterAutoTick,rosterAutoStatus,handleAdminRosterAutoTest,handleAdminRosterAutoResume} from "../src/automatic-roster-scheduler.js";
import {handleAdminRosterRecovery,runRosterRecoveryTick,
  readRosterRecoveryStatus,rosterRecoveryKey} from "../src/roster-auto-recovery.js";
import worker from "../src/index.js";
import {handleAdmin} from "../src/admin-routes.js";

const hash=s=>createHash("sha256").update(s).digest("hex");
const fp=hash("aid007"),token="TOKEN_PRIVATE";
const grantKey=CAPTAIN_PREFIX+"1".repeat(64);
const d=stamp=>Date.parse(stamp);
const controller=time=>({cron:ROSTER_CRON,scheduledTime:d(time)});
async function fixture(){
 const store=new Map(),calls=[],objects=new Map();
 const flags={revoke:false,limit:false,changed:false};
 store.set(ROSTER_APPROVAL_KEY,JSON.stringify({version:1,alliances:[
   {fingerprint:fp,name:"Zeus"}]}));
 const bucket={
   get:async k=>store.has(k)?{text:async()=>store.get(k)}:null,
   put:async(k,v)=>{store.set(k,typeof v==="string"?v:await v.text())},
   delete:async k=>{store.delete(k)},
   list:async({prefix})=>({objects:prefix===CAPTAIN_PREFIX?
     [{key:grantKey}]:[],truncated:false})
 };
 const locks={
   idFromName:x=>x,
   get:id=>{
     if(!objects.has(id)){
       const data=new Map();
       objects.set(id,new RosterBatchLock({storage:{
         get:async k=>data.get(k),
         put:async(k,v)=>{data.set(k,v)},
         delete:async k=>{data.delete(k)}
       }}));
     }
     return {fetch:req=>objects.get(id).fetch(req)};
   }
 };
 const env={
   CAPTAIN_SESSIONS_ENABLED:"true",
   CAPTAIN_ENCRYPTION_KEY_HEX:"ab".repeat(32),
   ROSTER_AUTO_ENABLED:"true",ROSTER_RETENTION_CONFIRMED:"true",
   CAPTAIN_BUCKET:bucket,ROSTER_BATCH_LOCK:locks,
   CAPTAIN_REFRESH_COORDINATOR:{
     idFromName:k=>k,get:()=>({fetch:async req=>{
       assert.equal((await req.json()).action,"access");
       return Response.json({status:"active",accessToken:token});
     }})
   }
 };
 const members=()=>[
   {id:"self",isSelf:true,card:{name:"Captain",rosterShare:true}},
   {id:"co1",isSelf:false,card:{name:"Co1",rosterShare:true}},
   {id:"co2",isSelf:false,card:{name:"Co2",rosterShare:!flags.revoke}}
 ];
 const data=who=>Array.from({length:10},(_,i)=>({
   id:who+"_char"+i,power:100000+i+(flags.changed?10:0),gear:20
 }));
 const fetchImpl=async(url,opts)=>{
   calls.push(url);
   assert.equal(opts.headers.Authorization,"Bearer "+token);
   if(url.endsWith("/alliance/card"))
     return Response.json({data:{id:"aid007:v1",name:"Zeus",
       warTrophies:2875,warRank:322,raidRank:77}});
   if(url.endsWith("/alliance/members"))
     return Response.json({data:members()});
   if(url.includes("/player/v1/roster")){
     if(flags.limit)return new Response(null,{status:429});
     const u=new URL(url),who=u.pathname==="/player/v1/roster"?
       "self":u.pathname.split("/").at(-1);
     if(u.searchParams.get("since")==="ASOF_1"&&!flags.changed)
       return new Response(null,{status:344});
     const chars=data(who);
     return Response.json({data:chars,meta:{perTotal:chars.length,asOf:"ASOF_1"}});
   }
   throw Error("Unexpected URL: "+url);
 };
 const addGrant=async (key,allianceFp)=>{
   await putCaptainRecord(bucket,env.CAPTAIN_ENCRYPTION_KEY_HEX,key,{
     version:2,createdAt:Date.now()-86400000,expiresAt:Date.now()+86400000,
     accessExpiresAt:Date.now()+60000,accessToken:token,refreshToken:token,
     scope:"offline m3p.f.ar.ros"
   });
   store.set("roster-batches/v1/connected-alliances/sessions/"+
     key.slice(CAPTAIN_PREFIX.length),JSON.stringify({version:1,
       fingerprint:allianceFp,observedAt:"2026-10-18T00:00:00Z"}));
 };
 await addGrant(grantKey,fp);
 return {env,store,calls,flags,fetchImpl,addGrant};
}
test("only valid scheduled 1-minute UTC windows start campaigns",()=>{
 assert.equal(rosterWindow(ROSTER_CRON,d("2026-10-18T02:00:00Z")).campaign,"2026-10-18-am");
 assert.equal(rosterWindow(ROSTER_CRON,d("2026-10-18T03:58:00Z")).tick,118);
 assert.equal(rosterWindow(ROSTER_CRON,d("2026-10-18T14:00:00Z")).campaign,"2026-10-18-pm");
 assert.equal(rosterWindow(ROSTER_CRON,d("2026-10-18T04:00:00Z")),null);
 assert.equal(rosterWindow(ROSTER_CRON,d("2026-10-18T15:58:00Z")).tick,118);
 assert.equal(rosterWindow(ROSTER_CRON,d("2026-10-18T16:00:00Z")),null);
 // The first minute after a scheduled boundary may still belong to the
 // same one-minute cron slot, because real Cloudflare dispatches can be delayed.
 assert.equal(rosterWindow(ROSTER_CRON,d("2026-10-18T14:01:00Z")).stamp,
   "2026-10-18T14:01Z");
 assert.equal(rosterWindow("15 3 * * *",d("2026-10-18T03:15:00Z")),null);
});
test("a delayed 03:50 UTC cron is idempotent; the old 05:50 slot is now excluded",()=>{
 // Historical observability: the former 05:50 UTC event is now outside the AM window.
 // ScheduledController.scheduledTime is milliseconds; logs print seconds.
 assert.equal(rosterWindow(ROSTER_CRON,d("2026-10-19T05:50:31.718Z")),null);
 const observed=d("2026-10-19T03:50:31.718Z");
 const result=rosterWindow(ROSTER_CRON,observed);
 assert.deepEqual(result,{
   date:"2026-10-19",campaign:"2026-10-19-am",
   tick:110,stamp:"2026-10-19T03:50Z"
 });
 assert.equal(rosterWindow(ROSTER_CRON,d("2026-10-19T03:50:59.999Z")).stamp,
   result.stamp);
 assert.equal(rosterWindow(ROSTER_CRON,d("2026-10-19T03:51:29Z")).stamp,
   "2026-10-19T03:51Z");
 assert.equal(rosterWindow(ROSTER_CRON,d("2026-10-19T03:52:31.718Z")).stamp,
   "2026-10-19T03:52Z");
 assert.equal(rosterWindow(ROSTER_CRON,d("2026-10-19T04:00:32Z")),null);
});
test("delayed cron runs once per logical 1-minute slot despite duplicate events",async()=>{
 const f=await fixture();
 const first=await runRosterAutoTick(f.env,controller("2026-10-19T03:50:31.718Z"),f.fetchImpl);
 assert.equal(first.status,"in-progress");
 assert.ok(first.requestsThisTick>0);
 const before=f.calls.length;
 const same=await runRosterAutoTick(f.env,controller("2026-10-19T03:50:57.123Z"),f.fetchImpl);
 assert.equal(same.status,"already-processed");
 assert.equal(f.calls.length,before);
 const next=await runRosterAutoTick(f.env,controller("2026-10-19T03:52:31.718Z"),f.fetchImpl);
 assert.equal(next.status,"complete-co-members");
 const last=await runRosterAutoTick(f.env,controller("2026-10-19T03:54:31Z"),f.fetchImpl);
 assert.equal(last.status,"complete");
 assert.ok(f.store.has(completeKey(fp)));
});
test("disabled and retention-unconfirmed are fail-closed with zero Scopely requests",async()=>{
 const f=await fixture();
 f.env.ROSTER_AUTO_ENABLED="false";
 assert.equal((await runRosterAutoTick(f.env,controller("2026-10-18T02:00:00Z"),f.fetchImpl)).status,"disabled");
 f.env.ROSTER_AUTO_ENABLED="true";f.env.ROSTER_RETENTION_CONFIRMED="false";
 assert.equal((await runRosterAutoTick(f.env,controller("2026-10-18T02:00:00Z"),f.fetchImpl)).status,"retention-not-confirmed");
 assert.equal(f.calls.length,0);
});
test("AM and PM campaigns read both co-members and personal account, publish only when complete",async()=>{
 const f=await fixture();
 const morning=["02:00","02:02","02:04"],evening=["14:00","14:02","14:04"];
 for(const [n,t] of morning.entries()){
   const res=await runRosterAutoTick(f.env,controller("2026-10-18T"+t+":00Z"),f.fetchImpl);
   assert.ok(["in-progress","complete-co-members","complete"].includes(res.status),JSON.stringify(res));
   if(n===0)assert.equal(f.store.has(completeKey(fp)),false);
 }
 let first=JSON.parse(f.store.get(completeKey(fp)));
 assert.equal(first.total,3);
 assert.equal(first.includesPersonal,true);
 assert.equal(first.observedMembers,3);
 const r2Personal=JSON.parse(f.store.get(BATCH_PREFIX+fp+"/"+first.runId+"/member-self.json"));
 assert.equal(r2Personal.characters.length,10);
 const apiBefore=f.calls.filter(u=>u.includes("/roster")).length;
 for(const t of evening){
   const res=await runRosterAutoTick(f.env,controller("2026-10-18T"+t+":00Z"),f.fetchImpl);
   assert.ok(["in-progress","complete-co-members","complete"].includes(res.status),JSON.stringify(res));
 }
 const second=JSON.parse(f.store.get(completeKey(fp)));
 assert.notEqual(first.runId,second.runId);
 const fetches=f.calls.filter(u=>u.includes("/roster"));
 assert.equal(fetches.length-apiBefore,3);
 assert.ok(fetches.slice(apiBefore).every(url=>new URL(url).searchParams.get("since")==="ASOF_1"));
 const status=await rosterAutoStatus(f.env,d("2026-10-18T16:00:00Z"));
 assert.equal(status.enabled,true);
 assert.deepEqual(status.utcWindows,["02:00–04:00","14:00–16:00"]);
 assert.ok(status.requestsToday>0&&status.requestsToday<80);
 assert.equal((await worker.fetch(new Request("https://losp-roster-service.deliriousfan7.workers.dev/api/rosters"),f.env)).status,404);
});
test("one scheduled minute processes two approved alliances and isolates errors",async()=>{
  const f=await fixture();
  const secondary="0".repeat(64);
  const secondKey=CAPTAIN_PREFIX+"2".repeat(64);
  await f.addGrant(secondKey,secondary);
  const originalList=f.env.CAPTAIN_BUCKET.list;
  f.env.CAPTAIN_BUCKET.list=async args=>args.prefix===CAPTAIN_PREFIX?
    {objects:[{key:grantKey},{key:secondKey}],truncated:false}:originalList(args);
  f.store.set(ROSTER_APPROVAL_KEY,JSON.stringify({version:1,alliances:[
    {fingerprint:fp,name:"Zeus"},
    {fingerprint:secondary,name:"Second alliance"}
  ]}));
  const at=controller("2026-10-18T02:00:00Z");
  const result=await runRosterAutoTick(f.env,at,f.fetchImpl);
  assert.equal(result.status,"processed");
  assert.equal(result.alliancesProcessed,2);
  assert.ok(result.requestsThisTick>0&&result.requestsThisTick<=48);
  const saved=JSON.parse(f.store.get("roster-auto/v1/days/2026-10-18.json"));
  assert.equal(saved.outcomes.length,2);
  assert.ok(f.store.has(BATCH_PREFIX+fp+"/progress.json"),
    "Healthy alliance continues even if another account is unavailable");
  const calls=f.calls.length;
  assert.equal((await runRosterAutoTick(f.env,at,f.fetchImpl)).status,"already-processed");
  assert.equal(f.calls.length,calls);
});
test("last per-alliance attempt is recorded with a safe status and no private identifiers",async()=>{
 const f=await fixture();
 await runRosterAutoTick(f.env,controller("2026-10-18T14:00:00Z"),f.fetchImpl);
 const record=JSON.parse(f.store.get(rosterAttemptKey(fp)));
 assert.equal(record.version,1);
 assert.equal(record.campaign,"2026-10-18-pm");
 assert.equal(record.at,"2026-10-18T14:00Z");
 assert.equal(record.outcome,"in-progress");
 assert.equal(record.httpStatus,200);
 assert.ok(record.requests>0&&record.requests<=TICK_API_BUDGET);
 assert.equal(record.retryAt,undefined);
 assert.doesNotMatch(JSON.stringify(record),/TOKEN_PRIVATE|Co1|Co2|aid007|self/);
 await runRosterAutoTick(f.env,controller("2026-10-18T14:02:00Z"),f.fetchImpl);
 const between=JSON.parse(f.store.get(rosterAttemptKey(fp)));
 assert.equal(between.outcome,"complete-co-members");
 await runRosterAutoTick(f.env,controller("2026-10-18T14:04:00Z"),f.fetchImpl);
 const completed=JSON.parse(f.store.get(rosterAttemptKey(fp)));
 assert.equal(completed.outcome,"complete");
 assert.equal(completed.at,"2026-10-18T14:04Z");
 const calls=f.calls.length;
 await runRosterAutoTick(f.env,controller("2026-10-18T14:06:00Z"),f.fetchImpl);
 assert.equal(f.calls.length,calls);
 assert.deepEqual(JSON.parse(f.store.get(rosterAttemptKey(fp))),completed,
   "A no-op complete Cron must not pretend to be a new provider read");
});

test("rate limits keep the real failure reason and retry time during cooldown",async()=>{
 const f=await fixture();f.flags.limit=true;
 await runRosterAutoTick(f.env,controller("2026-10-18T02:00:00Z"),f.fetchImpl);
 const first=JSON.parse(f.store.get(rosterAttemptKey(fp)));
 const pause=JSON.parse(f.store.get(rosterCooldownKey(fp)));
 assert.equal(first.outcome,"rate-limited");
 assert.equal(first.httpStatus,409);
 assert.ok(first.requests>0);
 assert.equal(first.retryAt,"2026-10-18T03:00:00.000Z");
 assert.equal(first.retryAt,pause.until);
 await runRosterAutoTick(f.env,controller("2026-10-18T02:02:00Z"),f.fetchImpl);
 assert.deepEqual(JSON.parse(f.store.get(rosterAttemptKey(fp))),first,
   "A cooldown tick must not erase the last actual failure");
});

test("optional diagnostic R2 write errors cannot abort the real microbatch",async()=>{
 const f=await fixture();
 const put=f.env.CAPTAIN_BUCKET.put;
 f.env.CAPTAIN_BUCKET.put=async(key,...args)=>{
   if(key===rosterAttemptKey(fp))throw Error("Optional telemetry unavailable");
   return put(key,...args);
 };
 const first=await runRosterAutoTick(f.env,controller("2026-10-18T02:00:00Z"),f.fetchImpl);
 assert.equal(first.status,"in-progress");
 assert.equal(f.store.has(rosterAttemptKey(fp)),false);
 assert.ok(f.store.has(BATCH_PREFIX+fp+"/progress.json"));
 const next=await runRosterAutoTick(f.env,controller("2026-10-18T02:02:00Z"),f.fetchImpl);
 assert.equal(next.status,"complete-co-members");
 const final=await runRosterAutoTick(f.env,controller("2026-10-18T02:04:00Z"),f.fetchImpl);
 assert.equal(final.status,"complete");
 assert.ok(f.store.has(completeKey(fp)));
});

test("duplicate cron invocation is idempotent: never re-downloads a roster",async()=>{
 const f=await fixture(),time="2026-10-18T02:00:00Z";
 await runRosterAutoTick(f.env,controller(time),f.fetchImpl);
 const before=f.calls.length;
 const r=await runRosterAutoTick(f.env,controller(time),f.fetchImpl);
 assert.equal(r.status,"already-processed");
 assert.equal(f.calls.length,before);
});
test("a rate-limit creates a 60-minute per-alliance cooldown",async()=>{
 const f=await fixture();f.flags.limit=true;
 const first=await runRosterAutoTick(f.env,controller("2026-10-18T02:00:00Z"),f.fetchImpl);
 assert.equal(first.status,"rate-limited");
 const before=f.calls.length;
 const second=await runRosterAutoTick(f.env,controller("2026-10-18T02:02:00Z"),f.fetchImpl);
 assert.equal(second.status,"cooldown");
 assert.equal(f.calls.length,before);
});
test("revoked member sharing still produces a truthful authorized-roster manifest",async()=>{
 const f=await fixture();f.flags.revoke=true;
 await runRosterAutoTick(f.env,controller("2026-10-18T02:00:00Z"),f.fetchImpl);
 const last=await runRosterAutoTick(f.env,controller("2026-10-18T02:02:00Z"),f.fetchImpl);
 assert.equal(last.status,"partial-consent");
 const manifest=JSON.parse(f.store.get(completeKey(fp)));
 assert.equal(manifest.coverage,"authorized-only");
 assert.equal(manifest.total,2); // one consenting co-member + OAuth owner
 assert.equal(manifest.observedMembers,3);
 assert.equal(manifest.notSharedCount,1);
 assert.equal(manifest.coMembers,1);
 assert.equal(manifest.includesPersonal,true);
 assert.ok(f.store.has(BATCH_PREFIX+fp+"/"+manifest.runId+"/member-0.json"));
 assert.ok(f.store.has(BATCH_PREFIX+fp+"/"+manifest.runId+"/member-self.json"));
 assert.equal(f.calls.some(x=>x.includes("/roster/member/co2")),false,
   "Never fetch a roster after member opt-out");
 const next=await runRosterAutoTick(f.env,controller("2026-10-18T14:00:00Z"),f.fetchImpl);
 assert.ok(["in-progress","complete-co-members"].includes(next.status));
 const end=await runRosterAutoTick(f.env,controller("2026-10-18T14:02:00Z"),f.fetchImpl);
 assert.equal(end.status,"partial-consent");
 const current=JSON.parse(f.store.get(completeKey(fp)));
 assert.notEqual(current.runId,manifest.runId);
 assert.equal(current.notSharedCount,1);
});
test("per-invocation safety bound is independent of alliance count",()=>{
  assert.equal(TICK_API_BUDGET,24);
});
test("daily telemetry above the old 2500-GET ceiling does not block collection",async()=>{
  const f=await fixture(),date="2026-10-18";
  f.store.set("roster-auto/v1/days/"+date+".json",JSON.stringify({
    date,used:2501,ticks:130,lastTick:null
  }));
  const result=await runRosterAutoTick(f.env,controller("2026-10-18T14:00:00Z"),f.fetchImpl);
  assert.ok(result.requestsThisTick>0,JSON.stringify(result));
  assert.notEqual(result.status,"daily-budget-reached");
  assert.ok(result.requestsToday>2501);
});
test("a crash after Scopely requests preserves the per-invocation idempotency checkpoint",async()=>{
 const f=await fixture(),key="roster-auto/v1/days/2026-10-18.json";
 const original=f.env.CAPTAIN_BUCKET.put;
 f.env.CAPTAIN_BUCKET.put=async(k,v)=>{
   if(k===key&&JSON.parse(v).lastOutcome!=="reserved")
     throw Error("simulate Worker interruption before final counter commit");
   return original(k,v);
 };
 const first=await runRosterAutoTick(f.env,controller("2026-10-18T02:00:00Z"),f.fetchImpl);
 assert.equal(first.status,"unavailable");
 assert.ok(f.calls.length>0);
 const stored=JSON.parse(f.store.get(key));
 assert.equal(stored.used,0);
 assert.equal(stored.lastOutcome,"reserved");
 const before=f.calls.length;
 const repeat=await runRosterAutoTick(f.env,controller("2026-10-18T02:00:00Z"),f.fetchImpl);
 assert.equal(repeat.status,"already-processed");
 assert.equal(f.calls.length,before);
});

test("admin diagnostic runs a real, bounded AM microbatch at 12:46 French time",async()=>{
 const f=await fixture(),at=d("2026-10-19T10:46:31.718Z");
 const window=manualRosterWindow(at);
 assert.equal(window.campaign,"2026-10-19-am");
 assert.equal(window.stamp,"2026-10-19T10:46Z");
 assert.equal(rosterWindow(ROSTER_CRON,at),null);
 const r=await handleAdminRosterAutoTest(new Request(
   "https://losp-roster-service.deliriousfan7.workers.dev/admin/api/roster-auto-test",{
     method:"POST",headers:{Origin:"https://losp-roster-service.deliriousfan7.workers.dev",
       "Content-Type":"application/json"},body:"{}"
   }),f.env,f.fetchImpl,at);
 assert.equal(r.status,200);
 const out=await r.json();
 assert.equal(out.status,"in-progress");
 assert.equal(out.alliance,"Zeus");
 assert.ok(out.requestsThisTick>0&&out.requestsThisTick<=TICK_API_BUDGET);
 assert.equal(f.calls.filter(x=>x.includes("/roster/member/")).length,1);
 const budget=JSON.parse(f.store.get("roster-auto/v1/days/2026-10-19.json"));
 assert.equal(budget.lastMode,"admin-test");
 assert.equal(budget.lastTick,"2026-10-19T10:46Z");
 assert.equal(budget.used,out.requestsThisTick);
 const progress=[...f.store.entries()].find(([k])=>k.endsWith("/progress.json"));
 assert.ok(progress);
 assert.equal(JSON.parse(progress[1]).completed,1);
});
test("repeated admin test in one slot is idempotent, next slot can finish personal roster",async()=>{
 const f=await fixture(),at=d("2026-10-19T10:46:31.718Z");
 const run=time=>handleAdminRosterAutoTest(new Request(
   "https://losp-roster-service.deliriousfan7.workers.dev/admin/api/roster-auto-test",{
     method:"POST",headers:{Origin:"https://losp-roster-service.deliriousfan7.workers.dev",
       "Content-Type":"application/json"},body:"{}"
   }),f.env,f.fetchImpl,time);
 await run(at);
 const before=f.calls.length;
 const again=await (await run(at+10000)).json();
 assert.equal(again.status,"already-processed");
 assert.equal(f.calls.length,before);
 const between=await (await run(d("2026-10-19T10:48:32Z"))).json();
 assert.equal(between.status,"complete-co-members");
 const next=await (await run(d("2026-10-19T10:50:32Z"))).json();
 assert.equal(next.status,"complete");
 assert.ok(f.store.has(completeKey(fp)));
 const secondMode=JSON.parse(f.store.get("roster-auto/v1/days/2026-10-19.json"));
 assert.equal(secondMode.lastMode,"admin-test");
});
test("admin test rejects GET, foreign Origin, extra parameters or missing JSON",async()=>{
 const f=await fixture();
 const url="https://losp-roster-service.deliriousfan7.workers.dev/admin/api/roster-auto-test";
 const variants=[
   [new Request(url),405],
   [new Request(url,{method:"POST",headers:{Origin:"https://evil.invalid",
     "Content-Type":"application/json"},body:"{}"}),403],
   [new Request(url,{method:"POST",headers:{Origin:new URL(url).origin,
     "Content-Type":"application/json"},body:'{"alliance":"Zeus"}'}),400],
   [new Request(url,{method:"POST",headers:{Origin:new URL(url).origin,
     "Content-Type":"text/plain"},body:"{}"}),403]
 ];
 for(const [req,status] of variants){
   const res=await handleAdminRosterAutoTest(req,f.env,f.fetchImpl,d("2026-10-19T10:46:31Z"));
   assert.equal(res.status,status);
 }
 assert.equal(f.calls.length,0);
 assert.equal(f.store.has("roster-auto/v1/days/2026-10-19.json"),false);
});
test("admin diagnostic ignores daily telemetry but respects disabled-mode guards",async()=>{
  const f=await fixture(),t=d("2026-10-19T10:46:30Z");
  f.store.set("roster-auto/v1/days/2026-10-19.json",
    JSON.stringify({date:"2026-10-19",used:9999,ticks:4,lastTick:null}));
  const req=()=>new Request("https://losp-roster-service.deliriousfan7.workers.dev/admin/api/roster-auto-test",{
    method:"POST",headers:{Origin:"https://losp-roster-service.deliriousfan7.workers.dev",
      "Content-Type":"application/json"},body:"{}"
  });
  const allowed=await (await handleAdminRosterAutoTest(req(),f.env,f.fetchImpl,t)).json();
  assert.equal(allowed.status,"in-progress");
  assert.ok(f.calls.length>0);
  const before=f.calls.length;
  f.env.ROSTER_AUTO_ENABLED="false";
  const disabled=await (await handleAdminRosterAutoTest(req(),f.env,f.fetchImpl,t)).json();
  assert.equal(disabled.status,"disabled");
  assert.equal(f.calls.length,before);
});

test("private one-shot endpoint cannot be invoked without a Cloudflare Access admin JWT",async()=>{
 const f=await fixture();
 const env={...f.env,MSF_ADMIN_ENABLED:"true",
   CF_ACCESS_TEAM_DOMAIN:"private-losp.cloudflareaccess.com",
   CF_ACCESS_AUD:"a".repeat(64),
   MSF_ADMIN_EMAILS:"admin@example.test"};
 const req=new Request("https://losp-roster-service.deliriousfan7.workers.dev/admin/api/roster-auto-test",{
   method:"POST",headers:{Origin:"https://losp-roster-service.deliriousfan7.workers.dev",
     "Content-Type":"application/json"},body:"{}"
 });
 const result=await handleAdmin(req,env,f.fetchImpl);
 assert.equal(result.status,403);
 assert.equal(f.calls.length,0);
 assert.equal(f.store.has("roster-auto/v1/days/2026-10-19.json"),false);
});


test("admin can target one approved alliance with the actual one-roster scheduler",async()=>{
 const f=await fixture(),at=d("2026-10-19T14:40:30Z");
 const base="https://losp-roster-service.deliriousfan7.workers.dev";
 const endpoint=base+"/admin/api/roster-auto-resume";
 const req=fpVal=>new Request(endpoint,{method:"POST",headers:{
   Origin:base,"Content-Type":"application/json"},body:JSON.stringify({fingerprint:fpVal})});
 // Another approved fingerprint with no matching OAuth account: never
 // silently substitute Zeus or write its progress to R2.
 const other="0".repeat(64);
 f.store.set(ROSTER_APPROVAL_KEY,JSON.stringify({version:1,alliances:[
   {fingerprint:fp,name:"Zeus"},{fingerprint:other,name:"Other"}]}));
 const wrong=await handleAdminRosterAutoResume(req(other),f.env,f.fetchImpl,at);
 assert.equal((await wrong.json()).status,"approved-alliance-unavailable");
 assert.equal(f.store.has(BATCH_PREFIX+fp+"/progress.json"),false);
 const done=await handleAdminRosterAutoResume(req(fp),f.env,f.fetchImpl,at+60000);
 const body=await done.json();
 assert.equal(body.status,"in-progress");
 assert.equal(body.alliance,"Zeus");
 assert.equal(body.campaign,"2026-10-19-pm");
 assert.ok(body.requestsThisTick>0&&body.requestsThisTick<=TICK_API_BUDGET);
 assert.equal(f.calls.filter(url=>url.includes("/roster/member/")).length,1);
 const state=JSON.parse(f.store.get(BATCH_PREFIX+fp+"/progress.json"));
 assert.equal(state.completed,1);
 assert.equal(state.manualRecovery,undefined,"Normal PM window has no late marker");
 const day=JSON.parse(f.store.get("roster-auto/v1/days/2026-10-19.json"));
 assert.equal(day.lastMode,"admin-resume");
});
test("targeted late PM recovery produces marked receipt and dispatches only after all rosters",async()=>{
 const f=await fixture(),base="https://losp-roster-service.deliriousfan7.workers.dev";
 f.env.ROSTER_GITHUB_DISPATCH_ENABLED="true";
 f.env.ROSTER_GITHUB_DISPATCH_TOKEN="TEST_GITHUB_ONLY";
 // One approved alliance, three post-window clicks (one co-member each, self).
 const sent=[];
 const run=(at)=>runRosterAutoTick(f.env,controller(at),f.fetchImpl,{
   manual:true,targetFingerprint:fp,
   githubFetch:async(url,opts)=>{sent.push({url,opts});return {status:204};}
 });
 const first=await run("2026-11-03T17:00:10Z");
 assert.equal(first.status,"in-progress");
 const second=await run("2026-11-03T17:02:10Z");
 assert.equal(second.status,"complete-co-members");
 assert.equal(sent.length,0);
 const final=await run("2026-11-03T17:04:10Z");
 assert.equal(final.status,"complete");
 assert.equal(final.githubDispatch.dispatched,1);
 assert.equal(sent.length,1);
 const key=BATCH_PREFIX+fp+"/campaigns/2026-11-03-pm.json";
 const receipt=JSON.parse(f.store.get(key));
 assert.equal(receipt.manualRecovery,true);
 assert.equal(receipt.progress.manualRecovery,true);
 assert.equal(receipt.manifest.coMembers,2);
 assert.equal(receipt.manifest.capturedAt,"2026-11-03T17:04:10.000Z");
 assert.equal(JSON.parse(sent[0].opts.body).inputs.period,"pm");
 const before=f.calls.length;
 const retry=await run("2026-11-03T17:04:40Z");
 assert.equal(retry.status,"already-processed");
 assert.equal(f.calls.length,before);
});
test("PM captured in normal window can finish with one late targeted personal roster",async()=>{
 const f=await fixture();
 assert.equal((await runRosterAutoTick(f.env,controller("2026-10-19T15:56:00Z"),
   f.fetchImpl)).status,"in-progress");
 assert.equal((await runRosterAutoTick(f.env,controller("2026-10-19T15:58:00Z"),
   f.fetchImpl)).status,"complete-co-members");
 const final=await runRosterAutoTick(f.env,controller("2026-10-19T16:02:00Z"),
   f.fetchImpl,{manual:true,targetFingerprint:fp});
 assert.equal(final.status,"complete");
 const receipt=JSON.parse(f.store.get(BATCH_PREFIX+fp+
   "/campaigns/2026-10-19-pm.json"));
 assert.equal(receipt.manualRecovery,true);
 assert.equal(receipt.progress.manualRecovery,true);
 assert.equal(receipt.progress.completed,2);
 assert.equal(receipt.manifest.capturedAt,"2026-10-19T16:02:00.000Z");
});
test("targeted recovery observes the existing 429 cooldown and performs no extra GET",async()=>{
 const f=await fixture();f.flags.limit=true;
 const first=await runRosterAutoTick(f.env,controller("2026-10-19T17:10:00Z"),
   f.fetchImpl,{manual:true,targetFingerprint:fp});
 assert.equal(first.status,"rate-limited");
 const calls=f.calls.length;
 const next=await runRosterAutoTick(f.env,controller("2026-10-19T17:12:00Z"),
   f.fetchImpl,{manual:true,targetFingerprint:fp});
 assert.equal(next.status,"cooldown");
 assert.equal(next.requestsThisTick,0);
 assert.equal(f.calls.length,calls);
});
test("targeted resume fails closed for unknown alliance, forbidden methods and premature AM",async()=>{
 const f=await fixture(),base="https://losp-roster-service.deliriousfan7.workers.dev",
   endpoint=base+"/admin/api/roster-auto-resume",now=d("2026-10-19T17:10:10Z");
 const req=(body,origin=base,type="application/json")=>new Request(endpoint,{
   method:"POST",headers:{Origin:origin,"Content-Type":type},body});
 for(const [request,code] of [
   [new Request(endpoint),405],
   [req(JSON.stringify({fingerprint:fp}),"https://evil.invalid"),403],
   [req(JSON.stringify({fingerprint:fp,period:"am"})),400],
   [req(JSON.stringify({fingerprint:"invalid"})),400],
   [req(JSON.stringify({fingerprint:fp}),base,"text/plain"),403]
 ]){
   assert.equal((await handleAdminRosterAutoResume(request,f.env,f.fetchImpl,now)).status,code);
 }
 const no=new Request(endpoint,{method:"POST",headers:{
   Origin:base,"Content-Type":"application/json"},
   body:JSON.stringify({fingerprint:"0".repeat(64)})});
 assert.equal((await handleAdminRosterAutoResume(no,f.env,f.fetchImpl,now)).status,403);
 assert.equal(f.calls.length,0);
 assert.equal(f.store.has("roster-auto/v1/days/2026-10-19.json"),false);
 const early=await runRosterAutoTick(f.env,controller("2026-10-19T00:40:00Z"),
   f.fetchImpl,{manual:true,targetFingerprint:fp});
 assert.equal(early.status,"campaign-not-open");
 assert.equal(f.calls.length,0);
 f.env.ROSTER_AUTO_ENABLED="false";
 const disabled=await runRosterAutoTick(f.env,controller("2026-10-19T17:12:00Z"),
   f.fetchImpl,{manual:true,targetFingerprint:fp});
 assert.equal(disabled.status,"disabled");
 assert.equal(f.calls.length,0);
});
test("targeted route is unavailable without Cloudflare Access admin authentication",async()=>{
 const f=await fixture(),base="https://losp-roster-service.deliriousfan7.workers.dev";
 const env={...f.env,MSF_ADMIN_ENABLED:"true",
   CF_ACCESS_TEAM_DOMAIN:"private-losp.cloudflareaccess.com",
   CF_ACCESS_AUD:"a".repeat(64),
   MSF_ADMIN_EMAILS:"admin@example.test"};
 const req=new Request(base+"/admin/api/roster-auto-resume",{
   method:"POST",headers:{Origin:base,"Content-Type":"application/json"},
   body:JSON.stringify({fingerprint:fp})});
 const result=await handleAdmin(req,env,f.fetchImpl);
 assert.equal(result.status,403);
 assert.equal(f.calls.length,0);
 assert.equal(f.store.has("roster-auto/v1/days/2026-10-19.json"),false);
});
test("Thursday morning writes a private trophy marker and wakes GitHub on the first card",async()=>{
 const f=await fixture(),triggered=[];
 f.env.TROPHY_GITHUB_DISPATCH_ENABLED="true";
 f.env.ROSTER_GITHUB_DISPATCH_TOKEN="TEST_GITHUB_ONLY";
 const run=await runRosterAutoTick(f.env,
   controller("2026-10-22T02:00:00Z"),f.fetchImpl,{
     githubFetch:async(url,opts)=>{
       triggered.push({url,opts});return {status:204};
     }
   });
 assert.equal(run.trophyDispatch,"dispatched");
 const pointer=JSON.parse(f.store.get(trophyCardKey(fp,"2026-10-22-am")));
 assert.equal(pointer.kind,"trophy-card-ready");
 assert.equal(pointer.capturedAt,"2026-10-22T02:00:00.000Z");
 assert.match(pointer.sourceKey,/\/alliance-card\.json$/);
 assert.equal(triggered.length,1);
 assert.equal(f.calls.some(x=>x.includes("github.com")),false,
   "No GitHub request is counted as a Scopely request");
 assert.ok(f.store.has(BATCH_PREFIX+fp+"/progress.json"),
   "Existing roster campaign remains intact");
});

test("a roster API failure cannot block trophy readiness from the captain card",async()=>{
 const f=await fixture(),sent=[];
 f.flags.limit=true;
 f.env.TROPHY_GITHUB_DISPATCH_ENABLED="true";
 f.env.ROSTER_GITHUB_DISPATCH_TOKEN="TEST_GITHUB_ONLY";
 const result=await runRosterAutoTick(f.env,
   controller("2026-10-22T02:00:00Z"),f.fetchImpl,{
     githubFetch:async(url,opts)=>{sent.push({url,opts});return {status:204};}
   });
 assert.equal(result.status,"rate-limited");
 assert.equal(result.trophyDispatch,"dispatched");
 assert.ok(f.store.has(trophyCardKey(fp,"2026-10-22-am")));
 assert.equal(sent.length,1);
 assert.equal(f.store.has(completeKey(fp)),false);
});


const recoveryEndpoint="https://losp-roster-service.deliriousfan7.workers.dev/admin/api/roster-auto-recovery";
const recoveryRequest=(fingerprint=fp,action="start")=>
  new Request(recoveryEndpoint,{method:"POST",headers:{
    Origin:new URL(recoveryEndpoint).origin,"Content-Type":"application/json"
  },body:JSON.stringify({fingerprint,action})});

test("one authenticated click queues a current PM campaign without provider reads, then Cron finishes it",async()=>{
 const f=await fixture(),date="2026-11-04";
 const prior=await runRosterAutoTick(f.env,
   controller(date+"T14:00:00Z"),f.fetchImpl);
 assert.equal(prior.status,"in-progress");
 const before=f.calls.length;
 const queued=await handleAdminRosterRecovery(recoveryRequest(),f.env,
   d(date+"T17:00:00Z"));
 assert.equal(queued.status,200);
 assert.equal((await queued.json()).status,"queued");
 assert.equal(f.calls.length,before,"Queuing must not call Scopely");
 assert.equal(JSON.parse(f.store.get(rosterRecoveryKey(fp))).attempts,0);
 const again=await handleAdminRosterRecovery(recoveryRequest(),f.env,
   d(date+"T17:00:30Z"));
 assert.equal((await again.json()).status,"already-queued");
 assert.equal(f.calls.length,before);
 const second=await runRosterRecoveryTick(f.env,d(date+"T17:01:00Z"),f.fetchImpl);
 assert.equal(second.status,"complete-co-members");
 assert.ok(second.requestsThisTick>0&&second.requestsThisTick<=24);
 let status=await readRosterRecoveryStatus(f.env.CAPTAIN_BUCKET,fp,
   d(date+"T17:01:00Z"));
 assert.equal(status.status,"queued");
 assert.equal(status.attempts,1);
 const final=await runRosterRecoveryTick(f.env,d(date+"T17:02:00Z"),f.fetchImpl);
 assert.equal(final.status,"complete");
 assert.ok(f.store.has(completeKey(fp)));
 const receipt=JSON.parse(f.store.get(BATCH_PREFIX+fp+"/campaigns/"+date+"-pm.json"));
 assert.equal(receipt.manualRecovery,true);
 assert.equal(receipt.progress.manualRecovery,true);
 status=await readRosterRecoveryStatus(f.env.CAPTAIN_BUCKET,fp,
   d(date+"T17:02:00Z"));
 assert.equal(status.status,"complete");
 const used=f.calls.length;
 assert.equal((await runRosterRecoveryTick(f.env,d(date+"T17:03:00Z"),
   f.fetchImpl)).status,"idle");
 assert.equal(f.calls.length,used);
});
test("cancelling a queued automatic roster recovery prevents all later provider calls",async()=>{
 const f=await fixture(),date="2026-11-04";
 await runRosterAutoTick(f.env,controller(date+"T14:00:00Z"),f.fetchImpl);
 assert.equal((await (await handleAdminRosterRecovery(recoveryRequest(),f.env,
   d(date+"T18:00:00Z"))).json()).status,"queued");
 const stopped=await handleAdminRosterRecovery(recoveryRequest(fp,"stop"),f.env,
   d(date+"T18:00:30Z"));
 assert.equal((await stopped.json()).status,"stopped");
 const before=f.calls.length;
 assert.equal((await runRosterRecoveryTick(f.env,d(date+"T18:01:00Z"),
   f.fetchImpl)).status,"idle");
 assert.equal(f.calls.length,before);
 assert.equal((await readRosterRecoveryStatus(f.env.CAPTAIN_BUCKET,fp,
   d(date+"T18:01:00Z"))).status,"stopped");
});
test("recovery respects rate-limit cooldown and never starts another campaign after midnight UTC",async()=>{
 const f=await fixture(),date="2026-11-04";
 await runRosterAutoTick(f.env,controller(date+"T14:00:00Z"),f.fetchImpl);
 await handleAdminRosterRecovery(recoveryRequest(),f.env,d(date+"T22:00:00Z"));
 f.flags.limit=true;
 const failure=await runRosterRecoveryTick(f.env,d(date+"T22:01:00Z"),f.fetchImpl);
 assert.equal(failure.status,"rate-limited");
 const paused=f.calls.length;
 assert.equal((await runRosterRecoveryTick(f.env,d(date+"T22:02:00Z"),
   f.fetchImpl)).status,"idle");
 assert.equal(f.calls.length,paused,"429 cooldown must not generate extra GET");
 // Queue expires at the UTC day boundary without rolling into the AM campaign.
 const next=await runRosterRecoveryTick(f.env,d("2026-11-05T00:00:00Z"),f.fetchImpl);
 assert.equal(next.status,"idle");
 assert.equal(f.calls.length,paused);
 const record=await readRosterRecoveryStatus(f.env.CAPTAIN_BUCKET,fp,
   d("2026-11-05T00:00:00Z"));
 assert.equal(record.status,"expired");
 assert.equal(record.campaign,date+"-pm");
});
test("queue rejects invalid or unapproved requests, missing progress and disabled service",async()=>{
 const f=await fixture(),date="2026-11-04",start=d(date+"T17:00:00Z");
 for(const [request,status] of [
   [new Request(recoveryEndpoint),405],
   [new Request(recoveryEndpoint,{method:"POST",headers:{
     Origin:"https://evil.invalid","Content-Type":"application/json"
   },body:JSON.stringify({fingerprint:fp,action:"start"})}),403],
   [new Request(recoveryEndpoint,{method:"POST",headers:{
     Origin:new URL(recoveryEndpoint).origin,"Content-Type":"application/json"
   },body:JSON.stringify({fingerprint:fp,action:"start",period:"am"})}),400],
   [recoveryRequest("f".repeat(64)),403],
 ]){
   assert.equal((await handleAdminRosterRecovery(request,f.env,start)).status,status);
 }
 // An absent progress marker can be queued for the current campaign.
 assert.equal((await handleAdminRosterRecovery(recoveryRequest(),f.env,start)).status,200);
 assert.equal(f.calls.length,0);
 assert.ok(f.store.has(rosterRecoveryKey(fp)));
 await handleAdminRosterRecovery(recoveryRequest(fp,"stop"),f.env,start);
 await runRosterAutoTick(f.env,controller(date+"T14:00:00Z"),f.fetchImpl);
 const count=f.calls.length;
 assert.equal((await handleAdminRosterRecovery(recoveryRequest(),f.env,
   d("2026-11-05T00:05:00Z"))).status,409);
 f.env.ROSTER_AUTO_ENABLED="false";
 assert.equal((await handleAdminRosterRecovery(recoveryRequest(),f.env,start)).status,503);
 assert.equal(f.calls.length,count);
});
test("recovery queue endpoint is protected by the same Cloudflare Access gate",async()=>{
 const f=await fixture(),env={...f.env,MSF_ADMIN_ENABLED:"true",
   CF_ACCESS_TEAM_DOMAIN:"private-losp.cloudflareaccess.com",
   CF_ACCESS_AUD:"a".repeat(64),MSF_ADMIN_EMAILS:"admin@example.test"};
 const response=await handleAdmin(recoveryRequest(),env,f.fetchImpl);
 assert.equal(response.status,403);
 assert.equal(f.calls.length,0);
 assert.equal(f.store.has(rosterRecoveryKey(fp)),false);
 const index=await import("node:fs/promises");
 const workerSource=await index.readFile(new URL("../src/index.js",import.meta.url),"utf8");
 assert.match(workerSource,/runRosterRecoveryTick\(env,controller.scheduledTime\)/);
});

test("guest collection shares the existing cron without blocking LoSP-only GitHub dispatch",async()=>{
 const f=await fixture(),outside="0".repeat(64),github=[];
 f.store.set(GUEST_APPROVAL_KEY,JSON.stringify({version:1,alliances:[
   {fingerprint:outside}
 ]}));
 f.env.ROSTER_GITHUB_DISPATCH_ENABLED="true";
 f.env.ROSTER_GITHUB_DISPATCH_TOKEN="FAKE_GITHUB_ONLY";
 const fakeGithub=async(url)=>{
   github.push(url);return new Response(null,{status:204});
 };
 for(const minute of ["02:00","02:02","02:04"]){
   const r=await runRosterAutoTick(f.env,
     controller("2026-11-04T"+minute+":00Z"),f.fetchImpl,
     {githubFetch:fakeGithub});
   assert.ok(["in-progress","complete-co-members","complete"].includes(r.status));
   assert.equal(r.alliancesProcessed,1);
   assert.ok(r.requestsThisTick<=48);
 }
 assert.ok(f.store.has(completeKey(fp)),"LoSP completion is preserved");
 assert.equal(f.store.has(completeKey(outside)),false,"no invented outside roster");
 assert.equal(github.length,1,"missing guest must not hold the LoSP publication");
 assert.ok(github[0].includes("pull-rosters-r2.yml"));
});


test("full-alliance mode needs one scheduled tick and idles after completion",async()=>{
 const f=await fixture();
 f.env.ROSTER_FULL_COLLECTION_ENABLED="true";
 const first=await runRosterAutoTick(f.env,controller("2026-11-05T02:00:00Z"),f.fetchImpl);
 assert.equal(first.status,"complete");
 assert.equal(first.alliancesProcessed,1);
 assert.ok(first.requestsThisTick<=44);
 const latest=JSON.parse(f.store.get(completeKey(fp)));
 assert.equal(latest.total,3);
 assert.equal(latest.coMembers,2);
 const before=f.calls.length;
 const repeat=await runRosterAutoTick(f.env,controller("2026-11-05T02:01:00Z"),f.fetchImpl);
 assert.equal(repeat.status,"up-to-date");
 assert.equal(repeat.requestsThisTick,0);
 assert.equal(f.calls.length,before);
});

test("full mode can opt into a larger paid-Worker provider budget explicitly",async()=>{
 const f=await fixture();
 f.env.ROSTER_FULL_COLLECTION_ENABLED="true";
 f.env.ROSTER_FULL_COLLECTION_REQUEST_BUDGET="300";
 const res=await runRosterAutoTick(f.env,controller("2026-11-05T14:00:00Z"),f.fetchImpl);
 assert.equal(res.status,"complete");
 assert.ok(res.requestsThisTick>0&&res.requestsThisTick<=300);
});
