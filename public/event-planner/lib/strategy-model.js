import { optimizeStrategicPlan, optimizeDynamicStrategicPlan } from "./strategy-optimizer.js";

const finiteInt=value=>Number.isSafeInteger(value)&&value>=0?value:null;
const leverId=lever=>`${lever.character?.id||""}|${lever.kind}|${lever.ability||""}|${lever.from}|${lever.to}`;
const conflictId=lever=>`${lever.character?.id||""}|${lever.kind}|${lever.ability||""}|${lever.from}`;
const kindLabel={level:"niveau",gearTier:"équipement",ability:"capacité",yellowStars:"étoiles jaunes",iso:"ISO-8"};

function normalizedCost(lever,cost){
  if(cost?.status!=="known"||!Array.isArray(cost.costs)||
     !["exact","verified-upper-bound"].includes(cost.costQuality||"exact"))return null;
  if(lever.kind==="iso"&&cost.costScope!=="complete-iso-upgrade")return null;
  if(lever.kind==="yellowStars"&&cost.costQuality!=="exact")return null;
  if(cost.prerequisite&&cost.prerequisite.status!=="met"&&cost.prerequisite.status!=="unmet")return null;
  const costs=[];
  for(const item of cost.costs){
    if(typeof item?.itemId!=="string"||finiteInt(item.quantity)===null)return null;
    if(item.quantity>0)costs.push({resource:item.itemId,quantity:item.quantity});
  }
  return {costs,costQuality:cost.costQuality||"exact",prerequisite:cost.prerequisite||null};
}

function normalizedCostVariants(lever,cost){
  const base=normalizedCost(lever,cost);
  if(!base)return null;
  const strategies=lever.kind==="level"&&cost.trainingStrategies?.status==="known"?cost.trainingStrategies:null;
  const gear=lever.kind==="gearTier"?cost.gearStrategies:null;
  const sources=strategies?[...["stockCovered","lowestGold","leastOverfill"].map(key=>({key,route:strategies[key]}))
    .filter(row=>row.route&&Array.isArray(row.route.costs))]:gear?[{key:"selected",route:gear.stockCovered},{key:"flat",route:gear.flat}]:[{key:"selected",route:{costs:cost.costs}}];
  const variants=[],seen=new Set();
  for(const source of sources){
    const variant=normalizedCost(lever,{...cost,costs:source.route.costs});
    if(!variant)continue;
    const signature=JSON.stringify(variant.costs.map(item=>[item.resource,item.quantity]).sort(([a],[b])=>a.localeCompare(b)));
    if(seen.has(signature))continue;
    seen.add(signature);
    const labels={stockCovered:"route couverte par le stock connu",lowestGold:"route à l’or minimal",leastOverfill:"surplus d’XP minimal",flat:"fabrication à partir des composants"};
    variants.push({...variant,routeKey:source.key,labelSuffix:source.key==="selected"?"":labels[source.key]||source.key});
  }
  return variants.length?variants:null;
}

function candidateLevers(analyses){
  const candidates=new Map();
  for(const analysis of analyses){
    const eventId=String(analysis.event.id);
    for(const lever of analysis.strategyLevers||analysis.levers||[]){
      const id=leverId(lever);
      if(!candidates.has(id))candidates.set(id,{id,lever:{...lever},characterId:String(lever.character?.id||""),
        conflictKey:conflictId(lever),gains:{},eventIds:new Set(),unlocks:[],enables:[],kind:lever.kind,cost:null,available:true});
      const candidate=candidates.get(id);
      candidate.endTime=Math.min(Number.isFinite(candidate.endTime)?candidate.endTime:analysis.event.endTime,analysis.event.endTime);
      candidate.eventIds.add(eventId);
      const direct=finiteInt(lever.uncappedPoints)||0;
      if(direct)candidate.gains[eventId]=(candidate.gains[eventId]||0)+direct;
      for(const action of lever.unlockedActions||[])candidate.unlocks.push(`${eventId}:${action.index}`);
    }
  }
  return [...candidates.values()].sort((a,b)=>a.id.localeCompare(b.id));
}

function addPrerequisiteLevers(candidates,getCost){
  const byId=new Map(candidates.map(candidate=>[candidate.id,candidate]));
  for(const candidate of [...candidates]){
    const cost=normalizedCost(candidate.lever,getCost(candidate.lever));
    if(!cost||cost.prerequisite?.status!=="unmet")continue;
    const current=finiteInt(cost.prerequisite.currentCharacterLevel),required=finiteInt(cost.prerequisite.characterLevel);
    if(current===null||required===null||required<=current)continue;
    const lever={kind:"level",character:candidate.lever.character,from:current,to:required,steps:required-current,
      uncappedPoints:0,unlockedActions:[],source:"optimizer-prerequisite"};
    const id=leverId(lever);
    if(!byId.has(id)){
      const gains={};
      // Level candidates start from the same current level and already
      // include every crossed threshold. Their gains are cumulative.
      for(const level of candidates.filter(item=>item.characterId===candidate.characterId&&item.kind==="level"&&
        item.lever.from===current&&item.lever.to<=required))for(const [eventId,points] of Object.entries(level.gains))
          gains[eventId]=Math.max(gains[eventId]||0,points);
      const synthetic={id,lever,characterId:candidate.characterId,conflictKey:conflictId(lever),gains,unlocks:[],
        enables:[],kind:"level",cost:null,costVariants:null,availableOptionIds:[],available:true,synthetic:true,endTime:candidate.endTime};
      byId.set(id,synthetic);candidates.push(synthetic);
    }
    const prerequisite=byId.get(id);
    prerequisite.eventIds ||= new Set();for(const eventId of candidate.eventIds||[])prerequisite.eventIds.add(eventId);
    if(!prerequisite.enables.includes(candidate.id))prerequisite.enables.push(candidate.id);
  }
  return candidates;
}

function prepareCandidateCosts(candidates,getCost,stockFor){
  for(const candidate of candidates){
    const variants=normalizedCostVariants(candidate.lever,getCost(candidate.lever));
    candidate.costVariants=(variants||[]).map((variant,index)=>({...variant,
      id:variants.length===1?candidate.id:`${candidate.id}|training:${variant.routeKey}`}));
    candidate.availableOptionIds=[];
    for(const variant of candidate.costVariants){
      for(const item of variant.costs){
        const stock=stockFor(item.resource,candidate.kind);
        if(!stock||!Number.isSafeInteger(stock.quantity)||stock.quantity<0){variant.unavailableReason="unknown-stock";break;}
        // A later step may be funded by an earlier confirmed reward.
        // The optimizer still checks the full initial cost before each step.
        if(stock.quantity<item.quantity){
          if(variant.costQuality==="verified-upper-bound"){variant.unavailableReason="stock-below-upper-bound";break;}
          variant.requiresFunding=true;
        }
      }
      if(!variant.unavailableReason)candidate.availableOptionIds.push(variant.id);
    }
  }
}

function dependencyFor(candidate,candidates){
  const cost=candidate.costVariants?.[0]||null;
  if(!cost)return {available:false,reason:"unknown-cost"};
  if(!cost.prerequisite||cost.prerequisite.status==="met")return {available:true,requiresAny:[]};
  if(cost.prerequisite.status!=="unmet")return {available:false,reason:"unknown-prerequisite"};
  const current=finiteInt(cost.prerequisite.currentCharacterLevel),required=finiteInt(cost.prerequisite.characterLevel);
  if(current===null||required===null)return {available:false,reason:"unknown-prerequisite"};
  if(current>=required)return {available:true,requiresAny:[]};
  const levelOptions=candidates.filter(item=>item.characterId===candidate.characterId&&item.kind==="level"&&
    item.lever.from===current&&item.lever.to>=required)
    .flatMap(item=>(item.availableOptionIds||[]).map(id=>({id,to:item.lever.to})))
    .sort((a,b)=>a.to-b.to||a.id.localeCompare(b.id)).map(item=>item.id);
  return levelOptions.length?{available:true,requiresAny:levelOptions.map(id=>[id])}:{available:false,reason:"unknown-prerequisite"};
}

function costOptions(candidate,candidates,strategicFor){
  const label=`${candidate.lever.character?.name||candidate.characterId} · ${kindLabel[candidate.kind]||candidate.kind} ${candidate.lever.from} → ${candidate.lever.to}`;
  if(!candidate.costVariants?.length)return [{id:candidate.id,label,available:false,reason:"unknown-cost"}];
  return candidate.costVariants.map(variant=>{
    const variantLabel=variant.labelSuffix?`${label} · ${variant.labelSuffix}`:label;
    if(variant.unavailableReason)return {id:variant.id,label:variantLabel,available:false,reason:variant.unavailableReason,
      costQuality:variant.costQuality};
    const dependency=dependencyFor(candidate,candidates);
    if(!dependency.available)return {id:variant.id,label:variantLabel,available:false,reason:dependency.reason};
    const dependentOptions=candidate.enables.flatMap(id=>candidates.find(row=>row.id===id)?.availableOptionIds||[]);
    return {id:variant.id,label:variantLabel,kind:"upgrade",maxUses:1,gains:candidate.gains,costs:variant.costs,
      presentation:{character:candidate.lever.character,kind:candidate.kind,from:candidate.lever.from,to:candidate.lever.to,ability:candidate.lever.ability,isoClass:candidate.lever.isoClass||candidate.lever.classId,events:[...(candidate.eventIds||[])]},
      strategic:strategicFor(candidate.characterId),
      costQuality:variant.costQuality,conflictKey:candidate.conflictKey,requiresAny:dependency.requiresAny,
      enables:[...candidate.unlocks,...dependentOptions],endTime:candidate.endTime};
  });
}

const modeNames={blitz:"Choc",war:"Guerre",raid:"Raid",arena:"Arène",campaign:"Campagne",crucible:"Épreuve cosmique",rta:"Arène en temps réel",battleworld:"Battleworld",dimensionArena:"Arène dimensionnelle",dangerRoom:"Salle des dangers",countdownGroel:"Compte à rebours de Groël"};
const modeLabel=mode=>modeNames[mode]||"Combat";
function actionModes(action){
  const modes=(Array.isArray(action.modes)&&action.modes.length?action.modes:[action.mode])
    .filter(mode=>typeof mode==="string"&&mode!=="multi");
  return [...new Set(modes)].sort();
}
function requirementsEmpty(action){return !Object.values(action.requirements||{}).some(value=>Number.isFinite(value)&&value>0);}
function requirementsCompatible(group,row){
  return group.requirements===JSON.stringify(row.action.requirements||{})||
    Boolean(group.requirementsSatisfiedForSharing&&row.requirementsSatisfiedForSharing);
}

// Chaque ligne est affectée à une seule équipe. Les modes doivent avoir une
// intersection explicite. Les traits exigent une équipe complète dans le modèle
// source et restent séparés des personnages nommés.
function sharedCombatGroups(rows){
  const groups=[];
  const ordered=[...rows].sort((a,b)=>{
    const rank=row=>row.action.kind==="login"?0:row.action.character?.id?1:row.action.subject?.type==="trait"?2:3;
    return rank(a)-rank(b)||a.eventId.localeCompare(b.eventId)||a.action.index-b.action.index;
  });
  for(const row of ordered){
    const action=row.action,modes=actionModes(action),character=action.character?.id||null;
    const named=action.subject?.type==="characters"?(action.subject.characters||[]):character?[action.character]:[];
    const trait=["trait","team"].includes(action.subject?.type)?action.subject.traitId:null;
    const login=action.kind==="login";
    const fight=["fight","mode"].includes(action.kind);
    const any=fight&&!character&&!trait&&(action.subject?.type==="any"||action.kind==="mode")&&requirementsEmpty(action);
    const canJoin=group=>{
      if(Boolean(row.requiresAny.length)!==group.blocked)return false;
      if(login||group.login)return login&&group.login;
      if(!fight||!group.fight)return false;
      if((action.combatRole||null)!==group.role||Boolean(action.winRequired)!==group.winRequired)return false;
      // An unscoped "any combat" action is not evidence that a specific mode
      // (Battleworld, arena, raid…) satisfies the same objective.
      if((modes.length===0)!==(group.modes.length===0))return false;
      if(modes.length&&!modes.some(mode=>group.modes.includes(mode)))return false;
      if((action.unit||"combat")!==group.unit)return false;
      if(trait||group.trait)return Boolean(trait&&trait===group.trait&&
        Boolean(action.subject?.team||action.subject?.all)===group.team&&
        JSON.stringify(action.requirements||{})===group.requirements);
      if(any||group.any)
        return any&&group.any&&JSON.stringify(action.requirements||{})===group.requirements;
      if(!named.length||group.any)return false;
      const namedIds=new Set(named.map(person=>person.id));
      // Cross-event reuse is safe only when the exact same named character set
      // and the exact same requirements satisfy both objectives.
      return namedIds.size===named.length&&namedIds.size===group.characters.size&&
        [...namedIds].every(id=>group.characters.has(id))&&
        Boolean(action.subject?.team||action.subject?.all)===group.team&&
        requirementsCompatible(group,row);
    };
    let group=groups.find(canJoin);
    if(!group){
      group={login,fight,modes,trait,any,unit:action.unit||"combat",team:Boolean(action.subject?.team||action.subject?.all),
        role:action.combatRole||null,winRequired:Boolean(action.winRequired),
        requirements:JSON.stringify(action.requirements||{}),
        requirementsSatisfiedForSharing:Boolean(row.requirementsSatisfiedForSharing),
        characters:new Map(),blocked:false,rows:[]};
      groups.push(group);
    }else if(modes.length){
      group.modes=group.modes.length?group.modes.filter(mode=>modes.includes(mode)):modes;
    }
    for(const person of named)group.characters.set(person.id,person);
    group.blocked ||= row.requiresAny.length>0;
    group.requirementsSatisfiedForSharing&&=Boolean(row.requirementsSatisfiedForSharing);
    group.rows.push(row);
  }
  return groups;
}
function actionReceipts(action,available,requiresAny){
  if(action.premium||!action.objectiveRewardId||!Array.isArray(action.directRewards)||
    !Number.isSafeInteger(action.remaining)||!Number.isSafeInteger(action.pointsPerAction)||action.pointsPerAction<=0)return [];
  const requiredUses=Math.ceil(action.remaining/action.pointsPerAction);
  if(requiredUses<=0||requiredUses>available)return [];
  return action.directRewards.filter(reward=>typeof reward?.id==="string"&&!reward.premium&&!reward.choice&&Number.isSafeInteger(reward.quantity)&&reward.quantity>=0)
    .map((reward,index)=>{
      const metadata={};
      for(const field of ["name","characterId","type","starLevel","yellowStars","redStars","diamondLevel","diamonds",
        "promotion","rank","isoTier","isoLevel","phase","tier","rarity","classId","icon"])
        if(typeof reward[field]==="string"||typeof reward[field]==="number"||typeof reward[field]==="boolean")metadata[field]=reward[field];
      return {key:"objective:"+action.objectiveRewardId+":"+index,resource:reward.id,quantity:reward.quantity,
        requiredUses,requiresAny,...(Object.keys(metadata).length?{metadata}:{})};
    });
}
function combatOption(group,index){
  const characters=[...group.characters.values()];
  const mode=group.modes[0]||null;
  const subject=characters.map(character=>character.name||character.id).join(" + ")||
    (group.trait?"Équipe de trait":"Personnage de votre choix");
  const label=group.login?"Connexion quotidienne":`${modeLabel(mode)} · ${subject}`;
  return {id:`action:${group.login?"login":index}`,label,kind:"action",
    baseline:group.rows.every(row=>row.action.status==="doable"&&!row.action.assumedUnknownProgress),
    maxUses:Math.max(...group.rows.map(row=>row.available)),
    presentation:{mode,unit:group.login?"login":group.unit,characters,trait:group.trait,login:group.login,conditionalProgress:group.rows.some(row=>row.action.assumedUnknownProgress),
      events:[...new Set(group.rows.map(row=>row.eventId))],sourceKeys:group.rows.map(row=>String(row.eventId)+":"+row.action.index).sort()},
     endTime:Math.min(...group.rows.map(row=>Number.isFinite(row.action.deadline)?Math.min(row.action.deadline,row.endTime):row.endTime)),
    timePerUseSeconds:group.login?86400:0,
    receiptRows:group.rows.flatMap(row=>actionReceipts(row.action,row.available,row.requiresAny)),
    gainRows:group.rows.map(row=>({eventId:row.eventId,pointsPerUse:row.action.pointsPerAction,
      capPoints:row.action.phasePoints??Math.min(row.action.remaining,row.available*row.action.pointsPerAction),
      ...(Number.isSafeInteger(row.action.phasePoints)?{requiredUses:Math.ceil(row.action.remaining/row.action.pointsPerAction),completionPoints:row.action.phasePoints}:{}),
      requiresAny:row.requiresAny}))};
}

function groupActionOptions(analyses,candidates,stockFor,resourceFor,targetGaps){
  const combatRows=[],spends=new Map(),unlocks=new Map();
  for(const candidate of candidates)for(const key of candidate.unlocks){
    if(!unlocks.has(key))unlocks.set(key,[]);
    unlocks.get(key).push(...(candidate.availableOptionIds||[]));
  }
  for(const analysis of analyses){
    const eventId=String(analysis.event.id),actions=new Map((analysis.actions||[]).map(action=>[action.index,action]));
    for(const group of analysis.groups||[]){
      for(const action of (group.actions||[]).map(index=>actions.get(index)).filter(Boolean)){
        if(!["doable","blocked"].includes(action.status)||!Number.isSafeInteger(action.pointsPerAction)||action.pointsPerAction<=0)continue;
        const remaining=finiteInt(action.remaining);
        if(remaining===null||remaining<=0||action.phasePoints===null||action.phasePoints===0)continue;
        let requiresAny=[];
        if(action.status==="blocked"){
          const optionsForAction=unlocks.get(`${eventId}:${action.index}`)||[];
          if(!optionsForAction.length)continue;
          requiresAny=optionsForAction.map(id=>[id]);
        }
        let available=action.kind==="login"?Math.min(finiteInt(action.remainingActions)??0,finiteInt(action.loginResetWindows)??0):
          finiteInt(action.fightsLeft)??Math.ceil(remaining/action.pointsPerAction);
        if(available<=0)continue;
        available=Math.min(available,Math.ceil(remaining/action.pointsPerAction));
        combatRows.push({eventId,action,available,requiresAny,endTime:analysis.event.endTime,
          requirementsSatisfiedForSharing:action.status==="doable"});
      }
    }
    for(const action of analysis.actions||[]){
      if(action.status!=="resource"||!action.resource||!Number.isSafeInteger(action.pointsPerAction)||action.pointsPerAction<=0)continue;
      const meta=resourceFor(action.resource);
      if(!meta?.itemId)continue;
      if(!spends.has(meta.itemId))spends.set(meta.itemId,{meta,lines:[],receiptRows:[],maxUnits:0,uncapped:false,lineKeys:new Set()});
      const bucket=spends.get(meta.itemId),remaining=finiteInt(action.remaining);
      if(remaining===null||remaining<=0)continue;
      const lineKey=`${eventId}:${action.index}`;
      if(bucket.lineKeys.has(lineKey))continue;
      bucket.lineKeys.add(lineKey);
      const units=finiteInt(action.remainingUnits)??Math.ceil(remaining/action.pointsPerAction);
      bucket.lines.push({eventId,pointsPerUse:action.pointsPerAction,
        capPoints:Number.isSafeInteger(action.phasePoints)?action.phasePoints:remaining,
        ...(Number.isSafeInteger(action.phasePoints)?{requiredUses:units,completionPoints:action.phasePoints}:{}),requiresAny:[]});
      bucket.maxUnits=Math.max(bucket.maxUnits,units);
      bucket.receiptRows.push(...actionReceipts(action,units,[]));
    }
    for(const source of analysis.uncappedResources||[]){
      if(!source.resource||!Number.isSafeInteger(source.pointsPerUnit)||source.pointsPerUnit<=0)continue;
      const meta=resourceFor(source.resource);
      if(!meta?.itemId)continue;
      if(!spends.has(meta.itemId))spends.set(meta.itemId,{meta,lines:[],receiptRows:[],maxUnits:0,uncapped:false,lineKeys:new Set()});
      const bucket=spends.get(meta.itemId),lineKey=`${eventId}:uncapped:${source.index}:${source.resource}`;
      if(bucket.lineKeys.has(lineKey))continue;
      bucket.lineKeys.add(lineKey);bucket.uncapped=true;
      bucket.lines.push({eventId,pointsPerUse:source.pointsPerUnit,
        capPoints:targetGaps[eventId]+source.pointsPerUnit-1,requiresAny:[]});
    }
  }
  const options=sharedCombatGroups(combatRows).map(combatOption);
  for(const [itemId,bucket] of spends){
    const stock=stockFor(itemId);
    if(!stock||!Number.isSafeInteger(stock.quantity)||stock.quantity<0){options.push({id:`spend:${itemId}`,
      label:`Dépense · ${bucket.meta.label||itemId}`,available:false,reason:"unknown-stock"});continue;}
    const usefulByEvent=new Map();
    for(const line of bucket.lines)usefulByEvent.set(line.eventId,(usefulByEvent.get(line.eventId)||0)+line.pointsPerUse);
    const useful=Math.max(0,...[...usefulByEvent].map(([eventId,rate])=>rate>0?Math.ceil(targetGaps[eventId]/rate):0));
    const maxUses=Math.min(stock.quantity,bucket.uncapped?Math.max(bucket.maxUnits,useful):bucket.maxUnits);
    if(maxUses>0)options.push({id:`spend:${itemId}`,label:`Dépense · ${bucket.meta.label||itemId}`,
      kind:"spend",maxUses,gainRows:bucket.lines,receiptRows:bucket.receiptRows,costsPerUse:[{resource:itemId,quantity:1}]});
  }
  return options;
}

export function missingStrategicPrerequisiteLevers(analyses,getCost){
  return addPrerequisiteLevers(candidateLevers(analyses),getCost).filter(candidate=>candidate.synthetic).map(candidate=>candidate.lever);
}

export function buildStrategicOptimization({analyses=[],targets={},now=Math.floor(Date.now()/1000),getCost=()=>null,
  stockFor=()=>null,resourceFor=()=>null,resourceMeta={},criterion="balanced",priorityEventId=null,budgets={},includeConditional=true,strategicFor=()=>null,strategicPolicy=null,assumedStockIds=new Set(),
  discoverOnly=false,dynamicRoster=null,dynamicDiscover=null,dynamicLimits={}}={}){
  const originalStock=stockFor;
  stockFor=(id,kind)=>{
    const value=originalStock(id,kind),budget=finiteInt(budgets[id]);
    if(!value||finiteInt(value.quantity)===null)return null;
    return {...value,quantity:budget===null?value.quantity:Math.min(value.quantity,budget)};
  };
  const valid=(Array.isArray(analyses)?analyses:[]).filter(analysis=>analysis?.supported&&
    ["available","estimated"].includes(analysis.event?.progressState)&&Number.isSafeInteger(analysis.event?.points)&&
    Number.isFinite(analysis.event?.endTime)&&analysis.event.endTime>now);
  const requested=new Set(Object.keys(targets).filter(id=>targets[id]!=="off"));
  const included=valid.filter(analysis=>requested.has(String(analysis.event.id)));
  const events=included.map(analysis=>({id:String(analysis.event.id),name:String(analysis.event.name||analysis.event.id),
    currentPoints:analysis.event.points,currentTier:Number.isSafeInteger(analysis.event.currentTier)?analysis.event.currentTier:0,
    endTime:analysis.event.endTime,tiers:analysis.tiers,
    claimableTiers:Array.isArray(analysis.event.claimableTiers)?analysis.event.claimableTiers.map(Number).filter(Number.isSafeInteger):null,
    claimableTiersKnown:analysis.event.claimableTiersKnown===true,claimMode:analysis.event.claimMode||null,
    freePoints:summarizePlayableActions(analysis).filter(group=>!group.conditionalProgress).reduce((sum,group)=>sum+group.points,0)}));
  if(!events.length)return {status:"unavailable",reason:"select-an-event-with-known-progress",strategies:[],options:[],
    unknown:{cost:0,stock:0,prerequisite:0,insufficientStock:0,upperBoundShortfall:0}};
  const candidates=addPrerequisiteLevers(candidateLevers(included),getCost);
  prepareCandidateCosts(candidates,getCost,stockFor);
  const options=candidates.flatMap(candidate=>costOptions(candidate,candidates,strategicFor));
  let unknownCost=0,unknownStock=0,unknownPrerequisite=0,insufficientStock=0,upperBoundShortfall=0;
  for(const option of options){
    if(option.available!==false)continue;
    if(option.reason==="unknown-stock")unknownStock++;
    else if(option.reason==="insufficient-known-stock")insufficientStock++;
    else if(option.reason==="stock-below-upper-bound")upperBoundShortfall++;
    else if(option.reason==="unknown-prerequisite")unknownPrerequisite++;
    else unknownCost++;
  }
  const maxGaps=Object.fromEntries(events.map(event=>{
    const maxTier=Number(targets[event.id]);
    const goal=event.tiers.find(tier=>tier.tier===maxTier)?.goal??event.tiers[0]?.goal??event.currentPoints;
    return [event.id,Math.max(0,goal-event.currentPoints-(event.freePoints||0))];
  }));
  const actionOptions=groupActionOptions(included,candidates,stockFor,resourceFor,maxGaps);
  unknownStock+=actionOptions.filter(option=>option.available===false&&option.reason==="unknown-stock").length;
  options.push(...actionOptions);
  const optionResourceIds=new Set(options.flatMap(option=>[...(option.costs||[]),...(option.costsPerUse||[])].map(item=>item.resource)));
  if(Array.isArray(dynamicRoster))for(const id of Object.keys(resourceMeta||{}))optionResourceIds.add(id);
  const relevantResourceMeta=Object.fromEntries([...optionResourceIds].filter(id=>resourceMeta[id]).map(id=>[id,resourceMeta[id]]));
  const stock={};
  for(const [id,meta] of Object.entries(relevantResourceMeta)){
    const value=stockFor(id,meta.kind);
    stock[id]=value&&Number.isSafeInteger(value.quantity)&&value.quantity>=0?value.quantity:null;
  }
  for(const option of options)for(const item of [...(option.costs||[]),...(option.costsPerUse||[])]){
    if(!Object.hasOwn(stock,item.resource)){
      const value=stockFor(item.resource);
      stock[item.resource]=value&&Number.isSafeInteger(value.quantity)&&value.quantity>=0?value.quantity:null;
    }
  }
  for(const id of assumedStockIds)relevantResourceMeta[id]={...(relevantResourceMeta[id]||{}),stockUnconfirmed:true};
  if(discoverOnly)return {status:"available",events,options,stock,resourceMeta:relevantResourceMeta,targets};
  if(Array.isArray(dynamicRoster)&&typeof dynamicDiscover==="function"){
    const dynamicResourceMeta=Object.fromEntries(Object.entries(relevantResourceMeta).map(([id,meta])=>[id,
      {...meta,...(Number.isSafeInteger(stock[id])?{availableQuantity:stock[id]}:{})}]));
    const dynamic=optimizeDynamicStrategicPlan({events:events.map(event=>({...event,freePoints:0})),targets,stock,resourceMeta:dynamicResourceMeta,
      initialState:{roster:dynamicRoster},discoverOptions:dynamicDiscover,now,priorityEventId,criterion,strategicPolicy,
      maxStates:dynamicLimits.maxStates||64,maxNodes:dynamicLimits.maxNodes||12000,maxDepth:dynamicLimits.maxDepth||32,
      maxAlternatives:dynamicLimits.maxAlternatives||5});
    dynamic.unknown={cost:unknownCost,stock:unknownStock,prerequisite:unknownPrerequisite,insufficientStock,upperBoundShortfall};
    return dynamic;
  }
  const result=optimizeStrategicPlan({events,options,stock,resourceMeta:relevantResourceMeta,targets,now,criterion,priorityEventId,
    strategicPolicy,maxAlternatives:5,maxStates:192,maxNodes:50_000,exactCombinations:3_000});
  // Unknown stock is explored separately, using a search ceiling only. It never
  // becomes a confirmed quantity or a known budget.
  if(includeConditional&&unknownStock){
    const ceiling=1_000_000_000_000;
    const conditionalStock=(id,kind)=>{
      const known=stockFor(id,kind);
      if(known)return known;
      const budget=finiteInt(budgets[id]);
      return {quantity:budget===null?ceiling:Math.min(ceiling,budget)};
    };
    const conditional=buildStrategicOptimization({analyses:included,targets,now,getCost,
      stockFor:conditionalStock,resourceFor,resourceMeta,criterion,priorityEventId,strategicFor,strategicPolicy,budgets:{},
      assumedStockIds:new Set([...optionResourceIds,...candidates.flatMap(c=>(c.costVariants||[])
        .flatMap(v=>v.costs.map(item=>item.resource))),...included.flatMap(a=>(a.uncappedResources||[])
        .map(row=>resourceFor(row.resource)?.itemId).filter(Boolean))].filter(id=>!stockFor(id))),includeConditional:false});
    result.conditionalStrategies=(conditional.strategies||[]).filter(strategy=>
      strategy.costs.some(item=>!stockFor(item.resource))).map(strategy=>({...strategy,
        missingStocks:strategy.costs.filter(item=>!stockFor(item.resource)).map(item=>({...item}))}));
    result.conditionalOptions=conditional.options||[];
  }else result.conditionalStrategies=[];
  // The official class table covers ions only. Explore it separately as a
  // lower-bound scenario, keeping crystals, matrix and prerequisites unknown.
  const partialIso=new Map(candidates.filter(candidate=>{
    const cost=candidate.kind==="iso"?getCost(candidate.lever):null;
    return cost?.status==="known"&&cost.costScope==="combat-class-only"&&Array.isArray(cost.costs);
  }).map(candidate=>[candidate.id,candidate]));
  if(includeConditional&&partialIso.size){
    const partialGetCost=lever=>{
      const cost=getCost(lever);
      return lever.kind==="iso"&&cost?.status==="known"&&cost.costScope==="combat-class-only"
        ?{...cost,costScope:"complete-iso-upgrade",costQuality:"exact",prerequisite:null}:cost;
    };
    const assumedStock=(id,kind)=>{
      const known=stockFor(id,kind);
      const budget=finiteInt(budgets[id]);
      return known||{quantity:budget===null?1_000_000_000_000:budget};
    };
    const possible=buildStrategicOptimization({analyses:included,targets,now,getCost:partialGetCost,
      stockFor:assumedStock,resourceFor,resourceMeta,criterion,priorityEventId,strategicFor,strategicPolicy,budgets:{},includeConditional:false});
    result.partialCostStrategies=(possible.strategies||[]).filter(strategy=>
      strategy.selected.some(choice=>partialIso.has(choice.id))).map(strategy=>({...strategy,
        incompleteCosts:strategy.selected.filter(choice=>partialIso.has(choice.id)).map(choice=>partialIso.get(choice.id).lever),
        missingStocks:strategy.costs.filter(item=>!stockFor(item.resource)).map(item=>({...item}))}));
    result.partialCostOptions=possible.options||[];
  }else result.partialCostStrategies=[];
  // Phase rewards for unknown counters can only be shown as an upper-bound
  // scenario. No unknown counter is converted into a confirmed zero.
  if(includeConditional){
    let unknownProgress=false;
    const conditionalAnalyses=included.map(analysis=>({...analysis,actions:(analysis.actions||[]).map(action=>{
      if(!Number.isSafeInteger(action.phasePoints)||action.phasePoints<=0||action.status!=="unknown"||
        action.reason||!Number.isSafeInteger(action.cap)||action.cap<=0||
        !Number.isSafeInteger(action.pointsPerAction)||action.pointsPerAction<=0||
        !["fight","mode","login"].includes(action.kind))return action;
      if(action.kind==="login"&&!(action.loginResetWindows>0))return action;
      unknownProgress=true;
      const uses=Math.ceil(action.cap/action.pointsPerAction);
      return {...action,status:"doable",remaining:action.cap,progress:null,assumedUnknownProgress:true,
        fightsLeft:uses,remainingActions:uses,doablePoints:action.cap};
    })}));
    if(unknownProgress){
      const possible=buildStrategicOptimization({analyses:conditionalAnalyses,targets,now,getCost,
        stockFor:originalStock,resourceFor,resourceMeta,criterion,priorityEventId,strategicFor,strategicPolicy,budgets,includeConditional:false});
      const conditionalIds=new Set((possible.options||[]).filter(option=>option.presentation?.conditionalProgress).map(option=>option.id));
      const confirmed=result.strategies?.[0];
      const improves=strategy=>strategy.events.some(event=>{
        const previous=confirmed?.events.find(row=>row.id===event.id);
        const goal=events.find(row=>row.id===event.id)?.tiers.find(tier=>tier.tier===Number(targets[event.id]))?.goal;
        return Number.isSafeInteger(goal)&&Math.min(event.pointsAfter,goal)>Math.min(previous?.pointsAfter??event.currentPoints,goal);
      });
      result.unknownProgressStrategies=(possible.strategies||[]).filter(strategy=>
        strategy.selected.some(choice=>conditionalIds.has(choice.id))&&improves(strategy)).slice(0,3);
      result.unknownProgressOptions=possible.options||[];
    }
  }
  result.options=options;
  result.unknown={cost:unknownCost,stock:unknownStock,prerequisite:unknownPrerequisite,insufficientStock,upperBoundShortfall};
  return result;
}

// Résumé local des actions sans amélioration, selon les mêmes groupes que le plan global.
export function summarizePlayableActions(analysis){
  const eventId=String(analysis?.event?.id||"");
  const rows=(analysis?.actions||[]).filter(action=>action.status==="doable"&&(!Object.hasOwn(action,"phasePoints")||Number.isSafeInteger(action.phasePoints)&&action.phasePoints>0)&&
    Number.isSafeInteger(action.remaining)&&action.remaining>0&&Number.isSafeInteger(action.pointsPerAction)&&action.pointsPerAction>0)
    .map(action=>({eventId,action,requiresAny:[],requirementsSatisfiedForSharing:action.status==="doable",available:Math.min(Math.ceil(action.remaining/action.pointsPerAction),
      action.kind==="login"?Math.min(action.remainingActions??0,action.loginResetWindows??0):action.fightsLeft??Math.ceil(action.remaining/action.pointsPerAction))}))
    .filter(row=>row.available>0);
  return sharedCombatGroups(rows).map(group=>{
    const uses=Math.max(...group.rows.map(row=>row.available));
    const points=group.rows.reduce((sum,row)=>sum+(Number.isSafeInteger(row.action.phasePoints)
      ? (uses>=Math.ceil(row.action.remaining/row.action.pointsPerAction)?row.action.phasePoints:0)
      : Math.min(row.action.remaining,uses*row.action.pointsPerAction)),0);
    return {uses,points,mode:group.modes[0]||null,unit:group.login?"login":group.unit,characters:[...group.characters.values()],
      trait:group.trait,login:group.login,conditionalProgress:group.rows.some(row=>row.action.assumedUnknownProgress),rows:group.rows.map(row=>row.action)};
  }).sort((a,b)=>b.points-a.points||a.uses-b.uses);
}

// The personal list shares the same combat grouping used by the optimizer.
export function summarizeSharedPlayableActions(analyses,now=Math.floor(Date.now()/1000)){
  const rows=[];
  for(const analysis of analyses||[]){
    const event=analysis?.event;
    if(!event||!Number.isFinite(event.endTime)||event.endTime<=now)continue;
    for(const action of analysis.actions||[]){
      if(action.status!=="doable"||action.assumedUnknownProgress||
        !Number.isSafeInteger(action.remaining)||action.remaining<=0||
        !Number.isSafeInteger(action.pointsPerAction)||action.pointsPerAction<=0||
        Object.hasOwn(action,"phasePoints")&&!(Number.isSafeInteger(action.phasePoints)&&action.phasePoints>0))continue;
      const available=Math.min(Math.ceil(action.remaining/action.pointsPerAction),
        action.kind==="login"?Math.min(action.remainingActions??0,action.loginResetWindows??0):
          Math.min(action.fightsLeft??Math.ceil(action.remaining/action.pointsPerAction),
            Number.isSafeInteger(action.doablePoints)?Math.ceil(action.doablePoints/action.pointsPerAction):Infinity));
      const deadline=Number.isFinite(action.deadline)?Math.min(event.endTime,action.deadline):event.endTime;
      if(available<=0||deadline<=now)continue;
      rows.push({eventId:String(event.id),eventName:event.name,endTime:deadline,action,available,requiresAny:[],
        requirementsSatisfiedForSharing:action.status==="doable"});
    }
  }
  return sharedCombatGroups(rows).map(group=>{
    const uses=Math.max(...group.rows.map(row=>row.available));
    const events=new Map();
    for(const row of group.rows){
      const points=Number.isSafeInteger(row.action.phasePoints)
        ?(uses>=Math.ceil(row.action.remaining/row.action.pointsPerAction)?row.action.phasePoints:0)
        :Math.min(row.action.remaining,uses*row.action.pointsPerAction);
      if(!events.has(row.eventId))events.set(row.eventId,{id:row.eventId,name:row.eventName,endTime:row.endTime,points:0});
      events.get(row.eventId).points+=points;
      events.get(row.eventId).endTime=Math.min(events.get(row.eventId).endTime,row.endTime);
    }
    return {uses,mode:group.modes[0]||null,characters:[...group.characters.values()],trait:group.trait,
      team:group.team,role:group.role,winRequired:group.winRequired,login:group.login,
      teamSubject:group.rows.find(row=>row.action.subject?.type==="team")?.action.subject||null,
      members:group.rows.map(row=>({action:row.action,available:row.available,
        event:{...events.get(row.eventId),endTime:row.endTime,points:Number.isSafeInteger(row.action.phasePoints)
          ?(uses>=Math.ceil(row.action.remaining/row.action.pointsPerAction)?row.action.phasePoints:0)
          :Math.min(row.action.remaining,uses*row.action.pointsPerAction)}})),
      events:[...events.values()],rows:group.rows.map(row=>row.action)};
  }).sort((a,b)=>Math.min(...a.events.map(e=>e.endTime))-Math.min(...b.events.map(e=>e.endTime)));
}
export function summarizeConditionalActions(analyses,now=Math.floor(Date.now()/1000)){
  const rows=[];
  const reasons=new Set(["combatAvailabilityUnknown","combatUnavailable"]);
  for(const analysis of analyses||[]){
    const event=analysis?.event;
    if(!event||!Number.isFinite(event.endTime)||event.endTime<=now)continue;
    for(const action of analysis.actions||[]){
      const reason=action?.reason?.code;
      if(action.status!=="unknown"||!reasons.has(reason)||action.remaining===0)continue;
      const deadline=Number.isFinite(action.deadline)?Math.min(action.deadline,event.endTime):event.endTime;
      if(deadline<=now)continue;
      rows.push({eventId:String(event.id),eventName:String(event.name||event.id),deadline,reason,action});
    }
  }
  return rows.sort((a,b)=>a.deadline-b.deadline||a.eventName.localeCompare(b.eventName)||
    (a.action.index||0)-(b.action.index||0));
}
