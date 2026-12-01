import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {projectInfoRows,runMemberInfoTick} from "../src/member-info-campaign.js";
import {runMemberInfoAutoTick} from "../src/member-info-scheduler.js";
import {ROSTER_APPROVAL_KEY} from "../src/roster-sync-preflight.js";
import {GUEST_APPROVAL_KEY} from "../src/guest-alliance-approvals.js";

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

test("eight-card ticks finish the approved 13-alliance cohort during the AM window",async()=>{
  const store=new Map();
  const losp=Array.from({length:6},(_,i)=>({
    fingerprint:(i+1).toString(16).padStart(64,"0"),name:"LoSP "+i
  }));
  const guests=Array.from({length:7},(_,i)=>({
    fingerprint:(i+7).toString(16).padStart(64,"0"),allianceKey:"guest-"+i
  }));
  store.set(ROSTER_APPROVAL_KEY,JSON.stringify({version:1,alliances:losp}));
  store.set(GUEST_APPROVAL_KEY,JSON.stringify({version:1,alliances:guests}));
  const bucket={
    get:async key=>store.has(key)?{text:async()=>store.get(key)}:null,
    put:async(key,value)=>store.set(key,value),delete:async key=>store.delete(key)
  };
  const env={MEMBER_INFO_AUTO_ENABLED:"true",ROSTER_RETENTION_CONFIRMED:"true",
    CAPTAIN_SESSIONS_ENABLED:"true",CAPTAIN_ENCRYPTION_KEY_HEX:"ab".repeat(32),
    CAPTAIN_BUCKET:bucket,CAPTAIN_REFRESH_COORDINATOR:{idFromName:key=>key}};
  const progress=new Map(),visits=new Map();
  const collect=async(_env,fp,_slot,_fetch,options)=>{
    assert.equal(options.maxCardsPerTick,8);
    visits.set(fp,(visits.get(fp)||0)+1);
    const count=Math.min(24,(progress.get(fp)||0)+options.maxCardsPerTick);
    progress.set(fp,count);
    return {status:count===24?"complete":"partial",requests:count<24?9:10,
      total:24};
  };
  for(let minute=0;minute<39;minute++){
    const stamp=Date.parse("2026-11-25T02:00:00Z")+minute*60000;
    await runMemberInfoAutoTick(env,stamp,async()=>{
      throw Error("injected collector must not call provider directly");
    },collect);
  }
  assert.equal(progress.size,13);
  assert.ok([...progress.values()].every(count=>count===24));
  assert.ok([...visits.values()].every(count=>count===3));
});

test("provider failure never records a partial Info receipt",async()=>{
  const aid="aid007",fp=createHash("sha256").update(aid).digest("hex");
  const captainKey="oauth-captains/v1/"+"a".repeat(64),store=new Map();
  store.set(ROSTER_APPROVAL_KEY,JSON.stringify({version:1,alliances:[
    {fingerprint:fp,name:"Zeus"}
  ]}));
  store.set(GUEST_APPROVAL_KEY,JSON.stringify({version:1,alliances:[]}));
  const bucket={
    get:async key=>store.has(key)?{text:async()=>store.get(key)}:null,
    put:async(key,value)=>store.set(key,value),
    delete:async key=>store.delete(key),
    list:async()=>({objects:[{key:captainKey}],truncated:false})
  };
  const env={MEMBER_INFO_AUTO_ENABLED:"true",CAPTAIN_SESSIONS_ENABLED:"true",
    CAPTAIN_ENCRYPTION_KEY_HEX:"ab".repeat(32),CAPTAIN_BUCKET:bucket,
    CAPTAIN_REFRESH_COORDINATOR:{idFromName:key=>key,get:()=>({fetch:async()=>
      Response.json({status:"active",accessToken:"test-token"})})}};
  const fetchImpl=async url=>{
    if(url.endsWith("/alliance/card"))
      return Response.json({data:{id:aid+":v1",name:"Zeus"}});
    if(url.endsWith("/alliance/members"))return Response.json({data:[
      {id:"a_member",rank:"member",card:{name:"Member",tcp:100,warMvp:0,
        icon:"",frame:"",rosterShare:false}},
      {id:"z_self",isSelf:true,rank:"leader",card:{name:"Captain",tcp:200,
        warMvp:0,icon:"",frame:"",rosterShare:true}}
    ]});
    if(url.includes("/player/v1/card/member/"))return new Response("API unavailable",{
      status:503});
    throw Error("Unexpected Scopely request");
  };
  const result=await runMemberInfoTick(env,fp,{
    campaign:"2026-11-25-am",stamp:"2026-11-25T02:05:00Z"
  },fetchImpl);
  assert.equal(result.status,"provider-503");
  assert.equal(store.has(`roster-batches/v1/${fp}/campaigns/2026-11-25-am-infos.json`),false);
  assert.equal(store.has(`roster-batches/v1/${fp}/campaigns/2026-11-25-am-infos-progress.json`),false);
});
