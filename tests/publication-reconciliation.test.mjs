import {test} from "node:test";
import assert from "node:assert/strict";
import {publicationAllianceKey,rosterPublicationProof,infoPublicationProof,
  nextPublicationAttempt,reconcileRosterPublications}
  from "../src/roster-publication-reconciliation.js";
import {collectionRetry} from "../src/collection-retry-policy.js";
import {RosterBatchLock} from "../src/roster-batch-lock.js";
const now=Date.parse("2026-12-19T00:00:00Z"), campaign="2026-12-18-pm";
const capture="2026-12-18T14:15:00Z";
const receipt=fp=>({version:1,campaign,progress:{fingerprint:fp,campaign,
  selfCompleted:true,completed:22,totalEligible:22,observedMembers:24,
  runId:"11111111-1111-4111-8111-111111111111",membershipDigest:"a".repeat(64)},
  manifest:{fingerprint:fp,runId:"11111111-1111-4111-8111-111111111111",
    membershipDigest:"a".repeat(64),coMembers:22,total:23,includesPersonal:true,
    capturedAt:capture,expiresAt:"2026-12-25T14:00:00Z"}});
test("proof is per alliance and requires both checkpoint and capture",()=>{
 const r=receipt("a".repeat(64)),state={version:1,alliances:{zeus:campaign}};
 assert.equal(rosterPublicationProof("zeus",r,state,{version:1,alliances:{}}),false);
 assert.equal(rosterPublicationProof("zeus",r,state,{version:1,alliances:{
   zeus:{rostersCapturedAt:capture}}}),true);
 assert.equal(infoPublicationProof("zeus",{capturedAt:capture},state,{version:1,alliances:{}}),false);
 assert.equal(publicationAllianceKey({name:"LoSP Zeus"},[
   {key:"zeus",name:"Zeus",group:"losp",aliases:["LoSP Zeus"]}]),"zeus");
 assert.equal(publicationAllianceKey({name:"LoSP Zeus"},[
   {key:"zeus",name:"Zeus",group:"losp",aliases:["LoSP Zeus"]},
   {key:"other",name:"Zeus",group:"losp",aliases:["LoSP Zeus"]}]),null);
});
test("retry limits and UTC window boundaries",()=>{
 assert.equal(collectionRetry("rate-limited",Date.parse("2026-12-18T15:50:00Z"),campaign).status,"window-closed");
 assert.equal(collectionRetry("unauthorized",now,campaign).status,"action-required");
 assert.equal(nextPublicationAttempt({attempts:8},now).status,"failed");
 assert.equal(nextPublicationAttempt({attempts:1,nextAt:now+1},now),null);
});
test("twelve simultaneous receipts survive ambiguous dispatch and restart",async()=>{
 const data=new Map(),registry=[],all=[];
 for(let i=0;i<12;i++){
   const fp=i.toString(16).padStart(64,"0"),key="guest-"+i;
   registry.push({key,name:key,group:"guest"});all.push({fingerprint:fp,allianceKey:key});
   data.set("roster-batches/v1/"+fp+"/campaigns/"+campaign+".json",JSON.stringify(receipt(fp)));
 }
 data.set("roster-sync/v1/approved-alliances.json",JSON.stringify({version:1,alliances:[]}));
 data.set("roster-sync/v1/approved-guest-alliances.json",JSON.stringify({version:1,alliances:all}));
 const bucket={get:async k=>data.has(k)?{text:async()=>data.get(k)}:null,
   put:async(k,v)=>data.set(k,v),
   list:async({prefix})=>({objects:[...data.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key})),truncated:false})};
 const lock=new RosterBatchLock({storage:{get:async k=>data.get("lock:"+k),
   put:async(k,v)=>data.set("lock:"+k,v),delete:async k=>data.delete("lock:"+k)}});
 const env={CAPTAIN_BUCKET:bucket,ROSTER_GITHUB_DISPATCH_ENABLED:"true",
   ROSTER_GITHUB_DISPATCH_TOKEN:"test",ROSTER_BATCH_LOCK:{idFromName:x=>x,get:()=>lock}};
 const posts=[];let published=false;
 const fetcher=async(url,opt)=>{
   if(opt.method==="POST"){posts.push(JSON.parse(opt.body));throw Error("ambiguous");}
   if(url.includes("alliances.json"))return Response.json(registry);
   if(url.includes("roster-r2-import-state"))return Response.json({version:1,alliances:
     published?Object.fromEntries(registry.map(a=>[a.key,campaign])):{}});
   if(url.includes("member-data-freshness"))return Response.json({version:1,alliances:
     published?Object.fromEntries(registry.map(a=>[a.key,{rostersCapturedAt:capture}])):{}});
   return Response.json({version:1,alliances:{}});
 };
 for(let i=0;i<6;i++)await reconcileRosterPublications(env,now+i*300000,fetcher);
 assert.equal(posts.length,12);
 await reconcileRosterPublications(env,now+1500001,fetcher);
 assert.equal(posts.length,12,"backoff survives a new invocation");
 published=true;
 for(let i=0;i<6;i++)await reconcileRosterPublications(env,now+3600000+i*300000,fetcher);
 assert.equal(posts.length,12,"verified publications are not dispatched again");
 assert.equal([...data.values()].filter(v=>typeof v==="string"&&v.includes('"status":"verified"')).length,12);
});
