import { analyzeMilestoneEvent } from "./event-analysis.js";
import { isCommandCenterFeeder, isCommandCenterWrapper } from "./command-center.js";

const cleanName = event => String(event?.name || event?.id || "Événement").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

function legacyCostKey({kind,characterId,isoClass,ability,from,to}){
  if(kind==="iso")return `${characterId}|iso|${isoClass}|${from}|${to}`;
  if(kind==="gearTier")return `${characterId}|${from}|${to}`;
  return `${characterId}|${kind}|${ability||""}|${from}|${to}`;
}

export function assessUpgradeFeasibility({ kind, characterId, isoClass = null, ability = null,
  from, to, cost = null, costs = null, stockFor = () => null } = {}) {
  if (!["gearTier","iso","level","yellowStars","ability"].includes(kind)) return "unknown";
  const resolved=cost||costs?.get?.(legacyCostKey({kind,characterId,isoClass,ability,from,to}));
  if (resolved?.status !== "known" || !Array.isArray(resolved.costs)) return "unknown";
  // The archived ISO endpoint covers combat-class ranks only; crystal tiers,
  // matrix fusion and per-character prerequisites are separate cost families.
  if(kind==="iso"&&resolved.costScope!=="complete-iso-upgrade")return "unknown";
  if(resolved.prerequisite?.status==="unmet")return "blocked";
  if(kind==="gearTier"&&!['met','unknown'].includes(resolved.prerequisite?.status))return "unknown";
  const quality=resolved.costQuality||"exact";
  if(!["exact","verified-upper-bound","partial"].includes(quality))return "unknown";
  if(kind==="yellowStars"&&(!resolved.shardRange||
      !Number.isSafeInteger(resolved.shardRange.minimum)||!Number.isSafeInteger(resolved.shardRange.maximum)))return "unknown";
  let short=false;
  for(const item of resolved.costs){
    if(typeof item?.itemId!=="string"||!Number.isSafeInteger(item.quantity)||item.quantity<0)return "unknown";
    const stock=stockFor(item.itemId,kind);
    if(!stock||!Number.isSafeInteger(stock.quantity)||stock.quantity<0)return "unknown";
    if(stock.quantity<item.quantity)short=true;
  }
  // A low stock count against an upper bound or a partial shard cost does not
  // prove that the exact remaining cost is unaffordable.
  if(short)return quality==="exact"?"short":"unknown";
  if(!resolved.costs.length&&quality==="exact"&&resolved.prerequisite?.status==="met")return "available";
  if(kind==="level"||quality==="partial"||
      resolved.prerequisite?.status==="unknown")return "covered";
  if(kind==="gearTier"&&quality==="verified-upper-bound")
    return resolved.prerequisite?.status==="met"?"available":"covered";
  if(resolved.prerequisite&&resolved.prerequisite.status!=="met")return "covered";
  return "available";
}

// Resolve yellow-star fragments only from an explicit personal inventory row
// matched to the official CharacterInfo.starItems[0] item ID. Missing rows stay
// unknown; an absent inventory entry is never interpreted as a zero balance.
export function resolveYellowStarShardCost(cost,{shardItemId=null,inventory=null}={}){
  if(cost?.status!=="known"||cost.kind!=="yellowStars"||
     !cost.shardRange||!Number.isSafeInteger(cost.shardRange.maximum)||
     !Array.isArray(cost.costs)||typeof shardItemId!=="string"||
     !Object.hasOwn(inventory||{},shardItemId))return cost;
  const held=inventory[shardItemId];
  if(!Number.isSafeInteger(held)||held<0)return cost;
  const remaining=Math.max(0,cost.shardRange.maximum-held),totals=new Map();
  for(const item of cost.costs){
    if(typeof item?.itemId!=="string"||!Number.isSafeInteger(item.quantity)||item.quantity<0)return cost;
    totals.set(item.itemId,(totals.get(item.itemId)||0)+item.quantity);
  }
  if(remaining)totals.set(shardItemId,(totals.get(shardItemId)||0)+remaining);
  return {...cost,costQuality:"exact",costScope:"gold-and-personal-shards",
    shardItemId,shardsHeld:held,shardRange:{minimum:remaining,maximum:remaining},
    costs:[...totals].map(([itemId,quantity])=>({itemId,quantity}))};
}

export function normalizeInventoryQuantity(raw){
  if(typeof raw==="number")return Number.isSafeInteger(raw)&&raw>=0?raw:null;
  if(typeof raw!=="string"||!raw.trim())return null;
  const quantity=Number(raw);
  return Number.isSafeInteger(quantity)&&quantity>=0?quantity:null;
}

const trainingGcd=(a,b)=>b?trainingGcd(b,a%b):a;
const TRAINING_SEARCH_LIMIT=1_000_000;

function trainingModules(rows){
  if(!Array.isArray(rows)||!rows.length)return null;
  const seen=new Set(),modules=[];
  for(const row of rows){
    const moduleId=row?.moduleId,xp=Number(row?.xpPerModule),gold=Number(row?.goldPerModule);
    if(typeof moduleId!=="string"||!/^CONSUMABLE_XPLVL[A-Z0-9]+$/.test(moduleId)||seen.has(moduleId)||
       !Number.isSafeInteger(xp)||xp<=0||!Number.isSafeInteger(gold)||gold<=0)return null;
    seen.add(moduleId);modules.push({moduleId,xp,gold});
  }
  return modules;
}

function trainingDp(maxUnits,unitXp,modules,limits=null){
  const length=maxUnits+1,gold=new Float64Array(length),moduleCount=new Uint32Array(length);
  gold.fill(Infinity);gold[0]=0;
  const counts=modules.map(()=>new Uint32Array(length));
  if(!limits){
    for(let units=1;units<=maxUnits;units++){
      for(let index=0;index<modules.length;index++){
        const module=modules[index],weight=module.xp/unitXp;
        if(units<weight||!Number.isFinite(gold[units-weight]))continue;
        const candidateGold=gold[units-weight]+module.gold,candidateCount=moduleCount[units-weight]+1;
        if(!Number.isSafeInteger(candidateGold))continue;
        if(candidateGold<gold[units]||candidateGold===gold[units]&&candidateCount<moduleCount[units]){
          gold[units]=candidateGold;moduleCount[units]=candidateCount;
          for(let row=0;row<modules.length;row++)counts[row][units]=counts[row][units-weight]+(row===index?1:0);
        }
      }
    }
    return {gold,moduleCount,counts};
  }

  // Binary decomposition keeps the inventory-constrained search bounded by
  // O(target XP units × module types × log(stock)), without treating absent rows as 0.
  for(let index=0;index<modules.length;index++){
    const module=modules[index],weight=module.xp/unitXp;
    let remaining=Math.min(limits[index],Math.ceil(maxUnits/weight)),bundle=1;
    while(remaining>0){
      const take=Math.min(bundle,remaining),bundleXp=weight*take,bundleGold=module.gold*take;
      for(let units=maxUnits;units>=bundleXp;units--){
        const previous=units-bundleXp;
        if(!Number.isFinite(gold[previous]))continue;
        const candidateGold=gold[previous]+bundleGold,candidateCount=moduleCount[previous]+take;
        if(!Number.isSafeInteger(candidateGold))continue;
        if(candidateGold<gold[units]||candidateGold===gold[units]&&candidateCount<moduleCount[units]){
          gold[units]=candidateGold;moduleCount[units]=candidateCount;
          for(let row=0;row<modules.length;row++)counts[row][units]=counts[row][previous]+(row===index?take:0);
        }
      }
      remaining-=take;bundle*=2;
    }
  }
  return {gold,moduleCount,counts};
}

function trainingRouteAt(dp,modules,units,unitXp,targetXp){
  if(!Number.isFinite(dp.gold[units]))return null;
  const selected=modules.map((module,index)=>({moduleId:module.moduleId,moduleCount:dp.counts[index][units],
    xpPerModule:module.xp,goldPerModule:module.gold})).filter(row=>row.moduleCount>0)
    .sort((a,b)=>b.xpPerModule-a.xpPerModule||a.moduleId.localeCompare(b.moduleId));
  const costs=selected.map(row=>({itemId:row.moduleId,quantity:row.moduleCount}));
  if(dp.gold[units])costs.push({itemId:"SC",quantity:dp.gold[units]});
  return {xpGranted:units*unitXp,overage:units*unitXp-targetXp,goldCost:dp.gold[units],
    modules:selected,costs,totalModules:dp.moduleCount[units]};
}

function unboundedTrainingRoutes(targetUnits,maxUnits,unitXp,modules,targetXp){
  const dp=trainingDp(maxUnits,unitXp,modules);
  let leastOverfill=null,lowestGold=null;
  for(let units=targetUnits;units<=maxUnits;units++){
    const route=trainingRouteAt(dp,modules,units,unitXp,targetXp);
    if(!route)continue;
    if(!leastOverfill)leastOverfill=route;
    if(!lowestGold||route.goldCost<lowestGold.goldCost||
       route.goldCost===lowestGold.goldCost&&(route.overage<lowestGold.overage||
       route.overage===lowestGold.overage&&route.totalModules<lowestGold.totalModules))lowestGold=route;
  }
  return {leastOverfill,lowestGold};
}

function stockCoveredTrainingRoute(targetUnits,maxUnits,unitXp,modules,targetXp,inventory){
  if(!inventory||!Object.hasOwn(inventory,"SC"))return null;
  const goldStock=normalizeInventoryQuantity(inventory.SC);
  if(goldStock===null)return null;
  const limits=modules.map(module=>Object.hasOwn(inventory,module.moduleId)?
    normalizeInventoryQuantity(inventory[module.moduleId])??0:0);
  const dp=trainingDp(maxUnits,unitXp,modules,limits);
  let best=null;
  for(let units=targetUnits;units<=maxUnits;units++){
    if(dp.gold[units]>goldStock)continue;
    const route=trainingRouteAt(dp,modules,units,unitXp,targetXp);
    if(!route)continue;
    if(!best||route.overage<best.overage||
       route.overage===best.overage&&(route.goldCost<best.goldCost||
       route.goldCost===best.goldCost&&route.totalModules<best.totalModules))best=route;
  }
  return best;
}

// Compares official XP-module combinations using integer XP units. Inventory is
// read from the caller's current in-memory snapshot only. A route is confirmed
// covered only when every module and gold quantity it uses is explicitly present;
// no route found never means the missing quantities are zero or unaffordable.
export function optimizeTrainingRoutes(cost,{inventory=null}={}){
  const targetXp=Number(cost?.xpRange?.maximum),modules=trainingModules(cost?.alternatives);
  if(!Number.isSafeInteger(targetXp)||targetXp<=0||!modules)
    return {status:"unknown",reason:"training-cost-data-unavailable"};
  const unitXp=modules.reduce((value,module)=>trainingGcd(value,module.xp),modules[0].xp);
  const targetUnits=Math.ceil(targetXp/unitXp),largestUnits=Math.max(...modules.map(module=>module.xp/unitXp));
  const maxUnits=targetUnits+largestUnits-1;
  if(!Number.isSafeInteger(maxUnits)||maxUnits>TRAINING_SEARCH_LIMIT)
    return {status:"unknown",reason:"training-search-limit"};
  const strategies=unboundedTrainingRoutes(targetUnits,maxUnits,unitXp,modules,targetXp);
  if(!strategies.leastOverfill||!strategies.lowestGold)
    return {status:"unknown",reason:"training-route-unavailable"};
  return {status:"known",targetXp,unitXp,
    leastOverfill:strategies.leastOverfill,lowestGold:strategies.lowestGold,
    stockCovered:stockCoveredTrainingRoute(targetUnits,maxUnits,unitXp,modules,targetXp,inventory)};
}

// Compare already-loaded active event scoring data against the current roster. This is a local projection:
// it makes no requests, does not persist personal data, and never treats theoretical upgrades as affordable.
export function sharedUpgradeRecommendations({ events = [], roster = [], rosterKnown = true, characters = [], now = Math.floor(Date.now() / 1000), priority = "points", costs = null, costFor = null, stockFor = () => null, isoClassFor = () => null } = {}) {
  const analyses = [];
  for (const pair of events) {
    const event = pair?.en;
    const start = Number(event?.startTime), end = Number(event?.endTime);
    if (!event?.milestone || !Number.isFinite(start) || !Number.isFinite(end) || start > now || end <= now ||
        isCommandCenterWrapper(event) || isCommandCenterFeeder(event)) continue;
    const analysis = analyzeMilestoneEvent({
      eventEn: event,
      eventFr: pair.fr || event,
      roster,
      rosterKnown,
      characters,
      now,
    });
    if (analysis.supported && analysis.levers.length) analyses.push({ event, analysis });
  }

  const candidates = new Map();
  for (const { analysis } of analyses) {
    for (const lever of analysis.levers) {
      const ability=lever.ability||null;
      const key = `${lever.character.id}|${lever.kind}|${ability||""}|${lever.from}`;
      if (!candidates.has(key)) candidates.set(key, { character: lever.character, kind: lever.kind, ability, from: lever.from, targets: new Map() });
      const group = candidates.get(key);
      group.targets.set(lever.to, true);
    }
  }

  const recommendations = [];
  for (const group of candidates.values()) {
    const targetValues = [...group.targets.keys()].sort((a, b) => a - b);
    for (const target of targetValues) {
      const eventGains = [];
      for (const { event, analysis } of analyses) {
        const matching = analysis.levers.filter(lever => lever.character.id === group.character.id && lever.kind === group.kind &&
          (lever.ability||null)===group.ability &&
          lever.from === group.from && lever.to <= target).sort((a, b) => b.to - a.to || b.gain - a.gain)[0];
        if (matching?.gain > 0) eventGains.push({ id: String(event.id), name: cleanName(event), points: matching.gain, threshold: matching.to });
      }
      if (eventGains.length < 2) continue;
      const isoClass=isoClassFor(group.character.id);
      const costTarget={kind:group.kind,character:group.character,characterId:group.character.id,
        isoClass,ability:group.ability,from:group.from,to:target};
      const cost=typeof costFor==="function"?costFor(costTarget):null;
      const feasibility=assessUpgradeFeasibility({kind:group.kind,characterId:group.character.id,
        isoClass,ability:group.ability,from:group.from,to:target,cost,costs,stockFor});
      recommendations.push({
        character: group.character,
        kind: group.kind,
        ...(group.ability?{ability:group.ability}:{}),
        from: group.from,
        to: target,
        feasibility,
        costQuality:cost?.costQuality||null,
        steps: target - group.from,
        points: eventGains.reduce((total, item) => total + item.points, 0),
        eventCount: eventGains.length,
        eventGains,
        costStatus: cost?.status==="known"?feasibility:"unknown",
      });
    }
  }
  const rank=(a,b)=>priority==="feasible"?({available:0,covered:1,unknown:2,short:3,blocked:4}[a.feasibility]-{available:0,covered:1,unknown:2,short:3,blocked:4}[b.feasibility])||b.points-a.points||b.eventCount-a.eventCount||a.steps-b.steps:
    priority==="steps"?a.steps-b.steps||b.points-a.points||b.eventCount-a.eventCount:
    priority==="efficiency"?(b.points/Math.max(1,b.steps))-(a.points/Math.max(1,a.steps))||b.points-a.points||a.steps-b.steps:
    b.points-a.points||b.eventCount-a.eventCount||a.steps-b.steps;
  return recommendations.sort((a, b) => rank(a,b) ||
    String(a.character.name).localeCompare(String(b.character.name))).slice(0, 10);
}
