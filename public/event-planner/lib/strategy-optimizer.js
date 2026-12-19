const DEFAULT_EXACT_COMBINATIONS = 5_000;
const DEFAULT_MAX_STATES = 256;
const DEFAULT_MAX_NODES = 80_000;
const MAX_OPTIONS = 320;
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
  return {id:option.id,kind:option.kind,maxUses,gains,gainRows,costs,costsPerUse,
    conflictKey:typeof option.conflictKey==="string"?option.conflictKey:null,
    requires:Array.isArray(option.requires)?option.requires.filter(id=>typeof id==="string"):[],
    requiresAny:Array.isArray(option.requiresAny)?option.requiresAny.filter(group=>Array.isArray(group)&&group.length&&group.every(id=>typeof id==="string")):[],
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
    const reached=event.tiers.filter(tier=>tier.goal<=points&&tier.tier<=targets[event.id]);
    const tierCount=reached.length;
    tiers+=tierCount;
    if(reached.some(tier=>tier.tier===targets[event.id]))targetsReached++;
    if(tierCount)eventsWithTiers++;
    if((state.points[event.id]||0)>0)eventsBenefited++;
    byEvent[event.id]={id:event.id,name:event.name,currentPoints:event.currentPoints,
      pointsAfter:points,pointsGained:state.points[event.id]||0,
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
  let tiers=0,targetsReached=0,eventsWithTiers=0;
  const byEvent={};
  for(const event of events){
    const points=event.currentPoints+(state.points[event.id]||0),target=targets[event.id];
    let tierCount=0,targetReached=false;
    for(const tier of event.tiers)if(tier.tier<=target&&tier.goal<=points){tierCount++;if(tier.tier===target)targetReached=true;}
    tiers+=tierCount;if(tierCount)eventsWithTiers++;if(targetReached)targetsReached++;
    byEvent[event.id]={tiers: tierCount,targetReached};
  }
  const result={tiers,targetsReached,eventsWithTiers,byEvent};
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
  if(stateSignature(a)!==stateSignature(b))return false;
  let strict=false;
  for(const id of eventIds){
    if((a.effectivePoints[id]||0)<(b.effectivePoints[id]||0))return false;
    if((a.effectivePoints[id]||0)>(b.effectivePoints[id]||0))strict=true;
  }
  for(const id of resourceIds){
    if((a.spent[id]||0)>(b.spent[id]||0))return false;
    if((a.spent[id]||0)<(b.spent[id]||0))strict=true;
  }
  return strict;
}

function dominatesOutcome(a,b,eventIds,resourceIds){
  let strict=false;
  for(const id of eventIds){
    if((a.effectivePoints[id]||0)<(b.effectivePoints[id]||0))return false;
    if((a.effectivePoints[id]||0)>(b.effectivePoints[id]||0))strict=true;
  }
  for(const id of resourceIds){
    if((a.spent[id]||0)>(b.spent[id]||0))return false;
    if((a.spent[id]||0)<(b.spent[id]||0))strict=true;
  }
  return strict;
}

const fractionCache=new WeakMap();
function stockFractions(state,resourceMeta){
  if(fractionCache.has(state))return fractionCache.get(state);
  const fractions=[];
  for(const [id,quantity] of Object.entries(state.spent)){
    const available=resourceMeta[id]?.availableQuantity;
    if(quantity>0&&(!Number.isSafeInteger(available)||available<=0)){fractionCache.set(state,null);return null;}
    if(quantity>0)fractions.push(quantity/available);
  }
  fractions.sort((a,b)=>b-a);fractionCache.set(state,fractions);return fractions;
}

function rankState(a,b,{criterion,priorityEventId},events,targets,resourceMeta){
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
  if(["steps","feasible"].includes(criterion)){
    const count=state=>criterion==="feasible"?[...state.selectedUpgrades].length:[...state.choices.values()].reduce((sum,n)=>sum+n,0);
    order=cmp(count(a),count(b));if(order)return order;
  }
  // With incomplete targets, preserve progress that can lead to the next tier.
  if(sa.targetsReached<events.length||sb.targetsReached<events.length){
    for(const event of events){
      order=cmp(b.effectivePoints[event.id]||0,a.effectivePoints[event.id]||0);
      if(order)return order;
    }
  }
  // Once equivalent tiers are reached, prefer less spending before excess points.
  if(criterion==="gold"){
    order=cmp(a.spent.SC||0,b.spent.SC||0);
  }else if(criterion==="training"||criterion==="rare"){
    for(const id of protectedResources(resourceMeta)[criterion]){
      order=cmp(a.spent[id]||0,b.spent[id]||0);if(order)break;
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
    choices:new Map(state.choices),selectedUpgrades:new Set(state.selectedUpgrades),priorityEventId:state.priorityEventId};
  if(uses===0)return next;
  const costs=[...option.costs,...option.costsPerUse.map(item=>({...item,quantity:item.quantity*uses}))];
  for(const item of costs){
    if(!Object.hasOwn(stock,item.resource)||stock[item.resource]===null)return null;
    const total=(next.spent[item.resource]||0)+item.quantity;
    if(total>stock[item.resource])return null;
    next.spent[item.resource]=total;
  }
  const gains=optionGains(option,uses,selected);
  for(const [eventId,points] of Object.entries(gains)){
    next.points[eventId]=(next.points[eventId]||0)+points;
    const event=eventById.get(eventId),cap=event?Math.max(0,(targetGoals[eventId]??event.currentPoints)-event.currentPoints):0;
    next.effectivePoints[eventId]=Math.min(cap,(next.effectivePoints[eventId]||0)+points);
  }
  next.choices.set(option.id,uses);
  if(option.kind==="upgrade")next.selectedUpgrades.add(option.id);
  return next;
}

function prune(states,eventIds,resourceIds,limit,rank){
  const unique=new Map();
  for(const state of states){
    const key=[stateSignature(state),eventIds.map(id=>state.effectivePoints[id]||0).join(";"),resourceIds.map(id=>state.spent[id]||0).join(";")].join("|");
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

function evaluateStrategies(states,events,targets,config,resourceMeta,search){
  const eventIds=events.map(event=>event.id),resourceIds=[...new Set([...Object.keys(resourceMeta),...states.flatMap(state=>Object.keys(state.spent))])].sort();
  const optionById=new Map(search.options.map(option=>[option.id,option]));
  const unique=new Map();
  for(const state of states){
    if(!state.choices.size||!Object.values(state.effectivePoints).some(value=>value>0))continue;
    const key=[eventIds.map(id=>state.effectivePoints[id]||0).join(";"),resourceIds.map(id=>state.spent[id]||0).join(";")].join("|");
    const previous=unique.get(key);
    const representativeOrder=previous?rankState(state,previous,config,events,targets,resourceMeta):-1;
    if(!previous||representativeOrder<0)unique.set(key,state);
  }
  let frontier=[...unique.values()];
  frontier=frontier.filter(state=>!frontier.some(other=>other!==state&&dominatesOutcome(other,state,eventIds,resourceIds)));
  const ordered=frontier.sort((a,b)=>rankState(a,b,config,events,targets,resourceMeta));
  const strategies=ordered.slice(0,config.maxAlternatives).map((state,index)=>{
    const metrics=scoreState(state,events,targets);
    const selected=[...state.choices].filter(([,uses])=>uses>0).map(([id,uses])=>({id,uses,
      kind:optionById.get(id)?.kind||"action",costQuality:optionById.get(id)?.costQuality||"exact"}));
    const costs=sortedEntries(state.spent).map(([resource,quantity])=>({resource,quantity,
      ...(resourceMeta[resource]?.name?{name:resourceMeta[resource].name}:{}),
      ...(resourceMeta[resource]?.category?{category:resourceMeta[resource].category}:{}),
      ...(resourceMeta[resource]?.rarity?{rarity:resourceMeta[resource].rarity}:{})}));
    return {rank:index+1,selected,costs,events:Object.values(metrics.byEvent),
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
  criterion="balanced",priorityEventId=null,maxAlternatives=5,maxStates=DEFAULT_MAX_STATES,maxNodes=DEFAULT_MAX_NODES,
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
  normalizedOptions.sort((a,b)=>{
    const rank=option=>option.kind==="upgrade"?(option.requires.length||option.requiresAny.length?1:0):2;
    return rank(a)-rank(b)||a.id.localeCompare(b.id);
  });
  const possible=normalizedOptions.reduce((product,option)=>{
    const factor=option.maxUses+1;
    return product>exactCombinations/factor?exactCombinations+1:product*factor;
  },1);
  const exact=possible<=exactCombinations&&normalizedOptions.length<=24;
  const mode=exact?"exhaustive":"bounded";
  const resourceIds=Object.keys(resourceMeta).sort();
  for(const item of normalizedOptions.flatMap(option=>[...option.costs,...option.costsPerUse]))if(!resourceIds.includes(item.resource))resourceIds.push(item.resource);
  resourceIds.sort();
  resourceMeta=Object.fromEntries(resourceIds.map(id=>[id,{...(resourceMeta[id]||{}),
    ...(Object.hasOwn(knownStock,id)?{availableQuantity:knownStock[id]}:{})}]));
  const initial={points:{},effectivePoints:{},spent:{},choices:new Map(),selectedUpgrades:new Set(),signature:"",priorityEventId};
  const eventById=new Map(validEvents.map(event=>[event.id,event]));
  let states=[initial],nodes=0,truncated=false;
  for(const option of normalizedOptions){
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
      (a,b)=>rankState(a,b,{criterion,priorityEventId},validEvents,selectedTargets,resourceMeta));
    if(truncated||!states.length)break;
    if(!exact&&states.length>maxStates){
      states=states.sort((a,b)=>rankState(a,b,{criterion,priorityEventId},validEvents,selectedTargets,resourceMeta)).slice(0,maxStates);
      truncated=true;
    }
  }
  const strategies=evaluateStrategies(states,validEvents,selectedTargets,{criterion,priorityEventId,maxAlternatives},resourceMeta,{mode,options:normalizedOptions});
  return {status:strategies.length?"available":"no-feasible-options",searchMode:mode,
    searchComplete:mode==="exhaustive"&&!truncated,nodes,optionsConsidered:normalizedOptions.length,
    targets:selectedTargets,skipped,strategies};
}
