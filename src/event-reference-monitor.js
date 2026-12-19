// Daily, private health report. Uses the existing refresh coordinator; no
// player payload or credential is written to the report or console.
import {CAPTAIN_PREFIX,getCaptainRecord} from "./captain-vault.js";
import {EVENT_REFERENCE_CONFIG_KEY,EVENT_REFERENCE_HEALTH_KEY,
  LEGACY_EVENT_REFERENCE_CONFIG_KEY,readEventReferenceConfig,migrateEventReference} from "./game-events-reference.js";
import {DAILY_EVENTS_KEY} from "./public-events.js";

const DAY=86400000;
async function json(bucket,key){
  const o=await bucket.get(key);
  return o?JSON.parse(await o.text()):null;
}
export async function checkEventReference(env,now=Date.now()){
  const bucket=env?.CAPTAIN_BUCKET;
  if(!bucket?.get||!bucket?.put)return {status:"unavailable"};
  let authStatus="unknown",storageStatus="unknown",collectionStatus="unknown";
  let migration="not-needed",lastCollectionAt=null,nextExpiryAt=null;
  try{
    migration=(await migrateEventReference(env,now)).status;
    const config=await readEventReferenceConfig(bucket);
    const persistent=await json(bucket,EVENT_REFERENCE_CONFIG_KEY);
    storageStatus=persistent?.state==="cleared"?"cleared":
      persistent?"persistent":config?"legacy":"missing";
    if(!config)authStatus="selection-missing";
    else{
      const key=CAPTAIN_PREFIX+config.session;
      const grant=await getCaptainRecord(bucket,env.CAPTAIN_ENCRYPTION_KEY_HEX,key,now);
      if(!grant)authStatus="reconnect-required";
      else if(!grant.scope.split(/\s+/).includes("m3p.f.pr.act"))authStatus="scope-missing";
      else{
        nextExpiryAt=Number.isSafeInteger(grant.accessExpiresAt)?new Date(grant.accessExpiresAt).toISOString():null;
        const binding=env.CAPTAIN_REFRESH_COORDINATOR;
        if(!binding?.idFromName)authStatus="unavailable";
        else{
          const res=await binding.get(binding.idFromName(key)).fetch(
            new Request("https://captain-coordinator.internal/",{method:"POST",
              headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"status",key})}));
          const result=await res.json().catch(()=>null);
          authStatus=result?.status==="active"?"active":
            ["revoked","absent","reconnect-required"].includes(result?.status)?"reconnect-required":
            result?.reason==="gated-refresh"?"gated-refresh":"temporarily-unavailable";
          if(Number.isSafeInteger(result?.accessExpiresAt))
            nextExpiryAt=new Date(result.accessExpiresAt).toISOString();
        }
      }
    }
    const daily=await json(bucket,DAILY_EVENTS_KEY);
    const eligibility=daily?.catalog?.objectiveEligibility;
    const observed=Date.parse(eligibility?.observedAt||"");
    if(eligibility?.source==="scopely-player-level110-reference"&&
      eligibility.bracket==="85_and_up"&&Array.isArray(eligibility.eligibleEventIds)&&
      eligibility.eligibleEventIds.length>0&&Number.isFinite(observed)&&observed<=now){
      lastCollectionAt=new Date(observed).toISOString();
      collectionStatus=now-observed<=2*DAY?"recent":"stale";
    }else collectionStatus="missing";
  }catch{ /* Keep the distinct unknown states and surface an alert. */ }
  let previous=null;
  try{previous=await json(bucket,EVENT_REFERENCE_HEALTH_KEY);}catch{}
  const healthy=authStatus==="active"&&storageStatus==="persistent"&&collectionStatus==="recent";
  const day=new Date(now).toISOString().slice(0,10);
  const oldCount=Number.isSafeInteger(previous?.consecutiveFailures)?previous.consecutiveFailures:0;
  const consecutiveFailures=healthy?0:previous?.day===day?Math.max(1,oldCount):
    previous?.status==="alert"&&previous.day===new Date(now-DAY).toISOString().slice(0,10)?oldCount+1:1;
  const report={version:1,day,checkedAt:new Date(now).toISOString(),
    status:healthy?"ok":"alert",authStatus,storageStatus,collectionStatus,
    lastCollectionAt,nextExpiryAt,migration,consecutiveFailures};
  // Alert transitions are visible in the existing admin screen and Worker logs.
  await bucket.put(EVENT_REFERENCE_HEALTH_KEY,JSON.stringify(report),
    {httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});
  return report;
}
