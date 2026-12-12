// Reads verified, already archived public /game/v1 character gear costs.
// It never calls Scopely, writes R2, or receives/stores personal inventory.
import {GAME_ARCHIVE_ROOT} from "./game-catalog-archive.js";

const DAY=86400000,MAX_AGE=30*DAY,MAX_OBJECT_BYTES=2_000_000;
const CHAR_ID=/^[A-Za-z0-9:_-]{1,120}$/;
const RUN=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SHA=/^[0-9a-f]{64}$/;
const ISO_CLASSES=new Set(["striker","fortifier","healer","skirmisher","raider"]);
const HEADERS={"Cache-Control":"private, no-store, max-age=0",
  "CDN-Cache-Control":"no-store","X-Robots-Tag":"noindex",
  "X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const json=(body,status=200)=>Response.json(body,{status,headers:HEADERS});
const timestamp=value=>typeof value==="string"?Date.parse(value):NaN;

export async function plannerGamePathHash(path){
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(path));
  return [...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,"0")).join("");
}

async function readVerifiedGameObject(bucket,path,now){
  const pointerKey=GAME_ARCHIVE_ROOT+"diff/latest/"+await plannerGamePathHash(path)+".json";
  const pointerObject=await bucket.get(pointerKey);
  if(!pointerObject||!Number.isFinite(pointerObject.size)||pointerObject.size>4096)
    return {status:"unavailable",reason:"archive-miss"};
  let pointer;
  try{pointer=JSON.parse(await pointerObject.text());}catch{return {status:"unavailable",reason:"invalid-pointer"};}
  const storedAt=timestamp(pointer?.storedAt),checkedAt=timestamp(pointer?.checkedAt);
  const run=typeof pointer?.runId==="string"&&RUN.test(pointer.runId)?pointer.runId:null;
  if(pointer?.version!==2||pointer.path!==path||!SHA.test(pointer.sha256||"")||
     !SHA.test(pointer.observedSha256||"")||!run||
     !Number.isFinite(storedAt)||storedAt>now+300000||now-storedAt>=MAX_AGE||
     !Number.isFinite(checkedAt)||checkedAt>now+300000||now-checkedAt>=MAX_AGE||
     pointer.objectKey!==GAME_ARCHIVE_ROOT+"diff/runs/"+run+"/objects/"+pointer.sha256+".json"||
     !new RegExp("^"+GAME_ARCHIVE_ROOT.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+
       "diff/runs/"+run+"/checks/\\d{8}\\.json$").test(pointer.receiptKey||""))
    return {status:"unavailable",reason:"unverified-pointer"};

  const receiptObject=await bucket.get(pointer.receiptKey);
  if(!receiptObject||!Number.isFinite(receiptObject.size)||receiptObject.size>6144)
    return {status:"unavailable",reason:"receipt-missing"};
  let receipt;
  try{receipt=JSON.parse(await receiptObject.text());}catch{return {status:"unavailable",reason:"invalid-receipt"};}
  if(receipt?.version!==2||!["changed","unchanged"].includes(receipt.status)||
     receipt.path!==path||receipt.sha256!==pointer.sha256||
     receipt.observedSha256!==pointer.observedSha256||!SHA.test(receipt.observedSha256||"")||receipt.objectKey!==pointer.objectKey||
     receipt.checkedAt!==pointer.checkedAt||receipt.storedAt!==pointer.storedAt||
     !Number.isFinite(timestamp(receipt.checkedAt))||timestamp(receipt.checkedAt)>now+300000||
     now-timestamp(receipt.checkedAt)>=MAX_AGE||!RUN.test(receipt.sourceRun||""))
    return {status:"unavailable",reason:"receipt-mismatch"};

  const object=await bucket.get(pointer.objectKey);
  if(!object||!Number.isFinite(object.size)||object.size>MAX_OBJECT_BYTES)
    return {status:"unavailable",reason:"object-missing"};
  const raw=await object.text();
  if(new TextEncoder().encode(raw).byteLength!==object.size||
     await plannerGamePathHash(raw)!==pointer.sha256)
    return {status:"unavailable",reason:"object-integrity"};
  let payload;
  try{payload=JSON.parse(raw);}catch{return {status:"unavailable",reason:"invalid-game-data"};}
  if(!payload||typeof payload!=="object"||Array.isArray(payload)||
     payload.data===undefined||payload.data===null||typeof payload.data!=="object")
    return {status:"unavailable",reason:"invalid-game-data"};
  return {status:"available",payload:payload.data,meta:payload.meta||null,storedAt:pointer.storedAt};
}

function gearTierCosts(data,from,to){
  const tiers=data?.gearTiers;
  if(!tiers||typeof tiers!=="object")
    return {status:"unknown",reason:"cost-data-unavailable"};
  const totals=new Map();
  for(let tier=from+1;tier<=to;tier++){
    const tierData=Array.isArray(tiers)?tiers.find(row=>Number(row?.tier)===tier):tiers[String(tier)];
    const slots=tierData?.slots;
    if(!Array.isArray(slots)||slots.length!==6)
      return {status:"unknown",reason:"tier-cost-unavailable"};
    for(const slot of slots){
      const piece=slot?.piece&&typeof slot.piece==="object"?slot.piece:slot;
      const pieces=piece?.flatCost;
      // A base material is itself the equipped item. A crafted piece has an
      // explicit flatCost expansion; missing that expansion is ambiguous.
      if(pieces===undefined){
        if(typeof piece?.id!=="string"||!CHAR_ID.test(piece.id))
          return {status:"unknown",reason:"incomplete-flat-cost"};
        totals.set(piece.id,(totals.get(piece.id)||0)+1);
        continue;
      }
      if(!Array.isArray(pieces))return {status:"unknown",reason:"incomplete-flat-cost"};
      for(const entry of pieces){
        const id=entry?.item?.id,quantity=entry?.quantity;
        if(typeof id!=="string"||!CHAR_ID.test(id)||!Number.isSafeInteger(quantity)||quantity<0)
          return {status:"unknown",reason:"invalid-cost-entry"};
        totals.set(id,(totals.get(id)||0)+quantity);
      }
    }
  }
  return totals.size?{status:"known",costs:[...totals].map(([itemId,quantity])=>({itemId,quantity}))}:
    {status:"unknown",reason:"empty-cost"};
}

function iso8AbilityCosts(data,classId,from,to){
  const levels=data?.[classId];
  if(!levels||typeof levels!=="object"||Array.isArray(levels))
    return {status:"unknown",reason:"iso-class-cost-unavailable"};
  const totals=new Map();
  for(let level=from+1;level<=to;level++){
    const rows=levels[String(level)];
    if(!Array.isArray(rows))return {status:"unknown",reason:"iso-level-cost-unavailable"};
    for(const entry of rows){
      const id=entry?.item?.id,quantity=entry?.quantity;
      if(typeof id!=="string"||!CHAR_ID.test(id)||!Number.isSafeInteger(quantity)||quantity<0)
        return {status:"unknown",reason:"invalid-cost-entry"};
      totals.set(id,(totals.get(id)||0)+quantity);
    }
  }
  return {status:"known",costs:[...totals].map(([itemId,quantity])=>({itemId,quantity}))};
}

const targetKind=target=>target?.kind==="iso"?"iso":"gearTier";
const targetKey=target=>targetKind(target)==="iso"?
  target.id+"|iso|"+target.classId+"|"+target.from+"|"+target.to:
  target.id+"|gearTier|"+target.from+"|"+target.to;

export async function readPlannerUpgradeCosts(bucket,targets,now=Date.now()){
  if(!bucket?.get)return json({error:"storage-unavailable"},503);
  if(!Array.isArray(targets)||targets.length<1||targets.length>10||targets.some(target=>{
    if(!target||!CHAR_ID.test(target.id||"")||!Number.isSafeInteger(target.from)||
       !Number.isSafeInteger(target.to)||target.from<0||target.to<=target.from)return true;
    if(target.kind==="iso")return !ISO_CLASSES.has(target.classId)||target.to>20;
    return target.kind!==undefined&&target.kind!=="gearTier"||target.to>25;
  }))
    return json({error:"invalid-targets"},400);
  const distinct=new Map(targets.map(target=>[targetKey(target),target]));
  if(distinct.size!==targets.length)return json({error:"duplicate-target"},400);
  const isoTargets=targets.filter(target=>targetKind(target)==="iso");
  let isoSource=null;
  if(isoTargets.length){
    try{isoSource=await readVerifiedGameObject(bucket,"/game/v1/upgradeData/iso8AbilityUpgradeCosts",now);}
    catch{isoSource={status:"unavailable",reason:"archive-unavailable"};}
  }
  const results=[];
  for(const target of targets){
    const kind=targetKind(target);
    if(kind==="iso"){
      const base={...target,kind};
      if(isoSource?.status!=="available"){
        results.push({...base,status:"unknown",reason:isoSource?.reason||"iso-cost-data-unavailable"});
        continue;
      }
      results.push({...base,...iso8AbilityCosts(isoSource.payload,target.classId,target.from,target.to),
        storedAt:isoSource.storedAt});
      continue;
    }
    if(target.to>20){results.push({id:target.id,kind,from:target.from,to:target.to,
      status:"unknown",reason:"tier-cost-unavailable"});continue;}
    const path="/game/v1/characters/"+target.id+
      "?abilityKits=none&costumes=none&gearTiers=full&pieceInfo=none&pieceDirectCost=none&pieceFlatCost=full";
    try{
      const source=await readVerifiedGameObject(bucket,path,now);
      if(source.status!=="available"){
        results.push({id:target.id,kind,from:target.from,to:target.to,status:"unknown",reason:source.reason});
        continue;
      }
      results.push({id:target.id,kind,from:target.from,to:target.to,
        ...gearTierCosts(source.payload,target.from,target.to),storedAt:source.storedAt});
    }catch{results.push({id:target.id,kind,from:target.from,to:target.to,
      status:"unknown",reason:"archive-unavailable"});}
  }
  return json({status:"ok",source:"verified-r2-game-archive",retrievedAt:new Date(now).toISOString(),results});
}

export const readPlannerGearUpgradeCosts=readPlannerUpgradeCosts;
export {readVerifiedGameObject};
export const eventPlannerUpgradeCostInternals={readVerifiedGameObject,gearTierCosts,iso8AbilityCosts};
