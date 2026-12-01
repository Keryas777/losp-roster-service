import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {projectInfoRows,runMemberInfoTick} from "../src/member-info-campaign.js";
import {runMemberInfoAutoTick} from "../src/member-info-scheduler.js";
import {ROSTER_APPROVAL_KEY} from "../src/roster-sync-preflight.js";
import {GUEST_APPROVAL_KEY} from "../src/guest-alliance-approvals.js";

const fakeLock={idFromName:key=>key,get:()=>({fetch:async request=>{
  const {action}=await request.json();
  return Response.json({status:action==="acquire"?"acquired":"released"});
}})};

test("member Infos include roster-nonsharing members and all optional profile fields",()=>{
  const members=[{id:"private-volatile",rank:"member",card:{
    name:"Eki",icon:"icon",frame:"frame",tcp:210,warMvp:8,
    rosterShare:false,stp:17,charactersCollected:374,daysInAlliance:1,
    level:{completedTier:110,goalTier:111}}}];
  const rows=projectInfoRows(members,{"private-volatile":{
    latestArena:17,charactersAtMaxStarRank:350,blitzWins:102,
    wwPoints:13,aid:1234,qualifications:{playStyle:"casual"}}},"Kronos");
  assert.equal(rows.length,1);
  assert.equal(rows[0].rosterShare,false);
  assert.equal(rows[0].level.completedTier,110);
  assert.equal(rows[0].latestArena,17);
  assert.equal(rows[0].wwPoints,13);
  assert.doesNotMatch(JSON.stringify(rows),/private-volatile/);
});
test("unavailable card preserves all current member data",()=>{
  const members=[{id:"temporary",rank:"captain",
    card:{name:"Edge",icon:"",frame:"",tcp:42,warMvp:0,rosterShare:true}}];
  const rows=projectInfoRows(members,{temporary:null},"Dionysos");
  assert.equal(rows[0].profileStatus,"unavailable");
  assert.equal(rows[0].latestArena,undefined);
});
test("opt-in blocks all API and storage reads by default",async()=>{
  let calls=0;
  const fetchImpl=async()=>{calls++;throw Error("must not fetch");};
  assert.equal((await runMemberInfoTick({},"a".repeat(64),
    {campaign:"2026-10-31-am",stamp:"2026-10-31T02:20Z"},fetchImpl)).status,"disabled");
  assert.equal((await runMemberInfoAutoTick({},"2026-10-31T02:20:00Z",fetchImpl)).status,"disabled");
  assert.equal(calls,0);
});

test("an overlapping invocation respects the campaign lease without API calls",async()=>{
  let calls=0;
  const env={MEMBER_INFO_AUTO_ENABLED:"true",CAPTAIN_BUCKET:{get:async()=>null,
    put:async()=>{}},ROSTER_BATCH_LOCK:{idFromName:key=>key,get:()=>({fetch:async()=>
      new Response(JSON.stringify({status:"busy"}),{status:409})})}};
  const result=await runMemberInfoTick(env,"a".repeat(64),{
    campaign:"2026-12-01-am",stamp:"2026-12-01T02:20Z"
  },async()=>{calls++;throw Error("lock must stop provider calls");});
  assert.equal(result.status,"busy");
  assert.equal(result.lockRequests,1);
  assert.equal(calls,0);
});

test("one invocation collects and verifies all 24 members without the old card cap",async()=>{
  const fp=createHash("sha256").update("alliance-aid").digest("hex");
  const captain="oauth-captains/v1/"+"b".repeat(64);
  const members=Array.from({length:24},(_,i)=>({id:"volatile-"+i,
    isSelf:i===0,rank:i===0?"leader":"member",card:{name:"Player"+i,
      tcp:100+i,warMvp:i,icon:"i",frame:"f",rosterShare:i%2===0}}));
  const files=new Map([
    [ROSTER_APPROVAL_KEY,JSON.stringify({version:1,alliances:[{fingerprint:fp,name:"Test"}]})],
    [GUEST_APPROVAL_KEY,JSON.stringify({version:1,alliances:[]})],
    ["roster-session-hint/v1/"+fp+".json",JSON.stringify({version:1,key:captain})]
  ]);
  const bucket={
    get:async key=>files.has(key)?{text:async()=>files.get(key)}:null,
    put:async(key,value)=>files.set(key,value),
    delete:async key=>files.delete(key),
    list:async()=>({objects:[],truncated:false})
  };
  const env={MEMBER_INFO_AUTO_ENABLED:"true",CAPTAIN_BUCKET:bucket,ROSTER_BATCH_LOCK:fakeLock,
    CAPTAIN_REFRESH_COORDINATOR:{idFromName:key=>key,get:()=>({fetch:async()=>
      Response.json({status:"active",accessToken:"token",rotated:true})})}};
  const cardCalls=[];
  const fetchImpl=async url=>{
    const path=new URL(url).pathname;
    if(path==="/player/v1/alliance/card")
      return Response.json({data:{id:"alliance-aid:1",name:"Test Alliance"}});
    if(path==="/player/v1/alliance/members")return Response.json({data:members});
    const i=Number(path.split("/").at(-1).replace("volatile-",""));
    cardCalls.push(i);
    return Response.json({data:{name:"Player"+i,latestArena:i}});
  };
  const result=await runMemberInfoTick(env,fp,{campaign:"2026-12-01-am",
    stamp:"2026-12-01T02:01Z"},fetchImpl);
  assert.equal(result.status,"complete");
  assert.equal(result.total,24);
  assert.equal(result.memberCardRequests,24);
  assert.equal(result.discoveryRequests,1);
  assert.equal(result.allianceVerificationRequests,2);
  assert.equal(result.providerRequests,27);
  assert.equal(result.oauthRefreshes,1);
  assert.equal(result.storageReads,6);
  assert.equal(result.storageWrites,9);
  assert.equal(result.subrequestCount,46);
  assert.equal(new Set(cardCalls).size,24);
  const receipt=JSON.parse(files.get("roster-batches/v1/"+fp+
    "/campaigns/2026-12-01-am-infos.json"));
  assert.equal(receipt.rows.length,24);
  assert.ok(receipt.rows.some(row=>row.rosterShare===false));
  assert.doesNotMatch(JSON.stringify(receipt),/volatile-/);
});

test("membership changes during a full collection suppress the final receipt",async()=>{
  const fp=createHash("sha256").update("alliance-moving").digest("hex");
  const captain="oauth-captains/v1/"+"d".repeat(64);
  const member=(id,name,isSelf=false)=>({id,isSelf,rank:isSelf?"leader":"member",
    card:{name,tcp:10,warMvp:0,icon:"",frame:"",rosterShare:true}});
  const before=[member("m0","One",true),member("m1","Two")];
  const after=[...before,member("m2","Three")];
  const files=new Map([
    [ROSTER_APPROVAL_KEY,JSON.stringify({version:1,alliances:[{fingerprint:fp,name:"Test"}]})],
    [GUEST_APPROVAL_KEY,JSON.stringify({version:1,alliances:[]})],
    ["roster-session-hint/v1/"+fp+".json",JSON.stringify({version:1,key:captain})]
  ]);
  const bucket={get:async key=>files.has(key)?{text:async()=>files.get(key)}:null,
    put:async(key,value)=>files.set(key,value),delete:async key=>files.delete(key),
    list:async()=>({objects:[],truncated:false})};
  const env={MEMBER_INFO_AUTO_ENABLED:"true",CAPTAIN_BUCKET:bucket,ROSTER_BATCH_LOCK:fakeLock,
    CAPTAIN_REFRESH_COORDINATOR:{idFromName:key=>key,get:()=>({fetch:async()=>
      Response.json({status:"active",accessToken:"token"})})}};
  let membershipReads=0;
  const fetchImpl=async url=>{
    const path=new URL(url).pathname;
    if(path==="/player/v1/alliance/card")
      return Response.json({data:{id:"alliance-moving:1",name:"Test"}});
    if(path==="/player/v1/alliance/members"){
      membershipReads++;
      return Response.json({data:membershipReads===1?before:after});
    }
    const id=path.split("/").at(-1);
    return Response.json({data:{name:before.find(m=>m.id===id).card.name}});
  };
  const result=await runMemberInfoTick(env,fp,{campaign:"2026-12-01-am",
    stamp:"2026-12-01T02:10Z"},fetchImpl);
  assert.equal(result.status,"membership-changed");
  assert.equal(membershipReads,2);
  assert.equal(files.has("roster-batches/v1/"+fp+
    "/campaigns/2026-12-01-am-infos.json"),false);
});

test("scheduler skips verified finished alliances and selects a pending one",async()=>{
  const first="1".repeat(64),second="2".repeat(64);
  const campaign="2026-12-01-am";
  const receipt={version:1,kind:"alliance-infos-campaign",campaign,
    allianceFingerprint:first,allianceName:"Done",capturedAt:"2026-12-01T02:01:00Z",
    expiresAt:"2026-12-08T02:01:00Z",rows:[{name:"Player",alliance:"Done",tcp:1,war_mvp:0}]};
  const files=new Map([
    [ROSTER_APPROVAL_KEY,JSON.stringify({version:1,alliances:[
      {fingerprint:first,name:"Done"},{fingerprint:second,name:"Pending"}]})],
    [GUEST_APPROVAL_KEY,JSON.stringify({version:1,alliances:[]})],
    ["roster-batches/v1/"+first+"/campaigns/"+campaign+"-infos.json",JSON.stringify(receipt)]
  ]);
  const bucket={get:async key=>files.has(key)?{text:async()=>files.get(key)}:null,
    put:async(key,value)=>files.set(key,value),delete:async key=>files.delete(key)};
  const env={MEMBER_INFO_AUTO_ENABLED:"true",ROSTER_RETENTION_CONFIRMED:"true",
    CAPTAIN_SESSIONS_ENABLED:"true",CAPTAIN_ENCRYPTION_KEY_HEX:"ab".repeat(32),
    CAPTAIN_BUCKET:bucket,CAPTAIN_REFRESH_COORDINATOR:{idFromName:key=>key}};
  const selected=[];
  const result=await runMemberInfoAutoTick(env,Date.parse("2026-12-01T02:05:00Z"),fetch,
    async(_env,fp)=>{selected.push(fp);return {status:"complete",requests:27,total:24};});
  assert.deepEqual(selected,[second],JSON.stringify(result));
  assert.equal(result.completed,2);
  assert.equal(result.remaining,0);
});

test("AM scheduler round-robins complete alliances for 5, 10, 13, 20 and 30 approvals",async()=>{
  for(const count of [5,10,13,20,30]){
    const fps=Array.from({length:count},(_,i)=>(i+1).toString(16).padStart(64,"0"));
    const files=new Map([
      [ROSTER_APPROVAL_KEY,JSON.stringify({version:1,alliances:
        fps.map((fingerprint,i)=>({fingerprint,name:"Alliance "+i}))})],
      [GUEST_APPROVAL_KEY,JSON.stringify({version:1,alliances:[]})]
    ]);
    const bucket={get:async key=>files.has(key)?{text:async()=>files.get(key)}:null,
      put:async(key,value)=>files.set(key,value),delete:async key=>files.delete(key)};
    const env={MEMBER_INFO_AUTO_ENABLED:"true",ROSTER_RETENTION_CONFIRMED:"true",
      CAPTAIN_SESSIONS_ENABLED:"true",CAPTAIN_ENCRYPTION_KEY_HEX:"ab".repeat(32),
      CAPTAIN_BUCKET:bucket,ROSTER_BATCH_LOCK:fakeLock,
      CAPTAIN_REFRESH_COORDINATOR:{idFromName:key=>key}};
    const called=[];
    for(let i=0;i<count;i++){
      const scheduled=Date.parse("2026-12-01T02:00:00Z")+i*60000;
      const result=await runMemberInfoAutoTick(env,scheduled,fetch,
        async(_env,fp,slot)=>{
          called.push(fp);
          files.set("roster-batches/v1/"+fp+"/campaigns/"+
            slot.campaign+"-infos.json",JSON.stringify({version:1,
              kind:"alliance-infos-campaign",campaign:slot.campaign,
              allianceFingerprint:fp,allianceName:"Test",
              capturedAt:slot.stamp,expiresAt:"2026-12-08T02:00:00Z",
              rows:[{name:"Player",alliance:"Test",tcp:1,war_mvp:0,
                icon:"",frame:""}]}));
          return {status:"complete",requests:27,total:24,
            providerRequests:27,memberCardRequests:24,discoveryRequests:1,
            allianceVerificationRequests:2,sessionAttempts:1,oauthRefreshes:0,
            subrequestCount:46};
        });
      assert.equal(result.members,24);
      assert.equal(result.memberCardRequests,24);
      assert.equal(result.providerRequests,27);
      assert.equal(result.subrequestCount,count+50);
      assert.equal(result.schedulerStorageReads,count+3);
    }
    assert.deepEqual(called,fps,`alliance count ${count}`);
  }
});

test("429 checkpoints successful cards and resumes at the missing member",async()=>{
  const {createHash}=await import("node:crypto");
  const fp=createHash("sha256").update("aid-429").digest("hex");
  const captain="oauth-captains/v1/"+"c".repeat(64);
  const members=Array.from({length:5},(_,i)=>({id:"m"+i,isSelf:i===0,
    rank:i===0?"leader":"member",card:{name:"P"+i,tcp:10,warMvp:0,
      icon:"",frame:"",rosterShare:true}}));
  const files=new Map([
    [ROSTER_APPROVAL_KEY,JSON.stringify({version:1,alliances:[{fingerprint:fp,name:"Test"}]})],
    [GUEST_APPROVAL_KEY,JSON.stringify({version:1,alliances:[]})],
    ["roster-session-hint/v1/"+fp+".json",JSON.stringify({version:1,key:captain})]
  ]);
  const bucket={get:async key=>files.has(key)?{text:async()=>files.get(key)}:null,
    put:async(key,value)=>files.set(key,value),delete:async key=>files.delete(key),
    list:async()=>({objects:[],truncated:false})};
  const env={MEMBER_INFO_AUTO_ENABLED:"true",CAPTAIN_BUCKET:bucket,ROSTER_BATCH_LOCK:fakeLock,
    CAPTAIN_REFRESH_COORDINATOR:{idFromName:key=>key,get:()=>({fetch:async()=>
      Response.json({status:"active",accessToken:"token"})})}};
  let limited=true;const cardCalls=[];
  const fetchImpl=async url=>{
    const path=new URL(url).pathname;
    if(path==="/player/v1/alliance/card")
      return Response.json({data:{id:"aid-429:1",name:"Test"}});
    if(path==="/player/v1/alliance/members")return Response.json({data:members});
    const id=path.split("/").at(-1);cardCalls.push(id);
    if(id==="m2"&&limited){limited=false;return new Response("",{
      status:429,headers:{"Retry-After":"1"}});}
    const member=members.find(row=>row.id===id);
    return Response.json({data:{name:member.card.name}});
  };
  const slot={campaign:"2026-12-01-am",stamp:"2026-12-01T02:05Z"};
  const first=await runMemberInfoTick(env,fp,slot,fetchImpl);
  assert.equal(first.status,"rate-limited");
  assert.equal(first.completed,2);
  const after429=cardCalls.length;
  const waiting=await runMemberInfoTick(env,fp,slot,fetchImpl);
  assert.equal(waiting.status,"rate-limit-wait");
  assert.ok(waiting.retryAt);
  assert.equal(cardCalls.length,after429,"Retry-After prevents an early repeat");
  const stateKey="roster-batches/v1/"+fp+
    "/campaigns/2026-12-01-am-infos-progress.json";
  assert.equal(JSON.parse(files.get(stateKey)).cursor,2);
  const resumed=JSON.parse(files.get(stateKey));
  resumed.retryAt=new Date(Date.now()-1000).toISOString();
  files.set(stateKey,JSON.stringify(resumed));
  const second=await runMemberInfoTick(env,fp,slot,fetchImpl);
  assert.equal(second.status,"complete");
  assert.equal(second.total,5);
  assert.deepEqual(cardCalls,["m0","m1","m2","m2","m3","m4"]);
});
