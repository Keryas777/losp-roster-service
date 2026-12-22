// Automatic, read-only /game/v1 differential synchronization.
// Monday 01:00 and Thursday 13:00 Europe/Paris, same bounded collector.
// A completed original archive is the immutable baseline. The existing 1-min
// Cron resumes scans and checks; only changed provider JSON is saved as a new
// version. No unsupported conditional request or private player endpoint.
import {API_KEY} from "./player-card.js";
import {GAME_ROOTS,GAME_ARCHIVE_ROOT,GAME_ARCHIVE_DAILY_LIMIT,
  appToken,readGameBody} from "./game-catalog-archive.js";
import {discoverGamePhase2,phase2RootTasks,officialDarkDimensionRoomIds} from "./game-phase2-discovery.js";
import {characterRecoveryTasks,splitFailedAbilities} from "./game-archive-recovery.js";
import {ensureGamePerf,scanPerf,providerFetchPerf,providerBodyPerf,
  start429Perf,resume429Perf,noteBudgetPerf,blockedBudgetPerf,
  resumeBudgetPerf,checkTickPerf,finishGamePerf,viewGamePerf}
  from "./game-differential-performance.js";
import {characterSegment} from "./game-differential-evidence.js";
import {noteAwakenedMaterials} from "./awakened-material-catalog.js";
import {markGameEventsDirty} from "./game-events-daily.js";

const ROOT=GAME_ARCHIVE_ROOT+"diff/";
const STATE=ROOT+"state.json",ACTIVE=GAME_ARCHIVE_ROOT+"active.json";
const API="https://api.marvelstrikeforce.com";
const LOCK="e".repeat(64); // Shared with the existing /game collector and daily budget.
const HOUR=3600000,WEEK=7*24*HOUR,TICK=12;
// Count both provider bodies and archive rereads against the same budget.
// A single response may exceed the budget; finish its journal before yielding.
const TICK_BODY_BYTES=256*1024;
// The minute Cron uses Paris wall-clock slots (CET and CEST).
// A slot is claimed at campaign start, or while a prior campaign is running.
const PARIS_CLOCK=new Intl.DateTimeFormat("en-GB",{
  timeZone:"Europe/Paris",weekday:"short",year:"numeric",
  month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23"
});
export function gameScheduledSlot(now){
  const fields=Object.fromEntries(PARIS_CLOCK.formatToParts(new Date(now))
    .map(part=>[part.type,part.value]));
  const hour=fields.weekday==="Mon"?"01":fields.weekday==="Thu"?"13":null;
  return hour&&fields.hour===hour?
    fields.year+"-"+fields.month+"-"+fields.day+"T"+hour+":00":null;
}
// Paris offsets are whole hours; UTC hourly boundaries account for DST.
export function nextGameScheduledAt(now){
  const start=Math.floor(now/HOUR)*HOUR;
  for(let h=1;h<=8*24;h++){
    const candidate=start+h*HOUR;
    if(gameScheduledSlot(candidate))return new Date(candidate).toISOString();
  }
  return null;
}
function scheduledTrigger(s,sourceRun,now){
  if(!s||s.sourceRun!==sourceRun)return "initial";
  const slot=gameScheduledSlot(now);
  return slot&&s.scheduledSlot!==slot?"scheduled":null;
}

const DAILY=GAME_ARCHIVE_DAILY_LIMIT; // Match current main after PR #86.
const BACKFILL_PER_TICK=8,MAX_RECOVERY_RUNS=3;
// R2-only scan page: two times the former 32 entries, no extra Scopely GET.
// Keep this bounded for Free Workers' shared CPU and internal subrequest budget.
const SCAN_PAGE_SIZE=64;
// The Scopely terms require a maximum 30-day data TTL. Re-materialize
// otherwise-identical source bytes before day 30, rather than indefinitely
// extending a pointer to an old R2 object. Actual R2 deletion requires a
// separately verified lifecycle policy.
const RENEW_AFTER=21*24*HOUR;
const ASSOCIATION_RETRY=21*24*HOUR; // Recheck even unchanged sources periodically.
const ITEM_ASSOC=/^\/game\/v1\/items\/([A-Za-z0-9:_-]{1,200})\/characters(?:\?.*)?$/;
const EXPANDED=/^\/game\/v1\/characters\/([A-Za-z0-9:_-]{1,200})\?/;
const FULL_SECTIONS=["abilities","costumes","gear","direct-cost","flat-cost"];
const PATH=/^\/game\/v1\/[A-Za-z0-9/_:?.=%&,+-]{1,800}$/;
const SHA=/^[0-9a-f]{64}$/;
const UID=/^[0-9a-f-]{36}$/;
const HEADERS={"Cache-Control":"private, no-store","X-Robots-Tag":"noindex",
  "X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const json=(v,status=200)=>Response.json(v,{status,headers:HEADERS});
const opts={httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}};
const date=now=>new Date(now).toISOString().slice(0,10);
const budgetKey=now=>GAME_ARCHIVE_ROOT+"budget/"+date(now)+".json";
const key=(run,i)=>ROOT+"runs/"+run+"/tasks/"+String(i).padStart(7,"0")+".json";
const receiptKey=(run,i)=>ROOT+"runs/"+run+"/checks/"+String(i).padStart(8,"0")+".json";
const failureKey=(run,i)=>ROOT+"runs/"+run+"/failures/"+
  String(i).padStart(8,"0")+"-"+crypto.randomUUID()+".json";
const seenKey=(run,shard)=>ROOT+"runs/"+run+"/seen-shards/"+shard+".json";
const latestKey=h=>ROOT+"latest/"+h+".json";
const pendingPrefix=ROOT+"recovery/pending/";
const pendingKey=h=>pendingPrefix+h+".json";
const runSource=id=>GAME_ARCHIVE_ROOT+"runs/"+id+"/receipts/";
const read=async(b,k)=>{
  const x=await b.get(k);
  return x?JSON.parse(await x.text()):null;
};
const write=(b,k,v)=>b.put(k,JSON.stringify(v),opts);
const hash=async x=>{
  const bytes=typeof x==="string"?new TextEncoder().encode(x):x;
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))]
    .map(b=>b.toString(16).padStart(2,"0")).join("");
};
// This is the second semantic comparison profile. The prior profile included
// global meta.hashes, so old pointers must be re-evaluated against stored
// bytes rather than compared directly with a V2 fingerprint.
const SEMANTIC_VERSION=2;
const semantic=async doc=>{
  // meta.asOf and meta.hashes describe observation time and global game
  // revisions, not necessarily a change to THIS route's own data.
  // Retain all other official/unknown response fields as comparison inputs.
  if(!doc||typeof doc!=="object"||Array.isArray(doc))return null;
  const v={...doc};
  if(v.meta&&typeof v.meta==="object"&&!Array.isArray(v.meta)){
    v.meta={...v.meta};delete v.meta.asOf;delete v.meta.hashes;
  }
  return hash(JSON.stringify(v));
};
// Export the exact production comparison for read-only R2 diagnostics.
export const gameSemanticHash=semantic;
const valid=x=>typeof x==="string"&&PATH.test(x)&&!x.includes("#");
function visible(s,enabled=true,now=Date.now()){
  if(!s)return {status:"not-started",enabled,intervalHours:84,
    nextRunAt:null,lastCheckedAt:null,lastChangedAt:null,
    changed:0,unchanged:0,failed:0};
  return {status:s.status,enabled,intervalHours:84,
    startedAt:s.startedAt||null,completedAt:s.completedAt||null,
    lastCheckedAt:s.lastCheckedAt||null,lastChangedAt:s.lastChangedAt||null,
    nextRunAt:nextGameScheduledAt(now),
    schedule:"lundi 01:00 et jeudi 13:00 Europe/Paris",
    lastScheduledSlot:s.scheduledSlot||null,
    scheduleTrigger:s.scheduleTrigger||"initial",
    changed:s.changed||0,unchanged:s.unchanged||0,refreshed:s.refreshed||0,failed:s.failed||0,
    recoveryBackfill:s.recoveryBackfill?{scanned:s.recoveryBackfill.cursor,
      total:s.recoveryBackfill.end}:null,
    recoveryQueued:s.recoveryQueued||0,recoveryRecorded:s.recoveryRecorded||0,
    checked:s.checked||0,queued:s.queued||0,scanPhase:s.scanPhase||null,
    sourceRun:s.sourceRun||null,pauseUntil:s.pauseUntil||null,
    lastOutcome:s.lastOutcome||null,runId:s.runId||null,
    performance:viewGamePerf(s,now),
    note:"Responses compared by SHA-256 and semantic body (excluding meta.asOf); "+
      "only changed source JSON gets a new R2 object."};
}

async function lock(env,holder,action){
  const b=env.ROSTER_BATCH_LOCK;
  const r=await b.get(b.idFromName(LOCK)).fetch(new Request(
    "https://game-diff-lock.internal/",{method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({action,holder,fingerprint:LOCK})}));
  return r.ok&&(await r.json()).status===
    (action==="acquire"?"acquired":"released");
}
// A source fingerprint is usable for traffic suppression only when its
// storage date is still in the 21-day renewal window. This is NOT a physical
// integrity certificate; the diagnostic separately verifies receipts and HEAD.
async function sourceSemantic(b,parent,now){
  const latest=await read(b,latestKey(await hash(parent)));
  const age=now-Date.parse(latest?.storedAt||"");
  return latest?.path===parent&&SHA.test(latest.semanticHash||"")&&
    SHA.test(latest.sha256||"")&&
    typeof latest.objectKey==="string"&&
    latest.objectKey.endsWith("/objects/"+latest.sha256+".json")&&
    Number.isFinite(age)&&age>=0&&age<RENEW_AFTER?
      latest.semanticHash:null;
}
async function associationSource(b,path,now){
  const match=ITEM_ASSOC.exec(path);
  return match?sourceSemantic(b,"/game/v1/items/"+match[1],now):null;
}
function expandedParent(path){
  const match=EXPANDED.exec(path);
  if(!match)return null;
  const options=new URL("https://msf.invalid"+path).searchParams;
  return ["abilityKits","costumes","gearTiers","pieceInfo",
    "pieceDirectCost","pieceFlatCost"].every(k=>options.get(k)==="full")?
      "/game/v1/characters/"+match[1]:null;
}
function freshFiveParts(entry,now){
  if(!entry||typeof entry.verifiedParts!=="object"||
      entry.verifiedParts===null||Array.isArray(entry.verifiedParts))
    return false;
  const original=expandedParent(entry.path);
  if(!original)return false;
  const found=new Set();
  for(const [path,at] of Object.entries(entry.verifiedParts)){
    if(!path.startsWith(original+"?"))continue;
    const age=now-Date.parse(at||"");
    if(Number.isFinite(age)&&age>=0&&age<RENEW_AFTER){
      const section=characterSegment(path);
      if(section)found.add(section);
    }
  }
  return FULL_SECTIONS.every(x=>found.has(x));
}
// Never suppress the first 404, or a 404 after an item has changed.
// The item itself is still checked normally each scheduled campaign.
async function suppressedAssociation(b,path,now){
  if(!ITEM_ASSOC.test(path))return false;
  const previous=await read(b,pendingKey(await hash(path)));
  if(previous?.status!=="pending"||previous.reason!=="http-404"||
     !SHA.test(previous.associationSourceHash||"")||
     !(Date.parse(previous.nextAt||"")>now))return false;
  const current=await associationSource(b,path,now);
  return current!==null&&current===previous.associationSourceHash;
}
// A known 472 "full" can be postponed ONLY if all five individual sections
// were actually stored (HEAD-confirmed at their own successful check), their
// timestamps are recent and the base character fingerprint has not changed.
// No synthetic full JSON is produced and the original 472 remains pending.
async function suppressedExpanded(b,path,now){
  const parent=expandedParent(path);
  if(!parent)return false;
  const previous=await read(b,pendingKey(await hash(path)));
  if(previous?.status!=="pending"||previous.reason!=="http-472"||
     !SHA.test(previous.expandedSourceHash||"")||
     !(Date.parse(previous.nextAt||"")>now)||
     !freshFiveParts(previous,now))return false;
  const current=await sourceSemantic(b,parent,now);
  return current!==null&&current===previous.expandedSourceHash;
}
async function queue(b,s,candidates,now=Date.now()){
  // One compact seen-set per SHA nibble, not two R2 requests PER endpoint.
  // Max 16 reads + 16 writes regardless of candidate count. This keeps
  // Cloudflare subrequests bounded for hundreds of discovered IDs.
  const groups=new Map(),fresh=[];
  for(const candidate of candidates){
    if(!valid(candidate?.path))continue;
    if(await suppressedAssociation(b,candidate.path,now)||
       await suppressedExpanded(b,candidate.path,now))continue;
    const h=await hash(candidate.path),shard=h[0];
    if(!groups.has(shard)){
      const v=await read(b,seenKey(s.runId,shard));
      if(v!==null&&(!Array.isArray(v)||!v.every(x=>SHA.test(x))))
        throw Error("invalid-seen-shard");
      groups.set(shard,{seen:new Set(v||[]),added:false});
    }
    const group=groups.get(shard);
    if(group.seen.has(h))continue;
    group.seen.add(h);group.added=true;
    fresh.push({path:candidate.path,
      sha256:SHA.test(candidate.sha256||"")?candidate.sha256:null,
      objectKey:typeof candidate.objectKey==="string"?candidate.objectKey:null,
      storedAt:typeof candidate.storedAt==="string"?candidate.storedAt:null,
      ...(valid(candidate.recoveryOf)?{recoveryOf:candidate.recoveryOf}:{}),
      ...(typeof candidate.recoveryPart==="string"?
        {recoveryPart:candidate.recoveryPart}:{})});
  }
  // Write tasks and updated checkpoint BEFORE the seen markers. An
  // interrupted tick can repeat an endpoint, never silently omit one.
  for(let i=0;i<fresh.length;i+=80){
    const slice=fresh.slice(i,i+80);
    const index=s.writeIndex++;
    await write(b,key(s.runId,index),slice);
    s.queued+=slice.length;
    await write(b,STATE,s);
  }
  for(const [shard,group] of groups){
    if(group.added)await write(b,seenKey(s.runId,shard),[...group.seen]);
  }
}
function make(source,now,previous=null,trigger="initial"){
  const sameSource=previous?.sourceRun===source;
  const state={version:1,runId:crypto.randomUUID(),sourceRun:source,
    scheduleTrigger:trigger,
    scheduledSlot:gameScheduledSlot(now)||
      (sameSource?previous.scheduledSlot||null:null),
    status:"scanning",scanPhase:"base",cursor:null,
    writeIndex:0,readIndex:0,readOffset:0,queued:0,checked:0,
    changed:0,unchanged:0,refreshed:0,failed:0,retries:0,pauseUntil:null,
    recoveryQueued:0,recoveryRecorded:0,
    startedAt:new Date(now).toISOString(),lastCheckedAt:null,
    lastChangedAt:null,completedAt:null,lastOutcome:null};
  ensureGamePerf(state,now);
  return state;
}

async function scan(b,s,now){
  const tickStarted=Date.now();
  if(s.scanPhase==="roots"){
    const roots=GAME_ROOTS.map(r=>({path:r.path+
      (r.pageable?"?page=1&perPage=100":"")}));
    const phase=phase2RootTasks().map(t=>({
      path:t.path+(t.mode==="list"?"?page=1&perPage=100":"")
    }));
    // French event list is sampled in the SAME scheduled campaign. The
    // existing English list remains the canonical fallback. Subsequent FR
    // pages are discovered by the standard pagination logic.
    const frenchEvents={path:"/game/v1/events?page=1&perPage=100&lang=fr"};
    await queue(b,s,[...roots,...phase,frenchEvents],now);
    s.scanPhase="done";s.status="checking";s.cursor=null;
    s.lastOutcome="baseline-indexed";
    scanPerf(s,now,0,Date.now()-tickStarted,true);
    await write(b,STATE,s);
    return "checking";
  }
  const prefix=s.scanPhase==="base"?runSource(s.sourceRun):
    s.scanPhase==="pending"?pendingPrefix:ROOT+"latest/";
  const listed=await b.list({prefix,limit:SCAN_PAGE_SIZE,...(s.cursor?{cursor:s.cursor}:{})});
  if(!Array.isArray(listed.objects)||
     listed.truncated===true&&(!listed.cursor||listed.cursor===s.cursor))
    throw Error("invalid-r2-list");
  const candidates=[];
  for(const item of listed.objects){
    if(!item.key.startsWith(prefix))throw Error("unexpected-r2-key");
    try{
      const v=await read(b,item.key);
      if(s.scanPhase==="base"){
        if(v?.status===200&&valid(v.path))
          candidates.push({path:v.path,sha256:v.sha256,objectKey:v.objectKey,
            storedAt:v.capturedAt||null});
      }else if(s.scanPhase==="pending"){
        if(v?.status==="pending"&&valid(v.path)&&
          Number.isSafeInteger(v.attempts)&&v.attempts<MAX_RECOVERY_RUNS&&
          Date.parse(v.nextAt||"")<=now&&v.lastRun!==s.runId){
          candidates.push({path:v.path,
            ...(valid(v.recoveryOf)?{recoveryOf:v.recoveryOf}:{}),
            ...(typeof v.recoveryPart==="string"?{recoveryPart:v.recoveryPart}:{})});
        }
      }else if(valid(v?.path)){
        candidates.push({path:v.path,sha256:v.sha256,objectKey:v.objectKey,
          storedAt:v.storedAt||null});
      }
    }catch{s.failed++;s.lastOutcome="unreadable-source-receipt";}
  }
  await queue(b,s,candidates,now);
  scanPerf(s,now,listed.objects.length,Date.now()-tickStarted);
  if(listed.truncated){s.cursor=listed.cursor;}
  else{s.scanPhase=s.scanPhase==="base"?"latest":
    s.scanPhase==="latest"?"pending":"roots";s.cursor=null;}
  await write(b,STATE,s);
  return "scanning";
}
async function priorSemantic(bucket,reference,noteBytes=()=>{}){
  // A V1 semanticHash included meta.hashes: never compare incompatible
  // profiles, and never rewrite the old immutable receipts/pointers.
  if(reference?.semanticVersion===SEMANTIC_VERSION&&
     SHA.test(reference?.semanticHash||""))return reference.semanticHash;
  const old=reference?.objectKey;
  if(typeof old!=="string"||!(old.startsWith(GAME_ARCHIVE_ROOT+"runs/")||
      old.startsWith(ROOT+"runs/")))return null;
  const obj=await bucket.get(old);
  if(!obj||Number.isFinite(obj.size)&&obj.size>8_000_000)return null;
  if(Number.isFinite(obj.size))noteBytes(obj.size);
  try{return semantic(JSON.parse(await obj.text()));}
  catch{return null;}
}
async function discover(bucket,s,path,payload,now){
  const candidates=[];
  const root=GAME_ROOTS.find(x=>path.split("?")[0]===x.path);
  const data=payload?.data;
  if(root?.detail&&Array.isArray(data)){
    for(const x of data){
      const id=typeof x==="string"?x:x?.id;
      if((typeof id==="string"||typeof id==="number")&&
         /^[A-Za-z0-9:_-]{1,200}$/.test(String(id)))
        candidates.push({path:root.detail.replace("{id}",encodeURIComponent(String(id)))});
    }
  }
  // A newly grown paginated root must not stop at the old last page.
  const episodicList=/^\/game\/v1\/episodics\/[^/?]+$/.test(path.split("?")[0]);
  if((root?.pageable||episodicList)&&Array.isArray(data)&&payload.meta){
    const url=new URL("https://api.example"+path);
    const page=Number(url.searchParams.get("page"));
    const per=Number(url.searchParams.get("perPage"));
    const total=payload.meta.perTotal;
    if(Number.isSafeInteger(total)&&total>=0&&
       Number.isSafeInteger(page)&&page>=1&&
       Number.isSafeInteger(per)&&per>0&&per<=100){
      const pages=Math.ceil(total/per);
      if(pages<=2500){
        for(let i=page+1;i<=pages;i++){
          const next=new URL(url);
          next.searchParams.set("page",String(i));
          candidates.push({path:next.pathname+next.search});
        }
      }else{s.failed++;s.lastOutcome="page-bound-exceeded";}
    }
  }
  // Existing conservative discovery: only official linked IDs/paths.
  try{candidates.push(...discoverGamePhase2(path,payload));}
  catch{s.failed++;s.lastOutcome="linked-discovery-failed";}
  await queue(bucket,s,candidates,now);
}
// Reuse the finite 472 escape hatches of the original collector. An HTTP 472
// is a data-size/refusal signal, NOT a rate limit: do not pause 15 minutes
// and retry the same oversized representation.
function alternatives(task){
  const path=task.path,base=path.split("?")[0];
  const root=GAME_ROOTS.find(x=>x.path===base);
  const result=[];
  // The documented ISO fusion detail can exceed the full object expansion.
  // Try only the one documented reduced representation after that exact 472;
  // archive its real response and receipt, without assuming its data shape.
  if(path==="/game/v1/upgradeData/iso8FuseCosts")
    result.push({path:path+"?itemFormat=id",recoveryOf:path,
      recoveryPart:"reduced-item-format"});
  if(task.recoveryPart==="abilities")
    result.push(...splitFailedAbilities(task));
  else result.push(...characterRecoveryTasks(path));
  if(root?.objectKeys&&root.detail)
    result.push(...root.objectKeys.map(id=>({
      path:root.detail.replace("{id}",encodeURIComponent(id)),
      recoveryOf:path,recoveryPart:"finite-detail"
    })));
  // Match the original collector's reduction/reset on pageable endpoints.
  const episodic=/^\/game\/v1\/episodics\/[^/?]+$/.test(base);
  if((root?.pageable||episodic)&&path.includes("?")){
    const url=new URL("https://api.invalid"+path);
    const per=Number(url.searchParams.get("perPage"));
    if(Number.isSafeInteger(per)&&per>1&&per<=100&&
      /^\d+$/.test(url.searchParams.get("page")||"")){
      url.searchParams.set("page","1");
      url.searchParams.set("perPage",String(Math.max(1,Math.floor(per/2))));
      result.push({path:url.pathname+url.search,
        recoveryOf:path,recoveryPart:"smaller-page"});
    }
  }
  return result.filter(x=>valid(x.path)).slice(0,16);
}
async function recordPending(b,s,task,reason,now){
  if(!valid(task.path))return;
  const h=await hash(task.path),key=pendingKey(h);
  const previous=await read(b,key);
  // A resolved URL can fail again in a later run: do not keep a false success.
  const again=previous?.status==="resolved";
  const anotherRun=previous?.lastRun!==s.runId;
  const associationSourceHash=reason==="http-404"?
    await associationSource(b,task.path,now):null;
  const expandedSourceHash=reason==="http-472"&&expandedParent(task.path)?
    await sourceSemantic(b,expandedParent(task.path),now):null;
  // A changed parent starts a fresh recovery attempt horizon. Do not let
  // old exhausted retries hide a genuinely new item/character revision.
  const changedParent=Boolean(previous&&(
    associationSourceHash&&SHA.test(previous.associationSourceHash||"")&&
      associationSourceHash!==previous.associationSourceHash||
    expandedSourceHash&&SHA.test(previous.expandedSourceHash||"")&&
      expandedSourceHash!==previous.expandedSourceHash));
  const attempts=(again||changedParent?0:previous?.attempts||0)+
    (anotherRun||changedParent?1:0);
  const nextAt=now+(associationSourceHash?ASSOCIATION_RETRY:WEEK);
  await write(b,key,{version:3,path:task.path,status:"pending",
    reason,attempts,lastRun:s.runId,
    firstSeenAt:previous?.firstSeenAt||new Date(now).toISOString(),
    lastSeenAt:new Date(now).toISOString(),
    nextAt:new Date(nextAt).toISOString(),
    // Do not destroy provenance of previously verified recovery variants.
    ...(Array.isArray(previous?.recoveredParts)?
      {recoveredParts:[...new Set(previous.recoveredParts.filter(valid))].slice(0,16)}:{}),
    ...(previous?.lastPartialAt?{lastPartialAt:previous.lastPartialAt}:{}),
    ...(again?{lastResolvedAt:previous.resolvedAt||null}:{lastResolvedAt:previous?.lastResolvedAt||null}),
    ...(associationSourceHash?{associationSourceHash}:{}),
    ...(expandedSourceHash?{expandedSourceHash}:{}),
    ...(!changedParent&&previous?.verifiedParts&&
      typeof previous.verifiedParts==="object"?
      {verifiedParts:previous.verifiedParts}:{}),
    ...(valid(task.recoveryOf||previous?.recoveryOf)?
      {recoveryOf:task.recoveryOf||previous.recoveryOf}:{}),
    ...(typeof (task.recoveryPart||previous?.recoveryPart)==="string"?
      {recoveryPart:task.recoveryPart||previous.recoveryPart}:{})});
  if(!previous)s.recoveryRecorded=(s.recoveryRecorded||0)+1;
}
async function resolvePending(b,s,task,now){
  const h=await hash(task.path),k=pendingKey(h),pending=await read(b,k);
  if(pending?.status==="pending")
    await write(b,k,{...pending,status:"resolved",
      resolvedAt:new Date(now).toISOString(),resolvedRun:s.runId});
  // A successful *part* is not proof the original 472 URL succeeded.
  if(valid(task.recoveryOf)){
    const pk=pendingKey(await hash(task.recoveryOf)),parent=await read(b,pk);
    if(parent?.status==="pending"){
      const parts=new Set(parent.recoveredParts||[]);
      parts.add(task.path);
      // Each timestamp is recorded only AFTER that specific receipt + blob
      // passed finishCommitted(). Historic unverified parts are not promoted.
      const verifiedParts={...(parent.verifiedParts||{})};
      if(expandedParent(parent.path)&&FULL_SECTIONS.includes(characterSegment(task.path)))
        verifiedParts[task.path]=new Date(now).toISOString();
      const update={...parent,recoveredParts:[...parts].slice(0,16),
        lastPartialAt:new Date(now).toISOString(),
        verifiedParts};
      if(SHA.test(parent.expandedSourceHash||"")&&freshFiveParts(update,now))
        update.nextAt=new Date(now+RENEW_AFTER).toISOString();
      await write(b,pk,update);
    }
  }
}
async function scheduleAlternatives(b,s,task,now){
  const proposed=alternatives(task);
  if(!proposed.length)return;
  const before=s.queued;
  await queue(b,s,proposed,now);
  s.recoveryQueued=(s.recoveryQueued||0)+(s.queued-before);
}
// A running legacy campaign already has failed checks under /checks/
// before this feature exists. Inspect their immutable receipts incrementally,
// with no additional Scopely requests, and schedule only documented fallbacks.
async function backfillFailures(b,s,now){
  if(!s.recoveryBackfill){
    s.recoveryBackfill={cursor:0,end:s.checked};
    await write(b,STATE,s);
  }
  const p=s.recoveryBackfill;
  let n=0;
  while(p.cursor<p.end&&n<BACKFILL_PER_TICK){
    const entry=await read(b,receiptKey(s.runId,p.cursor));
    if(entry?.status==="failed"&&valid(entry.path)){
      const task={path:entry.path},reason=entry.reason||"historical-failure";
      await recordPending(b,s,task,reason,now);
      if(reason==="http-472")await scheduleAlternatives(b,s,task,now);
    }
    p.cursor++;n++;
  }
  if(n)await write(b,STATE,s);
}

// A SHA-addressed pointer must describe the ACTUAL bytes kept in R2.
// A previous V1 pointer could contain the newest observed SHA despite still
// targeting older bytes (meta.asOf-only changes). Such pointers are refreshed.
function validObjectKey(key,storedSha){
  if(typeof key!=="string"||!SHA.test(storedSha||""))return false;
  if(!(key.startsWith(GAME_ARCHIVE_ROOT+"runs/")||
       key.startsWith(ROOT+"runs/")))return false;
  return key.endsWith("/objects/"+storedSha+".json")&&
    !key.includes("/../")&&!key.includes("//");
}
function validStamp(value,now){
  if(typeof value!=="string")return null;
  const stamp=Date.parse(value);
  return Number.isFinite(stamp)&&stamp<=now+5*60000&&stamp>=0?stamp:null;
}
async function usableReference(bucket,ref,now){
  if(!validObjectKey(ref?.objectKey,ref?.sha256))return null;
  const head=await bucket.head(ref.objectKey);
  if(!head)return null;
  // Prefer the date when these exact stored bytes were archived, not the
  // last check time. A missing date is treated as unknown, never "fresh".
  const storedAt=ref.storedAt||ref.capturedAt||
    (head.uploaded instanceof Date?head.uploaded.toISOString():
      typeof head.uploaded==="string"?head.uploaded:null);
  const time=validStamp(storedAt,now);
  if(time===null||now-time>=RENEW_AFTER)return null;
  return {sha256:ref.sha256,objectKey:ref.objectKey,storedAt};
}
function pointerFromReceipt(receipt,run,source){
  return {version:2,path:receipt.path,sha256:receipt.sha256,
    observedSha256:receipt.observedSha256||receipt.sha256,
    semanticHash:receipt.semanticHash,
    semanticVersion:receipt.semanticVersion||null,objectKey:receipt.objectKey,
    storedAt:receipt.storedAt,checkedAt:receipt.checkedAt,
    lastChangedAt:receipt.lastChangedAt||null,
    changed:receipt.status==="changed",refreshed:receipt.refreshed===true,
    receiptKey:receiptKey(run,source),runId:run};
}
// Finish a partially committed task WITHOUT an additional Scopely GET.
// A receipt is the recovery journal: it is durably saved before latest/.
// All side effects after it (latest, linked discovery, counters/checkpoint)
// may be safely replayed when a Worker is interrupted.
async function finishCommitted(b,s,task,receipt,now,noteBytes=()=>{}){
  if(receipt?.path!==task.path||
     !["changed","unchanged"].includes(receipt.status)||
     !SHA.test(receipt.semanticHash||"")||
     !validObjectKey(receipt.objectKey,receipt.sha256)||
     validStamp(receipt.storedAt,now)===null)
    return {error:"invalid-committed-receipt",retry:false};
  if(!await b.head(receipt.objectKey))
    return {error:"committed-object-missing",retry:false};
  const source=await b.get(receipt.objectKey);
  if(!source||Number.isFinite(source.size)&&source.size>8_000_000)
    return {error:"committed-object-unreadable",retry:false};
  if(Number.isFinite(source.size))noteBytes(source.size);
  let doc,rawSource;
  try{rawSource=await source.text();doc=JSON.parse(rawSource);}
  catch{return {error:"committed-object-invalid-json",retry:false};}
  if(!doc||typeof doc!=="object"||Array.isArray(doc)||!Object.hasOwn(doc,"data"))
    return {error:"committed-object-invalid-shape",retry:false};
  // Recompute/repair latest pointer only after the referenced object and
  // receipt exist. No false-complete state can be published before this.
  const pathHash=await hash(task.path);
  const pointer=pointerFromReceipt(receipt,s.runId,s.checked);
  const current=await read(b,latestKey(pathHash));
  if(!current||current.receiptKey!==pointer.receiptKey||
     current.sha256!==pointer.sha256||current.objectKey!==pointer.objectKey)
    await write(b,latestKey(pathHash),pointer);
  await discover(b,s,task.path,doc,now);
  // Derive icons from the same verified response; failure must never
  // block or repeat an otherwise successful official differential GET.
  if(/ability_material_/i.test(rawSource)){
    try{await noteAwakenedMaterials(b,doc,receipt,now);}
    catch{console.warn("game-awakened-catalog-update-failed");}
  }
  if(receipt.status==="changed"){
    s.changed++;s.lastChangedAt=receipt.lastChangedAt||receipt.checkedAt;
    if(/^\/game\/v1\/events(?:\?|\/|$)/.test(task.path)){
      // An event list/detail revision invalidates the last public projection.
      // Never fail a committed differential receipt just because the hint fails.
      try{await markGameEventsDirty(b,now);}
      catch{console.warn("game-events-dirty-marker-failed");}
    }
  }else s.unchanged++;
  if(receipt.refreshed===true)s.refreshed=(s.refreshed||0)+1;
  await resolvePending(b,s,task,now);
  s.checked++;s.lastCheckedAt=receipt.checkedAt;
  return {status:receipt.status,replayed:true};
}
async function checkOne(b,s,task,token,fetchImpl,now,committed=null,noteBytes=()=>{}){
  if(committed)return finishCommitted(b,s,task,committed,now,noteBytes);
  const h=await hash(task.path),last=await read(b,latestKey(h));
  const ref=last&&last.path===task.path?last:task;
  let response;
  const fetchStarted=Date.now();
  try{
    response=await fetchImpl(API+task.path,{method:"GET",cache:"no-store",
      redirect:"manual",signal:AbortSignal.timeout(15000),headers:{
        "x-api-key":API_KEY,Authorization:"Bearer "+token,
        "User-Agent":"APIClient/1.0 (Server)",Accept:"application/json"
      }});
  }catch{
    providerFetchPerf(s,now,Date.now()-fetchStarted,null,true);
    return {error:"network-error"};
  }
  providerFetchPerf(s,now,Date.now()-fetchStarted,response.status);
  if(response.status===429)return {error:"rate-limited",retry:true};
  if(response.status===472)return {error:"http-472",retry:false};
  if(!response.ok)return {error:"http-"+response.status,
    retry:![403,404,422,464,474].includes(response.status)};
  let parsed;
  const bodyStarted=Date.now();
  try{parsed=await readGameBody(response,b,s.runId,
    ROOT+"runs/"+s.runId);}
  catch{
    providerBodyPerf(s,now,Date.now()-bodyStarted);
    return {error:"parse-or-r2-error",retry:true};
  }
  noteBytes(parsed.bytes?.byteLength||parsed.byteCount||0);
  providerBodyPerf(s,now,Date.now()-bodyStarted);
  if(parsed.status==="archived-unindexed")
    return {error:"unindexed-large-json",objectKey:parsed.objectKey,retry:false};
  if(parsed.status!=="ok")return {error:parsed.status,retry:true};
  // DD9 room responses with empty data must never become successful archives.
  if(DD9_COMBAT_SET.has(task.path.slice((DD9_ROOT_PATH+"/").length).split("?")[0])&&
     task.path.startsWith(DD9_ROOT_PATH+"/")&&
     !validDd9CombatDocument(parsed.data))
    return {error:"dd9-empty-room-data",retry:false};
  const raw=await hash(parsed.bytes);
  const sem=await semantic(parsed.data);
  const oldSem=await priorSemantic(b,ref,noteBytes);
  const unchanged=(oldSem&&sem===oldSem)||(!oldSem&&raw===ref.sha256);
  const capturedAt=new Date(now).toISOString();
  const usable=unchanged?await usableReference(b,ref,now):null;
  const refreshed=Boolean(unchanged&&!usable);
  let objectKey=usable?.objectKey||null;
  let storedSha=usable?.sha256||null;
  let storedAt=usable?.storedAt||null;
  if(!objectKey){
    storedSha=raw;storedAt=capturedAt;
    objectKey=ROOT+"runs/"+s.runId+"/objects/"+raw+".json";
    if(!await b.head(objectKey))
      await b.put(objectKey,parsed.bytes,opts);
    // HEAD is the storage barrier before any success receipt/pointer.
    if(!await b.head(objectKey))
      return {error:"stored-object-not-visible",retry:true};
  }
  // The receipt is a per-task write-ahead journal. Its deterministic key
  // is replayed, NEVER overwritten. A retry resumes finishCommitted.
  const receipt={version:2,path:task.path,
    status:unchanged?"unchanged":"changed",
    checkedAt:capturedAt,sha256:storedSha,observedSha256:raw,
    semanticHash:sem,semanticVersion:SEMANTIC_VERSION,
    objectKey,storedAt,refreshed,
    lastChangedAt:unchanged?last?.lastChangedAt||null:capturedAt,
    sourceRun:s.sourceRun,sourceReceipt:ref.receiptKey||null};
  const journal=receiptKey(s.runId,s.checked);
  if(await b.head(journal))
    return {error:"receipt-raced-before-commit",retry:true};
  await write(b,journal,receipt);
  return finishCommitted(b,s,task,receipt,now,noteBytes);
}
function done(s,now){
  finishGamePerf(s,now);
  s.status=s.failed?"partial":"completed";s.completedAt=new Date(now).toISOString();
  s.scanPhase="done";s.lastOutcome=s.status;
}
export async function gameDifferentialStatus(env){
  if(!env?.CAPTAIN_BUCKET?.get)return {status:"storage-unavailable"};
  try{return visible(await read(env.CAPTAIN_BUCKET,STATE),
    env.GAME_DIFF_ENABLED==="true");}
  catch{return {status:"unavailable"};}
}

const DD9_ID="dd_id_insanity_event_card_info_09";
const DD9_ROOT_PATH="/game/v1/dds/"+DD9_ID;
const DD9_ENQUEUE=ROOT+"admin-targets/dd9.json";
// Playable combat positions confirmed against the official DD9 map.
// A1 is the starting point; the other seven non-combat positions are excluded.
const DD9_COMBAT_ROOMS=Object.freeze([
  "A2","A3","A5","A6","A7","B9","C9","D9",
  "C7","C6","C5","C4","D4","E7","E6","E5"
]);
const DD9_COMBAT_SET=new Set(DD9_COMBAT_ROOMS);
const dd9CombatPath=room=>DD9_ROOT_PATH+"/"+room;
const validDd9CombatDocument=doc=>Boolean(doc?.data&&
  typeof doc.data==="object"&&!Array.isArray(doc.data)&&
  typeof doc.data.combatId==="string"&&doc.data.combatId.length>0);

// Explicit, one-shot enqueue through the existing differential checkpoint.
// This performs R2 reads/writes only; the minute Cron makes provider requests.
export async function enqueueDd9Rooms(env,now=Date.now()){
  if(env?.GAME_DIFF_ENABLED!=="true")return {status:"disabled"};
  const b=env?.CAPTAIN_BUCKET;
  if(!b?.get||!b?.put||!b?.head||!env?.ROSTER_BATCH_LOCK?.get)
    return {status:"storage-unavailable"};
  const holder=crypto.randomUUID();
  let acquired=false;
  try{
    acquired=await lock(env,holder,"acquire");
    if(!acquired)return {status:"busy"};
    const active=await read(b,ACTIVE);
    if(!UID.test(active?.runId||""))return {status:"source-archive-missing"};
    const base=await read(b,GAME_ARCHIVE_ROOT+"runs/"+active.runId+"/progress.json");
    if(!["completed","completed-with-gaps"].includes(base?.status)||
       base.phase2?.status!=="done")return {status:"source-archive-incomplete"};
    const s=await read(b,STATE);
    if(!s||s.sourceRun!==active.runId)return {status:"differential-missing"};
    const prior=await read(b,DD9_ENQUEUE);
    if(prior?.version===2&&prior.runId===s.runId&&prior.status==="queued")
      return {status:"already-queued",queued:prior.queued||0,
        archived:prior.archived||0,runId:s.runId};
    if(prior?.version===2&&prior.runId===s.runId&&prior.status==="prepared"&&
       Number.isSafeInteger(prior.writeIndex)&&s.writeIndex>prior.writeIndex){
      s.status="checking";s.completedAt=null;
      s.lastOutcome="admin-dd9-targeted-queue";
      await write(b,STATE,s);
      prior.status="queued";prior.queued=Math.max(0,
        s.queued-(prior.queuedBefore||0));
      prior.completedAt=new Date(now).toISOString();
      await write(b,DD9_ENQUEUE,prior);
      return {status:"queued",discovered:prior.discovered||16,
        archived:prior.archived||0,pending:prior.pending||0,
        queued:prior.queued,runId:s.runId};
    }
    if(!["completed","partial"].includes(s.status)||
       s.readIndex!==s.writeIndex)
      return {status:"campaign-active",campaignStatus:s.status};
    const rootPointer=await read(b,latestKey(await hash(DD9_ROOT_PATH)));
    if(rootPointer?.path!==DD9_ROOT_PATH||
       typeof rootPointer.objectKey!=="string"||
       !rootPointer.objectKey.startsWith(ROOT+"runs/")||
       !SHA.test(rootPointer.sha256||"")||
       !rootPointer.objectKey.endsWith("/objects/"+rootPointer.sha256+".json"))
      return {status:"official-dd9-source-not-indexed"};
    const rootObject=await b.get(rootPointer.objectKey);
    if(!rootObject)return {status:"official-dd9-source-object-missing"};
    let payload;
    try{payload=JSON.parse(await rootObject.text());}
    catch{return {status:"official-dd9-source-invalid"};}
    if(payload?.data?.name!=="DARK DIMENSION IX"||
       !Array.isArray(payload.data.rays))
      return {status:"official-dd9-source-invalid"};
    const positions=new Set(officialDarkDimensionRoomIds(payload.data.rays));
    if(positions.size!==23)return {status:"invalid-official-position-count",
      discovered:positions.size,expected:23};
    if(!DD9_COMBAT_ROOMS.every(room=>positions.has(room)))
      return {status:"official-combat-position-missing"};
    // The previous combined full query returned 422; A2 baseline returns
    // the actual node record. Queue only verified playable coordinates.
    const byPath=new Map(DD9_COMBAT_ROOMS.map(room=>{
      const path=dd9CombatPath(room);
      return [path,{path}];
    }));
    const candidates=[];
    let archived=0,pending=0;
    for(const task of byPath.values()){
      const h=await hash(task.path);
      const latest=await read(b,latestKey(h));
      if(latest?.path===task.path&&SHA.test(latest.sha256||"")&&
         typeof latest.objectKey==="string"&&
         latest.objectKey.startsWith(ROOT+"runs/")&&
         latest.objectKey.endsWith("/objects/"+latest.sha256+".json")&&
         await b.head(latest.objectKey)){
        const object=await b.get(latest.objectKey);
        if(object){
          try{
            const document=JSON.parse(await object.text());
            if(validDd9CombatDocument(document)){archived++;continue;}
          }catch{}
        }
      }
      const pendingRecord=await read(b,pendingKey(h));
      if(pendingRecord?.status==="pending"){pending++;continue;}
      candidates.push(task);
    }
    // Persist an intent before queue writes. If the Worker is interrupted
    // after the checkpoint write, the next explicit call recognizes the
    // advanced writeIndex and does not append the same batch twice.
    const intent={version:2,runId:s.runId,status:"prepared",
      writeIndex:s.writeIndex,queuedBefore:s.queued,paths:candidates.map(x=>x.path),
      discovered:DD9_COMBAT_ROOMS.length,archived,pending,preparedAt:new Date(now).toISOString()};
    await write(b,DD9_ENQUEUE,intent);
    if(!candidates.length){
      intent.status="queued";intent.queued=0;intent.completedAt=new Date(now).toISOString();
      await write(b,DD9_ENQUEUE,intent);
      return {status:"nothing-to-queue",discovered:DD9_COMBAT_ROOMS.length,archived,pending,queued:0,runId:s.runId};
    }
    const queuedBefore=s.queued;
    await queue(b,s,candidates,now);
    const queued=s.queued-queuedBefore;
    if(queued>0){
      s.status="checking";s.completedAt=null;s.lastOutcome="admin-dd9-targeted-queue";
      await write(b,STATE,s);
    }
    intent.status="queued";intent.queued=Math.max(0,queued);
    intent.completedAt=new Date(now).toISOString();
    await write(b,DD9_ENQUEUE,intent);
    return {status:queued?"queued":"already-seen",discovered:DD9_COMBAT_ROOMS.length,
      archived,pending,queued:Math.max(0,queued),runId:s.runId};
  }catch{
    return {status:"unavailable"};
  }finally{if(acquired)try{await lock(env,holder,"release");}catch{}}
}

export async function runGameDifferentialTick(env,fetchImpl=fetch,now=Date.now()){
  if(env?.GAME_DIFF_ENABLED!=="true")return {status:"disabled"};
  if(!env?.CAPTAIN_BUCKET?.get||!env.CAPTAIN_BUCKET?.put||
     !env.CAPTAIN_BUCKET?.head||!env.CAPTAIN_BUCKET?.list||
     !env.ROSTER_BATCH_LOCK?.get)return {status:"storage-unavailable"};
  // A completed scheduled pass does not need two Durable Object lock calls on
  // every minute tick. Always check the current archive pointer first: if
  // an admin starts a new baseline, the very next tick uses the locked path.
  try{
    const b=env.CAPTAIN_BUCKET,active=await read(b,ACTIVE);
    if(!UID.test(active?.runId||""))
      return {status:"awaiting-initial-archive"};
    const s=await read(b,STATE);
    if(s&&["completed","partial"].includes(s.status)&&
       s.readIndex>=s.writeIndex&&s.sourceRun===active.runId&&
       !scheduledTrigger(s,active.runId,now))
      return {status:"up-to-date",...visible(s,true,now),
        nextAt:nextGameScheduledAt(now)};
  }catch{
    // On an uncertain R2 read, continue with the original locked checks.
  }
  const holder=crypto.randomUUID();
  let acquired=false;
  try{
    acquired=await lock(env,holder,"acquire");
    if(!acquired)return {status:"busy"};
    const b=env.CAPTAIN_BUCKET,active=await read(b,ACTIVE);
    if(!UID.test(active?.runId||""))return {status:"awaiting-initial-archive"};
    const base=await read(b,GAME_ARCHIVE_ROOT+"runs/"+active.runId+"/progress.json");
    if(!["completed","completed-with-gaps"].includes(base?.status))
      return {status:"awaiting-initial-completion"};
    if(base.phase2&&base.phase2.status!=="done")
      return {status:"awaiting-phase2"};
    let s=await read(b,STATE);
    if(s&&["completed","partial"].includes(s.status)&&
       Number.isSafeInteger(s.readIndex)&&Number.isSafeInteger(s.writeIndex)&&
       s.readIndex<s.writeIndex){
      // Recover an admin-enqueued batch if the Worker stopped after its
      // durable queue write but before it changed the status to checking.
      s.status="checking";s.completedAt=null;
      s.lastOutcome="resuming-durable-queue";
      await write(b,STATE,s);
    }
    if(!s||["completed","partial"].includes(s.status)){
      const trigger=scheduledTrigger(s,active.runId,now);
      if(!trigger)return {status:"up-to-date",...visible(s,true,now),
        nextAt:nextGameScheduledAt(now)};
      // Resume the SAME differential pipeline, checkpoints, lock and budget.
      // No seven-day fallback, Friday trigger, or second Cron.
      s=make(active.runId,now,s,trigger);await write(b,STATE,s);
    }
    if(s.sourceRun!==active.runId){
      // Another admin started a full archive between scheduled checks. Keep
      // the old checkpoint for inspection and resume from the new baseline.
      await write(b,ROOT+"runs/"+s.runId+"/superseded.json",{
        ...visible(s,true),supersededAt:new Date(now).toISOString()});
      s=make(active.runId,now,null,"initial");await write(b,STATE,s);
    }
    // Record only from deployment for pre-existing checkpoints.
    ensureGamePerf(s,now);
    // Claim a slot even if the current campaign began earlier.
    // This prevents a duplicate launch if it finishes in the same hour.
    const currentSlot=gameScheduledSlot(now);
    if(currentSlot&&s.scheduledSlot!==currentSlot){
      s.scheduledSlot=currentSlot;await write(b,STATE,s);
    }
    if(s.pauseUntil&&Date.parse(s.pauseUntil)>now)
      return {status:"cooldown",nextAt:s.pauseUntil};
    resume429Perf(s,now);
    if(s.status==="scanning"){
      await scan(b,s,now);
      return {status:s.status,queued:s.queued,scanPhase:s.scanPhase};
    }
    if(s.status!=="checking")return {status:"invalid-state"};
    // Backfill even if the old campaign's normal queue was already drained.
    // Never restart/re-scan the collection or reset its read checkpoint.
    await backfillFailures(b,s,now);
    if(s.readIndex>=s.writeIndex&&
       s.recoveryBackfill.cursor>=s.recoveryBackfill.end){
      done(s,now);checkTickPerf(s,now,0,0);await write(b,STATE,s);
      return {status:s.status,changed:s.changed,unchanged:s.unchanged,failed:s.failed};
    }
    // Shared global /game cap and Durable Object lock, no separate 1500/day throttle.
    let budget=await read(b,budgetKey(now))||{date:date(now),used:0,diffUsed:0};
    // Legacy budget entries can have valid used/diffUsed but no date.
    // The budgetKey is day-scoped; preserve counters and normalize in place.
    if((budget.date!==undefined&&budget.date!==date(now))||
       !Number.isSafeInteger(budget.used)||budget.used<0||
       budget.used>GAME_ARCHIVE_DAILY_LIMIT)
      return {status:"invalid-budget"};
    if(budget.diffUsed!==undefined&&(!Number.isSafeInteger(budget.diffUsed)||
       budget.diffUsed<0||budget.diffUsed>DAILY))return {status:"invalid-diff-budget"};
    if(budget.date===undefined){budget.date=date(now);await write(b,budgetKey(now),budget);}
    noteBudgetPerf(s,now,budget.used,GAME_ARCHIVE_DAILY_LIMIT);
    let token=null,calls=0,processed=0,bodyBytes=0;
    const checkedAtStart=s.checked;
    // Replays do not consume a provider GET or its budget. The existing
    // journal is inspected before reserving a request.
    while(processed<TICK&&bodyBytes<TICK_BODY_BYTES&&s.readIndex<s.writeIndex){
      const batch=await read(b,key(s.runId,s.readIndex));
      if(!Array.isArray(batch)||!batch.length||batch.length>80)
        return {status:"invalid-queue"};
      if(s.readOffset>=batch.length){
        s.readIndex++;s.readOffset=0;await write(b,STATE,s);continue;
      }
      const task=batch[s.readOffset];
      if(!valid(task?.path))return {status:"invalid-path"};
      const journal=await read(b,receiptKey(s.runId,s.checked));
      if(journal&&journal.path!==task.path)
        return {status:"receipt-task-mismatch"};
      if(!journal){
        if(budget.used>=GAME_ARCHIVE_DAILY_LIMIT|| (budget.diffUsed||0)>=DAILY){
          blockedBudgetPerf(s,now);break;
        }
        resumeBudgetPerf(s,now);
        if(!token){
          token=await appToken(env,fetchImpl,now);
          if(!token){s.pauseUntil=new Date(now+HOUR).toISOString();
            s.lastOutcome="app-oauth-unavailable";await write(b,STATE,s);
            return {status:"app-oauth-unavailable"};}
        }
        budget.used++;budget.diffUsed=(budget.diffUsed||0)+1;
        calls++;await write(b,budgetKey(now),budget);
        noteBudgetPerf(s,now,budget.used,GAME_ARCHIVE_DAILY_LIMIT);
      }
      processed++;
      const result=await checkOne(b,s,task,token,fetchImpl,now,journal,
        size=>{bodyBytes+=size;});
      if(result.error){
        s.lastOutcome=result.error;
        s.retries++;
        if(result.error==="rate-limited"||result.retry&&s.retries<3){
          s.pauseUntil=new Date(now+(result.error==="rate-limited"?HOUR:
            15*60000)).toISOString();
          if(result.error==="rate-limited")
            start429Perf(s,now,Date.parse(s.pauseUntil));
          checkTickPerf(s,now,calls,s.checked-checkedAtStart);
          await write(b,STATE,s);
          return {status:"cooldown",lastOutcome:result.error,calls};
        }
        s.failed++;
        await recordPending(b,s,task,result.error,now);
        if(result.error==="http-472")await scheduleAlternatives(b,s,task);
        // Failed checks are recorded separately. Never replace a successfully
        // committed journal merely because its finalization later failed.
        await write(b,failureKey(s.runId,s.checked),{
          version:2,path:task.path,status:"failed",reason:result.error,
          checkedAt:new Date(now).toISOString(),
          ...(result.objectKey?{objectKey:result.objectKey}:{})});
        s.checked++;
      }
      s.retries=0;s.pauseUntil=null;
      s.readOffset++;await write(b,STATE,s);
    }
    if(s.readIndex<s.writeIndex&&s.readOffset>=
       (await read(b,key(s.runId,s.readIndex)))?.length){
      s.readIndex++;s.readOffset=0;await write(b,STATE,s);
    }
    if(s.readIndex>=s.writeIndex&&
       s.recoveryBackfill.cursor>=s.recoveryBackfill.end)
      done(s,now);
    checkTickPerf(s,now,calls,s.checked-checkedAtStart);
    // One bounded checkpoint update per active minute; no new R2 key.
    await write(b,STATE,s);
    return {status:s.status,checked:s.checked,changed:s.changed,
      unchanged:s.unchanged,failed:s.failed,calls};
  }catch(error){
    console.warn("game-differential-tick-error",JSON.stringify({
      name:error?.name||"Error",message:String(error?.message||"unavailable").slice(0,160)
    }));
    try{await write(env.CAPTAIN_BUCKET,ROOT+"admin-targets/dd9-last-tick.json",{
      status:"exception",at:new Date(now).toISOString(),
      reason:String(error?.name||"Error")
    });}catch{}
    return {status:"unavailable"};
  }
  finally{if(acquired)try{await lock(env,holder,"release");}catch{}}
}

// Read-only persistent status for the admin DD9 enqueue control.
export async function dd9TargetedStatus(env){
  const b=env?.CAPTAIN_BUCKET;
  if(!b?.get)return {status:"storage-unavailable"};
  try{
    const intent=await read(b,DD9_ENQUEUE);
    if(!intent||intent.version!==2)return {status:"not-started"};
    const state=await read(b,STATE);
    if(!state||state.runId!==intent.runId)
      return {status:"previous-campaign",queued:intent.queued||0};
    const paths=Array.isArray(intent.paths)?intent.paths:[];
    let archived=0;
    for(const path of paths){
      const latest=await read(b,latestKey(await hash(path)));
      if(latest?.path===path&&typeof latest.objectKey==="string"&&
         await b.head(latest.objectKey))archived++;
    }
    const total=paths.length;
    const processed=Math.min(total,Math.max(0,
      (state.checked||0)-(intent.queuedBefore||0)));
    const finished=state.readIndex>=state.writeIndex&&
      ["partial","completed"].includes(state.status);
    return {status:finished?"finished":state.status,
      queued:intent.queued||0,discovered:intent.discovered||0,
      archived:archived+(intent.archived||0),processed,
      failed:finished?Math.max(0,total-archived):null,
      total,completedAt:finished?state.completedAt:null,
      lastCheckedAt:state.lastCheckedAt||null,
      lastOutcome:state.lastOutcome||null,
      pauseUntil:state.pauseUntil||null,
      readIndex:state.readIndex,writeIndex:state.writeIndex,
      lastTick:await read(b,ROOT+"admin-targets/dd9-last-tick.json"),
      runId:intent.runId};
  }catch{return {status:"unavailable"};}
}

// Single, explicit admin diagnostic. No expansion, queue mutation, or response-body disclosure.
const DD9_A1_PROBE=ROOT+"admin-targets/dd9-a1-probe.json";
export async function probeDd9A1(env,fetchImpl=fetch,now=Date.now()){
  const b=env?.CAPTAIN_BUCKET;
  if(!b?.get||!b?.put||!env?.ROSTER_BATCH_LOCK?.get)return {status:"storage-unavailable"};
  const holder=crypto.randomUUID();let acquired=false;
  try{
    acquired=await lock(env,holder,"acquire");
    if(!acquired)return {status:"busy"};
    const previous=await read(b,DD9_A1_PROBE);
    if(previous?.date===date(now))return {status:"already-tested-today",result:previous};
    const budget=await read(b,budgetKey(now))||{used:0,diffUsed:0};
    if((budget.used||0)>=GAME_ARCHIVE_DAILY_LIMIT)return {status:"daily-budget-exhausted"};
    const token=await appToken(env,fetchImpl,now);
    if(!token)return {status:"app-oauth-unavailable"};
    budget.used=(budget.used||0)+1;
    await write(b,budgetKey(now),budget);
    const path=DD9_ROOT_PATH+"/A1";
    let result;
    try{
      const response=await fetchImpl(API+path,{method:"GET",cache:"no-store",
        redirect:"manual",signal:AbortSignal.timeout(15000),headers:{
          "x-api-key":API_KEY,Authorization:"Bearer "+token,
          "User-Agent":"APIClient/1.0 (Server)",Accept:"application/json"
        }});
      result={status:"tested",httpStatus:response.status,ok:response.ok,
        path,checkedAt:new Date(now).toISOString(),date:date(now)};
      if(response.ok){
        const contentType=response.headers.get("content-type")||"";
        if(contentType.includes("json")){
          try{
            const payload=await response.json();
            result.dataKeys=payload?.data&&typeof payload.data==="object"?
              Object.keys(payload.data).slice(0,30):[];
          }catch{result.bodyStatus="invalid-json";}
        }
      }else{await response.body?.cancel();}
    }catch{result={status:"network-error",path,checkedAt:new Date(now).toISOString(),date:date(now)};}
    await write(b,DD9_A1_PROBE,result);
    return result;
  }catch{return {status:"unavailable"};}
  finally{if(acquired)try{await lock(env,holder,"release");}catch{}}
}
export async function dd9A1ProbeStatus(env){
  try{return await read(env.CAPTAIN_BUCKET,DD9_A1_PROBE)||{status:"not-tested"};}
  catch{return {status:"unavailable"};}
}

// Strictly bounded, one request per explicit click and expansion per UTC day.
const DD9_EXPANSIONS=Object.freeze({baseline:"",nodeReqs:"?nodeReqs=full",
  nodeCombat:"?nodeCombat=full",nodeRewards:"?nodeRewards=full"});
const dd9ExpansionKey=mode=>ROOT+"admin-targets/dd9-expansion-"+mode+".json";
export async function dd9ExpansionDiagnosticStatus(env){
  try{
    const out={status:"ready",tests:{}};
    for(const mode of Object.keys(DD9_EXPANSIONS))
      out.tests[mode]=await read(env.CAPTAIN_BUCKET,dd9ExpansionKey(mode));
    return out;
  }catch{return {status:"unavailable"};}
}
export async function probeDd9Expansion(env,mode,fetchImpl=fetch,now=Date.now()){
  if(!Object.hasOwn(DD9_EXPANSIONS,mode))return {status:"invalid-mode"};
  const b=env?.CAPTAIN_BUCKET;
  if(!b?.get||!b?.put||!env?.ROSTER_BATCH_LOCK?.get)return {status:"storage-unavailable"};
  const holder=crypto.randomUUID();let acquired=false;
  try{
    acquired=await lock(env,holder,"acquire");
    if(!acquired)return {status:"busy"};
    const key=dd9ExpansionKey(mode),previous=await read(b,key);
    if(previous?.date===date(now))return {status:"already-tested-today",result:previous};
    const budget=await read(b,budgetKey(now))||{used:0,diffUsed:0};
    if((budget.used||0)>=GAME_ARCHIVE_DAILY_LIMIT)return {status:"daily-budget-exhausted"};
    const token=await appToken(env,fetchImpl,now);
    if(!token)return {status:"app-oauth-unavailable"};
    budget.used=(budget.used||0)+1;
    await write(b,budgetKey(now),budget);
    const path=DD9_ROOT_PATH+"/A1"+DD9_EXPANSIONS[mode];
    let result;
    try{
      const response=await fetchImpl(API+path,{method:"GET",cache:"no-store",
        redirect:"manual",signal:AbortSignal.timeout(15000),headers:{
          "x-api-key":API_KEY,Authorization:"Bearer "+token,
          "User-Agent":"APIClient/1.0 (Server)",Accept:"application/json"
        }});
      result={status:"tested",mode,httpStatus:response.status,ok:response.ok,
        checkedAt:new Date(now).toISOString(),date:date(now)};
      if(response.ok){
        if((response.headers.get("content-type")||"").includes("json")){
          try{
            const payload=await response.json();
            const shape=value=>value===null?"null":Array.isArray(value)?"array":typeof value;
            result.rootShape=shape(payload);
            result.rootKeys=payload&&typeof payload==="object"&&!Array.isArray(payload)?
              Object.keys(payload).slice(0,20):[];
            result.dataShape=shape(payload?.data);
            result.dataKeys=payload?.data&&typeof payload.data==="object"&&!Array.isArray(payload.data)?
              Object.keys(payload.data).slice(0,30):[];
            result.dataLength=Array.isArray(payload?.data)?payload.data.length:null;
          }catch{result.bodyStatus="invalid-json";}
        }else{result.bodyStatus="non-json";await response.body?.cancel();}
      }else{await response.body?.cancel();}
    }catch{result={status:"network-error",mode,date:date(now),checkedAt:new Date(now).toISOString()};}
    await write(b,key,result);
    return result;
  }catch{return {status:"unavailable"};}
  finally{if(acquired)try{await lock(env,holder,"release");}catch{}}
}

// Safe metadata-only inspection of one official DD9 room response.
const DD9_META_PROBE=ROOT+"admin-targets/dd9-a2-meta.json";
export async function dd9MetaProbeStatus(env){
  try{return await read(env.CAPTAIN_BUCKET,DD9_META_PROBE)||{status:"not-tested"};}
  catch{return {status:"unavailable"};}
}
export async function probeDd9Meta(env,fetchImpl=fetch,now=Date.now()){
  const b=env?.CAPTAIN_BUCKET;
  if(!b?.get||!b?.put||!env?.ROSTER_BATCH_LOCK?.get)return {status:"storage-unavailable"};
  const holder=crypto.randomUUID();let acquired=false;
  try{
    acquired=await lock(env,holder,"acquire");
    if(!acquired)return {status:"busy"};
    const prior=await read(b,DD9_META_PROBE);
    if(prior?.date===date(now))return {status:"already-tested-today",result:prior};
    const budget=await read(b,budgetKey(now))||{used:0,diffUsed:0};
    if((budget.used||0)>=GAME_ARCHIVE_DAILY_LIMIT)return {status:"daily-budget-exhausted"};
    const token=await appToken(env,fetchImpl,now);
    if(!token)return {status:"app-oauth-unavailable"};
    budget.used=(budget.used||0)+1;await write(b,budgetKey(now),budget);
    const path=DD9_ROOT_PATH+"/A2";let result;
    try{
      const response=await fetchImpl(API+path,{method:"GET",cache:"no-store",
        redirect:"manual",signal:AbortSignal.timeout(15000),headers:{
          "x-api-key":API_KEY,Authorization:"Bearer "+token,
          "User-Agent":"APIClient/1.0 (Server)",Accept:"application/json"
        }});
      result={status:"tested",roomId:"A2",httpStatus:response.status,date:date(now),
        checkedAt:new Date(now).toISOString()};
      if(response.ok&&(response.headers.get("content-type")||"").includes("json")){
        const json=await response.json();
        const describe=value=>({type:value===null?"null":Array.isArray(value)?"array":typeof value,
          keys:value&&typeof value==="object"&&!Array.isArray(value)?Object.keys(value).slice(0,30):[],
          length:Array.isArray(value)?value.length:null});
        result.data=describe(json?.data);
        result.meta=describe(json?.meta);
        // Only structural metadata, no actual values, IDs, player information or response bodies.
        result.metaFields=json?.meta&&typeof json.meta==="object"&&!Array.isArray(json.meta)?
          Object.fromEntries(Object.entries(json.meta).slice(0,15).map(([k,v])=>[k,describe(v)])):{};
      }else await response.body?.cancel();
    }catch{result={status:"network-error",date:date(now),checkedAt:new Date(now).toISOString()};}
    await write(b,DD9_META_PROBE,result);return result;
  }catch{return {status:"unavailable"};}
  finally{if(acquired)try{await lock(env,holder,"release");}catch{}}
}
