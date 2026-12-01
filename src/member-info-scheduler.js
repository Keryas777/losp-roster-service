// Independent AM/PM member-info micro-campaigns on the EXISTING every-minute
// Cloudflare trigger. Separate invocation from roster cron: never adds GETs
// to a roster tick or violates its 50-subrequest Worker ceiling.
import {readCollectibleApprovals} from "./guest-alliance-approvals.js";
import {captainConfigReady} from "./captain-vault.js";
import {runMemberInfoTick} from "./member-info-campaign.js";

export async function runMemberInfoAutoTick(env,scheduledTime,fetchImpl=fetch,
  collectImpl=runMemberInfoTick){
  if(env?.MEMBER_INFO_AUTO_ENABLED!=="true")return {status:"disabled"};
  if(env?.ROSTER_RETENTION_CONFIRMED!=="true")return {status:"retention-not-confirmed"};
  if(!captainConfigReady(env))return {status:"storage-unavailable"};
  if(!Number.isFinite(scheduledTime))return {status:"invalid-time"};
  const date=new Date(scheduledTime);
  const hour=date.getUTCHours(),minute=date.getUTCMinutes();
  if(!([2,3,14,15].includes(hour)))return {status:"outside-window"};
  const period=hour<12?"am":"pm";
  const campaign=date.toISOString().slice(0,10)+"-"+period;
  const stamp=date.toISOString().slice(0,16)+"Z";
  const slot={campaign,stamp};
  try{
    const approval=await readCollectibleApprovals(env);
    if(approval.status!=="configured"||!approval.alliances.length)
      return {status:"no-approved-alliances"};
    const alliances=approval.alliances.map(a=>a.fingerprint).sort();
    if(new Set(alliances).size!==alliances.length)return {status:"invalid-approvals"};
    const tick=(hour-(period==="am"?2:14))*60+minute;
    const fp=alliances[tick%alliances.length];
    // Two cards per selected alliance could not finish the approved 13-alliance
    // cohort inside the two-hour AM/PM window. Eight stays below the separate
    // reward collector's per-tick cap and lets ordinary 20-30 member alliances
    // complete in three round-robin visits.
    const result=await collectImpl(env,fp,slot,fetchImpl,{maxCardsPerTick:8});
    // No IDs, names, member lists or tokens in observability.
    return {status:result.status,requests:result.requests||0,
      ...(result.total?{members:result.total}:{})};
  }catch{return {status:"unavailable"};}
}
