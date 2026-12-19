import {collectionRetry} from "./collection-retry-policy.js";
import {collectionEligibility} from "./collection-eligibility.js";
// Opt-in private roster scheduler. No public snapshots, WebApp pushes or Sheets writes.
import {captainConfigReady} from "./captain-vault.js";
import {readCollectibleApprovals} from "./guest-alliance-approvals.js";
import {handleRosterMicrobatch,BATCH_PREFIX} from "./private-roster-batches.js";
import {dispatchLoSPRosterCampaigns} from "./losp-roster-github-dispatch.js";
import {dispatchGuestRosterCampaigns} from "./guest-roster-github-dispatch.js";
import {dispatchCompleteTrophyCards} from "./trophy-github-dispatch.js";
import {rosterAttemptKey,rosterCooldownKey,rosterAttemptRecord}
  from "./roster-auto-diagnostics.js";

export const ROSTER_CRON="* 2-3,14-15 * * *";
// Per-invocation bound, not a Scopely quota: 2 x 24 GET stays below the
// Cloudflare Workers Free limit of 50 external subrequests per invocation.
export const TICK_API_BUDGET=24;
export const ALLIANCES_PER_TICK=2;
const FREE_FULL_API_BUDGET=44; // leaves headroom beneath Workers Free 50
const PAID_MAX_API_BUDGET=300; // opt-in only after the paid plan is confirmed
const ROOT="roster-auto/v1/";
const GLOBAL_LOCK="f".repeat(64); // A separate Durable Object from the alliance locks.
const BASE_URL="https://losp-roster-service.deliriousfan7.workers.dev";
const MINUTE=60000;
const FP=/^[a-f0-9]{64}$/;
const dayKey=d=>ROOT+"days/"+d+".json";
const pauseKey=rosterCooldownKey;
const dateOf=ms=>new Date(ms).toISOString().slice(0,10);
const isFullMode=env=>env?.ROSTER_FULL_COLLECTION_ENABLED==="true";
const providerBudget=env=>{
  if(!isFullMode(env))return TICK_API_BUDGET;
  const configured=Number(env?.ROSTER_FULL_COLLECTION_REQUEST_BUDGET);
  return Number.isSafeInteger(configured)&&configured>=FREE_FULL_API_BUDGET&&
    configured<=PAID_MAX_API_BUDGET?configured:FREE_FULL_API_BUDGET;
};

async function read(bucket,key){
  const obj=await bucket.get(key);
  if(!obj)return null;
  const raw=await obj.text();
  if(raw.length>7000)throw Error("invalid scheduler state");
  return JSON.parse(raw);
}
async function write(bucket,key,value){
  await bucket.put(key,JSON.stringify(value),{
    httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}
  });
}
async function lease(env,action,holder){
  const b=env.ROSTER_BATCH_LOCK;
  const stub=b.get(b.idFromName(GLOBAL_LOCK));
  const res=await stub.fetch(new Request("https://roster-lock.internal/",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action,holder,fingerprint:GLOBAL_LOCK})
  }));
  return res.ok&&(await res.json()).status===
    (action==="acquire"?"acquired":"released");
}
export function rosterWindow(cron,scheduledTime){
  if(cron!==ROSTER_CRON||!Number.isFinite(scheduledTime))return null;
  // Cloudflare may dispatch a per-minute cron several seconds after the nominal
  // minute boundary. Round DOWN to the containing 1-minute slot so a delayed
  // dispatch still runs, but duplicate dispatches use the SAME idempotency key.
  // ScheduledController.scheduledTime is epoch milliseconds (per Cloudflare).
  const slotMs=Math.floor(scheduledTime/MINUTE)*MINUTE;
  const d=new Date(slotMs);
  if(!Number.isFinite(d.getTime()))return null;
  const h=d.getUTCHours(),m=d.getUTCMinutes();
  let period,start;
  if(h>=2&&h<=3){period="am";start=2;}
  else if(h>=14&&h<=15){period="pm";start=14;}
  else return null;
  const date=dateOf(slotMs),tick=(h-start)*60+m;
  return {date,campaign:date+"-"+period,tick,
    stamp:d.toISOString().slice(0,16)+"Z"};
}
// A deliberate, admin-authenticated diagnostic invocation may run outside
// the normal cron windows. It shares the normal global lock, measured request counts,
// 1-minute idempotency key and R2 campaign checkpoints with the scheduler.
// The requester never controls the clock or campaign; the authenticated
// targeted-resume handler alone may choose an approved alliance.
export function manualRosterWindow(now){
  if(!Number.isFinite(now))return null;
  const slotMs=Math.floor(now/MINUTE)*MINUTE;
  const d=new Date(slotMs);
  if(!Number.isFinite(d.getTime()))return null;
  const date=dateOf(slotMs),h=d.getUTCHours(),m=d.getUTCMinutes();
  // During a real window use exactly the cron's selection and idempotency.
  const planned=rosterWindow(ROSTER_CRON,slotMs);
  if(planned)return planned;
  // Between the two daily windows resume the AM campaign; after the PM
  // window, resume PM. No third campaign is ever created by the diagnostic.
  const period=h<14?"am":"pm";
  const tick=h*60+m;
  return {date,campaign:date+"-"+period,tick,
    stamp:d.toISOString().slice(0,16)+"Z"};
}
export async function rosterAutoStatus(env,time=Date.now()){
  const enabled=env?.ROSTER_AUTO_ENABLED==="true";
  const retention=env?.ROSTER_RETENTION_CONFIRMED==="true";
  const out={enabled,retentionConfirmed:retention,
    dailyBudget:null,perTickBudget:providerBudget(env),
    fullCollectionEnabled:isFullMode(env),
    alliancesPerTick:isFullMode(env)?1:ALLIANCES_PER_TICK,
    utcWindows:["02:00–04:00","14:00–16:00"],frequencyMinutes:1};
  if(!captainConfigReady(env))return {status:"storage-unavailable",...out};
  try{
    const data=await read(env.CAPTAIN_BUCKET,dayKey(dateOf(time)));
    return {status:enabled&&retention?"ready":"disabled",...out,
      requestsToday:Number.isSafeInteger(data?.used)?data.used:0,
      lastOutcome:typeof data?.lastOutcome==="string"?data.lastOutcome:null,
      lastTick:typeof data?.lastTick==="string"?data.lastTick:null};
  }catch{return {status:"unavailable",...out};}
}
// Used only from handleAdmin, AFTER its Cloudflare Access JWT validation.
// A real POST is required: a link, GET, foreign Origin or unexpected payload
// must never trigger even a single Scopely request.
export async function handleAdminRosterAutoTest(request,env,fetchImpl=fetch,now=Date.now()){
  const headers={"Cache-Control":"private, no-store",
    "X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex"};
  if(request.method!=="POST")return Response.json({status:"method-not-allowed"},
    {status:405,headers});
  const origin=new URL(request.url).origin;
  if(origin!==BASE_URL||request.headers.get("Origin")!==origin||
     !(request.headers.get("Content-Type")||"").toLowerCase().startsWith("application/json"))
    return Response.json({status:"forbidden"},{status:403,headers});
  try{
    const raw=await request.text();
    if(raw.length>64||!raw.trim())throw Error("invalid");
    const body=JSON.parse(raw);
    if(!body||typeof body!=="object"||Array.isArray(body)||
       Object.keys(body).length!==0)throw Error("invalid");
  }catch{return Response.json({status:"invalid-payload"},{status:400,headers});}
  const result=await runRosterAutoTick(env,{scheduledTime:now,cron:ROSTER_CRON},
    fetchImpl,{manual:true});
  return Response.json(result,{headers});
}

// A specifically approved alliance can be resumed with the very same bounded
// scheduler path. Authentication happens in handleAdmin before this handler.
export async function handleAdminRosterAutoResume(request,env,fetchImpl=fetch,now=Date.now()){
  const headers={"Cache-Control":"private, no-store",
    "X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex"};
  if(request.method!=="POST")
    return Response.json({status:"method-not-allowed"},{status:405,headers});
  const origin=new URL(request.url).origin;
  if(origin!==BASE_URL||request.headers.get("Origin")!==origin||
     !(request.headers.get("Content-Type")||"").toLowerCase().startsWith("application/json"))
    return Response.json({status:"forbidden"},{status:403,headers});
  let fingerprint;
  try{
    const raw=await request.text();
    if(raw.length>160||!raw.trim())throw Error("invalid");
    const body=JSON.parse(raw);
    if(!body||typeof body!=="object"||Array.isArray(body)||
       Object.keys(body).length!==1||!FP.test(body.fingerprint))
      throw Error("invalid");
    fingerprint=body.fingerprint;
  }catch{
    return Response.json({status:"invalid-selection"},{status:400,headers});
  }
  const result=await runRosterAutoTick(env,{scheduledTime:now,cron:ROSTER_CRON},
    fetchImpl,{manual:true,targetFingerprint:fingerprint});
  return Response.json(result,{status:result.status==="alliance-not-approved"?403:200,
    headers});
}

export async function runRosterAutoTick(env,controller,fetchImpl=fetch,options={}){
  if(env?.ROSTER_AUTO_ENABLED!=="true")return {status:"disabled"};
  if(env?.ROSTER_RETENTION_CONFIRMED!=="true")
    return {status:"retention-not-confirmed"};
  if(!captainConfigReady(env)||!env.ROSTER_BATCH_LOCK?.get)
    return {status:"storage-unavailable"};
  const timestamp=controller?.scheduledTime;
  const manual=options?.manual===true;
  const target=options?.targetFingerprint;
  if(target!==undefined&&(!manual||!FP.test(target)))
    return {status:"invalid-selection"};
  const slot=manual?manualRosterWindow(timestamp):
    rosterWindow(controller?.cron,timestamp);
  if(!slot)return {status:"outside-window"};
  const hour=new Date(timestamp).getUTCHours();
  // A targeted action may resume the *current UTC day*, never a future or
  // previous campaign. AM starts at 02:00 UTC, PM at 14:00 UTC.
  if(target&&slot.campaign.endsWith("-am")&&hour<2)
    return {status:"campaign-not-open"};
  const manualRecovery=Boolean(target&&
    (slot.campaign.endsWith("-am")?hour>=4:hour>=16));
  const holder=crypto.randomUUID();
  let acquired=false;
  try{
    acquired=await lease(env,"acquire",holder);
    if(!acquired)return {status:"busy"};
    const bucket=env.CAPTAIN_BUCKET;
    const raw=await read(bucket,dayKey(slot.date));
    // Invalid counter states are fail-closed, never replaced with zero.
    if(raw&&(raw.date!==slot.date||!Number.isSafeInteger(raw.used)||
       raw.used<0||
       !Number.isSafeInteger(raw.ticks)||raw.ticks<0))
      return {status:"invalid-budget-state"};
    const d=raw||{date:slot.date,used:0,ticks:0,lastTick:null};
    // Daily request counts are telemetry, not an undocumented Scopely quota.
    const eligibility=await collectionEligibility(env,timestamp,{remember:true});
    const approval={status:eligibility.status==="ok"?"configured":eligibility.status,
      alliances:eligibility.rows.filter(a=>a.collectable),
      lospAlliances:eligibility.rows.filter(a=>a.collectable&&a.kind==="losp")};
    if(approval.status!=="configured"||!approval.alliances.length)
      return {status:"no-approved-alliances"};
    const alliances=approval.alliances.map(a=>a.fingerprint).sort();
    const fullMode=isFullMode(env);
    // Catch-up runs inside the shared minute Cron after other R2 work.
    // Keep a lower, bounded provider budget than the dedicated roster Cron.
    const tickBudget=options?.bootstrap===true?
      Math.min(providerBudget(env),20):providerBudget(env);
    // A full-alliance pass receives the entire invocation budget. Completed
    // campaigns should not waste future minutes when many guests are approved.
    const candidates=[];
    for(const fp of alliances){
      if(fullMode&&!target){
        const state=await read(bucket,BATCH_PREFIX+fp+"/progress.json");
        if(state?.campaign===slot.campaign&&state.selfCompleted===true){
          const receipt=await read(bucket,BATCH_PREFIX+fp+"/latest-complete.json");
          // Never skip a nominally complete progress marker without its
          // matching, unexpired R2 completion receipt.
          if(receipt?.runId===state.runId&&
             receipt?.membershipDigest===state.membershipDigest&&
             Number.isFinite(Date.parse(receipt.expiresAt))&&
             Date.parse(receipt.expiresAt)>timestamp)continue;
        }
      }
      if(fullMode&&!target){
        const pause=await read(bucket,pauseKey(fp));
        if(Number.isFinite(Date.parse(pause?.until))&&Date.parse(pause.until)>timestamp)continue;
      }
      candidates.push(fp);
    }
    if(new Set(alliances).size!==alliances.length||
       alliances.includes(GLOBAL_LOCK))return {status:"invalid-approvals"};
    // Invalid/unapproved selections must never consume a slot or query Scopely.
    if(target&&!alliances.includes(target))return {status:
      eligibility.rows.some(a=>a.fingerprint===target)?
        "approved-alliance-unavailable":"alliance-not-approved"};
    if(d.lastTick===slot.stamp)return {status:"already-processed"};
    // Idempotency checkpoint. Per-day counts are telemetry, not a daily limit.
    await write(bucket,dayKey(slot.date),{
      date:slot.date,used:d.used,ticks:d.ticks+1,
      lastTick:slot.stamp,lastOutcome:"reserved"
    });
    const selected=[];
    if(target)selected.push(target);
    else{
      const perTick=fullMode?1:manual?1:ALLIANCES_PER_TICK;
      for(let i=0;i<Math.min(perTick,candidates.length);i++)
        selected.push(candidates[(slot.tick*perTick+i)%candidates.length]);
    }
    let used=0;
    const outcomes=[];
    for(const fp of selected){
      const pause=await read(bucket,pauseKey(fp));
      let count=0,outcome="cooldown",statusCode=200,retryAt=null;
      if(!pause||!Number.isFinite(Date.parse(pause.until))||
         Date.parse(pause.until)<=timestamp){
        const limitedFetch=async(url,fetchOptions)=>{
          if(new URL(url).hostname==="api.marvelstrikeforce.com"){
            if(count>=tickBudget)throw Error("scopely-invocation-limit");
            count++;
          }
          return fetchImpl(url,fetchOptions);
        };
        limitedFetch.remainingRequests=()=>Math.max(0,tickBudget-count);
        const req=new Request(BASE_URL+"/admin/api/roster-batch",{
          method:"POST",headers:{Origin:BASE_URL,"Content-Type":"application/json"},
          body:JSON.stringify({fingerprint:fp})
        });
        try{
          const res=await handleRosterMicrobatch(req,env,limitedFetch,timestamp,{
            campaign:slot.campaign,tick:slot.stamp,
            ...(manualRecovery?{manualRecovery:true}:{})
          });
          statusCode=res.status;
          const result=await res.json();
          outcome=typeof result.status==="string"?
            result.status.slice(0,65):"unavailable";
        }catch{outcome="unavailable";statusCode=503;}
        if(statusCode!==200&&outcome!=="busy"&&outcome!=="already-processed-tick"){
          const decision=collectionRetry(outcome,timestamp,slot.campaign);
          retryAt=decision.retryAt;
          // A 429 cooldown still applies across the window boundary.
          const until=outcome==="rate-limited"?
            new Date(timestamp+60*MINUTE).toISOString():retryAt;
          if(until)await write(bucket,pauseKey(fp),{
            until,reason:outcome==="rate-limited"?"429":"error",disposition:decision.status
          });
        }else await bucket.delete(pauseKey(fp));
      }
      // Save the last REAL attempt, not an idle "complete" or a cooldown
      // poll. An observability write failure must never stop collecting.
      // Only bounded status codes are written: no response body or IDs.
      if(count>0||statusCode!==200){
        try{
          await write(bucket,rosterAttemptKey(fp),
            rosterAttemptRecord(slot,outcome,statusCode,count,retryAt));
        }catch{/* Auxiliary telemetry must not block the roster collector. */}
      }
      used+=count;
      outcomes.push({fingerprint:fp,status:outcome,httpStatus:statusCode,requests:count});
    }
    const outcome=outcomes.length===1?outcomes[0].status:
      outcomes.length===0?"up-to-date":"processed";
    await write(bucket,dayKey(slot.date),{
      date:slot.date,used:d.used+used,ticks:d.ticks+1,
      lastTick:slot.stamp,lastOutcome:outcome,
      lastMode:target?"admin-resume":manual?"admin-test":"cron",
      outcomes:outcomes.map(o=>({status:o.status,requests:o.requests}))
    });
    // Wake GitHub as soon as every private R2 receipt is complete. Checking
    // every five minutes also retries a transient GitHub outage, but never
    // triggers another Scopely request or blocks the collector.
    let githubDispatch="disabled";
    if(slot.tick%5===0||(used>0&&outcomes.some(o=>
      o.status==="complete"||o.status==="partial-consent"))){
      try{githubDispatch=await dispatchLoSPRosterCampaigns(env,slot,
        options.githubFetch||fetch);}
      catch{githubDispatch="unavailable";}
    }
    // Guest campaigns publish independently as soon as EACH approved,
    // WebApp-bound alliance has its own complete R2 receipt. They never delay
    // LoSP publication or change provider collection requests.
    let guestRosterDispatch=null;
    if(slot.tick%5===0||(used>0&&outcomes.some(o=>
      o.status==="complete"||o.status==="partial-consent"))){
      try{guestRosterDispatch=await dispatchGuestRosterCampaigns(
        env,slot,options.githubFetch||fetch);}
      catch{guestRosterDispatch={status:"unavailable"};}
    }
    // Trophy cards are available at the beginning of the roster microbatches:
    // trigger independently of member-roster completion, with five-minute
    // retry checks and an immediate check after every actual provider tick.
    let trophyDispatch="disabled";
    if(slot.campaign.endsWith("-am")&&
       [4,6].includes(new Date(timestamp).getUTCDay())&&
       (slot.tick%5===0||used>0)){
      try{trophyDispatch=await dispatchCompleteTrophyCards(env,slot,
        approval.lospAlliances.map(a=>a.fingerprint),options.githubFetch||fetch);}
      catch{trophyDispatch="unavailable";}
    }
    return {status:outcome,requestsThisTick:used,
      requestsToday:d.used+used,campaign:slot.campaign,
      ...(githubDispatch!=="disabled"?{githubDispatch}:{}),
      ...(guestRosterDispatch?.status==="ok"?
        {guestRosterDispatch:{
          dispatched:guestRosterDispatch.dispatched,
          already:guestRosterDispatch.already,
          awaiting:guestRosterDispatch.awaiting,
          failed:guestRosterDispatch.failed
        }}:{}),
      ...(trophyDispatch!=="disabled"?{trophyDispatch}:{}),
      ...(outcomes.length===1?{httpStatus:outcomes[0].httpStatus}:{}),
      alliancesProcessed:outcomes.length,
      ...(manual?{alliance:approval.alliances.find(a=>a.fingerprint===selected[0])?.name||"approved"}:{})};
  }catch{return {status:"unavailable"};}
  finally{if(acquired)try{await lease(env,"release",holder);}catch{}}
}
