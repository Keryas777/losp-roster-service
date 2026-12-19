// Shared R2-only eligibility. Approval is independent of an active OAuth grant.
import {readCollectibleApprovals,readGuestApprovals} from "./guest-alliance-approvals.js";
import {CAPTAIN_PREFIX,captainConfigReady,getCaptainRecord} from "./captain-vault.js";
import {listCaptainSessionKeys} from "./alliance-coverage.js";

const FP=/^[a-f0-9]{64}$/;
export const CONNECTION_PREFIX="roster-sync/v1/connection-history/";
const INDEX="roster-batches/v1/connected-alliances/sessions/";
const metadata={httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}};
export async function rememberConnection(bucket,fp,at=new Date().toISOString()){
  if(!FP.test(fp)||!Number.isFinite(Date.parse(at)))throw Error("invalid-connection");
  const key=CONNECTION_PREFIX+fp+".json";
  // First observation only. The existing approval registry has the same lifetime.
  if(!await bucket.get(key))await bucket.put(key,JSON.stringify({version:1,connectedAt:at}),metadata);
}
async function read(bucket,key){
  const obj=await bucket.get(key);
  if(!obj||obj.size>2048)return null;
  try{const raw=await obj.text();return raw.length<=2048?JSON.parse(raw):null;}
  catch{return null;}
}
export async function collectionEligibility(env,now=Date.now(),{remember=false}={}){
  if(!captainConfigReady(env))return {status:"unavailable",rows:[]};
  const bucket=env.CAPTAIN_BUCKET;
  try{
    const approvals=await readCollectibleApprovals(env);
    if(approvals.status!=="configured")return {status:approvals.status,rows:[]};
    const guests=await readGuestApprovals(env);
    const owned=new Set(approvals.lospAlliances.map(a=>a.fingerprint));
    const guestKeys=new Map((guests.alliances||[]).map(a=>[a.fingerprint,a.allianceKey]));
    const keys=await listCaptainSessionKeys(bucket);
    const active=new Set(),seen=new Set();
    // Bound parallel storage operations. Never refresh a grant or call Scopely.
    for(let i=0;i<keys.length;i+=5){
      await Promise.all(keys.slice(i,i+5).map(async key=>{
        const item=await read(bucket,INDEX+key.slice(CAPTAIN_PREFIX.length));
        if(!FP.test(item?.fingerprint||"")||!Number.isFinite(Date.parse(item.observedAt)))return;
        seen.add(item.fingerprint);
        const grant=await getCaptainRecord(bucket,env.CAPTAIN_ENCRYPTION_KEY_HEX,key,now);
        if(grant)
          active.add(item.fingerprint);
      }));
    }
    const rows=[];
    for(const a of approvals.alliances){
      const prior=await read(bucket,CONNECTION_PREFIX+a.fingerprint+".json");
      const attempt=await read(bucket,"roster-auto/v1/last-attempt/"+a.fingerprint+".json");
      const priorSuccess=attempt?.version===1&&attempt.httpStatus===200&&
        ["complete","partial-consent","in-progress","complete-co-members"].includes(attempt.outcome);
      const wasConnected=(prior?.version===1&&Number.isFinite(Date.parse(prior.connectedAt)))||priorSuccess;
      if(remember&&active.has(a.fingerprint)&&!wasConnected)
        try{await rememberConnection(bucket,a.fingerprint,new Date(now).toISOString());}catch{}
      const status=active.has(a.fingerprint)?"connected":
        wasConnected||seen.has(a.fingerprint)?"connection-unavailable":"awaiting-connection";
      rows.push({...a,kind:owned.has(a.fingerprint)?"losp":"guest",...(guestKeys.get(a.fingerprint)?{allianceKey:guestKeys.get(a.fingerprint)}:{}),
        status,collectable:status==="connected"});
    }
    return {status:"ok",rows,guestRegistryStatus:approvals.guestRegistryStatus};
  }catch{return {status:"unavailable",rows:[]};}
}
