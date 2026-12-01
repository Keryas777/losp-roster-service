// Dynamic, per-campaign scheduler for the existing 120-minute AM/PM windows.
// Every approved LoSP or guest alliance gets one full-alliance invocation
// before any alliance is retried in the next round.
import {readCollectibleApprovals} from "./guest-alliance-approvals.js";
import {captainConfigReady} from "./captain-vault.js";
import {runMemberInfoTick,INFO_PREFIX} from "./member-info-campaign.js";
import {isCompleteMemberInfoReceipt} from "./member-info-collector.js";

const FP=/^[a-f0-9]{64}$/;
const receiptKey=(fp,campaign)=>INFO_PREFIX+fp+"/campaigns/"+campaign+"-infos.json";
const scheduleKey=campaign=>INFO_PREFIX+"scheduler/"+campaign+".json";
async function read(bucket,key){
  const obj=await bucket.get(key);
  if(!obj)return null;
  const raw=await obj.text();
  if(raw.length>20000)throw Error("oversized-info-scheduler-state");
  return JSON.parse(raw);
}
async function write(bucket,key,value){
  await bucket.put(key,JSON.stringify(value),{
    httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}
  });
}

export async function runMemberInfoAutoTick(env,scheduledTime,fetchImpl=fetch,
  collectImpl=runMemberInfoTick){
  if(env?.MEMBER_INFO_AUTO_ENABLED!=="true")return {status:"disabled"};
  if(env?.ROSTER_RETENTION_CONFIRMED!=="true")return {status:"retention-not-confirmed"};
  if(!captainConfigReady(env))return {status:"storage-unavailable"};
  if(!Number.isFinite(scheduledTime))return {status:"invalid-time"};
  const date=new Date(scheduledTime),hour=date.getUTCHours(),minute=date.getUTCMinutes();
  if(!([2,3,14,15].includes(hour)))return {status:"outside-window"};
  const period=hour<12?"am":"pm";
  const campaign=date.toISOString().slice(0,10)+"-"+period;
  const slot={campaign,stamp:date.toISOString().slice(0,16)+"Z"};
  const tick=(hour-(period==="am"?2:14))*60+minute;
  try{
    const approval=await readCollectibleApprovals(env);
    if(approval.status!=="configured"||!approval.alliances.length)
      return {status:"no-approved-alliances",campaign,tick};
    const alliances=approval.alliances.map(a=>a.fingerprint).sort();
    if(alliances.some(fp=>!FP.test(fp))||new Set(alliances).size!==alliances.length)
      return {status:"invalid-approvals",campaign,tick};
    const bucket=env.CAPTAIN_BUCKET;
    const completed=new Set();
    for(const fp of alliances){
      const saved=await read(bucket,receiptKey(fp,campaign));
      if(isCompleteMemberInfoReceipt(saved,fp,campaign,
          "alliance-infos-campaign",scheduledTime))completed.add(fp);
    }
    const state=await read(bucket,scheduleKey(campaign));
    const previous=typeof state?.lastFingerprint==="string"?
      alliances.indexOf(state.lastFingerprint):-1;
    const pending=alliances.filter(fp=>!completed.has(fp));
    if(!pending.length)return {status:"campaign-complete",campaign,tick,
      alliances:alliances.length,completed:completed.size,remaining:0};
    if(tick>=120)return {status:"campaign-incomplete",campaign,tick,
      alliances:alliances.length,completed:completed.size,remaining:pending.length};
    let selected=pending.find(fp=>alliances.indexOf(fp)>previous)||pending[0];
    // At a round boundary, begin with the first still-incomplete alliance.
    if(previous<0)selected=pending[0];
    const result=await collectImpl(env,selected,slot,fetchImpl);
    await write(bucket,scheduleKey(campaign),{
      version:1,campaign,lastFingerprint:selected,lastTick:tick,
      selectedStatus:result.status
    });
    const complete=result.status==="complete"||result.status==="already-complete";
    const remaining=Math.max(0,pending.length-(complete?1:0));
    const atWindowEnd=tick===119;
    return {status:atWindowEnd?(remaining?"campaign-incomplete":"campaign-complete"):
        result.status,
      requests:result.requests||0,members:result.total||0,
      elapsedMs:result.elapsedMs||0,tick,alliances:alliances.length,
      completed:alliances.length-remaining,remaining,
      providerRequests:result.providerRequests||result.requests||0,
      memberCardRequests:result.memberCardRequests||0,
      discoveryRequests:result.discoveryRequests||0,
      allianceVerificationRequests:result.allianceVerificationRequests||0,
      oauthSessionLookups:result.sessionAttempts||0,
      oauthRefreshes:result.oauthRefreshes||0,
      schedulerStorageReads:alliances.length+3,schedulerStorageWrites:1,
      // Include initial approval reads, per-alliance receipt scans, scheduler
      // state read/write, and the collector's own metered calls.
      subrequestCount:(result.subrequestCount||0)+alliances.length+4,
      ...(result.retryAt?{retryAt:result.retryAt}:{})};
  }catch{return {status:"unavailable",campaign,tick};}
}
