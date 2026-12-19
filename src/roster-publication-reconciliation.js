// Reconcile private R2 receipts with committed business checkpoints. No provider
// calls. The existing per-minute cron invokes this every five minutes.
import {readCollectibleApprovals,readGuestApprovals} from "./guest-alliance-approvals.js";
import {guestRosterDispatchReceiptValid} from "./guest-roster-github-dispatch.js";

const ROOT="roster-batches/v1/";
const FP=/^[a-f0-9]{64}$/;
const KEY=/^[a-z][a-z0-9-]{1,63}$/;
const CAMPAIGN=/^\d{4}-\d{2}-\d{2}-(am|pm)$/;
const API="https://api.github.com/repos/Keryas777/msf/";
const DISPATCH=API+"actions/workflows/pull-rosters-r2.yml/dispatches";
const norm=s=>String(s||"").replace(/<[^>]*>/g,"").normalize("NFKD")
  .replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
export function publicationAllianceKey(entry,registry){
  const matches=registry.filter(a=>a.active!==false&&(entry.allianceKey?
    a.group!=="losp"&&a.key===entry.allianceKey:
    a.group==="losp"&&[a.name,...(a.aliases||[]),(a.displayParts||[]).join("")]
      .some(n=>norm(n)===norm(entry.name))));
  return matches.length===1&&KEY.test(matches[0].key)?matches[0].key:null;
}
export function rosterPublicationProof(key,receipt,checkpoint,freshness){
  const campaign=checkpoint?.alliances?.[key];
  const captured=Date.parse(freshness?.alliances?.[key]?.rostersCapturedAt);
  const expected=Date.parse(receipt?.manifest?.capturedAt);
  return checkpoint?.version===1&&freshness?.version===1&&
    CAMPAIGN.test(campaign||"")&&campaign>=receipt.campaign&&
    Number.isFinite(captured)&&Number.isFinite(expected)&&captured>=expected;
}
async function read(bucket,key,max=64000){
  const o=await bucket.get(key);
  if(!o||o.size>max)return null;
  const raw=await o.text();
  if(raw.length>max)return null;
  return JSON.parse(raw);
}
async function campaignKeys(bucket,fp){
  const prefix=ROOT+fp+"/campaigns/";
  const page=await bucket.list({prefix,limit:100});
  if(page.truncated||!Array.isArray(page.objects))throw Error("receipt-list-incomplete");
  return page.objects.map(o=>o.key.slice(prefix.length));
}
async function newestReceipt(bucket,fp,now,keys){
  // Campaign receipts are immutable. Never use a mutable latest pointer as
  // proof for a different campaign. A failed listing must remain retryable.
  const prefix=ROOT+fp+"/campaigns/";
  const campaigns=keys.filter(k=>k.endsWith(".json")&&CAMPAIGN.test(k.slice(0,-5)))
    .map(k=>k.slice(0,-5)).sort().reverse();
  for(const campaign of campaigns.slice(0,14)){
    const receipt=await read(bucket,prefix+campaign+".json");
    const slot={campaign,date:campaign.slice(0,10)};
    if(guestRosterDispatchReceiptValid(receipt,fp,slot,now))return receipt;
  }
  return null;
}
async function newestInfo(bucket,fp,now,keys){
  const prefix=ROOT+fp+"/campaigns/";
  const candidates=keys.filter(k=>/^\d{4}-\d{2}-\d{2}-(am|pm|reward)-infos\.json$/.test(k))
    .sort().reverse();
  for(const key of candidates.slice(0,21)){
    const value=await read(bucket,prefix+key,200000);
    const campaign=key.slice(0,-11);
    const period=campaign.slice(11);
    const t=Date.parse(value?.capturedAt);
    const start=Date.parse(campaign.slice(0,10)+(period==="am"?"T02:00:00Z":
      period==="pm"?"T14:00:00Z":"T16:01:00Z"));
    const end=start+(period==="reward"?30*60000:2*3600000);
    if(value?.version===1&&value.allianceFingerprint===fp&&value.campaign===campaign&&
       value.kind===(period==="reward"?"alliance-infos-reward":"alliance-infos-campaign")&&
       Array.isArray(value.rows)&&value.rows.length&&t>=start&&t<end&&t<=now&&
       Date.parse(value.expiresAt)>now)return value;
  }
  return null;
}
export function infoPublicationProof(key,receipt,checkpoint,freshness){
  const expected=Date.parse(receipt?.capturedAt);
  const saved=checkpoint?.alliances?.[key];
  const committed=Date.parse(saved?.capturedAt);
  const published=Date.parse(freshness?.alliances?.[key]?.infosCapturedAt);
  return checkpoint?.version===1&&Number.isFinite(expected)&&
    committed>=expected&&published>=expected;
}
export function nextPublicationAttempt(prior,now){
  if(prior?.status==="failed")return null;
  if(prior&&Number.isFinite(prior.nextAt)&&prior.nextAt>now)return null;
  const attempts=Number.isSafeInteger(prior?.attempts)?prior.attempts:0;
  if(attempts>=8)return {status:"failed",attempts,reason:"attempt-limit",updatedAt:now};
  return {status:"triggering",attempts:attempts+1,updatedAt:now,
    nextAt:now+Math.min(60,15*2**attempts)*60000};
}
export async function reconcileRosterPublications(env,now,fetchImpl=fetch){
  if(env?.ROSTER_GITHUB_DISPATCH_ENABLED!=="true"||!env.ROSTER_GITHUB_DISPATCH_TOKEN||
     !env.CAPTAIN_BUCKET?.list||!env.ROSTER_BATCH_LOCK?.get)return {status:"disabled"};
  if(!Number.isFinite(now)||new Date(now).getUTCMinutes()%5!==0)return {status:"not-due"};
  const bucket=env.CAPTAIN_BUCKET, fingerprint="e".repeat(64),holder=crypto.randomUUID();
  const lock=env.ROSTER_BATCH_LOCK.get(env.ROSTER_BATCH_LOCK.idFromName(fingerprint));
  const lease=action=>lock.fetch(new Request("https://roster-lock.internal/",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action,fingerprint,holder})}));
  const save=(key,value)=>bucket.put(key,JSON.stringify(value),{
    httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});
  let acquired=false;
  try{
    const locked=await lease("acquire");
    if(!locked.ok){
      const detail=await locked.json().catch(()=>({}));
      return detail.status==="busy"
        ? {status:"busy",lock:{holder:detail.holder,ageMs:detail.ageMs,expiresAt:detail.expiresAt}}
        : {status:"lock-unavailable"};
    }
    acquired=true;
    const [approval,guests]=await Promise.all([readCollectibleApprovals(env),readGuestApprovals(env)]);
    if(approval.status!=="configured")return {status:"registry-unavailable"};
    const guestKeys=new Map((guests.alliances||[]).map(a=>[a.fingerprint,a.allianceKey]));
    const owned=new Set(approval.lospAlliances.map(a=>a.fingerprint));
    const entries=approval.alliances.filter(a=>FP.test(a.fingerprint)&&
      (owned.has(a.fingerprint)||KEY.test(guestKeys.get(a.fingerprint)||"")))
      .map(a=>({...a,...(!owned.has(a.fingerprint)?{allianceKey:guestKeys.get(a.fingerprint)}:{})}))
      .sort((a,b)=>a.fingerprint.localeCompare(b.fingerprint));
    if(!entries.length)return {status:"empty"};
    const headers={Accept:"application/vnd.github.raw+json","User-Agent":"LoSP-Roster-Service",
      Authorization:"Bearer "+env.ROSTER_GITHUB_DISPATCH_TOKEN,"X-GitHub-Api-Version":"2022-11-28"};
    const github=async path=>{
      const r=await fetchImpl(API+"contents/"+path+"?ref=main",{headers,signal:AbortSignal.timeout(10000)});
      if(!r.ok)throw Error("github-read-unavailable");
      return r.json();
    };
    const [registry,checkpoint,freshness,infoState,guestState]=await Promise.all([
      github("docs/data/alliances.json"),github(".github/roster-r2-import-state.json"),
      github("docs/data/member-data-freshness.json"),
      github(".github/infos-r2-import-state.json"),
      github(".github/guest-joueurs-publication-state.json")]);
    if(!Array.isArray(registry)||checkpoint?.version!==1||!checkpoint.alliances||
       freshness?.version!==1||!freshness.alliances)throw Error("invalid-public-proof");
    const result={status:"ok",checked:0,verified:0,dispatched:0,waiting:0,failed:0};
    const infoDispatches=new Map();
    // Rotate two alliances each five-minute tick. The outbox survives restarts.
    const start=(Math.floor(now/300000)*2)%entries.length;
    for(let i=0;i<Math.min(2,entries.length);i++){
      const renewed=await lease("renew");
      if(!renewed.ok)return {...result,status:"lock-expired"};
      const entry=entries[(start+i)%entries.length],fp=entry.fingerprint;
      try{
        const keys=await campaignKeys(bucket,fp);
        const key=publicationAllianceKey(entry,registry);
        result.checked++;
        if(!key){result.failed++;continue;}
        const info=await newestInfo(bucket,fp,now,keys);
        if(info){
          const stateKey=ROOT+fp+"/publication-state/infos-"+info.campaign+".json";
          const prior=await read(bucket,stateKey);
          if(!infoPublicationProof(key,info,owned.has(fp)?infoState:guestState,freshness)){
            const attempt=nextPublicationAttempt(prior,now);
            if(attempt){
              const record={version:1,type:"infos",campaign:info.campaign,
                capturedAt:info.capturedAt,expiresAt:info.expiresAt,...attempt};
              await save(stateKey,record);
              if(attempt.status==="failed"){result.failed++;}
              else{
                const workflow=owned.has(fp)?"pull-infos-r2.yml":"publish-guest-joueurs.yml";
                const day=info.campaign.slice(0,10), group=workflow+"/"+day;
                let sent=infoDispatches.get(group);
                if(!sent){
                  try{
                    const response=await fetchImpl(API+"actions/workflows/"+workflow+"/dispatches",{
                      method:"POST",headers:{...headers,Accept:"application/vnd.github+json",
                        "Content-Type":"application/json"},
                      body:JSON.stringify({ref:"main",...(owned.has(fp)?{inputs:{date:day,period:"auto"}}:{})}),
                      signal:AbortSignal.timeout(10000)});
                    sent=response.status===204?"dispatched":"retry-pending";
                  }catch{sent="triggering";}
                  infoDispatches.set(group,sent);
                }
                await save(stateKey,{...record,status:sent});
                if(sent==="dispatched")result.dispatched++;else result.failed++;
              }
            }
          }else if(prior&&prior.status!=="verified"){
            await save(stateKey,{...prior,status:"verified",verifiedAt:now});
          }
        }
        const receipt=await newestReceipt(bucket,fp,now,keys);
        if(!receipt)continue;
        const stateKey=ROOT+fp+"/publication-state/"+receipt.campaign+".json";
        const prior=await read(bucket,stateKey);
        if(rosterPublicationProof(key,receipt,checkpoint,freshness)){
          if(prior&&prior.status!=="verified")await save(stateKey,{
            ...prior,status:"verified",verifiedAt:now});
          result.verified++;continue;
        }
        // Never dispatch an older campaign over a newer checkpoint.
        if(CAMPAIGN.test(checkpoint.alliances[key]||"")&&checkpoint.alliances[key]>receipt.campaign){
          // A newer checkpoint without matching capture metadata is inconsistent.
          await save(stateKey,{version:1,status:"failed",reason:"inconsistent-checkpoint",
            attempts:prior?.attempts||0,updatedAt:now});
          result.failed++;continue;
        }
        const attempt=nextPublicationAttempt(prior,now);
        if(!attempt){result.waiting++;continue;}
        const record={version:1,type:"roster",campaign:receipt.campaign,
          capturedAt:receipt.manifest.capturedAt,expiresAt:receipt.manifest.expiresAt,...attempt};
        // Save before sending. A crash or ambiguous HTTP response retries only
        // after nextAt; the importer independently enforces monotonicity.
        await save(stateKey,record);
        if(attempt.status==="failed"){result.failed++;continue;}
        try{
          const inputs={date:receipt.campaign.slice(0,10),period:receipt.campaign.slice(-2),
            publish:"true",strict:"true",
            ...(owned.has(fp)?{losp_fingerprint:fp}:{guest_alliance:key})};
          const r=await fetchImpl(DISPATCH,{method:"POST",
            headers:{...headers,Accept:"application/vnd.github+json","Content-Type":"application/json"},
            body:JSON.stringify({ref:"main",inputs}),signal:AbortSignal.timeout(10000)});
          await save(stateKey,{...record,status:r.status===204?"dispatched":"retry-pending",
            httpStatus:r.status});
          if(r.status===204)result.dispatched++;else result.failed++;
        }catch{
          // "triggering" remains durable even if saving the response fails.
          result.failed++;
        }
      }catch{result.failed++;}
    }
    return result;
  }catch{return {status:"unavailable"};}
  finally{if(acquired)try{await lease("release");}catch{}}
}
