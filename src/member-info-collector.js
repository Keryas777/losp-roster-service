// Shared private Info collector for the AM, PM and post-reward campaigns.
// It collects every current alliance member in groups of three and checkpoints
// only private, short-lived state in R2. Volatile member IDs never leave R2.
import {chooseAccount,approvedFingerprint} from "./private-roster-pilot.js";
import {readCollectibleApprovals} from "./guest-alliance-approvals.js";
import {API_KEY} from "./player-card.js";

const MAX_MEMBERS=100, PARALLEL=3, TTL_MS=7*86400000;
const FP=/^[a-f0-9]{64}$/;
const isObject=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const validNum=x=>Number.isSafeInteger(x)&&x>=0;
const safeName=x=>typeof x==="string"&&x.trim().length>0&&x.length<=140;
const normalized=x=>String(x||"").trim().toLowerCase().normalize("NFD")
  .replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"");
const storageOptions={httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}};

async function read(bucket,key,meter,max=240000){
  if(meter)meter.storageReads++;
  const obj=await bucket.get(key);
  if(!obj)return null;
  const raw=await obj.text();
  if(raw.length>max)throw Error("infos-object-too-large");
  return JSON.parse(raw);
}
async function put(bucket,key,data,meter){
  const raw=JSON.stringify(data);
  if(raw.length>240000)throw Error("infos-object-too-large");
  await bucket.put(key,raw,storageOptions);
  if(meter)meter.storageWrites++;
}
async function provider(token,path,fetchImpl){
  let response;
  try{
    response=await fetchImpl("https://api.marvelstrikeforce.com"+path,{
      headers:{"Authorization":"Bearer "+token,"x-api-key":API_KEY,
        "User-Agent":"LoSP-Roster-Service","Accept":"application/json"},
      cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(10000)
    });
  }catch{return {status:"network-error"};}
  if(response.status===429)return {status:"rate-limited",
    retryAfter:response.headers?.get?.("retry-after")||null};
  if([403,404,464].includes(response.status))return {status:"not-accessible"};
  if(!response.ok)return {status:"provider-"+response.status};
  if(Number(response.headers.get("content-length")||0)>1000000)
    return {status:"oversized"};
  try{
    const body=await response.text();
    if(body.length>1000000)return {status:"oversized"};
    const parsed=JSON.parse(body);
    return isObject(parsed)?{status:"ok",data:parsed.data}:{status:"invalid-json"};
  }catch{return {status:"invalid-json"};}
}
function membersFrom(data){
  if(!Array.isArray(data)||data.length<1||data.length>MAX_MEMBERS)return null;
  const names=new Set(),ids=new Set();
  let self=0;
  for(const row of data){
    if(!isObject(row)||typeof row.id!=="string"||!row.id||row.id.length>256||
       ids.has(row.id)||!isObject(row.card)||!safeName(row.card.name)||
       !validNum(row.card.tcp)||!validNum(row.card.warMvp)||
       typeof row.card.icon!=="string"||typeof row.card.frame!=="string"||
       typeof row.card.rosterShare!=="boolean"||
       !["leader","captain","member"].includes(row.rank))return null;
    const nk=normalized(row.card.name);
    if(!nk||names.has(nk))return null;
    ids.add(row.id);names.add(nk);
    if(row.isSelf===true)self++;
  }
  if(self!==1)return null;
  return [...data].sort((a,b)=>a.id.localeCompare(b.id));
}
function identity(rows){return JSON.stringify(rows.map(m=>[m.id,m.card.name]));}
const EXTRA_NUMBERS=["charactersAtMaxStarRank","bestArena","latestArena",
  "latestBlitz","blitzWins","wwPoints"];
function cardExtras(data,name){
  if(!isObject(data)||!safeName(data.name)||normalized(data.name)!==normalized(name))
    return null;
  const extra={};
  for(const key of EXTRA_NUMBERS)if(validNum(data[key]))extra[key]=data[key];
  if(typeof data.aid==="string"&&data.aid.length<=256)extra.aid=data.aid;
  else if(validNum(data.aid))extra.aid=data.aid;
  if(isObject(data.qualifications)&&JSON.stringify(data.qualifications).length<4000)
    extra.qualifications=data.qualifications;
  return extra;
}
export function projectInfoRows(members,extras,alliance){
  return members.map(member=>{
    const c=member.card,extra=extras[member.id];
    const result={name:c.name,alliance,tcp:c.tcp,war_mvp:c.warMvp,
      icon:c.icon,frame:c.frame,rank:member.rank,rosterShare:c.rosterShare};
    for(const field of ["stp","charactersCollected","daysInAlliance"])
      if(validNum(c[field]))result[field]=c[field];
    if(isObject(c.level))result.level=c.level;
    if(extra===null)result.profileStatus="unavailable";
    else if(isObject(extra))Object.assign(result,extra);
    return result;
  });
}
export function isCompleteMemberInfoReceipt(value,fp,campaign,kind,now=Date.now()){
  if(!FP.test(fp)||!isObject(value)||value.version!==1||value.kind!==kind||
     value.campaign!==campaign||value.allianceFingerprint!==fp||
     typeof value.allianceName!=="string"||!value.allianceName.trim()||
     !Array.isArray(value.rows)||value.rows.length<1||value.rows.length>MAX_MEMBERS||
     !(Date.parse(value.expiresAt)>now))return false;
  const captured=Date.parse(value.capturedAt||"");
  return Number.isFinite(captured)&&captured<=now&&
    value.rows.every(row=>isObject(row)&&safeName(row.name)&&
      row.alliance===value.allianceName&&validNum(row.tcp)&&validNum(row.war_mvp));
}

function retryAt(value,now){
  const seconds=Number(value);
  if(Number.isFinite(seconds)&&seconds>=0&&seconds<=3600)
    return new Date(now+Math.max(1,seconds)*1000).toISOString();
  const date=Date.parse(value||"");
  return Number.isFinite(date)&&date>now&&date<=now+3600000?
    new Date(date).toISOString():new Date(now+60000).toISOString();
}

// Options define the existing R2 receipt/progress keys and receipt contract;
// all provider, identity, checkpoint and completeness logic stays shared.
export async function collectMemberInfos(env,fp,slot,fetchImpl,options){
  const {receiptKey,progressKey,kind,campaign,stamp}=options;
  const bucket=env?.CAPTAIN_BUCKET;
  const meter={storageReads:0,storageWrites:0,approvalStorageReads:0};
  let requests=0,memberCardRequests=0,started=Date.now(),account={};
  const measured=(status,extra={})=>{
    const discoveryRequests=account.discoveryRequests||0;
    const sessionAttempts=account.sessionAttempts||0;
    const sessionListPages=account.sessionListPages||0;
    const hintOperations=(account.sessionHintReads||0)+(account.sessionHintWrites||0)+
      (account.sessionHintDeletes||0);
    const storageReads=meter.storageReads+meter.approvalStorageReads;
    return {status,requests,providerRequests:requests,discoveryRequests,
      memberCardRequests,storageReads,storageWrites:meter.storageWrites,
      sessionAttempts,sessionListPages,sessionHintOperations:hintOperations,
      oauthRefreshes:account.oauthRefreshes||0,
      subrequestCount:requests+storageReads+meter.storageWrites+
        sessionAttempts+sessionListPages+hintOperations,
      elapsedMs:Date.now()-started,...extra};
  };
  try{
    const saved=await read(bucket,receiptKey,meter);
    if(isCompleteMemberInfoReceipt(saved,fp,campaign,kind))
      return measured("complete",{total:saved.rows.length,alreadyComplete:true});
    meter.approvalStorageReads+=2;
    const approval=await readCollectibleApprovals(env);
    if(!approvedFingerprint(approval,fp))return measured("approval-withdrawn");
    let state=await read(bucket,progressKey,meter);
    if(Date.parse(state?.retryAt)>Date.now())
      return measured("rate-limit-wait",{retryAt:state.retryAt});
    account=await chooseAccount(env,fp,fetchImpl);
    requests+=account.discoveryRequests||0;
    if(account.status!=="ok")return measured(account.status);
    const current=await provider(account.token,"/player/v1/alliance/members",fetchImpl);
    requests++;
    if(current.status!=="ok")return measured(current.status);
    const members=membersFrom(current.data);
    if(!members)return measured("invalid-members");
    const memberSet=identity(members);
    const compatibleCampaign=state?.campaign===campaign||
      (campaign.endsWith("-reward")&&state?.day===campaign.slice(0,10));
    const compatibleFingerprint=state?.allianceFingerprint===fp||
      (campaign.endsWith("-reward")&&state?.allianceFingerprint===undefined);
    if(!state||state.version!==1||!compatibleCampaign||
       !compatibleFingerprint||state.allianceId!==account.aid||
       state.membership!==memberSet||!isObject(state.extras)||
       !Number.isInteger(state.cursor)||
       state.cursor<0||state.cursor>members.length){
      state={version:1,campaign,allianceFingerprint:fp,allianceId:account.aid,
        membership:memberSet,cursor:0,extras:{},observedAt:{},startedAt:stamp};
    }
    state.campaign=campaign;
    state.allianceFingerprint=fp;
    // Older AM/PM progress receipts did not contain observedAt.
    if(!isObject(state.observedAt))state.observedAt={};
    let cursor=state.cursor;
    while(cursor<members.length){
      // Reuse a successful response saved from a batch where another member
      // received 429; this avoids refetching completed cards on resume.
      while(cursor<members.length&&Object.hasOwn(state.extras,members[cursor].id))cursor++;
      state.cursor=cursor;
      if(cursor>=members.length)break;
      const batch=members.slice(cursor,Math.min(members.length,cursor+PARALLEL));
      const results=await Promise.all(batch.map(member=>provider(account.token,
        "/player/v1/card/member/"+encodeURIComponent(member.id),fetchImpl)));
      requests+=results.length;
      memberCardRequests+=results.length;
      for(let i=0;i<results.length;i++){
        const member=batch[i],result=results[i];
        if(result.status==="rate-limited"){
          for(let j=0;j<results.length;j++){
            if(j===i)continue;
            const ok=results[j];
            if(ok.status==="ok"){
              const extra=cardExtras(ok.data,batch[j].card.name);
              if(extra===null)return measured("identity-changed");
              state.extras[batch[j].id]=extra;
              state.observedAt[batch[j].id]=new Date().toISOString();
            }else if(ok.status==="not-accessible"){
              state.extras[batch[j].id]=null;
              state.observedAt[batch[j].id]=new Date().toISOString();
            }
          }
          while(cursor<members.length&&Object.hasOwn(state.extras,members[cursor].id))cursor++;
          state.cursor=cursor;
          state.retryAt=retryAt(result.retryAfter,Date.now());
          await put(bucket,progressKey,state,meter);
          return measured("rate-limited",{completed:cursor,total:members.length,
            retryAt:state.retryAt});
        }
        if(result.status!=="ok"&&result.status!=="not-accessible"){
          await put(bucket,progressKey,state,meter);
          return measured(result.status,{completed:cursor,total:members.length});
        }
        if(result.status==="not-accessible")state.extras[member.id]=null;
        else{
          const extra=cardExtras(result.data,member.card.name);
          if(extra===null)return measured("identity-changed");
          state.extras[member.id]=extra;
        }
        state.observedAt[member.id]=new Date().toISOString();
      }
      while(cursor<members.length&&Object.hasOwn(state.extras,members[cursor].id))cursor++;
      state.cursor=cursor;
      await put(bucket,progressKey,state,meter);
    }
    const after=await provider(account.token,"/player/v1/alliance/members",fetchImpl);
    requests++;
    const verified=after.status==="ok"?membersFrom(after.data):null;
    if(!verified||identity(verified)!==memberSet)
      return measured("membership-changed",{total:members.length});
    meter.approvalStorageReads+=2;
    const approvalAgain=await readCollectibleApprovals(env);
    if(!approvedFingerprint(approvalAgain,fp))return measured("approval-withdrawn");
    const rows=projectInfoRows(verified,state.extras,account.name);
    delete state.retryAt;
    const capturedAt=new Date().toISOString();
    const observedAt=rows.map((row,i)=>({name:row.name,
      at:state.observedAt[verified[i].id]||null}));
    await put(bucket,receiptKey,{
      version:1,kind,campaign,allianceFingerprint:fp,
      allianceName:account.name,startedAt:state.startedAt||stamp,
      capturedAt,expiresAt:new Date(Date.parse(capturedAt)+TTL_MS).toISOString(),
      rows,observedAt
    },meter);
    return measured("complete",{allianceVerificationRequests:2,total:rows.length});
  }catch{return measured("unavailable");}
}

