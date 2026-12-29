// Official objective rewards, occurrence deadlines and resource accounting.
// A missing field stays unknown. No calendar schedule is inferred from a title.
const integer = n => Number.isSafeInteger(n) && n >= 0;
const timestamp = value => {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT/.test(value)) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms / 1000 : null;
};
export function objectiveDeadline(event, row = {}) {
  const values = [event?.endTime, row?.endTime, row?.endAt, row?.resetAt,
    row?.period?.endTime, row?.period?.endAt, row?.period?.resetAt,
    row?.conditionEndTime, row?.condition?.endAt].map(timestamp).filter(n => n !== null);
  return values.length ? Math.min(...values) : null;
}
export function objectivePeriod(event, row = {}) {
  const explicit = row?.period?.type || row?.periodType || event?.periodType;
  const known = {daily:"day",weekly:"week",monthly:"month",event:"event",custom:"custom",once:"once"};
  const kind = known[String(explicit).toLowerCase()] || "unknown";
  const recurrence = row?.recurrence || row?.period?.recurrence;
  const interval = recurrence?.intervalSeconds;
  const next = timestamp(recurrence?.nextResetAt);
  return {kind, deadline:objectiveDeadline(event,row), recurrence:integer(interval)&&interval>0&&next!==null
    ? {intervalSeconds:interval,nextResetAt:next,stable:recurrence.stable===true} : null};
}
// A schedule is only certain when the provider explicitly supplies both a
// stable recurring schedule and the next reset. Other schedules stay conditional.
export function futureOccurrences(period, now, end) {
  const r=period?.recurrence;
  if (!r || !integer(r.intervalSeconds) || !r.intervalSeconds || !Number.isFinite(r.nextResetAt) ||
      !Number.isFinite(now) || !Number.isFinite(end) || r.nextResetAt <= now || r.nextResetAt >= end)
    return {count:null,certainty:"unknown"};
  const count=Math.ceil((end-r.nextResetAt)/r.intervalSeconds);
  return {count,certainty:r.stable?"certain":"conditional"};
}
export function objectiveReward(tiers, row) {
  const tier = integer(row?.rewardTier) && row.rewardTier > 0 ? tiers?.[String(row.rewardTier-1)] : null;
  if (!Array.isArray(tier?.rewards)) return {points:null,items:null};
  const meta=tier.rewards.filter(item=>item?.id?.startsWith("EVTA_META_")&&item.choice!==true);
  const items=tier.rewards.filter(item=>item?.id&&!item.id.startsWith("EVTA_META_"));
  return {points:meta.length&&meta.every(item=>integer(item.quantity))
    ?meta.reduce((sum,item)=>sum+item.quantity,0):null,items};
}
export function objectiveRewardRows(feeder, tiers, parent) {
  const claims=feeder?.milestone?.brackets?.find(b=>b?.objective)?.objective?.progress;
  const claimable=Array.isArray(claims?.claimableTiers)?new Set(claims.claimableTiers):null;
  const claimed=Array.isArray(claims?.claimedTiers)?new Set(claims.claimedTiers):null;
  const lines=feeder?.milestone?.scoring?.cappedScorings||[];
  const counts=new Map();
  for(const row of lines)if(integer(row?.rewardTier))counts.set(row.rewardTier,(counts.get(row.rewardTier)||0)+1);
  return lines.map((row,index)=>{
    const reward=counts.get(row.rewardTier)===1?objectiveReward(tiers,row):{points:null,items:null};
    const cap=integer(row.cap)&&row.cap>0?row.cap:null,progress=integer(row.soFar)?row.soFar:null;
    const tier=integer(row.rewardTier)&&row.rewardTier>0?row.rewardTier-1:null;
    return {id:String(feeder.id)+":"+index,eventId:String(parent?.id||feeder.id),index,
      sharedTier:counts.get(row.rewardTier)>1,
      unknownRewardCount:counts.get(row.rewardTier)===1
        ?tiers?.[String(row.rewardTier-1)]?.unknownRewardCount??null:null,
      label:(row.methods||[]).map(m=>m.description||"").filter(Boolean).join(" / "),
      cap,progress,tier,points:reward.points,rewards:reward.items,
      completed:cap===null||progress===null?null:progress>=cap,
      claimable:tier===null||!claimable?null:claimable.has(tier),
      claimed:tier===null||!claimed?null:claimed.has(tier),
      period:objectivePeriod(feeder,row),deadline:objectiveDeadline(feeder,row)};
  });
}
const REWARD_IDENTITY_FIELDS=["characterId","type","starLevel","yellowStars","redStars","diamondLevel","diamonds",
  "promotion","rank","isoTier","isoLevel","phase","tier","rarity","classId"];
function rewardIdentityKey(item){
  return JSON.stringify([item.id,...REWARD_IDENTITY_FIELDS.map(field=>item[field]??null),
    Boolean(item.premium),Boolean(item.choice)]);
}
// Preserve guaranteed rewards and selectable alternatives as distinct sources.
export function tierRewardEntries(rewards) {
  const allOf=Array.isArray(rewards?.allOf)?rewards.allOf:[];
  const anyOf=Array.isArray(rewards?.anyOf)?rewards.anyOf:[];
  return [
    ...allOf.map(entry=>({...entry,choice:false})),
    ...anyOf.map(entry=>({...entry,choice:true}))
  ];
}

// Keep selectable alternatives visible without counting them as guaranteed stock.
export function rewardChoiceLabel(reward) {
  return reward?.choice===true?"Au choix":"";
}

export function mergeRewardItems(items) {
  const totals=new Map();
  for(const item of items||[]){
    if(!item?.id||!integer(item.quantity))continue;
    const key=rewardIdentityKey(item),old=totals.get(key);
    if(old)old.quantity+=item.quantity;
    else totals.set(key,{...item});
  }
  return [...totals.values()];
}

// Keep action rewards scoped to the objective members shown on one personal card.
export function actionMembersForCharacter(members, characterId, includeGeneric = false) {
  return (members || []).filter(member => {
    const action = member?.action || {};
    if (action.character?.id) return action.character.id === characterId;
    if (action.subject?.type === "characters")
      return (action.subject.characters || []).some(person => person?.id === characterId);
    return includeGeneric && (action.kind === "mode" || action.subject?.type === "any");
  });
}

export function directRewardsForActionMembers(members, uses) {
  if (!integer(uses) || uses <= 0) return [];
  const seen = new Set(), rewards = [];
  for (const member of members || []) {
    const action = member?.action || {};
    const key = action.objectiveRewardId;
    if (!key || seen.has(key) || !integer(action.remaining) || action.remaining <= 0 ||
        !integer(action.pointsPerAction) || action.pointsPerAction <= 0) continue;
    const memberUses = integer(member?.available) ? Math.min(uses, member.available) : uses;
    if (memberUses < Math.ceil(action.remaining / action.pointsPerAction)) continue;
    seen.add(key);
    if (Array.isArray(action.directRewards)) rewards.push(...action.directRewards);
  }
  return mergeRewardItems(rewards);
}

export function directRewardGroupsForActionMembers(members, uses) {
  if (!integer(uses) || uses <= 0) return [];
  const events = new Map();
  for (const member of members || []) {
    const event = member?.event;
    const id = event?.id == null ? null : String(event.id);
    if (!id) continue;
    if (!events.has(id)) events.set(id,{eventName:event.name||`Événement ${id}`,members:[]});
    events.get(id).members.push(member);
  }
  return [...events.entries()].flatMap(([eventId,group])=>{
    const items=directRewardsForActionMembers(group.members,uses);
    return items.length?[{eventId,eventName:group.eventName,items}]:[];
  });
}
// Each objective reward is credited once. A shared physical action can
// satisfy several objectives, but the same objective cannot be credited twice.
export function rewardsForCompletedObjectives(rows, completedIds) {
  const seen=new Set(),items=[];
  let points=0,known=true;
  for(const row of rows||[]){
    if(!row||seen.has(row.id)||!completedIds.has(row.id)||row.completed===true)continue;
    seen.add(row.id);
    if(!integer(row.points))known=false;else points+=row.points;
    if(Array.isArray(row.rewards))items.push(...row.rewards.filter(item=>item?.choice!==true));
  }
  return {points:known?points:null,items:mergeRewardItems(items)};
}
// Receipts are credited only after their step is confirmed reachable.
// Unknown balances and conditions remain unknown, and input balances are immutable.
export function investmentSequence(steps, balances={}) {
  const available={...balances},gross={},receipts={},results=[],seen=new Set(),rewardIds=new Set();
  for(const step of steps||[]){
    if(!step?.id||seen.has(step.id))continue;
    seen.add(step.id);
    const costs=mergeRewardItems((step.costs||[]).map(c=>({...c,id:c.resource||c.id})));
    const unknownCost=step.costQuality!=null&&!["exact","verified-upper-bound"].includes(step.costQuality)||
      !Array.isArray(step.costs)||step.costs.some(c=>!c||!(c.resource||c.id)||!integer(c.quantity));
    const missing=costs.filter(c=>integer(available[c.id])&&available[c.id]<c.quantity);
    const unknown=unknownCost||costs.some(c=>!integer(available[c.id]));
    const status=results.some(r=>r.status!=="funded")?"blocked-by-previous":missing.length?"insufficient":unknown?"unknown":"funded";
    results.push({id:step.id,status,missing:missing.map(c=>({id:c.id,quantity:c.quantity-available[c.id]}))});
    for(const c of costs){gross[c.id]=(gross[c.id]||0)+c.quantity;
      if(status==="funded")available[c.id]-=c.quantity;}
    // A conditional or unfunded step cannot finance later steps.
    if(status!=="funded"||step.rewardsConfirmed!==true)continue;
    for(const reward of step.rewards||[]){
      if(reward?.choice===true||!reward?.id||!integer(reward.quantity)||!reward.key||rewardIds.has(reward.key))continue;
      rewardIds.add(reward.key);receipts[reward.id]=(receipts[reward.id]||0)+reward.quantity;
      if(integer(available[reward.id]))available[reward.id]+=reward.quantity;
    }
  }
  const net=Object.fromEntries([...new Set([...Object.keys(gross),...Object.keys(receipts)])]
    .map(id=>[id,(gross[id]||0)-(receipts[id]||0)]));
  return {steps:results,gross,receipts,net,projectedBalances:available};
}
const ACTION_COUNT_UNITS = Object.freeze({
  combat:{noun:"combat",feminine:false},fight:{noun:"combat",feminine:false},
  wave:{noun:"vague",feminine:true},card:{noun:"carte",feminine:true},
  activity:{noun:"partie",feminine:true},login:{noun:"connexion",feminine:true},
  victory:{noun:"victoire",feminine:true},defense:{noun:"défense",feminine:true},
  pass:{noun:"passage",feminine:false}
});
export function actionCountLabel(count, unit) {
  const descriptor=ACTION_COUNT_UNITS[unit]||{noun:"action",feminine:true};
  return frenchCount(count,descriptor.noun,descriptor.feminine?"restante":"restant");
}
export function frenchCount(count, noun, adjective="") {
  const numeric=Number(count),plural=numeric!==1,suffix=plural?"s":"";
  const formatted=Number.isFinite(numeric)?numeric.toLocaleString("fr-FR"):String(count);
  return formatted+" "+noun+suffix+(adjective?" "+adjective+suffix:"");
}

// Adjacent matching occurrences are evidence of a past pattern. Future
// occurrences remain conditional because the game may rotate the objectives.
export function observedRecurrence(feeder, candidates, wrapper) {
  const signature=e=>JSON.stringify((e?.milestone?.scoring?.cappedScorings||[])
    .map(r=>[r.cap,(r.methods||[]).map(m=>[String(m.description||"").replace(/\s+/g," ").trim().toLowerCase(),m.points])]));
  const start=timestamp(feeder?.startTime),end=timestamp(feeder?.endTime),last=timestamp(wrapper?.endTime);
  if(!start||!end||!last||end<=start||!feeder?.milestone?.scoring?.cappedScorings?.length)return null;
  const duration=end-start,pattern=signature(feeder);
  const match=(candidates||[]).find(e=>String(e?.id)!==String(feeder.id)&&
    e?.locationHints?.includes("lohub_feeder")&&String(e.name).trim().toLowerCase()===String(feeder.name).trim().toLowerCase()&&
    signature(e)===pattern&&Number.isFinite(e.startTime)&&Number.isFinite(e.endTime)&&
    Math.abs((e.endTime-e.startTime)-duration)<=60&&
    (Math.abs(e.endTime-start)<=60||Math.abs(e.startTime-end)<=60));
  if(!match||end>=last)return null;
  return {intervalSeconds:duration,nextResetAt:end,stable:false};
}
// Upgrades that unlock a combat still require that combat before rewards
// can be claimed. These previews never change the player's actual balances.
export function upgradeRewardPreview(analysis, selected) {
  const choices=Object.values(selected||{}),seen=new Set(),rows=[];
  for(const action of analysis?.actions||[]){
    if(action.status!=="blocked"||!action.character?.id||!action.objectiveRewardId)continue;
    const upgrades=choices.filter(c=>c.characterId===action.character.id);
    if(!upgrades.length)continue;
    const fields={gearTier:"gearTier",level:"level",yellowStars:"yellowStars",redStars:"redStars"};
    const facts=action.requirementDetails||[];
    if(!facts.length||!facts.every(f=>f.status==="met"||f.status==="unmet"&&
      upgrades.some(u=>u.kind===fields[f.code]&&u.to>=f.need)))continue;
    if(seen.has(action.objectiveRewardId))continue;
    seen.add(action.objectiveRewardId);
    rows.push({id:action.objectiveRewardId,label:action.label,points:action.phasePoints??null,
      rewards:action.directRewards||[],requiresAction:true});
  }
  return rows;
}
// Only tiers crossed after the selected actions are added. A tier already
// reachable with free actions is excluded from the investment benefit.
export function projectedTierRows(rows, before, after) {
  const output=[];
  for(const row of rows||[]){
    const analysis=row?.analysis,event=analysis?.event,id=String(event?.id);
    if(!integer(before?.[id])||!integer(after?.[id])||after[id]<=before[id])continue;
    for(const tier of analysis.tiers||[]){
      if(!integer(tier.goal)||tier.goal<=before[id]||tier.goal>after[id])continue;
      output.push({eventId:id,eventName:String(event.name||row.name||id),tier:tier.tier,
        goal:tier.goal,score:after[id],rewards:Array.isArray(tier.rewards)?tier.rewards:[],
        rewardDataKnown:typeof tier.rewardDataKnown==='boolean'?tier.rewardDataKnown:Array.isArray(tier.rewards)});
    }
  }
  return output;
}
export function projectedTierRewardSources(rows, before, after) {
  const sources=[];
  for(const tier of projectedTierRows(rows,before,after))
    for(const [index,reward] of tier.rewards.entries())
      if(reward?.id&&integer(reward.quantity))sources.push({
        eventId:tier.eventId,eventName:tier.eventName,tier:tier.tier,goal:tier.goal,score:tier.score,
        reward:{...reward,key:tier.eventId+":"+tier.tier+":"+index}
      });
  return sources;
}
export function projectedTierRewards(rows, before, after) {
  return projectedTierRewardSources(rows,before,after).map(source=>source.reward);
}
