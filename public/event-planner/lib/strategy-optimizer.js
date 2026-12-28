import { resourcePressure, strategicEconomicScore } from "./strategic-relevance.js";
const DEFAULT_EXACT_COMBINATIONS = 5_000;
const DEFAULT_MAX_STATES = 256;
const DEFAULT_MAX_NODES = 80_000;
// Candidate reduction happens upstream after individual evaluation.
const MAX_OPTIONS = 2000;
const MAX_USES = 1_000_000_000_000;

const safeQty = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const sortedEntries = object => Object.entries(object || {}).sort(([a],[b]) => a.localeCompare(b));

function sanitizeEvents(events,now) {
  return (Array.isArray(events) ? events : []).filter(event =>
    typeof event?.id === "string" && Number.isSafeInteger(event.currentPoints) && event.currentPoints >= 0 &&
    Array.isArray(event.tiers) && Number.isFinite(event.endTime) && event.endTime > now)
    .map(event => ({
      id:event.id,name:String(event.name||event.id),currentPoints:event.currentPoints,
      currentTier:Number.isSafeInteger(event.currentTier)?event.currentTier:0,
      freePoints:safeQty(event.freePoints)??0,
      endTime:event.endTime,
      tiers:event.tiers.filter(tier=>Number.isSafeInteger(tier?.tier)&&Number.isSafeInteger(tier?.goal)&&tier.goal>event.currentPoints)
        .sort((a,b)=>a.goal-b.goal||a.tier-b.tier)
    })).filter(event=>event.tiers.length).sort((a,b)=>a.endTime-b.endTime||a.id.localeCompare(b.id));
}

function sanitizeOption(option, eventIds, now) {
  if (!option || typeof option.id !== "string" || !["upgrade","action","spend"].includes(option.kind)) return null;
  if (Number.isFinite(option.endTime) && option.endTime <= now) return null;
  const maxUses=safeQty(option.maxUses);
  if(maxUses===null||maxUses===0||maxUses>MAX_USES)return null;
  const gains=Object.fromEntries(sortedEntries(option.gains).filter(([id,value])=>eventIds.has(id)&&Number.isSafeInteger(value)&&value>0));
  const gainRows=(Array.isArray(option.gainRows)?option.gainRows:[]).filter(row=>eventIds.has(row?.eventId)&&
    Number.isSafeInteger(row?.pointsPerUse)&&row.pointsPerUse>0&&Number.isSafeInteger(row?.capPoints)&&row.capPoints>0)
    .map(row=>({eventId:row.eventId,pointsPerUse:row.pointsPerUse,capPoints:row.capPoints,
      requiresAny:Array.isArray(row.requiresAny)?row.requiresAny.filter(group=>Array.isArray(group)&&group.length&&group.every(id=>typeof id==="string")):[],
      requiredUses:safeQty(row.requiredUses),completionPoints:safeQty(row.completionPoints)}));
  if(!Object.keys(gains).length&&!gainRows.length&&!(option.kind==="upgrade"&&Array.isArray(option.enables)&&option.enables.length))return null;
  const costs=(Array.isArray(option.costs)?option.costs:[]).map(item=>({resource:String(item?.resource||""),quantity:safeQty(item?.quantity)}));
  const costsPerUse=(Array.isArray(option.costsPerUse)?option.costsPerUse:[]).map(item=>({resource:String(item?.resource||""),quantity:safeQty(item?.quantity)}));
  if([...costs,...costsPerUse].some(item=>!item.resource||item.quantity===null))return null;
  if(option.kind==="upgrade"&&maxUses!==1)return null;
  const receiptRows=(Array.isArray(option.receiptRows)?option.receiptRows:[]).filter(row=>
    typeof row?.key==="string"&&typeof row.resource==="string"&&safeQty(row.quantity)!==null&&
    safeQty(row.requiredUses)!==null&&row.requiredUses>0)
    .map(row=>({key:row.key,resource:row.resource,quantity:row.quantity,requiredUses:row.requiredUses,
      requiresAny:Array.isArray(row.requiresAny)?row.requiresAny.filter(group=>Array.isArray(group)&&group.length&&group.every(id=>typeof id==="string")):[]}));
  return {id:option.id,kind:option.kind,receiptRows,category:option.kind==="upgrade"?
    "upgrade:"+(option.presentation?.kind||"other"):option.kind==="spend"?
    "spend:"+(costsPerUse[0]?.resource||"other"):"action:"+(option.presentation?.login?"login":option.presentation?.mode||"other"),
    maxUses,gains,gainRows,costs,costsPerUse,baseline:option.baseline===true&&option.kind==="action",
    conflictKey:typeof option.conflictKey==="string"?option.conflictKey:null,
    requires:Array.isArray(option.requires)?option.requires.filter(id=>typeof id==="string"):[],
    requiresAny:Array.isArray(option.requiresAny)?option.requiresAny.filter(group=>Array.isArray(group)&&group.length&&group.every(id=>typeof id==="string")):[],
    strategic:option.kind==="upgrade"&&typeof option.presentation?.character?.id==="string"?
      {characterId:option.presentation.character.id,score:Number.isFinite(option.strategic?.score)?option.strategic.score:null}:null,
    costQuality:option.costQuality||"exact",rarity:option.rarity||null,endTime:Number(option.endTime)||null,
    enables:Array.isArray(option.enables)?option.enables.filter(value=>typeof value==="string"):[]};
}

const hasRequirement=(selected,requires,requiresAny)=>
  requires.every(id=>selected.has(id))&&(!requiresAny.length||requiresAny.some(group=>group.every(id=>selected.has(id))));

function rowRequirementsMet(selected,groups){
  return !groups.length||groups.some(group=>group.every(id=>selected.has(id)));
}

function optionGains(option,uses,selected){
  const result={...option.gains};
  for(const row of option.gainRows){
    if(!rowRequirementsMet(selected,row.requiresAny))continue;
    const gain=row.requiredUses!==null&&row.completionPoints!==null
      ? (uses>=row.requiredUses?row.completionPoints:0) : Math.min(row.capPoints,uses*row.pointsPerUse);
    result[row.eventId]=(result[row.eventId]||0)+gain;
  }
  return result;
}

function stateSignature(state){
  if(typeof state.signature!=="string")state.signature=[...state.selectedUpgrades].sort().join(",");
  return state.signature;
}

function scoreState(state,events,targets){
  let tiers=0,targetsReached=0,eventsWithTiers=0,eventsBenefited=0,priorityTiers=0;
  const byEvent={};
  for(const event of events){
    const points=event.currentPoints+(state.points[event.id]||0);
    const reached=event.tiers.filter(tier=>tier.goal<=points);
    const tierCount=reached.length;
    tiers+=tierCount;
    if(reached.some(tier=>tier.tier===targets[event.id]))targetsReached++;
    if(tierCount)eventsWithTiers++;
    if((state.points[event.id]||0)>0)eventsBenefited++;
    byEvent[event.id]={id:event.id,name:event.name,currentPoints:event.currentPoints,
      pointsAfter:points,pointsGained:state.points[event.id]||0,freePoints:event.freePoints,
      additionalTiers:reached.filter(tier=>tier.tier>targets[event.id]).length,
      reachedTier:reached.length?reached[reached.length-1].tier:event.currentTier,
      tiersReached:reached.map(tier=>({tier:tier.tier,goal:tier.goal,rewards:Array.isArray(tier.rewards)?tier.rewards:[]})),
      targetTier:targets[event.id],targetReached:reached.some(tier=>tier.tier===targets[event.id])};
    if(event.id===state.priorityEventId)priorityTiers=tierCount;
  }
  return {tiers,targetsReached,eventsWithTiers,eventsBenefited,priorityTiers,byEvent};
}

const rankSummaryCache=new WeakMap();
const protectedResourceCache=new WeakMap();
function rankSummary(state,events,targets){
  if(rankSummaryCache.has(state))return rankSummaryCache.get(state);
  let tiers=0,targetsReached=0,eventsWithTiers=0,extraTiers=0;
  const byEvent={};
  for(const event of events){
    const points=event.currentPoints+(state.points[event.id]||0),target=targets[event.id];
    let tierCount=0,targetReached=false;
    for(const tier of event.tiers)if(tier.goal<=points){if(tier.tier<=target){tierCount++;if(tier.tier===target)targetReached=true;}else extraTiers++;}
    tiers+=tierCount;if(tierCount)eventsWithTiers++;if(targetReached)targetsReached++;
    byEvent[event.id]={tiers: tierCount,targetReached};
  }
  const result={tiers,targetsReached,eventsWithTiers,extraTiers,byEvent};
  rankSummaryCache.set(state,result);
  return result;
}
function protectedResources(resourceMeta){
  if(protectedResourceCache.has(resourceMeta))return protectedResourceCache.get(resourceMeta);
  const result={training:Object.keys(resourceMeta).filter(id=>resourceMeta[id]?.category==="training").sort(),
    rare:Object.keys(resourceMeta).filter(id=>resourceMeta[id]?.rarity==="rare").sort()};
  protectedResourceCache.set(resourceMeta,result);
  return result;
}

function dominates(a,b,eventIds,resourceIds){
  if(stateSignature(a)!==stateSignature(b)||a.receiptKeys.size!==b.receiptKeys.size||
    [...a.receiptKeys].some(key=>!b.receiptKeys.has(key)))return false;
  let strict=false;
  for(const id of eventIds){
    if((a.effectivePoints[id]||0)<(b.effectivePoints[id]||0))return false;
    if((a.effectivePoints[id]||0)>(b.effectivePoints[id]||0))strict=true;
  }
  for(const id of resourceIds){
    if((a.receipts[id]||0)<(b.receipts[id]||0))return false;
    if((a.receipts[id]||0)>(b.receipts[id]||0))strict=true;
    if((a.spent[id]||0)>(b.spent[id]||0))return false;
    if((a.spent[id]||0)<(b.spent[id]||0))strict=true;
  }
  return strict;
}

function strategicMean(state){
  const values=[...state.strategicChars.values()];
  if(!values.length)return null;
  const known=values.filter(Number.isFinite);
  return known.length?known.reduce((sum,value)=>sum+value,0)/values.length:null;
}
const pressureCache=new WeakMap();
function statePressure(state,resourceMeta){
  if(pressureCache.has(state))return pressureCache.get(state);
  if(Object.keys(state.spent).some(id=>state.spent[id]>0&&resourceMeta[id]?.stockUnconfirmed)){
    pressureCache.set(state,null);return null;
  }
  const stock=Object.fromEntries(Object.keys(state.spent).map(id=>[id,resourceMeta[id]?.availableQuantity]));
  const pressure=resourcePressure(Object.entries(state.spent).map(([resource,quantity])=>
    ({resource,quantity:Math.max(0,quantity-(state.receipts[resource]||0))})),stock);
  pressureCache.set(state,pressure);return pressure;
}
function dominatesOutcome(a,b,eventIds,resourceIds,policy,events){
  if(policy&&(strategicMean(a)||0)<(strategicMean(b)||0))return false;
  let strict=false;
  for(const id of eventIds){
    if((a.effectivePoints[id]||0)<(b.effectivePoints[id]||0))return false;
    if((a.effectivePoints[id]||0)>(b.effectivePoints[id]||0))strict=true;
  }
  for(const id of resourceIds){
    if((a.receipts[id]||0)<(b.receipts[id]||0))return false;
    if((a.receipts[id]||0)>(b.receipts[id]||0))strict=true;
    if((a.spent[id]||0)>(b.spent[id]||0))return false;
    if((a.spent[id]||0)<(b.spent[id]||0))strict=true;
  }
  for(const event of events){
    const reached=state=>event.tiers.filter(t=>t.goal<=event.currentPoints+(state.points[event.id]||0)).length;
    if(reached(a)<reached(b))return false;
    if(reached(a)>reached(b))strict=true;
  }
  if(policy&&(strategicMean(a)||0)>(strategicMean(b)||0))strict=true;
  return strict;
}

const fractionCache=new WeakMap();
function stockFractions(state,resourceMeta){
  if(fractionCache.has(state))return fractionCache.get(state);
  const fractions=[];
  for(const [id,quantity] of Object.entries(state.spent)){
    const available=resourceMeta[id]?.availableQuantity;
    if(quantity>0&&resourceMeta[id]?.stockUnconfirmed){fractionCache.set(state,null);return null;}
    if(quantity>0&&(!Number.isSafeInteger(available)||available<=0)){fractionCache.set(state,null);return null;}
    if(quantity>0)fractions.push(quantity/available);
  }
  fractions.sort((a,b)=>b-a);fractionCache.set(state,fractions);return fractions;
}

function rankState(a,b,{criterion,priorityEventId,strategicPolicy},events,targets,resourceMeta){
  const sa=rankSummary(a,events,targets),sb=rankSummary(b,events,targets);
  const cmp=(x,y)=>x===y?0:x<y?-1:1;
  let order=0;
  if(criterion==="priority"){
    const ap=sa.byEvent[priorityEventId],bp=sb.byEvent[priorityEventId];
    order=cmp(Number(Boolean(bp?.targetReached)),Number(Boolean(ap?.targetReached)))||
      cmp(bp?.tiers||0,ap?.tiers||0)||
      cmp(sb.targetsReached,sa.targetsReached)||cmp(sb.tiers,sa.tiers);
  }else{
    order=criterion==="points" ? cmp(sb.tiers,sa.tiers)||cmp(sb.targetsReached,sa.targetsReached)||cmp(sb.eventsWithTiers,sa.eventsWithTiers) : criterion==="balanced" ? cmp(sb.eventsWithTiers,sa.eventsWithTiers)||cmp(sb.tiers,sa.tiers)||cmp(sb.targetsReached,sa.targetsReached) : cmp(sb.targetsReached,sa.targetsReached);
    if(!order&&criterion==="events")order=cmp(sb.eventsWithTiers,sa.eventsWithTiers)||cmp(sb.tiers,sa.tiers);
    else if(!order)order=cmp(sb.tiers,sa.tiers)||cmp(sb.eventsWithTiers,sa.eventsWithTiers);
  }
  if(order)return order;
  // With incomplete targets, preserve progress that can lead to the next tier.
  if(sa.targetsReached<events.length||sb.targetsReached<events.length){
    for(const event of events){
      order=cmp(b.effectivePoints[event.id]||0,a.effectivePoints[event.id]||0);
      if(order)return order;
    }
  }
  if(sa.targetsReached===events.length&&sb.targetsReached===events.length){
    order=cmp(sb.extraTiers,sa.extraTiers);if(order)return order;
  }
  if(["steps","feasible"].includes(criterion)){
    const count=state=>criterion==="feasible"?[...state.selectedUpgrades].length:[...state.choices.values()].filter(n=>n>0).length;
    order=cmp(count(a),count(b));if(order)return order;
  }
  // A common reference cancels in pairwise comparisons. Free plans are separate.
  if(strategicPolicy){
    const pa=statePressure(a,resourceMeta),pb=statePressure(b,resourceMeta);
    // Unknown inventories cannot establish comparable resource pressure. For
    // equal reached tiers, prefer the plan with less unused event score.
    if(pa===null&&pb===null&&sa.targetsReached===events.length&&sb.targetsReached===events.length){
      const excess=state=>events.reduce((sum,event)=>{
        const goal=event.tiers.find(tier=>tier.tier===targets[event.id])?.goal??event.currentPoints;
        return sum+Math.max(0,event.currentPoints+(state.points[event.id]||0)-goal);
      },0);
      order=cmp(excess(a),excess(b));if(order)return order;
    }
    if(pa===0||pb===0){if(pa!==pb)return pa===0?-1:1;}
    else if(pa!==null&&pb!==null){
      const sa=strategicEconomicScore(strategicMean(a)||0,pa,1,strategicPolicy.economicCoefficient);
      const sb=strategicEconomicScore(strategicMean(b)||0,pb,1,strategicPolicy.economicCoefficient);
      if(sa!==null&&sb!==null&&Math.abs(sa-sb)>1e-9)return sb-sa;
    }
  }
  // Once equivalent tiers are reached, prefer less spending before excess points.
  if(criterion==="gold"){
    order=cmp((a.spent.SC||0)-(a.receipts.SC||0),(b.spent.SC||0)-(b.receipts.SC||0));
  }else if(criterion==="training"||criterion==="rare"){
    for(const id of protectedResources(resourceMeta)[criterion]){
      order=cmp((a.spent[id]||0)-(a.receipts[id]||0),(b.spent[id]||0)-(b.receipts[id]||0));if(order)break;
    }
  }
  if(order)return order;
  const resourceIds=[...new Set([...Object.keys(a.spent),...Object.keys(b.spent)])].sort();
  let less=false,more=false;
  for(const id of resourceIds){
    if((a.spent[id]||0)<(b.spent[id]||0))less=true;
    if((a.spent[id]||0)>(b.spent[id]||0))more=true;
  }
  if(less!==more)return less?-1:1;
  // Partial plans still favour useful progress toward the selected target.
  for(const event of events){
    const effectiveOrder=cmp(b.effectivePoints[event.id]||0,a.effectivePoints[event.id]||0);
    if(effectiveOrder)return effectiveOrder;
  }
  // For incomparable vectors, compare the largest share of each known stock.
  // This measures pressure on inventory without converting resource types.
  const fractionsA=stockFractions(a,resourceMeta),fractionsB=stockFractions(b,resourceMeta);
  if(fractionsA&&fractionsB){
    for(let i=0;i<Math.max(fractionsA.length,fractionsB.length);i++){
      const pressure=cmp(fractionsA[i]||0,fractionsB[i]||0);if(pressure)return pressure;
    }
  }
  // With incomplete stock data, use stable resource IDs as the tie-break.
  for(const id of resourceIds){const costOrder=cmp(a.spent[id]||0,b.spent[id]||0);if(costOrder)return costOrder;}
  for(const event of events){
    const targetGoal=event.tiers.find(tier=>tier.tier===targets[event.id])?.goal??event.currentPoints;
    const excessOrder=cmp(Math.max(0,event.currentPoints+(a.points[event.id]||0)-targetGoal),
      Math.max(0,event.currentPoints+(b.points[event.id]||0)-targetGoal));
    if(excessOrder)return excessOrder;
  }
  const actionCountA=[...a.choices.values()].filter(uses=>uses>0).length;
  const actionCountB=[...b.choices.values()].filter(uses=>uses>0).length;
  const actionCountOrder=cmp(actionCountA,actionCountB);
  if(actionCountOrder)return actionCountOrder;
  return [...a.choices.keys()].join(",").localeCompare([...b.choices.keys()].join(","));
}

function boundedQuantities(option,state,events,targets,selected){
  const values=new Set([0,1,Math.min(2,option.maxUses),option.maxUses]);
  for(const event of events){
    const goal=event.tiers.filter(tier=>tier.tier<=targets[event.id]).map(tier=>tier.goal);
    for(const target of goal){
      const gap=target-event.currentPoints-(state.points[event.id]||0);
      if(gap<=0)continue;
      let low=1,high=option.maxUses,found=null;
      while(low<=high){
        const mid=Math.floor((low+high)/2),gains=optionGains(option,mid,selected)[event.id]||0;
        if(gains>=gap){found=mid;high=mid-1;}else low=mid+1;
      }
      if(found!==null)for(const quantity of [found-1,found,found+1])if(quantity>=1&&quantity<=option.maxUses)values.add(quantity);
    }
  }
  return [...values].filter(value=>value>=0&&value<=option.maxUses).sort((a,b)=>a-b);
}

function applyChoice(state,option,uses,selected,stock,eventById,targetGoals){
  const next={points:{...state.points},effectivePoints:{...state.effectivePoints},spent:{...state.spent},
    receipts:{...state.receipts},receiptKeys:new Set(state.receiptKeys),confirmedPoints:{...state.confirmedPoints},
    choices:new Map(state.choices),selectedUpgrades:new Set(state.selectedUpgrades),strategicChars:new Map(state.strategicChars),priorityEventId:state.priorityEventId};
  if(uses===0)return next;
  const costs=[...option.costs,...option.costsPerUse.map(item=>({...item,quantity:item.quantity*uses}))];
  for(const item of costs){
    if(!Object.hasOwn(stock,item.resource)||stock[item.resource]===null)return null;
    const total=(next.spent[item.resource]||0)+item.quantity;
    if(total>stock[item.resource]+(next.receipts[item.resource]||0))return null;
    next.spent[item.resource]=total;
  }
  const gains=optionGains(option,uses,selected);
  for(const [eventId,points] of Object.entries(gains)){
    next.points[eventId]=(next.points[eventId]||0)+points;
    const event=eventById.get(eventId),cap=event?Math.max(0,(targetGoals[eventId]??event.currentPoints)-event.currentPoints):0;
    next.effectivePoints[eventId]=Math.min(cap,(next.effectivePoints[eventId]||0)+points);
  }
  // Credits become available only after paying for and completing this step.
  const credit=(key,resource,quantity)=>{
    if(!key||!resource||safeQty(quantity)===null||next.receiptKeys.has(key))return;
    next.receiptKeys.add(key);
    next.receipts[resource]=(next.receipts[resource]||0)+quantity;
  };
  for(const row of option.receiptRows)if(uses>=row.requiredUses&&rowRequirementsMet(selected,row.requiresAny))
    credit(row.key,row.resource,row.quantity);
  for(const [eventId,points] of Object.entries(gains)){
    const event=eventById.get(eventId);
    if(!event)continue;
    // Baseline free points may include future occurrences. Only actions
    // explicitly simulated in this sequence can unlock a spendable tier.
    const before=event.currentPoints+(state.confirmedPoints[eventId]||0);
    next.confirmedPoints[eventId]=(state.confirmedPoints[eventId]||0)+points;
    const after=event.currentPoints+next.confirmedPoints[eventId];
    for(const tier of event.tiers)if(tier.goal>before&&tier.goal<=after)
      for(const [index,reward] of (Array.isArray(tier.rewards)?tier.rewards:[]).entries())
        if(reward?.id&&safeQty(reward.quantity)!==null&&!reward.premium&&!reward.choice&&!reward.isPremium)
          credit("tier:"+eventId+":"+tier.tier+":"+index,reward.id,reward.quantity);
  }
  next.choices.set(option.id,uses);
  if(option.kind==="upgrade"){
    next.selectedUpgrades.add(option.id);
    if(option.strategic){
      const {characterId,score}=option.strategic,previous=next.strategicChars.get(characterId);
      next.strategicChars.set(characterId,Number.isFinite(previous)?previous:score);
    }
  }
  return next;
}

function prune(states,eventIds,resourceIds,limit,rank){
  const unique=new Map();
  for(const state of states){
    const key=[stateSignature(state),eventIds.map(id=>state.effectivePoints[id]||0).join(";"),resourceIds.map(id=>state.spent[id]||0).join(";"),
      JSON.stringify([...state.receiptKeys].sort())].join("|");
    const previous=unique.get(key);
    if(!previous||rank(state,previous)<0)unique.set(key,state);
  }
  let rows=[...unique.values()];
  if(Number.isFinite(limit)&&rows.length>limit)rows=rows.sort(rank).slice(0,limit);
  const grouped=new Map();
  for(const row of rows){const signature=stateSignature(row);if(!grouped.has(signature))grouped.set(signature,[]);grouped.get(signature).push(row);}
  const kept=[];
  for(const group of grouped.values())for(let i=0;i<group.length;i++){
    let dominated=false;
    for(let j=0;j<group.length&&!dominated;j++)if(i!==j&&dominates(group[j],group[i],eventIds,resourceIds))dominated=true;
    if(!dominated)kept.push(group[i]);
  }
  return kept;
}

function targetMap(events,requested){
  const output={};
  for(const event of events){
    const raw=Number(requested?.[event.id]);
    const candidate=event.tiers.find(tier=>tier.tier===raw);
    output[event.id]=(candidate||event.tiers[0]).tier;
  }
  return output;
}

// Remove plans with a choice that can be dropped without reducing useful progress.
function hasRedundantChoice(state,optionById,events,targets){
  if(state.choices.size<2||state.receiptKeys.size)return false;
  const goals=Object.fromEntries(events.map(event=>[event.id,
    (event.tiers.find(tier=>tier.tier===targets[event.id])?.goal??event.currentPoints)-event.currentPoints]));
  for(const [removed] of state.choices){
    if(optionById.get(removed)?.baseline)continue;
    const selected=new Set([...state.selectedUpgrades].filter(id=>id!==removed));
    const remaining=[...state.choices].filter(([id])=>id!==removed);
    if(remaining.some(([id])=>{
      const option=optionById.get(id);
      return !hasRequirement(selected,option.requires,option.requiresAny);
    }))continue;
    const points=Object.fromEntries(events.map(event=>[event.id,event.freePoints||0]));
    for(const [id,uses] of remaining){
      const option=optionById.get(id);
      if(option.baseline)continue;
      for(const [eventId,gain] of Object.entries(optionGains(option,uses,selected)))
        points[eventId]=(points[eventId]||0)+gain;
    }
    if(events.every(event=>Math.min(goals[event.id],points[event.id]||0)>=(state.effectivePoints[event.id]||0)))return true;
  }
  return false;
}

function evaluateStrategies(states,events,targets,config,resourceMeta,search){
  const eventIds=events.map(event=>event.id),resourceIds=[...new Set([...Object.keys(resourceMeta),...states.flatMap(state=>[...Object.keys(state.spent),...Object.keys(state.receipts)])])].sort();
  const optionById=new Map(search.options.map(option=>[option.id,option]));
  const unique=new Map();
  for(const state of states){
    if(!Object.values(state.effectivePoints).some(value=>value>0))continue;
    if(config.strategicPolicy&&hasRedundantChoice(state,optionById,events,targets))continue;
    const key=[eventIds.map(id=>state.effectivePoints[id]||0).join(";"),
      events.map(event=>event.tiers.filter(t=>t.goal<=event.currentPoints+(state.points[event.id]||0)).length).join(";"),
      resourceIds.map(id=>state.spent[id]||0).join(";"),
      JSON.stringify([...state.receiptKeys].sort())].join("|");
    const previous=unique.get(key);
    const representativeOrder=previous?rankState(state,previous,config,events,targets,resourceMeta):-1;
    if(!previous||representativeOrder<0)unique.set(key,state);
  }
  let frontier=[...unique.values()];
  frontier=frontier.filter(state=>!frontier.some(other=>other!==state&&dominatesOutcome(other,state,eventIds,resourceIds,config.strategicPolicy,events)));
  const ordered=frontier.sort((a,b)=>rankState(a,b,config,events,targets,resourceMeta));
  const outcomeKey=state=>eventIds.map(id=>state.effectivePoints[id]||0).join(";");
  const references=new Map();
  if(config.strategicPolicy)for(const state of ordered){
    const pressure=statePressure(state,resourceMeta),key=outcomeKey(state);
    if(pressure!==null&&pressure>0)references.set(key,Math.max(references.get(key)||0,pressure));
  }
  // Show different ways to reach the goal before repeated variants of one upgrade type.
  const chosen=[],signatures=new Set();
  const signature=state=>[...new Set([...state.choices].filter(([id,n])=>n>0&&!optionById.get(id)?.baseline)
    .map(([id])=>optionById.get(id)?.category||"other"))].sort().join("|");
  for(const state of ordered){
    const key=signature(state);
    if(!chosen.length||!signatures.has(key)){chosen.push(state);signatures.add(key);}
    if(chosen.length>=config.maxAlternatives)break;
  }
  if(chosen.length<config.maxAlternatives)for(const state of ordered){
    if(!chosen.includes(state))chosen.push(state);
    if(chosen.length>=config.maxAlternatives)break;
  }
  const strategies=chosen.map((state,index)=>{
    const metrics=scoreState(state,events,targets);
    const selected=[...state.choices].filter(([,uses])=>uses>0).map(([id,uses])=>({id,uses,
      kind:optionById.get(id)?.kind||"action",costQuality:optionById.get(id)?.costQuality||"exact"}));
    const costs=sortedEntries(state.spent).map(([resource,quantity])=>({resource,quantity,
      ...(resourceMeta[resource]?.name?{name:resourceMeta[resource].name}:{}),
      ...(resourceMeta[resource]?.category?{category:resourceMeta[resource].category}:{}),
      ...(resourceMeta[resource]?.rarity?{rarity:resourceMeta[resource].rarity}:{})}));
    const pressure=config.strategicPolicy?statePressure(state,resourceMeta):null;
    const reference=references.get(outcomeKey(state))||null;
    const strategicScore=strategicMean(state);
    const arbitration=config.strategicPolicy?{strategicScore,pressure,reference,
      knownCharacters:[...state.strategicChars.values()].filter(Number.isFinite).length,
      totalCharacters:state.strategicChars.size,
      finalScore:strategicEconomicScore(strategicScore??0,pressure,reference,config.strategicPolicy.economicCoefficient)}:null;
    const receipts=sortedEntries(state.receipts).map(([resource,quantity])=>({resource,quantity}));
    const netCosts=[...new Set([...Object.keys(state.spent),...Object.keys(state.receipts)])].sort()
      .map(resource=>({resource,quantity:(state.spent[resource]||0)-(state.receipts[resource]||0)}));
    return {rank:index+1,selected,costs,receipts,netCosts,arbitration,events:Object.values(metrics.byEvent),
      tiersReached:metrics.tiers,targetsReached:metrics.targetsReached,eventsWithTiers:metrics.eventsWithTiers,eventsBenefited:metrics.eventsBenefited,
      priorityTiers:metrics.priorityTiers,searchMode:search.mode};
  });
  return strategies;
}

// Deterministic bounded multi-event optimizer. Points remain event-specific; the
// Pareto frontier compares each event vector and each resource independently.
// Exact enumeration is used for small fixtures, while larger searches are beam
// bounded and are explicitly marked heuristic.
export function optimizeStrategicPlan({events=[],options=[],stock={},resourceMeta={},targets={},now=Math.floor(Date.now()/1000),
  criterion="balanced",priorityEventId=null,strategicPolicy=null,maxAlternatives=5,maxStates=DEFAULT_MAX_STATES,maxNodes=DEFAULT_MAX_NODES,
  exactCombinations=DEFAULT_EXACT_COMBINATIONS}={}){
  const validEvents=sanitizeEvents(events,now),eventIds=new Set(validEvents.map(event=>event.id));
  if(!validEvents.length)return {status:"unavailable",reason:"event-progress-or-targets-unknown",strategies:[],searchMode:"none"};
  const selectedTargets=targetMap(validEvents,targets);
  const targetGoals=Object.fromEntries(validEvents.map(event=>[event.id,
    event.tiers.find(tier=>tier.tier===selectedTargets[event.id])?.goal??event.currentPoints]));
  const normalizedStock={};
  for(const [resource,quantity] of Object.entries(stock||{}))normalizedStock[resource]=safeQty(quantity);
  const knownStock=Object.fromEntries(Object.entries(normalizedStock).filter(([,quantity])=>quantity!==null));
  const skipped={unknownCost:0,unknownStock:0,invalid:0,expired:0,overLimit:0};
  const normalizedOptions=[];
  for(const raw of Array.isArray(options)?options:[]){
    if(Number.isFinite(raw?.endTime)&&raw.endTime<=now){skipped.expired++;continue;}
    if(raw?.available===false){
      if(raw.reason==="unknown-cost"||raw.reason==="unknown-prerequisite")skipped.unknownCost++;
      else if(raw.reason==="unknown-stock")skipped.unknownStock++;
      else skipped.invalid++;
      continue;
    }
    if(!["exact","verified-upper-bound"].includes(raw?.costQuality||"exact")){
      skipped.unknownCost++;continue;
    }
    const option=sanitizeOption(raw,eventIds,now);
    if(!option){skipped.invalid++;continue;}
    if(normalizedOptions.length>=MAX_OPTIONS){skipped.overLimit++;continue;}
    const missingStock=[...option.costs,...option.costsPerUse].some(item=>!Object.hasOwn(knownStock,item.resource));
    if(missingStock){skipped.unknownStock++;continue;}
    normalizedOptions.push(option);
  }
  // Score free actions and resource spends before upgrades. When an upgrade
  // costs a resource that can be earned from an objective or tier, place it
  // after candidate earning actions so the bounded search can see that cascade.
  const ordered=[],remaining=new Map(normalizedOptions.map(option=>[option.id,option]));
  const readyRank=option=>option.kind==="action"?0:option.kind==="spend"?1:2;
  const dependencies=option=>[...option.requiresAny,...option.gainRows.flatMap(row=>row.requiresAny),
    ...option.receiptRows.flatMap(row=>row.requiresAny)].flat();
  const orderAfter=new Map(normalizedOptions.map(option=>[option.id,new Set()]));
  const directProviders=new Map(),tierProviders=new Map();
  const addProvider=(map,resource,optionId)=>{
    if(!map.has(resource))map.set(resource,new Set());
    map.get(resource).add(optionId);
  };
  for(const option of normalizedOptions)for(const receipt of option.receiptRows)
    addProvider(directProviders,receipt.resource,option.id);
  for(const event of validEvents)for(const tier of event.tiers)for(const reward of tier.rewards||[])
    if(reward?.id&&safeQty(reward.quantity)>0&&!reward.premium&&!reward.choice&&!reward.isPremium)
      for(const option of normalizedOptions)
        if((option.gains[event.id]||0)>0||option.gainRows.some(row=>row.eventId===event.id))
          addProvider(tierProviders,reward.id,option.id);
  for(const option of normalizedOptions){
    const firstUse=new Map();
    for(const item of option.costs)firstUse.set(item.resource,(firstUse.get(item.resource)||0)+item.quantity);
    for(const item of option.costsPerUse)firstUse.set(item.resource,(firstUse.get(item.resource)||0)+item.quantity);
    for(const [resource,quantity] of firstUse){
      if((knownStock[resource]||0)>=quantity)continue;
      for(const provider of [...(directProviders.get(resource)||[]),...(tierProviders.get(resource)||[])])
        if(provider!==option.id)orderAfter.get(option.id).add(provider);
    }
  }
  const explicitReady=option=>!option.requires.some(id=>remaining.has(id))&&
    !dependencies(option).some(id=>remaining.has(id));
  while(remaining.size){
    const ready=[...remaining.values()].filter(option=>explicitReady(option)&&
      ![...(orderAfter.get(option.id)||[])].some(id=>remaining.has(id)))
      .sort((a,b)=>readyRank(a)-readyRank(b)||a.id.localeCompare(b.id));
    // Resource-provider edges can form a cycle when several options both
    // consume and can earn the same resource. Break only those ordering edges;
    // explicit prerequisite cycles remain invalid below.
    const candidates=ready.length?ready:[...remaining.values()].filter(explicitReady)
      .sort((a,b)=>readyRank(a)-readyRank(b)||a.id.localeCompare(b.id));
    if(!candidates.length)break;
    const option=candidates[0];ordered.push(option);remaining.delete(option.id);
  }
  normalizedOptions.splice(0,normalizedOptions.length,...ordered);
  skipped.invalid+=remaining.size;
  const possible=normalizedOptions.reduce((product,option)=>{
    const factor=option.maxUses+1;
    return product>exactCombinations/factor?exactCombinations+1:product*factor;
  },1);
  const exact=possible<=exactCombinations&&normalizedOptions.length<=24;
  const mode=exact?"exhaustive":"bounded";
  const resourceIds=Object.keys(resourceMeta).sort();
  for(const item of normalizedOptions.flatMap(option=>[...option.costs,...option.costsPerUse,...option.receiptRows]))if(!resourceIds.includes(item.resource))resourceIds.push(item.resource);
  resourceIds.sort();
  resourceMeta=Object.fromEntries(resourceIds.map(id=>[id,{...(resourceMeta[id]||{}),
    ...(Object.hasOwn(knownStock,id)?{availableQuantity:knownStock[id]}:{})}]));
  const freePoints=Object.fromEntries(validEvents.map(event=>[event.id,event.freePoints]));
  const initial={points:{...freePoints},effectivePoints:Object.fromEntries(validEvents.map(event=>[event.id,Math.min(event.freePoints,Math.max(0,targetGoals[event.id]-event.currentPoints))])),spent:{},receipts:{},receiptKeys:new Set(),confirmedPoints:{},choices:new Map(),selectedUpgrades:new Set(),strategicChars:new Map(),signature:"",priorityEventId};
  // Baseline actions are mandatory and already included in freePoints.
  // Retain them in the displayed plan without scoring them twice.
  for(const option of normalizedOptions)if(option.baseline&&!option.requires.length&&!option.requiresAny.length)
    initial.choices.set(option.id,option.maxUses);
  const eventById=new Map(validEvents.map(event=>[event.id,event]));
  // Evaluate every standalone option even when the combination search is
  // bounded. In particular a spend or a late roster entry must not disappear
  // because earlier combinations exhausted the node budget.
  const individualStates=[];
  for(const option of normalizedOptions){
    if(option.baseline||option.requires.length||option.requiresAny.length)continue;
    for(const uses of boundedQuantities(option,initial,validEvents,selectedTargets,initial.selectedUpgrades)){
      if(!uses)continue;
      const next=applyChoice(initial,option,uses,initial.selectedUpgrades,knownStock,eventById,targetGoals);
      if(next)individualStates.push(next);
    }
  }
  let states=[initial],nodes=0,truncated=false;
  for(const option of normalizedOptions){
    if(option.baseline)continue;
    const expanded=[];
    for(const state of states){
      const canUse=hasRequirement(state.selectedUpgrades,option.requires,option.requiresAny)&&
        (!option.conflictKey||![...state.choices.keys()].some(id=>normalizedOptions.find(row=>row.id===id)?.conflictKey===option.conflictKey));
      const quantities=exact?Array.from({length:option.maxUses+1},(_,index)=>index):
        boundedQuantities(option,state,validEvents,selectedTargets,state.selectedUpgrades);
      for(const uses of quantities){
        if(uses>0&&!canUse)continue;
        if(nodes>=maxNodes){truncated=true;break;}
        nodes++;
        const next=applyChoice(state,option,uses,state.selectedUpgrades,knownStock,eventById,targetGoals);
        if(next)expanded.push(next);
      }
      if(truncated)break;
    }
    states=prune(expanded,validEvents.map(event=>event.id),resourceIds,exact?Infinity:maxStates,
      (a,b)=>rankState(a,b,{criterion,priorityEventId,strategicPolicy},validEvents,selectedTargets,resourceMeta));
    if(truncated||!states.length)break;
    if(!exact&&states.length>maxStates){
      states=states.sort((a,b)=>rankState(a,b,{criterion,priorityEventId,strategicPolicy},validEvents,selectedTargets,resourceMeta)).slice(0,maxStates);
      truncated=true;
    }
  }
  const strategies=evaluateStrategies([...states,...individualStates],validEvents,selectedTargets,{criterion,priorityEventId,strategicPolicy,maxAlternatives},resourceMeta,{mode,options:normalizedOptions});
  return {status:strategies.length?"available":"no-feasible-options",searchMode:mode,
    searchComplete:mode==="exhaustive"&&!truncated,nodes,optionsConsidered:normalizedOptions.length,
    targets:selectedTargets,skipped,strategies};
}
