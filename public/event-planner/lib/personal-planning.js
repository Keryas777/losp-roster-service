// Account-local choices. Game progress always comes from the current roster.
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const kinds=new Set(["level","gearTier","yellowStars","ability","iso"]);
const safeId=value=>typeof value==="string"&&!["__proto__","constructor","prototype"].includes(value)&&/^[A-Za-z0-9_.:|-]{1,400}$/.test(value);
export function upgradeIdentity(p){
  if(!p||!kinds.has(p.kind)||!safeId(p.character?.id)||!integer(p.from)||!integer(p.to)||p.to<=p.from)return null;
  const ability=p.ability||"",isoClass=p.isoClass||"";
  if(!/^[A-Za-z0-9_-]*$/.test(ability)||!/^[A-Za-z0-9_-]*$/.test(isoClass))return null;
  return {characterId:p.character.id,kind:p.kind,from:p.from,to:p.to,ability,isoClass,
    key:[p.character.id,p.kind,ability,isoClass,p.from,p.to].join("|")};
}
export function normalizePersonalChoices(raw){
  const targets={},upgrades={};
  if(raw?.targets&&typeof raw.targets==="object")for(const [id,tier] of Object.entries(raw.targets))
    if(safeId(id)&&integer(tier)&&tier>0)targets[id]=tier;
  if(raw?.upgrades&&typeof raw.upgrades==="object")for(const row of Object.values(raw.upgrades)){
    const identity=upgradeIdentity({...row,character:{id:row?.characterId}});
    if(!identity)continue;
    const costs=Array.isArray(row.costs)&&row.costs.every(c=>safeId(c?.resource)&&integer(c.quantity))
      ?row.costs.map(c=>({resource:c.resource,quantity:c.quantity})):null;
    upgrades[identity.key]={...identity,costs,costQuality:row.costQuality==="exact"?"exact":"unknown"};
  }
  return {targets,upgrades};
}
export function selectPersonalUpgrade(choices,option){
  const identity=upgradeIdentity(option?.presentation);
  if(!identity||option.kind!=="upgrade"||!Array.isArray(option.costs)||
    !option.costs.every(c=>safeId(c.resource)&&integer(c.quantity)))return false;
  if(Object.values(choices.upgrades).some(row=>row.characterId===identity.characterId&&row.kind===identity.kind&&
    row.ability===identity.ability&&row.isoClass===identity.isoClass&&row.key!==identity.key))return false;
  choices.upgrades[identity.key]={...identity,costs:option.costs.map(c=>({...c})),costQuality:option.costQuality||"exact"};
  return true;
}
export function confirmedUpgrade(row,roster){
  if(!Array.isArray(roster))return false;
  const character=roster.find(c=>c.id===row.characterId);
  if(!character)return false;
  const fields={level:"level",gearTier:"gearTier",yellowStars:"activeYellow"};
  let value=fields[row.kind]?character[fields[row.kind]]:null;
  if(row.kind==="ability"&&["basic","special","ultimate","passive"].includes(row.ability))value=character[row.ability];
  // ISO rank semantics differ from crystal and matrix tiers. Only explicit
  // class rank values can confirm a selected combat-class upgrade.
  if(row.kind==="iso"&&["raider","striker","fortifier","healer","skirmisher"].includes(row.isoClass))
    value=character.iso8?.[row.isoClass];
  return integer(value)&&value>=row.to;
}
export function reconcilePersonalChoices(choices,roster){
  let changed=false;
  for(const [key,row] of Object.entries(choices.upgrades))if(confirmedUpgrade(row,roster)){
    delete choices.upgrades[key];changed=true;
  }
  return changed;
}
// Sum each selected upgrade once. Unknown balances never become zero or infinity.
export function personalCostSummary(upgrades,stockFor){
  const totals=new Map();let incomplete=false;
  for(const row of Object.values(upgrades)){
    if(!Array.isArray(row.costs)){incomplete=true;continue;}
    if(row.costQuality!=="exact")incomplete=true;
    for(const cost of row.costs)totals.set(cost.resource,(totals.get(cost.resource)||0)+cost.quantity);
  }
  return {incomplete,resources:[...totals].map(([resource,quantity])=>{
    const stock=stockFor(resource),held=integer(stock?.quantity)?stock.quantity:null;
    return {resource,quantity,held,missing:held===null?null:Math.max(0,quantity-held)};
  })};
}
export function rewardSearchRows(analyses,{query="",now=Math.floor(Date.now()/1000),projected={}}={}){
  const needle=String(query).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
  const normalize=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const rows=[];
  for(const analysis of analyses){
    const event=analysis?.event;
    if(!event||!Number.isFinite(event.endTime)||event.endTime<=now||
      Number.isFinite(event.startTime)&&event.startTime>now)continue;
    for(const objective of analysis.objectiveRewards||[]){
    if(!Number.isFinite(objective.deadline)||objective.deadline<=now)continue;
    for(const reward of objective.rewards||[]){
      if(!reward||!integer(reward.quantity)||!reward.id)continue;
      if(needle&&![reward.id,reward.name,reward.nameFr,objective.label,event.name,
        ...(Array.isArray(reward.aliases)?reward.aliases:[]),reward.names?.fr,reward.names?.en]
        .some(v=>normalize(v).includes(needle)))continue;
      const status=objective.claimed===true?"earned":objective.claimable===true?"claimable":
        objective.completed===true?"completed":objective.completed===false?"conditional":"unknown";
      rows.push({eventId:String(event.id),eventName:event.name,endTime:objective.deadline,startTime:event.startTime,
        source:"objective",objectiveId:objective.id,objectiveLabel:objective.label,progress:objective.progress,
        cap:objective.cap,tier:null,goal:null,score:null,status,reward});
    }
  }
  for(const tier of analysis.tiers||[])for(const reward of tier.rewards||[]){
      if(!reward||!integer(reward.quantity)||!reward.id&&!reward.name&&!reward.characterId)continue;
      if(needle&&![reward.id,reward.name,reward.nameFr,reward.characterId,event.name,
        ...(Array.isArray(reward.aliases)?reward.aliases:[]),reward.names?.fr,reward.names?.en]
        .some(v=>normalize(v).includes(needle)))continue;
      const score=event.points,goal=tier.goal,claims=event.claimableTiers;
      let status="unknown";
      if(Array.isArray(event.claimedTiers)&&event.claimedTiers.includes(tier.tier))status="earned";
      else if((Array.isArray(claims)&&claims.includes(tier.tier))||
        (Array.isArray(event.claimableTiersPremium)&&event.claimableTiersPremium.includes(tier.tier)&&reward.premium))status="claimable";
      else if(integer(score)&&integer(goal)){
        if(score>=goal)status="reached";
        else if(integer(projected[event.id])&&projected[event.id]>=goal)status="projected";
        else status="available";
      }
      rows.push({eventId:String(event.id),eventName:event.name,endTime:event.endTime,startTime:event.startTime,
        source:"tier",tier:tier.tier,goal,score:integer(score)?score:null,status,reward});
    }
  }
  return rows.sort((a,b)=>a.endTime-b.endTime||a.eventName.localeCompare(b.eventName)||(a.tier??0)-(b.tier??0));
}

const rewardIdentityFields=["id","characterId","kind","type","stars","yellowStars","redStars",
  "diamonds","diamondLevel","isoTier","isoLevel","classId","rarity","tier","level","fragmentType","variant"];
export function rewardSearchIdentity(reward){
  return JSON.stringify(rewardIdentityFields.map(key=>[key,reward?.[key]??null]));
}
export function groupRewardSearchRows(rows,{filter="remaining"}={}){
  const groups=new Map();
  for(const row of Array.isArray(rows)?rows:[]){
    if(filter!=="all"&&row?.status==="earned")continue;
    const key=rewardSearchIdentity(row?.reward);
    if(!groups.has(key))groups.set(key,{key,reward:row.reward,sources:[],claimableQuantity:0,claimableChoiceSources:0});
    const group=groups.get(key);
    const sourceKey=JSON.stringify([row.eventId,row.source,row.objectiveId??null,row.tier??null,key,row.reward?.choice===true]);
    if(group.sources.some(source=>source.sourceKey===sourceKey))continue;
    group.sources.push({...row,sourceKey});
    if(row.status==="claimable"&&integer(row.reward?.quantity)){
      if(row.reward.choice===true)group.claimableChoiceSources++;
      else group.claimableQuantity+=row.reward.quantity;
    }
  }
  return [...groups.values()].sort((a,b)=>
    String(a.reward?.nameFr||a.reward?.name||a.reward?.id||"").localeCompare(
      String(b.reward?.nameFr||b.reward?.name||b.reward?.id||"")));
}
export function possibleUpgradeOption(lever,{target,cost,stockFor=()=>null}={}){
  if(!target||cost?.status!=="known"||!Array.isArray(cost.costs)||
    cost.prerequisite&&cost.prerequisite.status!=="met"||
    !["exact","verified-upper-bound"].includes(cost.costQuality||"exact")||
    lever.kind==="iso"&&cost.costScope!=="complete-iso-upgrade")return null;
  const costs=cost.costs.map(c=>({resource:c.itemId,quantity:c.quantity}));
  if(costs.some(c=>!safeId(c.resource)||!integer(c.quantity)||
    !["SC","HC"].includes(c.resource)&&(!integer(stockFor(c.resource)?.quantity)||stockFor(c.resource).quantity<c.quantity)))return null;
  const presentation={character:lever.character,kind:lever.kind,from:lever.from,to:lever.to,
    ability:lever.ability,isoClass:target.classId};
  const identity=upgradeIdentity(presentation);if(!identity)return null;
  return {id:"possible:"+identity.key,kind:"upgrade",presentation,costs,costQuality:cost.costQuality||"exact"};
}
// Projection only. Unlocks are counted once per event and never added to game progress.
export function personalProjectedScores(rows,freeGroups,choices,identityFor){
  const gains=new Map();
  const add=(id,n)=>{if(integer(n)&&n>0)gains.set(id,(gains.get(id)||0)+n);};
  for(const group of freeGroups)for(const event of group.events)add(event.id,event.points);
  if(Object.keys(choices||{}).length)for(const row of rows){
    const id=String(row.analysis.event.id),seen=new Set(),unlocked=new Set();
    for(const lever of row.analysis.strategyLevers||row.analysis.levers||[]){
      const identity=identityFor(lever);
      if(!identity||!choices[identity.key]||seen.has(identity.key))continue;
      seen.add(identity.key);add(id,lever.uncappedPoints);
      for(const action of lever.unlockedActions||[]){
        if(unlocked.has(action.index))continue;
        unlocked.add(action.index);
        const source=(row.analysis.actions||[]).find(a=>a.index===action.index);
        const limit=Number.isSafeInteger(source?.fightsLeft)&&Number.isSafeInteger(source?.pointsPerAction)
          ?source.fightsLeft*source.pointsPerAction:action.points;
        if(Number.isSafeInteger(source?.phasePoints))add(id,source.phasePoints);
        else if(!Object.hasOwn(source||{},"phasePoints"))add(id,Math.min(action.points,limit));
      }
    }
  }
  return Object.fromEntries(rows.filter(r=>integer(r.analysis.event.points))
    .map(r=>[String(r.analysis.event.id),r.analysis.event.points+(gains.get(String(r.analysis.event.id))||0)]));
}
