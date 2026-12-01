// Reward-time Info collection shares the same full-alliance engine as AM/PM.
// Starts at 16:01 UTC on the existing once-per-minute cron.
// Stores a short-lived private R2 receipt for each approved alliance.
import {readApproval} from "./roster-sync-preflight.js";
import {readCollectibleApprovals} from "./guest-alliance-approvals.js";
import {captainConfigReady} from "./captain-vault.js";
import {approvedFingerprint} from "./private-roster-pilot.js";
import {collectMemberInfos,isCompleteMemberInfoReceipt}
  from "./member-info-collector.js";

const PREFIX="roster-batches/v1/";
const REWARD_WINDOW_MINUTES=30;
const APPROVED=/^[a-f0-9]{64}$/;
const isObject=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const validNumber=v=>Number.isSafeInteger(v)&&v>=0;
const receiptKey=(fp,day)=>PREFIX+fp+"/campaigns/"+day+"-reward-infos.json";
const stateKey=(fp,day)=>PREFIX+fp+"/reward/"+day+"-progress.json";
const schedulerKey=day=>PREFIX+"scheduler/"+day+"-reward.json";
const storageOpts={httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}};

export function rewardWindow(timestamp){
  if(!Number.isFinite(timestamp))return null;
  const date=new Date(timestamp);
  if(Number.isNaN(date.getTime()))return null;
  const minute=date.getUTCHours()*60+date.getUTCMinutes();
  const tick=minute-(16*60+1);
  if(tick<0||tick>=REWARD_WINDOW_MINUTES)return null;
  return {day:date.toISOString().slice(0,10),
    tick,stamp:date.toISOString().slice(0,16)+"Z"};
}

async function read(bucket,key,limit=240000){
  const obj=await bucket.get(key);
  if(!obj)return null;
  const raw=await obj.text();
  if(raw.length>limit)throw Error("oversized-reward-state");
  return JSON.parse(raw);
}
async function write(bucket,key,value){
  const raw=JSON.stringify(value);
  if(raw.length>240000)throw Error("oversized-reward-state");
  await bucket.put(key,raw,storageOpts);
}
async function lock(env,fp,action,holder){
  const binding=env?.ROSTER_BATCH_LOCK;
  if(!binding?.idFromName||!binding?.get)return false;
  // Different Durable Object identity from every existing roster lock.
  const stub=binding.get(binding.idFromName("member-info-reward-"+fp));
  const res=await stub.fetch(new Request("https://roster-lock.internal/",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action,holder,fingerprint:fp})
  }));
  const reply=await res.json().catch(()=>null);
  return res.ok&&reply?.status===(action==="acquire"?"acquired":"released");
}
export async function collectRewardAlliance(env,fp,slot,fetchImpl=fetch){
  if(!APPROVED.test(fp)||!slot?.day)return {status:"invalid-alliance"};
  const bucket=env.CAPTAIN_BUCKET;
  const holder=crypto.randomUUID();
  let acquired=false;
  try{
    acquired=await lock(env,fp,"acquire",holder);
    if(!acquired)return {status:"busy"};
    const result=await collectMemberInfos(env,fp,{day:slot.day,stamp:slot.stamp},fetchImpl,{
      campaign:slot.day+"-reward",kind:"alliance-infos-reward",
      stamp:slot.stamp,receiptKey:receiptKey(fp,slot.day),
      progressKey:stateKey(fp,slot.day)
    });
    return {...result,lockRequests:2,
      subrequestCount:(result.subrequestCount||0)+2};
  }catch{
    return {status:"unavailable"};
  }finally{
    if(acquired)try{await lock(env,fp,"release",holder);}catch{}
  }
}
// A manual request is a private, single-day intent, NOT a second cron. It is
// resumed by the existing every-minute tick, with the same alliance lease and
// per-invocation request bounds as the 16:01 UTC automatic reward campaign.
const MANUAL_TTL_MS=45*60000;
const manualKey=day=>PREFIX+"reward-manual/"+day+".json";
const privateHeaders={"Cache-Control":"private, no-store",
  "X-Content-Type-Options":"nosniff"};

export function utcRewardDay(timestamp){
  if(!Number.isFinite(timestamp))return null;
    const date=new Date(timestamp);
  const minutes=date.getUTCHours()*60+date.getUTCMinutes();
  return {day:date.toISOString().slice(0,10),
    afterReward:minutes>=16*60+1};
}

async function approvedRewardFingerprints(env,includeGuests=false){
  const approval=includeGuests?
    await readCollectibleApprovals(env):await readApproval(env);
  if(approval.status!=="configured"||!approval.alliances.length)
    return null;
  const fps=approval.alliances.map(a=>a.fingerprint).sort();
  if(fps.some(fp=>!APPROVED.test(fp))||new Set(fps).size!==fps.length)
    return null;
  return fps;
}

async function manualTickSlot(env,scheduledTime){
  const local=utcRewardDay(scheduledTime);
  if(!local?.afterReward)return null;
  const intent=await read(env.CAPTAIN_BUCKET,manualKey(local.day),3000);
  const started=Date.parse(intent?.startedAt);
  const until=Date.parse(intent?.expiresAt);
  if(intent?.version!==1||intent.day!==local.day||
     !Number.isFinite(started)||!Number.isFinite(until)||
     started>scheduledTime||scheduledTime>=until||
     until-started>MANUAL_TTL_MS)return null;
  return {
    day:local.day,
    tick:Math.max(0,Math.floor((scheduledTime-started)/60000)),
    stamp:new Date(scheduledTime).toISOString().slice(0,16)+"Z"
  };
}

// GET and POST {} access R2 only. A second explicit, admin-authenticated
// POST action can collect one approved alliance immediately in its OWN
// Worker invocation (under its own subrequest limit), without minute delays.
// The existing minute cron remains the fallback when the tab closes.
export async function rewardManualStatus(env,now=Date.now()){
  if(env?.MEMBER_INFO_REWARD_ENABLED!=="true")return {status:"disabled"};
  if(env?.ROSTER_RETENTION_CONFIRMED!=="true")
    return {status:"retention-not-confirmed"};
  if(!captainConfigReady(env))return {status:"storage-unavailable"};
  const today=utcRewardDay(now);
  if(!today)return {status:"invalid-time"};
  const fps=await approvedRewardFingerprints(env,true);
  if(!fps)return {status:"no-approved-alliances",day:today.day};
  const intent=await read(env.CAPTAIN_BUCKET,manualKey(today.day),3000);
  let complete=0;
  for(const fp of fps){
    const receipt=await read(env.CAPTAIN_BUCKET,receiptKey(fp,today.day),240000);
    if(isCompleteMemberInfoReceipt(receipt,fp,today.day+"-reward",
       "alliance-infos-reward",now))complete++;
  }
  const active=intent?.version===1&&intent.day===today.day&&
    Date.parse(intent.expiresAt)>now;
  return {
    status:complete===fps.length?"complete":
      active?"running":intent?"expired":
        complete>0?"partial":"not-started",
    day:today.day,eligible:today.afterReward,
    alliancesTotal:fps.length,alliancesComplete:complete,
    ...(intent?.startedAt?{startedAt:intent.startedAt}:{}),
    ...(intent?.expiresAt?{expiresAt:intent.expiresAt}:{}),
    mode:"reward-info-manual",storage:"private-r2"
  };
}

// One authorized HTTP invocation collects at most ONE alliance.
// Different requests can execute concurrently without sharing the 50-external-
// subrequest budget of Workers Free. The client supplies only an index into
// the server-side current approved list, not an alliance ID or a date.
export async function collectManualRewardIndex(env,index,now=Date.now(),
  fetchImpl=fetch,collectImpl=collectRewardAlliance){
  if(!Number.isSafeInteger(index)||index<0)return {status:"invalid-index"};
  if(env?.MEMBER_INFO_REWARD_ENABLED!=="true")return {status:"disabled"};
  if(env?.ROSTER_RETENTION_CONFIRMED!=="true")
    return {status:"retention-not-confirmed"};
  if(!captainConfigReady(env))return {status:"storage-unavailable"};
  const local=utcRewardDay(now);
  if(!local?.afterReward)return {status:"before-reward-cutoff"};
  const intent=await read(env.CAPTAIN_BUCKET,manualKey(local.day),3000);
  const started=Date.parse(intent?.startedAt),until=Date.parse(intent?.expiresAt);
  if(intent?.version!==1||intent.day!==local.day||
     !Number.isFinite(started)||!Number.isFinite(until)||
     started>now||now>=until||until-started>MANUAL_TTL_MS)
    return {status:"no-active-manual-intent"};
  const fps=await approvedRewardFingerprints(env,true);
  if(!fps||index>=fps.length)return {status:"invalid-index"};
  const slot={day:local.day,tick:index,
    stamp:new Date(now).toISOString().slice(0,16)+"Z"};
  const result=await collectImpl(env,fps[index],slot,fetchImpl);
  // No member names, fingerprints, identities or source records in HTTP.
  return {status:result.status||"unavailable",index,
    requests:Number.isSafeInteger(result.requests)?result.requests:0,
    ...(Number.isSafeInteger(result.members)?{members:result.members}:{})};
}

export async function handleRewardInfoManual(request,env,now=Date.now(),
  fetchImpl=fetch,collectImpl=collectRewardAlliance){
  if(!["GET","POST"].includes(request.method))
    return Response.json({status:"method-not-allowed"},{status:405,headers:privateHeaders});
  let body=null;
  if(request.method==="POST"){
    // Verified Cloudflare Access admin JWT before routing here. Require
    // same-origin JSON and a very small, strictly whitelisted payload.
    const origin=new URL(request.url).origin;
    if(request.headers.get("Origin")!==origin||
       !/^application\/json(?:\s*;.*)?$/i.test(request.headers.get("Content-Type")||""))
      return Response.json({status:"forbidden"},{status:403,headers:privateHeaders});
    try{
      const raw=await request.text();
      if(raw.length>60)throw Error("oversized");
      body=JSON.parse(raw);
      if(!isObject(body))throw Error("invalid");
      const keys=Object.keys(body);
      if(keys.length!==0&&!(keys.length===2&&
         keys.includes("action")&&keys.includes("index")&&
         body.action==="collect"&&Number.isSafeInteger(body.index)&&
         body.index>=0&&body.index<100))throw Error("unexpected");
    }catch{
      return Response.json({status:"invalid-payload"},{status:400,headers:privateHeaders});
    }
  }
  try{
    if(body?.action==="collect"){
      const result=await collectManualRewardIndex(env,body.index,now,
        fetchImpl,collectImpl);
      const code=["invalid-index"].includes(result.status)?400:
        ["disabled","retention-not-confirmed","storage-unavailable"].includes(result.status)?503:
        ["before-reward-cutoff","no-active-manual-intent"].includes(result.status)?409:200;
      return Response.json(result,{status:code,headers:privateHeaders});
    }
    const state=await rewardManualStatus(env,now);
    if(request.method==="GET")
      return Response.json(state,{headers:privateHeaders});
    if(["disabled","retention-not-confirmed","storage-unavailable",
         "no-approved-alliances"].includes(state.status))
      return Response.json(state,{status:503,headers:privateHeaders});
    if(!state.eligible)
      return Response.json({...state,status:"before-reward-cutoff"},
        {status:409,headers:privateHeaders});
    if(state.status==="running"||state.status==="complete")
      return Response.json(state,{headers:privateHeaders});
    const startedAt=new Date(now).toISOString();
    await write(env.CAPTAIN_BUCKET,manualKey(state.day),{
      version:1,day:state.day,startedAt,
      expiresAt:new Date(now+MANUAL_TTL_MS).toISOString()
    });
    return Response.json(await rewardManualStatus(env,now),{
      status:202,headers:privateHeaders});
  }catch{
    return Response.json({status:"unavailable"},{status:503,headers:privateHeaders});
  }
}

export async function runRewardInfoAutoTick(env,scheduledTime,fetchImpl=fetch,
  collectImpl=collectRewardAlliance){
  if(env?.MEMBER_INFO_REWARD_ENABLED!=="true")return {status:"disabled"};
  if(env?.ROSTER_RETENTION_CONFIRMED!=="true")
    return {status:"retention-not-confirmed"};
  if(!captainConfigReady(env))return {status:"storage-unavailable"};
  try{
    // The official 16:01–16:30 UTC automatic window always keeps priority.
    // Outside it, only a short-lived, explicitly authorized manual intent
    // can wake this same collector. No extra scheduler or daily campaign.
    const automatic=rewardWindow(scheduledTime);
    const slot=automatic||await manualTickSlot(env,scheduledTime);
    if(!slot)return {status:"outside-window"};
    // Both automatic and explicit admin-resumed campaigns include only
    // currently approved LoSP + guest alliances, checked again per micro-lot.
    const fps=await approvedRewardFingerprints(env,true);
    if(!fps)return {status:"no-approved-alliances"};
    const campaign=slot.day+"-reward",completed=new Set();
    for(const fp of fps){
      const receipt=await read(env.CAPTAIN_BUCKET,receiptKey(fp,slot.day));
      if(isCompleteMemberInfoReceipt(receipt,fp,campaign,
          "alliance-infos-reward",scheduledTime))completed.add(fp);
    }
    const pending=fps.filter(fp=>!completed.has(fp));
    if(!pending.length)return {status:"campaign-complete",campaign,
      alliances:fps.length,completed:completed.size,remaining:0};
    const state=await read(env.CAPTAIN_BUCKET,schedulerKey(slot.day),5000);
    const prior=typeof state?.lastFingerprint==="string"?
      fps.indexOf(state.lastFingerprint):-1;
    const fp=pending.find(candidate=>fps.indexOf(candidate)>prior)||pending[0];
    const result=await collectImpl(env,fp,slot,fetchImpl);
    await write(env.CAPTAIN_BUCKET,schedulerKey(slot.day),{
      version:1,campaign,lastFingerprint:fp,lastTick:slot.tick,
      selectedStatus:result.status
    });
    const done=result.status==="complete"||result.status==="already-complete";
    const remaining=Math.max(0,pending.length-(done?1:0));
    const windowEnd=automatic?.tick===REWARD_WINDOW_MINUTES-1;
    return {...result,status:windowEnd?(remaining?"campaign-incomplete":"campaign-complete"):
      result.status,alliances:fps.length,completed:fps.length-remaining,remaining,
      providerRequests:result.providerRequests||result.requests||0,
      memberCardRequests:result.memberCardRequests||0,
      discoveryRequests:result.discoveryRequests||0,
      allianceVerificationRequests:result.allianceVerificationRequests||0,
      oauthSessionLookups:result.sessionAttempts||0,
      oauthRefreshes:result.oauthRefreshes||0,
      schedulerStorageReads:fps.length+3,schedulerStorageWrites:1,
      // Include approval reads, reward lock service calls, receipt scans and
      // scheduler state persistence in the real per-invocation budget.
      subrequestCount:(result.subrequestCount||0)+fps.length+4};
  }catch{return {status:"unavailable"};}
}
