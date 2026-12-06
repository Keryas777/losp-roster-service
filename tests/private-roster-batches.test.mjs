import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {Script} from "node:vm";
import worker from "../src/index.js";
import {handleAdmin} from "../src/admin-routes.js";
import {RosterBatchLock} from "../src/roster-batch-lock.js";
import {ROSTER_APPROVAL_KEY} from "../src/roster-sync-preflight.js";
import {CAPTAIN_PREFIX} from "../src/captain-vault.js";
import {BATCH_PREFIX,campaignCompleteKey,handleRosterMicrobatch,getRosterBatchStatus} from "../src/private-roster-batches.js";
import {collectAllianceRosterSample} from "../src/roster-collector.js";
import {handleRosterR2Coverage} from "../src/roster-r2-coverage.js";
import {validAccountLinkTag} from "../src/account-link-provenance.js";

const origin="https://losp-roster-service.deliriousfan7.workers.dev";
const hash=s=>createHash("sha256").update(s).digest("hex");
const fingerprint=hash("aid-zeus");
const otherFinger=hash("aid-kronos");
const users=["A","B","C","D","E"];
const mkMember=(id,isSelf=false,share=true)=>({
 id,...(isSelf?{isSelf:true}:{}),card:{name:"Player "+id,rosterShare:share}
});
const request=(fp=fingerprint,extra={})=>
  new Request(origin+"/admin/api/roster-batch",{method:"POST",
    headers:{Origin:origin,"Content-Type":"application/json"},
    body:JSON.stringify({fingerprint:fp,...extra})});
const statusRequest=fp=>new Request(origin+"/admin/api/roster-batch-status?fingerprint="+fp);
function fixture({noOptout=false,members=users,optOutCount=1,sessionSwitch=false}={}){
 const store=new Map(),logs=[],storage=new Map(),counters={calls:0,revision:0,reorder:false,changedRosters:false,conditionalHits:0,
   membershipVersion:"version1",selfMember:"self"};
 store.set(ROSTER_APPROVAL_KEY,JSON.stringify({version:1,alliances:[
   {name:"Zeus",fingerprint},
   {name:"Kronos",fingerprint:otherFinger}
 ]}));
 const lock=new RosterBatchLock({storage:{
   get:async k=>storage.get(k),put:async(k,v)=>{storage.set(k,v)},
   delete:async k=>{storage.delete(k)}
 }});
 const env={
   CAPTAIN_SESSIONS_ENABLED:"true",CAPTAIN_ENCRYPTION_KEY_HEX:"ab".repeat(32),
   CAPTAIN_BUCKET:{
     get:async k=>store.has(k)?{text:async()=>store.get(k)}:null,
     head:async k=>store.has(k)?{key:k}:null,
     put:async(k,v)=>{store.set(k,v);logs.push(k)},
     delete:async k=>store.delete(k),
     list:async({prefix})=>({objects:prefix===CAPTAIN_PREFIX?
       ["c","d"].map(k=>({key:CAPTAIN_PREFIX+k.repeat(64)})):[],truncated:false})
   },
   CAPTAIN_REFRESH_COORDINATOR:{
     idFromName:k=>k,
     get:key=>({fetch:async req=>{
       assert.equal((await req.json()).action,"access");
       return Response.json({status:"active",accessToken:
         key.includes("c".repeat(64))?"TOKEN_Z":"TOKEN_K"});
     }})
   },
   ROSTER_BATCH_LOCK:{
     idFromName:fp=>fp,get:()=>({fetch:req=>lock.fetch(req)})
   }
 };
 const api=async(url,opts)=>{
   counters.calls++;
   const token=opts.headers.Authorization.split(" ")[1];
   const aid=token==="TOKEN_K"?"aid-kronos":"aid-zeus";
   if(url.endsWith("/alliance/card"))
     return Response.json({data:{id:aid+":"+counters.membershipVersion,name:aid,
       futureField:{unknownKey:"preserved",nested:{enabled:true}}},
       meta:{serverSchema:"opaque",version:77}});
   if(url.endsWith("/alliance/members")){
     const ordered=counters.reorder?[...members].reverse():members;
     const shared=sessionSwitch?["self",...ordered].map((id,i)=>mkMember(
       counters.revision&&i===2?id+"-changed":id,id===counters.selfMember)):
       [mkMember("self",true),...ordered.map((x,i)=>mkMember(
         counters.revision&&i===2?x+"-changed":x))];
     return Response.json({data:[...shared,...(noOptout?[]:Array.from({length:optOutCount},(_,i)=>
       mkMember(i===0?"private":"private"+i,false,false)))],
       meta:{arbitraryProviderField:{deep:"kept"}}});
   }
   if(new URL(url).pathname==="/player/v1/roster"){
     const u=new URL(url),since=u.searchParams.get("since");
     if(since==="2026-10-18")return new Response(null,{status:344});
     const chars=Array.from({length:207},(_,i)=>({
       id:"self_char_"+i,power:220000+i,gear:20,iso8:{class:"striker"}
     }));
     return Response.json({data:chars,meta:{perTotal:207,asOf:"2026-10-18"}});
   }
   if(url.includes("/roster/member/")){
     const u=new URL(url),id=u.pathname.split("/").at(-1);
     assert.notEqual(id,"private");assert.notEqual(id,"self");
     const conditional=u.searchParams.get("since");
     if(conditional==="2026-10-18"&&!counters.changedRosters){
       counters.conditionalHits++;
       return new Response(null,{status:344});
     }
     const page=Number(u.searchParams.get("page")||1);
     const perPage=u.searchParams.has("perPage")?Number(u.searchParams.get("perPage")):207;
     const chars=Array.from({length:207},(_,i)=>({
       id:id+"_c"+i,power:200000+i+(counters.changedRosters?100:0),gear:20,
       iso8:{class:"striker"}
     }));
     const paged=u.searchParams.has("perPage");
     return Response.json({data:chars.slice((page-1)*perPage,page*perPage),
       meta:{...(paged?{page,perPage}:{}),perTotal:207,
         asOf:counters.changedRosters?"2026-10-19":"2026-10-18",
         newProviderMeta:{opaque:"retained"}},
       unexpectedRosterField:{unknown:true}});
   }
   throw Error("Bad provider URL "+url);
 };
 return {store,logs,counters,storage,env,api,lock};
}
test("an automatic alliance batch reads one shared roster within the 24-GET budget",async()=>{
  const members=Array.from({length:11},(_,i)=>"Member"+String(i).padStart(2,"0"));
  const f=fixture({members,noOptout:true}),now=Date.UTC(2026,9,24,17);
  const res=await handleRosterMicrobatch(request(),f.env,f.api,now,{
    campaign:"2026-10-24-pm",tick:"2026-10-24T17:00Z"
  });
  assert.equal(res.status,200);
  const data=await res.json();
  assert.equal(data.savedThisBatch,1);
  assert.equal(data.completed,1);
  assert.equal(data.remaining,10);
  assert.equal(data.status,"in-progress");
  assert.ok(data.requestsThisBatch<=24);
  const saved=[...f.store.keys()].filter(k=>/\/member-[0-9]+\.json$/.test(k));
  assert.equal(saved.length,1);
});
test("a two-player batch persists only complete separate R2 objects and advances after writes",async()=>{
 const f=fixture(),now=Date.UTC(2026,9,18,18);
 const begin=await getRosterBatchStatus(statusRequest(fingerprint),f.env,now);
 assert.equal((await begin.json()).status,"not-started");
 const res=await handleRosterMicrobatch(request(),f.env,f.api,now);
 assert.equal(res.status,200);
 const body=await res.json();
 assert.equal(body.status,"in-progress");
 assert.equal(body.savedThisBatch,2);
 assert.equal(body.charactersThisBatch,414);
 assert.equal(body.completed,2);assert.equal(body.eligibleCoMembers,5);
 assert.equal(body.remaining,3);
 assert.equal(body.pagesThisBatch,2);
 assert.equal(body.publiclyAvailable,false);
 const state=JSON.parse(f.store.get(BATCH_PREFIX+fingerprint+"/progress.json"));
 assert.equal(state.completed,2);
 assert.equal(state.totalEligible,5);
 assert.match(state.membershipDigest,/^[a-f0-9]{64}$/);
 const playerRecords=f.logs.filter(k=>k.includes("/member-"));
 assert.equal(playerRecords.length,2);
 assert.deepEqual(playerRecords.map(k=>k.split("/").at(-1)),["member-0.json","member-1.json"]);
 assert.equal(JSON.parse(f.store.get(playerRecords[0])).characters.length,207);
 assert.equal(f.logs.at(-1),BATCH_PREFIX+fingerprint+"/progress.json");
 assert.doesNotMatch(JSON.stringify(body),/TOKEN_|Player A|_c0/);
});
test("validated microbatch archives every alliance-card and membership JSON field without extra GETs",async()=>{
 const f=fixture(),now=Date.UTC(2026,9,19,14);
 const response=await handleRosterMicrobatch(request(),f.env,f.api,now);
 assert.equal(response.status,200);
 const source=[...f.store.keys()].filter(key=>key.includes("/provider-source/"));
 assert.equal(source.length,5); // card, 2 member checks, 2 full roster responses
 assert.ok(source.every(key=>key.startsWith(BATCH_PREFIX+fingerprint+"/")));
 const card=JSON.parse(f.store.get(source.find(key=>key.endsWith("/alliance-card.json"))));
 assert.equal(card.endpoint,"/player/v1/alliance/card");
 assert.equal(card.providerResponse.data.futureField.nested.enabled,true);
 assert.equal(card.providerResponse.meta.serverSchema,"opaque");
 const members=JSON.parse(f.store.get(source.find(key=>key.endsWith("/members-before.json"))));
 assert.equal(members.providerResponse.meta.arbitraryProviderField.deep,"kept");
 assert.ok(members.providerResponse.data.some(v=>v.id==="private"&&v.card.rosterShare===false));
 const after=JSON.parse(f.store.get(source.find(key=>key.endsWith("/members-after.json"))));
 assert.deepEqual(after.providerResponse,members.providerResponse);
 const firstRoster=JSON.parse(f.store.get(source.find(key=>key.endsWith("/roster-member-0-page-0.json"))));
 assert.equal(firstRoster.endpoint.startsWith("/player/v1/roster/member/"),true);
 assert.equal(firstRoster.httpStatus,200);
 assert.equal(firstRoster.providerResponse.unexpectedRosterField.unknown,true);
 assert.equal(firstRoster.providerResponse.meta.newProviderMeta.opaque,"retained");
 assert.equal(firstRoster.providerResponse.data.length,207);
 assert.equal(f.logs.at(-1),BATCH_PREFIX+fingerprint+"/progress.json");
 assert.equal(f.counters.calls,(await response.clone().json()).requestsThisBatch);
 assert.doesNotMatch(await response.text(),/futureField|private-provider-source|TOKEN_|arbitraryProviderField/);
 const data=[...f.store.entries()].filter(([key])=>key.includes("/member-"));
 assert.equal(data.length,2);
 assert.ok(data.every(([,raw])=>!JSON.parse(raw).characters.some(c=>c.id==="private")));
});
test("manual resume skips previous members and reaches 'complete-co-members' after 3 batches",async()=>{
 const f=fixture(),now=Date.UTC(2026,9,18,18);
 for(const expected of [2,4,5]){
   const res=await handleRosterMicrobatch(request(),f.env,f.api,now+expected*1000);
   assert.equal(res.status,200);
   const body=await res.json();
   assert.equal(body.completed,expected);
   assert.equal(body.remaining,5-expected);
   assert.equal(body.status,expected===5?"complete-co-members":"in-progress");
 }
 const saved=[...f.store.keys()].filter(k=>k.includes("/member-"));
 assert.equal(saved.length,5);
 assert.deepEqual(saved.map(k=>JSON.parse(f.store.get(k)).name),
   users.map(x=>"Player "+x));
 const callsBefore=f.counters.calls;
 const res=await handleRosterMicrobatch(request(),f.env,f.api,now+12000);
 assert.equal((await res.json()).status,"complete-co-members");
 assert.equal(f.counters.calls,callsBefore);
});
test("upstream member reordering does not duplicate or skip players between batches",async()=>{
 const f=fixture(),now=Date.UTC(2026,9,18,18);
 const first=await handleRosterMicrobatch(request(),f.env,f.api,now);
 assert.equal(first.status,200);
 f.counters.reorder=true;
 const second=await handleRosterMicrobatch(request(),f.env,f.api,now+60000);
 assert.equal(second.status,200);
 assert.equal((await second.json()).completed,4);
 const stored=[...f.store.keys()].filter(k=>k.includes("/member-"));
 assert.deepEqual(stored.map(k=>JSON.parse(f.store.get(k)).name),
   ["Player A","Player B","Player C","Player D"]);
});
test("completed baseline refresh uses one since/344 call per unchanged member",async()=>{
 const f=fixture(),now=Date.UTC(2026,9,18,18);
 for(const expected of [2,4,5]){
   const a=await handleRosterMicrobatch(request(),f.env,f.api,now+expected*1000);
   assert.equal((await a.json()).completed,expected);
 }
 const oldState=JSON.parse(f.store.get(BATCH_PREFIX+fingerprint+"/progress.json"));
 const res=await handleRosterMicrobatch(request(fingerprint,{refresh:true}),f.env,f.api,now+3600000);
 assert.equal(res.status,200);
 const data=await res.json();
 assert.equal(data.unchangedThisBatch,2);
 assert.equal(data.pagesThisBatch,0);
 assert.equal(data.savedThisBatch,2);
 assert.equal(f.counters.conditionalHits,2);
 const refreshed=JSON.parse(f.store.get(BATCH_PREFIX+fingerprint+"/progress.json"));
 assert.notEqual(refreshed.runId,oldState.runId);
 assert.equal(refreshed.baseline.runId,oldState.runId);
 assert.equal(refreshed.completed,2);
 const newRecords=[...f.store.keys()].filter(k=>k.includes("/"+refreshed.runId+"/member-"));
 assert.equal(newRecords.length,2);
 assert.equal(JSON.parse(f.store.get(newRecords[0])).characters.length,207);
 assert.ok(f.counters.calls<40);
});
test("since returns changed roster: fetch full result once, never preserve stale cached power",async()=>{
 const f=fixture(),now=Date.UTC(2026,9,18,18);
 for(const expected of [2,4,5])await handleRosterMicrobatch(request(),f.env,f.api,now+expected*1000);
 f.counters.changedRosters=true;
 const res=await handleRosterMicrobatch(request(fingerprint,{refresh:true}),f.env,f.api,now+7200000);
 assert.equal(res.status,200);
 const result=await res.json();
 assert.equal(result.unchangedThisBatch,0);
 assert.equal(result.pagesThisBatch,2);
 assert.equal(result.charactersThisBatch,414);
 const next=JSON.parse(f.store.get(BATCH_PREFIX+fingerprint+"/progress.json"));
 const newObj=JSON.parse(f.store.get(BATCH_PREFIX+fingerprint+"/"+next.runId+"/member-0.json"));
 assert.equal(newObj.characters[0].power,200100);
});
test("refresh cannot start with incomplete baseline or changed membership",async()=>{
 const f=fixture();
 const invalid=await handleRosterMicrobatch(request(fingerprint,{refresh:true}),f.env,f.api);
 assert.equal(invalid.status,409);
 assert.equal((await invalid.json()).status,"refresh-requires-complete-run");
 for(const expected of [2,4,5])await handleRosterMicrobatch(request(),f.env,f.api);
 const before=f.store.get(BATCH_PREFIX+fingerprint+"/progress.json");
 const countBefore=f.counters.calls;
 f.counters.revision=1;
 const changed=await handleRosterMicrobatch(request(fingerprint,{refresh:true}),f.env,f.api);
 assert.equal(changed.status,409);
 assert.equal((await changed.json()).status,"membership-changed-restart-required");
 assert.equal(f.store.get(BATCH_PREFIX+fingerprint+"/progress.json"),before);
 assert.ok(f.counters.calls-countBefore<=4);
});
test("a change in roster membership blocks resume and preserves old progress",async()=>{
 const f=fixture();
 assert.equal((await handleRosterMicrobatch(request(),f.env,f.api)).status,200);
 const progressBefore=f.store.get(BATCH_PREFIX+fingerprint+"/progress.json");
 f.counters.revision=1;
 const res=await handleRosterMicrobatch(request(),f.env,f.api);
 assert.equal(res.status,409);
 assert.equal((await res.json()).status,"membership-changed-restart-required");
 assert.equal(f.store.get(BATCH_PREFIX+fingerprint+"/progress.json"),progressBefore);
 assert.equal([...f.store.keys()].filter(k=>k.includes("/member-")).length,2);
});
test("an automatic run restarts when the selected collector account changes between passes",async()=>{
 const f=fixture({members:["A","B","C"],noOptout:true,sessionSwitch:true});
 const stateKey=BATCH_PREFIX+fingerprint+"/progress.json";
 const campaign="2026-10-25-pm";
 const run=minute=>{
   const stamp="2026-10-25T14:"+String(minute).padStart(2,"0")+"Z";
   return handleRosterMicrobatch(request(),f.env,f.api,Date.parse(stamp),{
     campaign,tick:stamp
   });
 };
 assert.equal((await run(0)).status,200);
 const first=JSON.parse(f.store.get(stateKey));
 assert.equal(first.completed,1);
 f.counters.selfMember="A";
 const changed=await run(2);
 assert.equal((await changed.json()).status,"membership-restart-scheduled");
 const pending=JSON.parse(f.store.get(stateKey));
 assert.equal(pending.runId,first.runId);
 assert.equal(pending.autoRestartPending,true);
 const fresh=await run(4);
 assert.equal(fresh.status,200);
 const next=JSON.parse(f.store.get(stateKey));
 assert.notEqual(next.runId,first.runId);
 assert.equal(next.membershipVersion,"version1");
 assert.equal(next.completed,1);
});
test("an unchanged member list with a new provider membership version restarts safely",async()=>{
 const f=fixture({members:["A","B","C"],noOptout:true});
 const stateKey=BATCH_PREFIX+fingerprint+"/progress.json";
 const campaign="2026-10-25-pm";
 const run=minute=>{
   const stamp="2026-10-25T14:"+String(minute).padStart(2,"0")+"Z";
   return handleRosterMicrobatch(request(),f.env,f.api,Date.parse(stamp),{
     campaign,tick:stamp
   });
 };
 assert.equal((await run(0)).status,200);
 const first=JSON.parse(f.store.get(stateKey));
 f.counters.membershipVersion="version2";
 const changed=await run(2);
 assert.equal((await changed.json()).status,"membership-restart-scheduled");
 assert.equal(JSON.parse(f.store.get(stateKey)).runId,first.runId);
 const fresh=await run(4);
 assert.equal(fresh.status,200);
 const next=JSON.parse(f.store.get(stateKey));
 assert.notEqual(next.runId,first.runId);
 assert.equal(next.membershipVersion,"version2");
});
test("automatic PM campaign restarts cleanly on changed membership and keeps old receipts",async()=>{
 const f=fixture({members:["A","B","C"],noOptout:true});
 const stateKey=BATCH_PREFIX+fingerprint+"/progress.json";
 const completeKey=BATCH_PREFIX+fingerprint+"/latest-complete.json";
 const am="2026-10-25-am",pm="2026-10-25-pm";
 const run=async(campaign,minute)=>{
   const hour=campaign===am?"02":"14";
   const stamp="2026-10-25T"+hour+":"+String(minute).padStart(2,"0")+"Z";
   return handleRosterMicrobatch(request(),f.env,f.api,Date.parse(stamp),{
     campaign,tick:stamp
   });
 };
 // Preserve the last successfully published AM generation while repairing PM.
 for(const minute of [0,2,4,6])
   assert.equal((await run(am,minute)).status,200);
 const morningReceipt=f.store.get(campaignCompleteKey(fingerprint,am));
 assert.ok(morningReceipt);
 const originalManifest=f.store.get(completeKey);
 assert.equal((await run(pm,0)).status,200);
 const partial=JSON.parse(f.store.get(stateKey));
 assert.equal(partial.completed,1);
 const oldSnapshot=BATCH_PREFIX+fingerprint+"/"+partial.runId+"/member-0.json";
 assert.ok(f.store.has(oldSnapshot));
 f.counters.revision=1; // An alliance member changes during the PM campaign.
 const before=f.counters.calls;
 const blocked=await run(pm,2);
 assert.equal(blocked.status,200);
 assert.equal((await blocked.json()).status,"membership-restart-scheduled");
 assert.ok(f.counters.calls-before<=24,"The changed tick must not retry a second full batch");
 const scheduled=JSON.parse(f.store.get(stateKey));
 assert.equal(scheduled.runId,partial.runId);
 assert.equal(scheduled.completed,1);
 assert.equal(scheduled.autoRestartCount,1);
 assert.equal(scheduled.autoRestartPending,true);
 assert.equal(f.store.get(completeKey),originalManifest);
 assert.equal(f.store.get(campaignCompleteKey(fingerprint,am)),morningReceipt);
 assert.equal(f.store.has(campaignCompleteKey(fingerprint,pm)),false);
 const resumed=await run(pm,4);
 assert.equal(resumed.status,200);
 const fresh=JSON.parse(f.store.get(stateKey));
 assert.notEqual(fresh.runId,partial.runId);
 assert.notEqual(fresh.membershipDigest,partial.membershipDigest);
 assert.equal(fresh.completed,1);
 assert.equal(fresh.autoRestartCount,1);
 assert.equal(fresh.autoRestartPending,undefined);
 assert.equal(fresh.baseline,undefined,"A changed member must never reuse the AM baseline");
 assert.ok(f.store.has(oldSnapshot),"Previous snapshot remains isolated for R2 retention");
 for(const minute of [6,8,10])assert.equal((await run(pm,minute)).status,200);
 const pmReceipt=JSON.parse(f.store.get(campaignCompleteKey(fingerprint,pm)));
 assert.equal(pmReceipt.progress.runId,fresh.runId);
 assert.equal(pmReceipt.progress.selfCompleted,true);
 assert.equal(pmReceipt.manifest.total,4);
 assert.equal(pmReceipt.manifest.includesPersonal,true);
 assert.equal(f.store.get(campaignCompleteKey(fingerprint,am)),morningReceipt);
 assert.equal(JSON.parse(f.store.get(completeKey)).runId,fresh.runId);
});
test("membership change at personal-roster finalization also schedules a fresh automatic run",async()=>{
 const f=fixture({members:["A","B","C"],noOptout:true});
 const campaign="2026-10-25-pm",stateKey=BATCH_PREFIX+fingerprint+"/progress.json";
 const run=minute=>{
   const stamp="2026-10-25T14:"+String(minute).padStart(2,"0")+"Z";
   return handleRosterMicrobatch(request(),f.env,f.api,Date.parse(stamp),{
     campaign,tick:stamp
   });
 };
 for(const minute of [0,2,4])assert.equal((await run(minute)).status,200);
 const completedCoMembers=JSON.parse(f.store.get(stateKey));
 assert.equal(completedCoMembers.completed,3);
 assert.equal(completedCoMembers.selfCompleted,false);
 f.counters.revision=1;
 const res=await run(6);
 assert.equal(res.status,200);
 assert.equal((await res.json()).status,"membership-restart-scheduled");
 assert.equal(f.store.has(campaignCompleteKey(fingerprint,campaign)),false);
 assert.equal(JSON.parse(f.store.get(stateKey)).autoRestartPending,true);
 const fresh=await run(8);
 assert.equal(fresh.status,200);
 const newState=JSON.parse(f.store.get(stateKey));
 assert.notEqual(newState.runId,completedCoMembers.runId);
 assert.equal(newState.completed,1);
 assert.equal(newState.autoRestartCount,1);
});
test("automatic membership restart is capped and a third revision fails closed",async()=>{
 const f=fixture({members:["A","B","C"],noOptout:true});
 const campaign="2026-10-25-pm",stateKey=BATCH_PREFIX+fingerprint+"/progress.json";
 const run=minute=>{
   const stamp="2026-10-25T14:"+String(minute).padStart(2,"0")+"Z";
   return handleRosterMicrobatch(request(),f.env,f.api,Date.parse(stamp),{
     campaign,tick:stamp
   });
 };
 assert.equal((await run(0)).status,200);
 f.counters.revision=1;
 assert.equal((await (await run(2)).json()).status,"membership-restart-scheduled");
 assert.equal((await run(4)).status,200);
 f.counters.revision=0;
 assert.equal((await (await run(6)).json()).status,"membership-restart-scheduled");
 assert.equal((await run(8)).status,200);
 f.counters.revision=1;
 const failed=await run(10);
 assert.equal(failed.status,409);
 assert.equal((await failed.json()).status,"membership-changed-restart-required");
 const state=JSON.parse(f.store.get(stateKey));
 assert.equal(state.autoRestartCount,2);
 assert.equal(state.autoRestartPending,undefined);
 assert.equal(state.completed,1);
 assert.equal(f.store.has(campaignCompleteKey(fingerprint,campaign)),false);
});
test("pre-v2 completed rosters are not reused as a provenance-bound baseline",async()=>{
 const f=fixture({members:["A","B"],noOptout:true});
 f.env.ROSTER_FULL_COLLECTION_ENABLED="true";
 const run=day=>handleRosterMicrobatch(request(),f.env,f.api,
   Date.parse("2026-10-"+day+"T02:00:00Z"),{
     campaign:"2026-10-"+day+"-am",tick:"2026-10-"+day+"T02:00:00Z"
   });
 assert.equal((await run("25")).status,200);
 const manifestKey=BATCH_PREFIX+fingerprint+"/latest-complete.json";
 const legacy=JSON.parse(f.store.get(manifestKey));
 delete legacy.membershipVersion;
 delete legacy.memberBindingVersion;
 delete legacy.membershipContextTag;
 delete legacy.memberBindings;
 f.store.set(manifestKey,JSON.stringify(legacy));
 f.counters.conditionalHits=0;
 assert.equal((await run("26")).status,200);
 assert.equal(f.counters.conditionalHits,0,
   "a baseline without the exact account-link context must be fetched anew");
});
test("explicit restart after a membership revision creates an isolated run",async()=>{
 const f=fixture();
 const first=await handleRosterMicrobatch(request(),f.env,f.api);
 assert.equal(first.status,200);
 const former=JSON.parse(f.store.get(BATCH_PREFIX+fingerprint+"/progress.json"));
 f.counters.revision=1;
 const redo=await handleRosterMicrobatch(request(fingerprint,{restart:true}),f.env,f.api);
 assert.equal(redo.status,200);
 const next=JSON.parse(f.store.get(BATCH_PREFIX+fingerprint+"/progress.json"));
 assert.notEqual(next.runId,former.runId);
 assert.notEqual(next.membershipDigest,former.membershipDigest);
 assert.equal(next.completed,2);
});
test("expired progress refuses silent resume, offers explicit restart",async()=>{
 const f=fixture(),now=Date.UTC(2026,9,18,18);
 await handleRosterMicrobatch(request(),f.env,f.api,now);
 const future=now+8*86400000;
 const expired=await handleRosterMicrobatch(request(),f.env,f.api,future);
 assert.equal(expired.status,409);
 assert.equal((await expired.json()).status,"expired-restart-required");
 const fresh=await handleRosterMicrobatch(request(fingerprint,{restart:true}),f.env,f.api,future);
 assert.equal(fresh.status,200);
});
test("alliance mutex blocks concurrent claims and requires correct holder to release",async()=>{
 const f=fixture();
 const req=(action,holder)=>new Request("https://internal/",{method:"POST",
   body:JSON.stringify({action,holder,fingerprint}),headers:{"Content-Type":"application/json"}});
 const holder1="11111111-1111-4111-8111-111111111111";
 const holder2="22222222-2222-4222-8222-222222222222";
 assert.equal((await(await f.lock.fetch(req("acquire",holder1))).json()).status,"acquired");
 const refused=await f.lock.fetch(req("acquire",holder2));
 assert.equal(refused.status,409);
 assert.equal((await(await f.lock.fetch(req("release",holder2))).json()).status,"released");
 assert.equal((await f.lock.fetch(req("acquire",holder2))).status,409);
 await f.lock.fetch(req("release",holder1));
 assert.equal((await(await f.lock.fetch(req("acquire",holder2))).json()).status,"acquired");
});
test("separate alliance progress keys cannot cross-contaminate",async()=>{
 const f=fixture();
 assert.equal((await handleRosterMicrobatch(request(fingerprint),f.env,f.api)).status,200);
 assert.equal((await handleRosterMicrobatch(request(otherFinger),f.env,f.api)).status,200);
 const first=JSON.parse(f.store.get(BATCH_PREFIX+fingerprint+"/progress.json"));
 const second=JSON.parse(f.store.get(BATCH_PREFIX+otherFinger+"/progress.json"));
 assert.notEqual(first.runId,second.runId);
 assert.equal(first.completed,2);assert.equal(second.completed,2);
});
test("foreign Origin, unknown fingerprint, forged admin and public access fail closed",async()=>{
 const f=fixture();
 const foreign=new Request(origin+"/admin/api/roster-batch",{method:"POST",
   headers:{"Content-Type":"application/json","Origin":"https://evil.example"},
   body:JSON.stringify({fingerprint})});
 assert.equal((await handleRosterMicrobatch(foreign,f.env,f.api)).status,403);
 assert.equal((await handleRosterMicrobatch(request("f".repeat(64)),f.env,f.api)).status,403);
 const unauthorized=await handleAdmin(request(),{
   ...f.env,MSF_ADMIN_ENABLED:"true",
   CF_ACCESS_TEAM_DOMAIN:"test.cloudflareaccess.com",
   CF_ACCESS_AUD:"a".repeat(64),MSF_ADMIN_EMAILS:"admin@example.test"
 },f.api);
 assert.equal(unauthorized.status,403);
 assert.equal((await worker.fetch(new Request(origin+"/api/rosters"),f.env)).status,404);
 assert.equal(f.counters.calls,0);
 const js=await readFile(new URL("../public/admin-roster-preflight.js",import.meta.url),"utf8");
 assert.doesNotThrow(()=>new Script(js));
 assert.doesNotMatch(js,/localStorage|sessionStorage|innerHTML|indexedDB/);
});

test("automatic campaign finalizes only after the captain personal roster and all co-members",async()=>{
 const f=fixture({noOptout:true}),now=Date.UTC(2026,9,18,18);
 const internal=i=>({campaign:"2026-10-18-pm",tick:"2026-10-18T"+(16+i)+":00Z"});
 for(let expected=1;expected<=5;expected++){
   const response=await handleRosterMicrobatch(request(),f.env,f.api,
     now+expected*1000,internal(expected));
   assert.equal(response.status,200);
   assert.equal((await response.json()).completed,expected);
 }
 const pointer=BATCH_PREFIX+fingerprint+"/latest-complete.json";
 assert.equal(f.store.has(pointer),false);
 const selfRes=await handleRosterMicrobatch(request(),f.env,f.api,now+11000,internal(8));
 assert.equal(selfRes.status,200);
 const selfBody=await selfRes.json();
 assert.equal(selfBody.status,"complete");
 assert.equal(selfBody.personalRosterCollected,true);
 assert.equal(selfBody.personalRoster,true);
 const manifest=JSON.parse(f.store.get(pointer));
 assert.equal(manifest.total,6);
 assert.equal(manifest.coMembers,5);
 assert.equal(manifest.includesPersonal,true);
 const selfRecord=JSON.parse(f.store.get(BATCH_PREFIX+fingerprint+"/"+manifest.runId+"/member-self.json"));
 assert.equal(validAccountLinkTag(manifest.collectorSessionTag),true);
 assert.equal(Object.hasOwn(selfRecord,"collectorSessionTag"),false);
 assert.equal(selfRecord.characters.length,207);
 assert.equal(selfRecord.volatileMemberId,"self");
 const selfRawKey=[...f.store.keys()].find(key=>key.endsWith("/roster-self-page-0.json"));
 assert.ok(selfRawKey);
 const selfRaw=JSON.parse(f.store.get(selfRawKey));
 assert.equal(selfRaw.providerResponse.meta.perTotal,207);
 assert.equal(selfRaw.providerResponse.data.length,207);
 const reRun=await handleRosterMicrobatch(request(),f.env,f.api,now+12000,internal(8));
 assert.equal((await reRun.json()).status,"already-processed-tick");
});


test("24-person alliance completes via 1-member Cron slices without exceeding 24 upstream GET",async()=>{
 const members=Array.from({length:23},(_,i)=>"m"+String(i).padStart(2,"0"));
 const f=fixture({members,noOptout:true});
 const origin=Date.UTC(2026,9,25,2,0,0);
 let completed=false;
 for(let i=0;i<24;i++){
   const now=origin+i*60000;
   const stamp=new Date(now).toISOString().slice(0,16)+"Z";
   let used=0;
   const bounded=async(url,opts)=>{
     used++;
     if(used>24)throw Error("scopely-invocation-limit");
     return f.api(url,opts);
   };
   const r=await handleRosterMicrobatch(request(),f.env,bounded,now,{
     campaign:"2026-10-25-am",tick:stamp
   });
   assert.equal(r.status,200,"slice "+i+" must not exhaust the bounded budget");
   const result=await r.json();
   assert.ok(used>0&&used<=24);
   if(i<23)assert.ok(["in-progress","complete-co-members"].includes(result.status));
   else {
     assert.equal(result.status,"complete");
     completed=true;
   }
 }
 assert.equal(completed,true);
 const pointer=JSON.parse(f.store.get(BATCH_PREFIX+fingerprint+"/latest-complete.json"));
 assert.equal(pointer.total,24);
 assert.equal(pointer.coMembers,23);
 assert.equal(pointer.coverage,"all-members");
 assert.ok(f.store.has(BATCH_PREFIX+fingerprint+"/"+pointer.runId+"/member-self.json"));
 for(let i=0;i<23;i++)
   assert.ok(f.store.has(BATCH_PREFIX+fingerprint+"/"+pointer.runId+"/member-"+i+".json"));
});
test("Hadès: all 23 co-members opt out, but authorized captain roster is archived",async()=>{
 const f=fixture({members:[],optOutCount:23});
 const at=Date.UTC(2026,9,25,2,15);
 const upstream=[];
 const provider=async(url,options)=>{
   upstream.push(url);
   return f.api(url,options);
 };
 const r=await handleRosterMicrobatch(request(),f.env,provider,at,{
   campaign:"2026-10-25-am",tick:"2026-10-25T02:15Z"
 });
 assert.equal(r.status,200);
 const payload=await r.json();
 assert.equal(payload.status,"partial-consent");
 assert.equal(payload.personalRosterCollected,true);
 assert.equal(payload.savedThisBatch,1);
 assert.equal(upstream.some(x=>x.includes("/roster/member/")),false,
   "The 23 non-sharing teammates must never be queried");
 const pointer=JSON.parse(f.store.get(BATCH_PREFIX+fingerprint+"/latest-complete.json"));
 assert.equal(pointer.total,1);
 assert.equal(pointer.observedMembers,24);
 assert.equal(pointer.coMembers,0);
 assert.equal(pointer.coverage,"authorized-only");
 assert.equal(pointer.notSharedCount,23);
 assert.ok(f.store.has(BATCH_PREFIX+fingerprint+"/"+pointer.runId+"/member-self.json"));
 const check=(await(await handleRosterR2Coverage(
   new Request(origin+"/admin/api/roster-r2-coverage?fingerprint="+fingerprint),
   f.env,at)).json()).alliances[0];
 assert.equal(check.progress.status,"partial-consent");
 assert.equal(check.progress.eligibleCoMembers,0);
 assert.equal(check.manifest.verified,true);
 assert.equal(check.manifest.files.checked,1);
 assert.equal(check.manifest.files.missing,0);
});
test("local invocation budget is not misreported as Scopely network failure",async()=>{
 const f=fixture({members:["A"],noOptout:true});
 let calls=0;
 const exceeded=async(url,opts)=>{
   calls++;
   if(calls>1)throw Error("scopely-invocation-limit");
   return f.api(url,opts);
 };
 const first=await collectAllianceRosterSample("TOKEN_Z",exceeded,{
   maxMembers:1,preferSinglePage:true,requireCurrentMembership:true
 });
 assert.equal(first.status,"request-budget");
 const lost=await collectAllianceRosterSample("TOKEN_Z",async()=>{
   throw Error("real-network-error");
 },{maxMembers:1});
 assert.equal(lost.status,"network-error");
});


test("each completed AM/PM campaign keeps its own receipt after newer mutable pointers overwrite",async()=>{
 const f=fixture({members:["A","B"],noOptout:true});
 async function collect(day,period,base){
   const campaign=day+"-"+period;
   for(let i=0;i<3;i++){
     const when=base+i*60000;
     const response=await handleRosterMicrobatch(request(),f.env,f.api,when,{
       campaign,tick:new Date(when).toISOString().slice(0,16)+"Z"
     });
     assert.equal(response.status,200);
     if(i===2)assert.equal((await response.json()).status,"complete");
   }
 }
 await collect("2026-10-26","pm",Date.UTC(2026,9,26,14));
 const firstKey=campaignCompleteKey(fingerprint,"2026-10-26-pm");
 const firstRaw=f.store.get(firstKey);
 assert.ok(firstRaw,"The first campaign has a durable R2 completion receipt");
 const first=JSON.parse(firstRaw);
 assert.equal(first.version,1);
 assert.equal(first.progress.campaign,"2026-10-26-pm");
 assert.equal(first.progress.selfCompleted,true);
 assert.equal(first.progress.completed,2);
 assert.equal(first.manifest.total,3);
 assert.equal(first.manifest.coMembers,2);
 assert.equal(first.manifest.includesPersonal,true);
 assert.ok(f.store.has(BATCH_PREFIX+fingerprint+"/"+first.manifest.runId+"/member-self.json"));
 await collect("2026-10-27","am",Date.UTC(2026,9,27,2));
 assert.equal(f.store.get(firstKey),firstRaw,
   "Starting and completing a newer campaign cannot touch the prior receipt");
 const second=JSON.parse(f.store.get(campaignCompleteKey(fingerprint,"2026-10-27-am")));
 assert.equal(second.progress.campaign,"2026-10-27-am");
 assert.notEqual(second.progress.runId,first.progress.runId);
 const latest=JSON.parse(f.store.get(BATCH_PREFIX+fingerprint+"/latest-complete.json"));
 assert.equal(latest.runId,second.manifest.runId);
 assert.equal(latest.membershipDigest,second.manifest.membershipDigest);
 assert.equal(second.manifest.collectorSessionTag,undefined);
 assert.equal(second.manifest.memberBindings,undefined);
 assert.equal(JSON.parse(f.store.get(BATCH_PREFIX+fingerprint+"/progress.json")).campaign,
   "2026-10-27-am");
 assert.ok(f.store.has(BATCH_PREFIX+fingerprint+"/"+first.manifest.runId+"/member-0.json"));
});
test("a failed R2 completion receipt write never publishes mutable completed pointers",async()=>{
 const f=fixture({members:["A"],noOptout:true});
 const begin=Date.UTC(2026,9,26,14);
 const start=await handleRosterMicrobatch(request(),f.env,f.api,begin,{
   campaign:"2026-10-26-pm",tick:"2026-10-26T14:00Z"
 });
 assert.equal(start.status,200);
 const bucket=f.env.CAPTAIN_BUCKET,put=bucket.put;
 bucket.put=async(key,value,options)=>{
   if(key===campaignCompleteKey(fingerprint,"2026-10-26-pm"))
     throw Error("R2 simulated write outage");
   return put(key,value,options);
 };
 const complete=await handleRosterMicrobatch(request(),f.env,f.api,begin+60000,{
   campaign:"2026-10-26-pm",tick:"2026-10-26T14:01Z"
 });
 assert.equal(complete.status,503);
 assert.equal(f.store.has(BATCH_PREFIX+fingerprint+"/latest-complete.json"),false);
 assert.equal(JSON.parse(f.store.get(BATCH_PREFIX+fingerprint+"/progress.json")).selfCompleted,
   false);
 bucket.put=put;
 const recovered=await handleRosterMicrobatch(request(),f.env,f.api,begin+120000,{
   campaign:"2026-10-26-pm",tick:"2026-10-26T14:02Z"
 });
 assert.equal(recovered.status,200);
 assert.ok(f.store.has(campaignCompleteKey(fingerprint,"2026-10-26-pm")));
});

test("full mode archives an entire 24-member alliance and captain in one pass",async()=>{
 const members=Array.from({length:23},(_,i)=>"m"+String(i).padStart(2,"0"));
 const f=fixture({members,noOptout:true});
 f.env.ROSTER_FULL_COLLECTION_ENABLED="true";
 const now=Date.UTC(2026,10,5,2,0,0),tick="2026-11-05T02:00Z";
 let used=0;
 const bounded=async(url,opts)=>{
   if(used>=44)throw Error("scopely-invocation-limit");
   used++;return f.api(url,opts);
 };
 bounded.remainingRequests=()=>44-used;
 const res=await handleRosterMicrobatch(request(),f.env,bounded,now,{
   campaign:"2026-11-05-am",tick
 });
 assert.equal(res.status,200);
 const body=await res.json();
 assert.equal(body.status,"complete");
 assert.equal(body.completed,23);
 assert.equal(body.personalRosterCollected,true);
 assert.ok(used<=44);
 const latest=JSON.parse(f.store.get(BATCH_PREFIX+fingerprint+"/latest-complete.json"));
 assert.equal(latest.total,24);
 assert.equal(latest.coMembers,23);
 assert.equal(latest.memberBindingVersion,2,
   "the real provider shape with omitted non-self isSelf flags still yields v2 provenance");
 assert.equal(latest.memberBindings.length,24);
 assert.equal(latest.memberBindings.filter(x=>x.index==="self").length,1);
 for(let i=0;i<23;i++)
   assert.ok(f.store.has(BATCH_PREFIX+fingerprint+"/"+latest.runId+"/member-"+i+".json"));
 assert.ok(f.store.has(BATCH_PREFIX+fingerprint+"/"+latest.runId+"/member-self.json"));
});

test("full mode keeps the verified AM prefix when PM finishes the same run",async()=>{
 const members=Array.from({length:23},(_,i)=>"m"+String(i).padStart(2,"0"));
 const f=fixture({members,noOptout:true});
 f.env.ROSTER_FULL_COLLECTION_ENABLED="true";
 const bounded=limit=>{
   let used=0;
   const fn=async(url,opts)=>{
     if(used>=limit)throw Error("scopely-invocation-limit");
     used++;return f.api(url,opts);
   };
   fn.remainingRequests=()=>limit-used;
   return fn;
 };
 const am=await handleRosterMicrobatch(request(),f.env,bounded(12),
   Date.UTC(2026,10,5,2,0),{campaign:"2026-11-05-am",tick:"2026-11-05T02:00Z"});
 assert.equal(am.status,200);
 const partial=await am.json();
 assert.equal(partial.status,"in-progress");
 assert.ok(partial.completed>0&&partial.completed<23,JSON.stringify(partial));
 const progressKey=BATCH_PREFIX+fingerprint+"/progress.json";
 const saved=JSON.parse(f.store.get(progressKey));
 assert.equal(saved.campaign,"2026-11-05-am");
 const first=Array.from({length:saved.completed},(_,i)=>
   f.store.get(BATCH_PREFIX+fingerprint+"/"+saved.runId+"/member-"+i+".json"));
 const previousCalls=f.counters.calls;
 const pm=await handleRosterMicrobatch(request(),f.env,bounded(44),
   Date.UTC(2026,10,5,14,0),{campaign:"2026-11-05-pm",tick:"2026-11-05T14:00Z"});
 assert.equal(pm.status,200);
 const finished=await pm.json();
 assert.equal(finished.status,"complete");
 assert.equal(finished.completed,23);
 const finalState=JSON.parse(f.store.get(progressKey));
 assert.equal(finalState.runId,saved.runId);
 assert.equal(finalState.campaign,"2026-11-05-am",
   "no silent PM restart of an unfinished AM generation");
 for(let i=0;i<first.length;i++)
   assert.equal(f.store.get(BATCH_PREFIX+fingerprint+"/"+saved.runId+"/member-"+i+".json"),first[i]);
 assert.ok(f.counters.calls>previousCalls);
 const receipt=JSON.parse(f.store.get(campaignCompleteKey(fingerprint,"2026-11-05-am")));
 assert.equal(receipt.manifest.total,24);
});

test("full mode persists a verified prefix when 472 forces multi-page rosters",async()=>{
 const members=Array.from({length:23},(_,i)=>"m"+String(i).padStart(2,"0"));
 const f=fixture({members,noOptout:true});
 f.env.ROSTER_FULL_COLLECTION_ENABLED="true";
 const provider=async(url,opts)=>{
   if(url.includes("/roster/member/")&&
      !new URL(url).searchParams.has("page"))
     return new Response(null,{status:472});
   return f.api(url,opts);
 };
 const bounded=limit=>{
   let used=0;
   const fn=async(url,opts)=>{
     if(used>=limit)throw Error("scopely-invocation-limit");
     used++;return provider(url,opts);
   };
   fn.remainingRequests=()=>limit-used;
   return fn;
 };
 const first=await handleRosterMicrobatch(request(),f.env,bounded(44),
   Date.UTC(2026,10,5,2,0),{campaign:"2026-11-05-am",tick:"2026-11-05T02:00Z"});
 assert.equal(first.status,200);
 const a=await first.json();
 assert.equal(a.status,"in-progress");
 assert.ok(a.completed>0&&a.completed<23,JSON.stringify(a));
 const original=JSON.parse(f.store.get(BATCH_PREFIX+fingerprint+"/progress.json"));
 const saved=f.store.get(BATCH_PREFIX+fingerprint+"/"+original.runId+"/member-0.json");
 const next=await handleRosterMicrobatch(request(),f.env,bounded(44),
   Date.UTC(2026,10,5,2,1),{campaign:"2026-11-05-am",tick:"2026-11-05T02:01Z"});
 assert.equal(next.status,200);
 const b=await next.json();
 assert.equal(b.status,"complete");
 assert.equal(b.completed,23);
 const finished=JSON.parse(f.store.get(BATCH_PREFIX+fingerprint+"/latest-complete.json"));
 assert.equal(finished.runId,original.runId);
 assert.equal(finished.total,24);
 assert.equal(f.store.get(BATCH_PREFIX+fingerprint+"/"+original.runId+"/member-0.json"),saved);
});
