// Private manual balances. The opaque session key changes on reconnect.
// Only a cryptographically verified provider subject can address shared storage.
import {CAPTAIN_PREFIX,validDurableGrantKey} from "./captain-vault.js";
const HEX=/^[a-f0-9]{64}$/;
const FIELDS=["SC","HC"];
const response=(body,status=200)=>Response.json(body,{status,headers:{
  "Cache-Control":"private, no-store, max-age=0","CDN-Cache-Control":"no-store",
  "X-Robots-Tag":"noindex","X-Content-Type-Options":"nosniff","Vary":"Cookie"}});
export function validBalanceUpdate(value){
  return value&&typeof value==="object"&&!Array.isArray(value)&&
    Object.keys(value).length===1&&FIELDS.includes(Object.keys(value)[0])&&
    (Object.values(value)[0]===null||Number.isSafeInteger(Object.values(value)[0])&&Object.values(value)[0]>=0);
}
export function normalizeBalances(record){
  const balances={};
  if(record?.version!==1||!record.balances||typeof record.balances!=="object")return balances;
  for(const field of FIELDS){
    const row=record.balances[field];
    if(row&&Number.isSafeInteger(row.quantity)&&row.quantity>=0&&Number.isFinite(Date.parse(row.updatedAt)))
      balances[field]={quantity:row.quantity,updatedAt:row.updatedAt,source:"manual"};
  }
  return balances;
}
export async function balanceSubject(bucket,sessionKey){
  if(!bucket?.get||!validDurableGrantKey(sessionKey))return null;
  try{
    const object=await bucket.get("oauth-account-links/v1/sessions/"+sessionKey.slice(CAPTAIN_PREFIX.length)+".json");
    if(!object)return null;
    const evidence=JSON.parse(await object.text());
    return evidence.version===1&&evidence.evidence==="validated-oidc-issuer-subject"&&HEX.test(evidence.subjectTag||"")
      ?evidence.subjectTag:null;
  }catch{return null;}
}
export async function handlePlannerBalances(request,env,grant,now=Date.now(),storageNamespace="production"){
  const bucket=env?.CAPTAIN_BUCKET;
  const subject=await balanceSubject(bucket,grant.sessionKey);
  if(!subject||!bucket?.put)return response({status:"unavailable",reason:"verified-identity-required"},503);
  const key=(storageNamespace==="experimental-v32"?"maddoxx-personal-balances/experimental-v32/v1/":"maddoxx-personal-balances/v1/")+subject+".json";
  if(!["GET","PUT"].includes(request.method))return response({error:"method-not-allowed"},405);
  let update;
  if(request.method==="PUT"){
    if(request.headers.get("Origin")!=="https://losp-roster-service.deliriousfan7.workers.dev"||
      !/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||""))
      return response({error:"forbidden"},403);
    try{
      const raw=await request.text();if(raw.length>128)throw Error();
      update=JSON.parse(raw);
    }catch{return response({error:"invalid-balance"},400);}
    if(!validBalanceUpdate(update))return response({error:"invalid-balance"},400);
  }
  try{
    const object=await bucket.get(key);
    let balances={};
    if(object){
      const record=JSON.parse(await object.text());
      if(record?.version!==1||!record.balances)return response({error:"balance-storage-invalid"},503);
      balances=normalizeBalances(record);
    }
    if(update){
      const [field,quantity]=Object.entries(update)[0];
      if(quantity===null)delete balances[field];
      else balances[field]={quantity,updatedAt:new Date(now).toISOString(),source:"manual"};
      // Conditional writes avoid overwriting changes from another device.
      const onlyIf=new Headers(object?{"If-Match":object.httpEtag||'"'+object.etag+'"'}:{"If-None-Match":"*"});
      const saved=await bucket.put(key,JSON.stringify({version:1,balances}),{
        onlyIf,httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});
      if(!saved)return response({error:"balance-conflict"},409);
    }
    return response({status:"ok",balances});
  }catch{return response({error:"balance-storage-unavailable"},503);}
}
