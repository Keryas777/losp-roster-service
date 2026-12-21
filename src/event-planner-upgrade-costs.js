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
  const objectMatch=typeof pointer?.objectKey==="string"&&pointer.objectKey.match(
    new RegExp("^"+GAME_ARCHIVE_ROOT+"diff/runs/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/objects/([0-9a-f]{64})\\.json$","i"));
  if(pointer?.version!==2||pointer.path!==path||!SHA.test(pointer.sha256||"")||
     !SHA.test(pointer.observedSha256||"")||!run||
     !Number.isFinite(storedAt)||storedAt>now+300000||
     !Number.isFinite(checkedAt)||checkedAt>now+300000||now-checkedAt>=MAX_AGE||
     !objectMatch||objectMatch[2]!==pointer.sha256||
     !new RegExp("^"+GAME_ARCHIVE_ROOT.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+
       "diff/runs/"+run+"/checks/\\d{8}\\.json$").test(pointer.receiptKey||""))
    return {status:"unavailable",reason:"unverified-pointer"};

  const receiptObject=await bucket.get(pointer.receiptKey);
  if(!receiptObject||!Number.isFinite(receiptObject.size)||receiptObject.size>6144)
    return {status:"unavailable",reason:"receipt-missing"};
  let receipt;
  try{receipt=JSON.parse(await receiptObject.text());}catch{return {status:"unavailable",reason:"invalid-receipt"};}
  // sourceRun records source collection provenance. An unchanged receipt may reuse an immutable object stored under a different differential run; its path UUID, receipt linkage, and content hash are validated independently below.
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
  return {status:"available",payload:payload.data,meta:payload.meta||null,storedAt:pointer.storedAt,checkedAt:pointer.checkedAt};
}

function gearTierCosts(data,from,to,installedSlots=null,characterLevel=null){
  const tiers=data?.gearTiers;
  if(!tiers||typeof tiers!=="object")
    return {status:"unknown",reason:"cost-data-unavailable"};
  const hasInstalledSlots=Array.isArray(installedSlots)&&installedSlots.length===6&&
    installedSlots.every(value=>typeof value==="boolean");
  const totals=new Map(),gearPieces=[];let requiredCharacterLevel=0,prerequisiteKnown=true;
  // Official GearTier.slots are the pieces equippable at this tier which are
  // required to advance to the next tier. Thus G20 -> G21 consumes G20 slots;
  // the terminal G21 entry can legitimately contain stats and no slots.
  for(let tier=from;tier<to;tier++){
    const tierData=Array.isArray(tiers)?tiers.find(row=>Number(row?.tier)===tier):tiers[String(tier)];
    const slots=tierData?.slots;
    if(!Array.isArray(slots)||slots.length!==6)
      return {status:"unknown",reason:"tier-cost-unavailable"};
    for(let index=0;index<slots.length;index++){
      if(tier===from&&hasInstalledSlots&&installedSlots[index])continue;
      const slot=slots[index];
      if(!Number.isSafeInteger(slot?.level)||slot.level<0)prerequisiteKnown=false;
      else requiredCharacterLevel=Math.max(requiredCharacterLevel,slot.level);
      const piece=slot?.piece&&typeof slot.piece==="object"?slot.piece:slot;
      const pieces=piece?.flatCost;
      const pieceId=typeof piece?.id==="string"&&CHAR_ID.test(piece.id)?piece.id:null;
      const flatCost=[];
      // A base material is itself the equipped item. A crafted piece has an
      // explicit flatCost expansion; missing that expansion is ambiguous.
      if(pieces===undefined){
        if(typeof piece?.id!=="string"||!CHAR_ID.test(piece.id))
          return {status:"unknown",reason:"incomplete-flat-cost"};
        totals.set(piece.id,(totals.get(piece.id)||0)+1);
        gearPieces.push({itemId:piece.id,flatCost:null});
        continue;
      }
      if(!Array.isArray(pieces))return {status:"unknown",reason:"incomplete-flat-cost"};
      for(const entry of pieces){
        const id=entry?.item?.id,quantity=entry?.quantity??1;
        if(typeof id!=="string"||!CHAR_ID.test(id)||!Number.isSafeInteger(quantity)||quantity<0)
          return {status:"unknown",reason:"invalid-cost-entry"};
        totals.set(id,(totals.get(id)||0)+quantity);
        flatCost.push({itemId:id,quantity});
      }
      if(!pieceId)return {status:"unknown",reason:"incomplete-piece-identity"};
      gearPieces.push({itemId:pieceId,flatCost});
    }
  }
  if(!totals.size)return {status:"unknown",reason:"empty-cost"};
  return {status:"known",costQuality:hasInstalledSlots?"exact":"verified-upper-bound",
    costScope:"complete-tier-recipes",installedSlotsKnown:hasInstalledSlots,gearPieces,
    prerequisite:{characterLevel:requiredCharacterLevel,
      status:prerequisiteKnown&&Number.isSafeInteger(characterLevel)?
        characterLevel>=requiredCharacterLevel?"met":"unmet":"unknown",
      ...(Number.isSafeInteger(characterLevel)?{currentCharacterLevel:characterLevel}:{})},
    costs:[...totals].map(([itemId,quantity])=>({itemId,quantity}))};
}

const characterUpgradePath=id=>"/game/v1/characters/"+id+
  "?abilityKits=none&costumes=none&gearTiers=full&pieceInfo=none&pieceDirectCost=none&pieceFlatCost=full";
function officialYellowStarShardItemId(character){
  const first=Array.isArray(character?.starItems)?character.starItems[0]:null;
  const id=typeof first==="string"?first:first?.id??first?.item?.id;
  return typeof id==="string"&&/^SHARD_[A-Z0-9:_-]{1,190}$/.test(id)?id:null;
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
      const id=entry?.item?.id,quantity=entry?.quantity??1;
      if(typeof id!=="string"||!CHAR_ID.test(id)||!Number.isSafeInteger(quantity)||quantity<0)
        return {status:"unknown",reason:"invalid-cost-entry"};
      totals.set(id,(totals.get(id)||0)+quantity);
    }
  }
  return {status:"known",costScope:"combat-class-only",costs:[...totals].map(([itemId,quantity])=>({itemId,quantity}))};
}

function officialItemCosts(rows,{missingQuantityIsOne=true}={}){
  if(!Array.isArray(rows))return null;
  const totals=new Map();
  for(const entry of rows){
    const id=entry?.item?.id,quantity=entry?.quantity??(missingQuantityIsOne?1:null);
    if(typeof id!=="string"||!CHAR_ID.test(id)||!Number.isSafeInteger(quantity)||quantity<0)return null;
    totals.set(id,(totals.get(id)||0)+quantity);
  }
  return [...totals].map(([itemId,quantity])=>({itemId,quantity}));
}

function levelUpgradeCosts(totalXp,moduleCosts,from,to){
  if(!Array.isArray(totalXp)||!Number.isSafeInteger(totalXp[from])||!Number.isSafeInteger(totalXp[to])||
     !Array.isArray(moduleCosts)||!moduleCosts.length)return {status:"unknown",reason:"level-cost-data-unavailable"};
  const levels=moduleCosts.map(row=>({xp:Number(row?.xpReward),costs:officialItemCosts(row?.cost,{missingQuantityIsOne:true})}));
  if(levels.some(row=>!Number.isSafeInteger(row.xp)||row.xp<=0||!row.costs||row.costs.length<2))
    return {status:"unknown",reason:"invalid-level-cost-data"};
  const modules=levels.map(row=>{
    const module=row.costs.find(item=>/^CONSUMABLE_XPLVL[A-Z0-9]+$/.test(item.itemId));
    const gold=row.costs.find(item=>item.itemId==="SC");
    if(!module||module.quantity!==1||!gold||gold.quantity<=0)return null;
    return {xp:row.xp,moduleId:module.itemId,gold:gold.quantity};
  });
  if(modules.some(row=>!row))return {status:"unknown",reason:"invalid-xp-module-cost"};
  const maxXp=totalXp[to]-totalXp[from];
  // The roster gives completed level but not partial XP. At level N the player may
  // already be one XP short of N+1, so that is the lowest verified remaining XP.
  const minXp=to===from+1?1:Math.max(1,totalXp[to]-totalXp[from+1]+1);
  if(!Number.isSafeInteger(maxXp)||maxXp<minXp)return {status:"unknown",reason:"invalid-level-thresholds"};
  const smallest=modules.find(row=>row.xp===50);
  if(!smallest)return {status:"unknown",reason:"small-xp-module-unavailable"};
  const units=Math.ceil(maxXp/smallest.xp),gold=units*smallest.gold;
  if(!Number.isSafeInteger(units)||!Number.isSafeInteger(gold))return {status:"unknown",reason:"level-cost-overflow"};
  return {status:"known",costQuality:"verified-upper-bound",costScope:"level-xp-and-training-modules",
    xpRange:{minimum:minXp,maximum:maxXp},xpRoute:{moduleId:smallest.moduleId,moduleCount:units,
      xpGranted:units*smallest.xp,goldPerModule:smallest.gold},
    costs:[{itemId:smallest.moduleId,quantity:units},{itemId:"SC",quantity:gold}],
    alternatives:modules.map(row=>({xpPerModule:row.xp,moduleId:row.moduleId,goldPerModule:row.gold}))};
}

function yellowStarUpgradeCosts(shardsData,costData,from,to){
  const shardThresholds=shardsData&&typeof shardsData==="object"&&!Array.isArray(shardsData)?shardsData:null;
  const rankCosts=costData&&typeof costData==="object"&&!Array.isArray(costData)?costData:null;
  if(!shardThresholds||!rankCosts)return {status:"unknown",reason:"yellow-star-data-unavailable"};
  const current=Number(shardThresholds[String(from)]),target=Number(shardThresholds[String(to)]);
  if(!Number.isSafeInteger(current)||!Number.isSafeInteger(target)||target<current||from<1||to>7)
    return {status:"unknown",reason:"yellow-star-threshold-unavailable"};
  const maxShards=target-current;
  // Total gold by rank is cumulative, so subtract the already reached rank.
  const goldAt=star=>{
    const row=rankCosts[String(star)]?.find?.(entry=>entry?.item?.id==="SC");
    return Number(row?.quantity??(row?1:NaN));
  };
  const currentGold=from===1?0:goldAt(from),targetGold=goldAt(to);
  if(!Number.isSafeInteger(currentGold)||!Number.isSafeInteger(targetGold)||targetGold<currentGold)
    return {status:"unknown",reason:"yellow-star-cost-unavailable"};
  const gold=targetGold-currentGold;
  return {status:"known",costQuality:"partial",costScope:"gold-exact-shards-range",
    shardRange:{minimum:0,maximum:maxShards},costs:gold?[{itemId:"SC",quantity:gold}]:[],
    uncertainty:["character-shard-item-and-partial-shard-count-unavailable"]};
}

function abilityUpgradeCosts(costData,requirementData,ability,from,to,characterLevel){
  const levels=costData?.[ability],requirements=requirementData?.[ability];
  if(!levels||typeof levels!=="object"||Array.isArray(levels)||!requirements||typeof requirements!=="object")
    return {status:"unknown",reason:"ability-cost-data-unavailable"};
  const totals=new Map();let requiredCharacterLevel=0;
  for(let level=from+1;level<=to;level++){
    const costs=officialItemCosts(levels[String(level)]),minimumLevel=Number(requirements[String(level)]);
    if(!costs||!Number.isSafeInteger(minimumLevel)||minimumLevel<0)
      return {status:"unknown",reason:"ability-level-cost-unavailable"};
    requiredCharacterLevel=Math.max(requiredCharacterLevel,minimumLevel);
    for(const entry of costs)totals.set(entry.itemId,(totals.get(entry.itemId)||0)+entry.quantity);
  }
  return {status:"known",costQuality:"exact",costScope:"single-ability-and-prerequisite",
    prerequisite:{characterLevel:requiredCharacterLevel,
      status:Number.isSafeInteger(characterLevel)?characterLevel>=requiredCharacterLevel?"met":"unmet":"unknown",
      ...(Number.isSafeInteger(characterLevel)?{currentCharacterLevel:characterLevel}:{})},
    costs:[...totals].map(([itemId,quantity])=>({itemId,quantity}))};
}

function iso8MatrixCosts(costData,requirementData,from,to,characterLevel){
  if(!costData||typeof costData!=="object"||!requirementData||typeof requirementData!=="object")
    return {status:"unknown",reason:"iso-matrix-data-unavailable"};
  const totals=new Map();let requiredCharacterLevel=0;
  for(let level=from+1;level<=to;level++){
    const costs=officialItemCosts(costData[String(level)]),minimumLevel=Number(requirementData[String(level)]);
    if(!costs||!Number.isSafeInteger(minimumLevel)||minimumLevel<0)
      return {status:"unknown",reason:"iso-matrix-level-unavailable"};
    requiredCharacterLevel=Math.max(requiredCharacterLevel,minimumLevel);
    for(const entry of costs)totals.set(entry.itemId,(totals.get(entry.itemId)||0)+entry.quantity);
  }
  return {status:"known",costQuality:"exact",costScope:"iso-matrix-only",
    prerequisite:{characterLevel:requiredCharacterLevel,
      status:Number.isSafeInteger(characterLevel)?characterLevel>=requiredCharacterLevel?"met":"unmet":"unknown",
      ...(Number.isSafeInteger(characterLevel)?{currentCharacterLevel:characterLevel}:{})},
    costs:[...totals].map(([itemId,quantity])=>({itemId,quantity}))};
}

const TARGET_KINDS=new Set(["gearTier","iso","level","yellowStars","ability","isoMatrix"]);
const ABILITIES=new Set(["basic","special","ultimate","passive"]);
const targetKind=target=>TARGET_KINDS.has(target?.kind)?target.kind:"gearTier";
const targetKey=target=>[target.id,targetKind(target),target.classId||"",target.ability||"",target.from,target.to,
  Array.isArray(target.gearSlots)?target.gearSlots.map(value=>value?"1":"0").join(""):""].join("|");

export async function readPlannerUpgradeCosts(bucket,targets,now=Date.now()){
  if(!bucket?.get)return json({error:"storage-unavailable"},503);
  if(!Array.isArray(targets)||targets.length<1||targets.length>10||targets.some(target=>{
    if(!target||!CHAR_ID.test(target.id||"")||!Number.isSafeInteger(target.from)||
       !Number.isSafeInteger(target.to)||target.from<0||target.to<=target.from||
       !TARGET_KINDS.has(target.kind||"gearTier"))return true;
    if(target.gearSlots!==undefined&&((target.kind||"gearTier")!=="gearTier"||
      !Array.isArray(target.gearSlots)||target.gearSlots.length!==6||
      target.gearSlots.some(value=>typeof value!=="boolean")))return true;
    if(target.characterLevel!==undefined&&(!Number.isSafeInteger(target.characterLevel)||target.characterLevel<0))return true;
    if(target.kind==="iso")return !ISO_CLASSES.has(target.classId)||target.to>20;
    if(target.kind==="level")return target.from<1||target.to>110;
    if(target.kind==="yellowStars")return target.from<1||target.to>7;
    if(target.kind==="ability")return !ABILITIES.has(target.ability)||target.from<1||target.to>8||
      target.characterLevel!==undefined&&!Number.isSafeInteger(target.characterLevel);
    if(target.kind==="isoMatrix")return target.from<1||target.to>4||
      target.characterLevel!==undefined&&!Number.isSafeInteger(target.characterLevel);
    return target.to>25;
  }))
    return json({error:"invalid-targets"},400);
  const distinct=new Map(targets.map(target=>[targetKey(target),target]));
  if(distinct.size!==targets.length)return json({error:"duplicate-target"},400);
  const sourcePaths=new Set();
  for(const target of targets){
    if(target.kind==="iso")sourcePaths.add("/game/v1/upgradeData/iso8AbilityUpgradeCosts");
    if(target.kind==="level")for(const field of ["characterLevelTotalXp","characterXpCosts"])sourcePaths.add("/game/v1/upgradeData/"+field);
    if(target.kind==="yellowStars")for(const field of ["yellowStarTotalShards","yellowStarTotalCosts"])sourcePaths.add("/game/v1/upgradeData/"+field);
    if(target.kind==="yellowStars")sourcePaths.add(characterUpgradePath(target.id));
    if(target.kind==="ability")for(const field of ["abilityLevelRequirements","abilityUpgradeCosts"])sourcePaths.add("/game/v1/upgradeData/"+field);
    if(target.kind==="isoMatrix")for(const field of ["iso8MatrixLevelRequirements","iso8MatrixUpgradeCosts"])sourcePaths.add("/game/v1/upgradeData/"+field);
  }
  const sources=new Map();
  await Promise.all([...sourcePaths].map(async path=>{
    try{sources.set(path,await readVerifiedGameObject(bucket,path,now));}
    catch{sources.set(path,{status:"unavailable",reason:"archive-unavailable"});}
  }));
  const source=field=>sources.get("/game/v1/upgradeData/"+field);
  const results=[];
  for(const target of targets){
    const kind=targetKind(target);
    if(kind==="iso"){
      const base={...target,kind},isoSource=source("iso8AbilityUpgradeCosts");
      if(isoSource?.status!=="available"){
        results.push({...base,status:"unknown",reason:isoSource?.reason||"iso-cost-data-unavailable"});
        continue;
      }
      results.push({...base,...iso8AbilityCosts(isoSource.payload,target.classId,target.from,target.to),
        storedAt:isoSource.storedAt,checkedAt:isoSource.checkedAt});
      continue;
    }
    if(kind==="level"||kind==="yellowStars"||kind==="ability"||kind==="isoMatrix"){
      const fields=kind==="level"?["characterLevelTotalXp","characterXpCosts"]:
        kind==="yellowStars"?["yellowStarTotalShards","yellowStarTotalCosts"]:
        kind==="ability"?["abilityLevelRequirements","abilityUpgradeCosts"]:
        ["iso8MatrixLevelRequirements","iso8MatrixUpgradeCosts"];
      const loaded=fields.map(field=>source(field));
      const missing=loaded.find(item=>item?.status!=="available");
      if(missing){results.push({...target,status:"unknown",reason:missing?.reason||"official-cost-data-unavailable"});continue;}
      const computed=kind==="level"?levelUpgradeCosts(loaded[0].payload,loaded[1].payload,target.from,target.to):
        kind==="yellowStars"?yellowStarUpgradeCosts(loaded[0].payload,loaded[1].payload,target.from,target.to):
        kind==="ability"?abilityUpgradeCosts(loaded[1].payload,loaded[0].payload,target.ability,target.from,target.to,target.characterLevel):
        iso8MatrixCosts(loaded[1].payload,loaded[0].payload,target.from,target.to,target.characterLevel);
      const storedAt=loaded.reduce((latest,item)=>!latest||Date.parse(item.storedAt)>Date.parse(latest)?item.storedAt:latest,null);
      const checkedAt=loaded.reduce((latest,item)=>!latest||Date.parse(item.checkedAt)>Date.parse(latest)?item.checkedAt:latest,null);
      const characterSource=kind==="yellowStars"?sources.get(characterUpgradePath(target.id)):null;
      const shardItemId=characterSource?.status==="available"?
        officialYellowStarShardItemId(characterSource.payload):null;
      results.push({...target,...computed,...(storedAt?{storedAt}:{}),...(checkedAt?{checkedAt}:{}),
        ...(shardItemId?{yellowStarShardItemId:shardItemId,shardItemStoredAt:characterSource.storedAt}:{})});
      continue;
    }
    const path="/game/v1/characters/"+target.id+
      "?abilityKits=none&costumes=none&gearTiers=full&pieceInfo=none&pieceDirectCost=none&pieceFlatCost=full";
    try{
      const source=await readVerifiedGameObject(bucket,path,now);
      if(source.status!=="available"){
        results.push({id:target.id,kind,from:target.from,to:target.to,status:"unknown",reason:source.reason});
        continue;
      }
      results.push({id:target.id,kind,from:target.from,to:target.to,
        ...gearTierCosts(source.payload,target.from,target.to,target.gearSlots,target.characterLevel),storedAt:source.storedAt,checkedAt:source.checkedAt});
    }catch{results.push({id:target.id,kind,from:target.from,to:target.to,
      status:"unknown",reason:"archive-unavailable"});}
  }
  return json({status:"ok",source:"verified-r2-game-archive",retrievedAt:new Date(now).toISOString(),results});
}

export const readPlannerGearUpgradeCosts=readPlannerUpgradeCosts;
export {readVerifiedGameObject};
export const eventPlannerUpgradeCostInternals={readVerifiedGameObject,gearTierCosts,iso8AbilityCosts,
  officialItemCosts,levelUpgradeCosts,yellowStarUpgradeCosts,officialYellowStarShardItemId,
  abilityUpgradeCosts,iso8MatrixCosts};
