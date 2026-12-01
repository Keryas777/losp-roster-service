// Twice-daily, private, resumable alliance Info collection. The shared
// collector also powers reward-time updates; neither path writes public R2.
import {collectMemberInfos,projectInfoRows} from "./member-info-collector.js";
export {projectInfoRows};

export const INFO_PREFIX="roster-batches/v1/";
const FP=/^[a-f0-9]{64}$/;
const receiptKey=(fp,campaign)=>INFO_PREFIX+fp+"/campaigns/"+campaign+"-infos.json";
const progressKey=(fp,campaign)=>INFO_PREFIX+fp+"/campaigns/"+campaign+"-infos-progress.json";

export async function runMemberInfoTick(env,fp,slot,fetchImpl=fetch){
  if(env?.MEMBER_INFO_AUTO_ENABLED!=="true")return {status:"disabled"};
  if(!FP.test(fp)||!/^\d{4}-\d{2}-\d{2}-(am|pm)$/.test(slot?.campaign))
    return {status:"invalid-campaign"};
  if(!env?.CAPTAIN_BUCKET?.get||!env?.CAPTAIN_BUCKET?.put||
     !env?.ROSTER_BATCH_LOCK?.get||!env.ROSTER_BATCH_LOCK.idFromName)
    return {status:"storage-unavailable"};
  if(!Number.isFinite(Date.parse(slot.stamp)))return {status:"invalid-date"};
  const binding=env.ROSTER_BATCH_LOCK;
  const stub=binding.get(binding.idFromName("member-info-campaign-"+fp+"-"+
    slot.campaign));
  const holder=crypto.randomUUID();
  let acquired=false;
  try{
    const response=await stub.fetch(new Request("https://member-info-lock.internal/",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({action:"acquire",holder,fingerprint:fp})
    }));
    if(!response.ok)return {status:response.status===409?"busy":"lock-unavailable",
      lockRequests:1,subrequestCount:1};
    acquired=(await response.json()).status==="acquired";
    if(!acquired)return {status:"lock-unavailable",lockRequests:1,subrequestCount:1};
    const result=await collectMemberInfos(env,fp,slot,fetchImpl,{
      campaign:slot.campaign,stamp:slot.stamp,
      kind:"alliance-infos-campaign",
      receiptKey:receiptKey(fp,slot.campaign),
      progressKey:progressKey(fp,slot.campaign)
    });
    return {...result,lockRequests:2,
      subrequestCount:(result.subrequestCount||0)+2};
  }finally{
    if(acquired)try{await stub.fetch(new Request("https://member-info-lock.internal/",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({action:"release",holder,fingerprint:fp})
    }));}catch{}
  }
}
