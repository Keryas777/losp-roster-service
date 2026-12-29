// Fonctions pures de regroupement des séries du poste de commandement.
// Les événements sont déjà chargés par le parcours Maddoxx existant; ce module ne déclenche aucun appel réseau.
import { buildCombatPlan } from "./combat-plan.js";
import {objectiveRewardRows,objectiveDeadline,objectivePeriod,observedRecurrence,futureOccurrences} from "./objective-ledger.js";
const WRAPPER_HINT = "lohub_wrapper";
const FEEDER_HINT = "lohub_feeder";
const DAY_SECONDS = 24 * 60 * 60;
const DATE_SLACK_SECONDS = 60 * 60;
const PERIOD_ORDER = { day: 0, week: 1, event: 2, unknown: 3 };
const cleanName = value => String(value ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().toLocaleLowerCase("en");
const hints = event => Array.isArray(event?.locationHints) ? event.locationHints : [];

export const isCommandCenterWrapper = event => hints(event).includes(WRAPPER_HINT);
export const isCommandCenterFeeder = event => hints(event).includes(FEEDER_HINT);

export function commandCenterPeriod(event) {
  const start = Number(event?.startTime), end = Number(event?.endTime);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return "unknown";
  const duration = end - start;
  if (duration <= 1.5 * DAY_SECONDS) return "day";
  if (duration <= 8 * DAY_SECONDS) return "week";
  return "event";
}

export function commandCenterPeriodLabel(event) {
  const explicit=String(event?.period?.type||event?.periodType||"").toLowerCase();
  const labels={daily:"Objectifs quotidiens",weekly:"Objectifs hebdomadaires",
    monthly:"Objectifs mensuels",event:"Objectifs de l’événement",once:"Objectifs non récurrents",
    custom:"Objectifs de la période"};
  if(labels[explicit])return labels[explicit];
  return commandCenterPeriod(event)==="unknown"?"Période inconnue":"Objectifs de la série";
}

// Sélection prudente des séries d’un wrapper : même nom nettoyé, période incluse avec 1 h de tolérance,
// marqueur officiel lohub_feeder et dates valides. Les séries doivent être en cours.
export function commandCenterFeeders(wrapper, events, nowSeconds = Date.now() / 1000) {
  if (!isCommandCenterWrapper(wrapper) || !Array.isArray(events)) return [];
  const wrapperName = cleanName(wrapper.name);
  const wrapperStart = Number(wrapper.startTime), wrapperEnd = Number(wrapper.endTime);
  if (!wrapperName || !Number.isFinite(wrapperStart) || !Number.isFinite(wrapperEnd) || wrapperEnd <= wrapperStart) return [];
  return events.filter(event => {
    if (!isCommandCenterFeeder(event) || String(event.id) === String(wrapper.id) || cleanName(event.name) !== wrapperName) return false;
    const start = Number(event.startTime), end = Number(event.endTime);
    return Number.isFinite(start) && Number.isFinite(end) && end > start &&
      start <= nowSeconds && end > nowSeconds && start >= wrapperStart - DATE_SLACK_SECONDS && end <= wrapperEnd + DATE_SLACK_SECONDS;
  }).sort((a, b) =>
    (PERIOD_ORDER[commandCenterPeriod(a)] - PERIOD_ORDER[commandCenterPeriod(b)]) ||
    (Number(a.endTime) - Number(b.endTime)) || String(a.id).localeCompare(String(b.id))
  );
}

// Missing/invalid counters stay unknown. A feeder is only described as having completed all capped lines
// when every positive cap and its soFar value are present as finite non-negative numbers.
export function summarizeFeederProgress(event) {
  const objective = (event?.milestone?.brackets || []).find(row => row?.objective && typeof row.objective === "object")?.objective;
  const progress = objective?.progress && typeof objective.progress === "object" ? objective.progress : null;
  const objectivePoints = typeof progress?.points === "number" && Number.isFinite(progress.points) && progress.points >= 0
    ? progress.points : null;
  const offset = typeof progress?.completionOffset === "number" && Number.isFinite(progress.completionOffset)
    ? progress.completionOffset : 0;
  const completedTier = typeof progress?.completedTier === "number" && Number.isFinite(progress.completedTier) && progress.completedTier >= 0
    ? progress.completedTier + offset : null;
  const claimableTiers = Array.isArray(progress?.claimableTiers)
    ? progress.claimableTiers.map(tier => typeof tier === "number" && Number.isFinite(tier) && tier >= 0 ? tier
      : typeof tier === "string" && /^\d+$/.test(tier.trim()) ? Number(tier) : null)
      .filter(Number.isFinite).map(tier => tier + offset) : null;
  const nextTier = objectivePoints === null ? null : Object.entries(objective?.tiers || {})
    .map(([key, tier]) => ({ tier: Number(key) + offset, goal: tier?.goal }))
    .filter(tier => Number.isFinite(tier.tier) && typeof tier.goal === "number" && Number.isFinite(tier.goal) && tier.goal > objectivePoints)
    .sort((a, b) => a.goal - b.goal || a.tier - b.tier)[0] || null;
  const lines = event?.milestone?.scoring?.cappedScorings;
  const states = (Array.isArray(lines) ? lines : []).map(line => {
    const cap = line?.cap, progress = line?.soFar;
    if (typeof cap !== "number" || !Number.isFinite(cap) || cap <= 0 ||
        typeof progress !== "number" || !Number.isFinite(progress) || progress < 0) return null;
    return progress >= cap;
  });
  const known = states.filter(value => value !== null).length;
  const completed = states.filter(value => value === true).length;
  const lineStatus = states.length === 0 ? "unknown" : known === 0 ? "unknown" : known < states.length ? "partial"
    : completed === states.length ? "complete-lines" : "open-lines";
  return {
    status: objectivePoints !== null ? "progress-known" : lineStatus,
    objectivePoints,
    completedTier,
    claimableTiers,
    nextTier,
    lineStatus,
    total: states.length,
    known,
    completed,
  };
}

const finiteNonNegative = value => typeof value === "number" && Number.isFinite(value) && value >= 0;
const objectiveOf = event => (event?.milestone?.brackets || [])
  .find(row => row?.objective && typeof row.objective === "object")?.objective || null;
const progressOf = event => {
  const objective = objectiveOf(event);
  const progress = objective?.progress || objective?.contribution;
  return progress && typeof progress === "object" && !Array.isArray(progress) ? progress : null;
};
const validRewardList = tier => {
  if(Array.isArray(tier?.rewards))return tier.rewards;
  const allOf=Array.isArray(tier?.rewards?.allOf)?tier.rewards.allOf:null;
  const anyOf=Array.isArray(tier?.rewards?.anyOf)?tier.rewards.anyOf:null;
  if(!allOf&&!anyOf)return null;
  return [
    ...(allOf||[]).map(row=>({...row,choice:false})),
    ...(anyOf||[]).map(row=>({...row,choice:true}))
  ];
};

// Reprend les récompenses complètes des fiches originales de Maddoxx. Les clés
// EVTA_META_* sont des points vers l’événement parent; les autres sont des objets.
export function commandCenterTiersFromDetail(detail) {
  const objective = objectiveOf(detail);
  if (!objective?.tiers || typeof objective.tiers !== "object" || Array.isArray(objective.tiers)) return null;
  return Object.fromEntries(Object.entries(objective.tiers).map(([tierId, tier]) => [tierId, {
    goal: finiteNonNegative(tier?.goal) ? tier.goal : null,
    choice: Array.isArray(tier?.rewards?.anyOf) && tier.rewards.anyOf.length > 0,
    unknownRewardCount: (validRewardList(tier)||[]).filter(row=>{
      const item=row?.item&&typeof row.item==="object"?row.item:row;
      return typeof item?.id!=="string"||!finiteNonNegative(row?.quantity);
    }).length,
    rewards: validRewardList(tier)?.map(row => {
      const item = row?.item && typeof row.item === "object" ? row.item : row;
      const id = typeof item?.id === "string" ? item.id : null;
      return id ? { id, characterId: typeof item.characterId === "string" ? item.characterId : null,
        name: typeof item.name === "string" ? item.name : null,
        icon: typeof item.icon === "string" ? item.icon : null,
        premium:Boolean(row?.isPremium||item.isPremium),choice:Boolean(row?.choice||item.choice),
        quantity: finiteNonNegative(row?.quantity) ? row.quantity : null } : null;
    }).filter(Boolean) ?? null,
  }]));
}

export function splitCommandCenterRewards(tier) {
  if (!tier || !Array.isArray(tier.rewards)) return { points: null, items: null };
  const rewards=tier.rewards.filter(reward=>reward?.choice!==true);
  const meta = rewards.filter(reward => reward.id.startsWith("EVTA_META_"));
  const hasSelectablePoints=tier.rewards.some(reward=>reward?.choice===true&&reward?.id?.startsWith("EVTA_META_"));
  const items = rewards.filter(reward => !reward.id.startsWith("EVTA_META_"));
  const points = hasSelectablePoints ? null : meta.every(reward => finiteNonNegative(reward.quantity))
    ? meta.reduce((total, reward) => total + reward.quantity, 0) : null;
  return { points, items };
}

// Port pur de command-center-plan.service.js. Une progression manquante reste
// inconnue; l’analyse des lignes utilise le même moteur de Maddoxx que les phases.
export function buildMissionPlan({ analysis, feeder, tiers = null }) {
  const empty = { status: "unknown", open: 0, doable: 0, blocked: 0, resource: 0, unknown: 0, fights: 0, points: null };
  if (!analysis?.supported) return { verdict: empty, actions: [], unlocks: [], unknown: [] };
  const capped = feeder?.milestone?.scoring?.cappedScorings || [];
  const plan = buildCombatPlan(analysis, {
    lineValue: tiers ? action => {
      const rewardTier = Number(capped[action.index]?.rewardTier);
      return splitCommandCenterRewards(tiers[String(rewardTier - 1)]);
    } : null,
    isUnparsedDone: entry => {
      const row = capped[entry.index];
      return finiteNonNegative(row?.cap) && row.cap > 0 && finiteNonNegative(row?.soFar) && row.soFar >= row.cap;
    },
  });
  const feasible = plan.totals.doable + plan.totals.resource;
  const status = plan.totals.open === 0 ? "done" : feasible === plan.totals.open ? "all" : feasible === 0 ? "none" : "partial";
  return { verdict: { status, ...plan.totals }, actions: plan.actions, unlocks: plan.unlocks, unknown: plan.unknown };
}

function missionOf(feeder, tiers, feederFr = null) {
  const progress = progressOf(feeder);
  const claimableKnown = Array.isArray(progress?.claimableTiers) || Array.isArray(progress?.claimableTiersPremium);
  const claimable = new Set([
    ...(Array.isArray(progress?.claimableTiers) ? progress.claimableTiers : []),
    ...(Array.isArray(progress?.claimableTiersPremium) ? progress.claimableTiersPremium : []),
  ].filter(finiteNonNegative).map(Number));
  const scoring = feeder?.milestone?.scoring?.cappedScorings;
  const rawLines = Array.isArray(scoring) ? scoring : [];
  const lines = rawLines.map((entry, index) => {
    const cap = finiteNonNegative(entry?.cap) && entry.cap > 0 ? entry.cap : null;
    const soFar = finiteNonNegative(entry?.soFar) ? entry.soFar : null;
    const rewardTier = finiteNonNegative(entry?.rewardTier) ? entry.rewardTier - 1 : null;
    const tier = tiers && rewardTier !== null ? tiers[String(rewardTier)] : null;
    const reward = splitCommandCenterRewards(tier);
    return {
      index,
      label: (feederFr?.milestone?.scoring?.cappedScorings?.[index]?.methods || entry?.methods || [])
        .map(method => String(method?.description || "").replace(/<[^>]*>/g, "").trim()).filter(Boolean).join(" / "),
      soFar,
      cap,
      done: cap !== null && soFar !== null && soFar >= cap,
      progressKnown: cap !== null && soFar !== null,
      claimable: rewardTier === null || !claimableKnown ? null : claimable.has(rewardTier),
      premium: Boolean(entry?.isPremium),
      points: reward.points,
      rewards: reward.items,
      unknownRewardCount: tier?.unknownRewardCount??null,
      deadline: objectiveDeadline(feeder,entry),
    };
  });
  const lineStatus = lines.length === 0 || lines.every(line => !line.progressKnown) ? "unknown"
    : lines.some(line => !line.progressKnown) ? "partial"
    : lines.every(line => line.done) ? "complete-lines" : "open-lines";
  const objectivePoints = finiteNonNegative(progress?.points) ? progress.points : null;
  const offset = finiteNonNegative(progress?.completionOffset) ? progress.completionOffset : 0;
  const completedTier = finiteNonNegative(progress?.completedTier) ? progress.completedTier + offset : null;
  const claimableTiers = Array.isArray(progress?.claimableTiers)
    ? progress.claimableTiers.filter(finiteNonNegative).map(tier => tier + offset) : null;
  const ordered = [...lines.filter(line => !line.done), ...lines.filter(line => line.done)];
  return {
    id: String(feeder.id),
    period: commandCenterPeriod(feeder),
    startTime: Number.isFinite(Number(feeder.startTime)) ? Number(feeder.startTime) : null,
    endTime: Number.isFinite(Number(feeder.endTime)) ? Number(feeder.endTime) : null,
    done: lines.filter(line => line.done).length,
    total: lines.length,
    unknown: lines.filter(line => !line.progressKnown).length,
    claimable: claimableKnown ? lines.filter(line => line.claimable === true).length : null,
    claimableKnown,
    objectivePoints,
    completedTier,
    claimableTiers,
    nextTier: summarizeFeederProgress(feeder).nextTier,
    lineStatus,
    lines: ordered,
  };
}

// Résumé parent du poste, avec les feeders quotidiens/hebdomadaires et les
// récompenses. Il ne mélange jamais les compteurs d'une série avec le score parent.
export function buildCommandCenter(wrapper, feeders, tiersById = {}, nowSeconds = Date.now() / 1000, localizedById = {}) {
  const progress = progressOf(wrapper);
  const wrapperTiers = tiersById?.[wrapper?.id] || commandCenterTiersFromDetail(wrapper);
  const tiers = wrapperTiers ? Object.entries(wrapperTiers)
    .map(([tier, value]) => ({ tier: Number(tier), goal: value.goal, rewards: value.rewards }))
    .filter(tier => Number.isFinite(tier.tier))
    .sort((a, b) => a.tier - b.tier) : [];
  const points = finiteNonNegative(progress?.points) ? progress.points : null;
  const completedTier = finiteNonNegative(progress?.completedTier) ? progress.completedTier : null;
  const missions = (Array.isArray(feeders) ? feeders : [])
    .filter(feeder => Number(feeder?.startTime) <= nowSeconds && Number(feeder?.endTime) > nowSeconds)
    .map(feeder => missionOf(feeder, tiersById?.[feeder.id] || commandCenterTiersFromDetail(feeder), localizedById?.[feeder.id]))
    .sort((a, b) => Number(a.done === a.total && a.unknown === 0) - Number(b.done === b.total && b.unknown === 0) ||
      PERIOD_ORDER[a.period] - PERIOD_ORDER[b.period] || (a.endTime ?? Infinity) - (b.endTime ?? Infinity));
  const openLines = missions.flatMap(mission => mission.lines.filter(line => !line.done));
  const canProject = openLines.every(line => line.progressKnown && typeof line.points === "number" && Number.isFinite(line.points));
  const pointsAvailable = canProject ? openLines.reduce((total, line) => total + line.points, 0) : null;
  const tierFor = value => tiers.filter(tier => finiteNonNegative(tier.goal) && tier.goal <= value)
    .reduce((best, tier) => Math.max(best, tier.tier), 0);
  const declaredTierCount = [progress?.totalTiers, progress?.tierCount, objectiveOf(wrapper)?.totalTiers]
    .find(value => finiteNonNegative(value) && value > 0);
  // The number of tiers present in a list response is not proof of the event's
  // total. In particular, feeder progress can be ahead of a partial parent list.
  const tierCount = declaredTierCount ?? null;
  const claimableKnown = Array.isArray(progress?.claimableTiers) || Array.isArray(progress?.claimableTiersPremium);
  const claimableTiers = new Set([
    ...(Array.isArray(progress?.claimableTiers) ? progress.claimableTiers : []),
    ...(Array.isArray(progress?.claimableTiersPremium) ? progress.claimableTiersPremium : []),
  ].filter(finiteNonNegative));
  const missionClaimablesKnown = missions.every(mission => mission.claimableKnown);
  const claimableCount = claimableKnown && missionClaimablesKnown
    ? claimableTiers.size + missions.reduce((total, mission) => total + (mission.claimable || 0), 0) : null;
  const rewardsDone = tierCount !== null && completedTier !== null && completedTier >= tierCount;
  const allLineProgressKnown = missions.every(mission => mission.unknown === 0);
  return {
    rewards: {
      points,
      completedTier,
      tierCount,
      claimable: claimableKnown ? claimableTiers.size > 0 : null,
      tiers: tiers.map(tier => ({
        ...tier,
        reached: completedTier === null ? null : tier.tier <= completedTier,
        claimable: claimableKnown ? claimableTiers.has(tier.tier) : null,
      })),
      pointsAvailable,
      reachableTier: points !== null && pointsAvailable !== null && tiers.length ? tierFor(points + pointsAvailable) : null,
    },
    missions,
    openLines: openLines.length,
    claimableCount,
    completed: claimableCount === 0 && rewardsDone && openLines.length === 0 && allLineProgressKnown,
  };
}

// Les points du poste sont attribués à la fin d’une ligne de série. Les points
// personnels de cette série ne représentent jamais des points de phase.
export function buildCommandPlanningAnalysis({wrapper,series=[],tiersById={},occurrences=[],now=Date.now()/1000}) {
  const parentProgress=progressOf(wrapper);
  const points=finiteNonNegative(parentProgress?.points)?parentProgress.points:null;
  const offset=finiteNonNegative(parentProgress?.completionOffset)?parentProgress.completionOffset:0;
  const parentTiers=tiersById[wrapper?.id]||commandCenterTiersFromDetail(wrapper)||{};
  const tiers=Object.entries(parentTiers).filter(([,tier])=>finiteNonNegative(tier.goal))
    .map(([id,tier])=>({tier:Number(id)+offset,goal:tier.goal,
      rewards:(splitCommandCenterRewards(tier).items||[]).filter(item=>!item.id.startsWith("EVTA_META_"))}))
    .filter(tier=>Number.isFinite(tier.tier)).sort((a,b)=>a.tier-b.tier);
  const actions=[],groups=[],strategyLevers=[],unparsed=[],objectiveRewards=[],recurringProjections=[],uncappedSources=[];
  for(const {feeder,analysis} of series){
    if(!analysis?.supported||Number(feeder?.startTime)>now||!(Number(feeder?.endTime)>now))continue;
    const raw=feeder.milestone?.scoring?.cappedScorings||[];
    const rewardTierCounts=new Map();
    for(const line of raw)if(finiteNonNegative(line?.rewardTier))
      rewardTierCounts.set(line.rewardTier,(rewardTierCounts.get(line.rewardTier)||0)+1);
    const indexMap=new Map();
    const rewardRows=objectiveRewardRows(feeder,tiersById[feeder.id],wrapper);
    const labels=new Map([...(analysis.actions||[]),...(analysis.unparsed||[])]
      .map(row=>[row.index,row.label]));
    for(const row of rewardRows)if(labels.get(row.index))row.label=labels.get(row.index);
    objectiveRewards.push(...rewardRows);
    const observed=observedRecurrence(feeder,occurrences,wrapper);
    for(const row of rewardRows){
      const recurrence=row.period.recurrence||observed;
      const windows=futureOccurrences({recurrence},now,Number(wrapper.endTime));
      if(Number.isSafeInteger(row.points)&&windows.count>0)
        recurringProjections.push({id:row.id,label:row.label,occurrences:windows.count,
          points:row.points*windows.count,certainty:windows.certainty});
    }
    for(const action of analysis.actions||[]){
      const line=raw[action.index],rewardTier=finiteNonNegative(line?.rewardTier)?line.rewardTier-1:null;
      const reward=rewardTier===null?null:splitCommandCenterRewards(tiersById[feeder.id]?.[String(rewardTier)]);
      const index=actions.length;
      indexMap.set(action.index,index);
      // Plusieurs lignes peuvent référencer le même palier. Sans preuve du
      // seuil commun atteint, aucune ne reçoit seule la totalité du gain.
      const rowReward=rewardRows[action.index];
      const period=objectivePeriod(feeder,line);
      actions.push({...action,index,phasePoints:rewardTierCounts.get(line?.rewardTier)===1?reward?.points??null:null,
        directRewards:rewardTierCounts.get(line?.rewardTier)===1?rowReward?.rewards??null:null,
        unknownRewardCount:rowReward?.unknownRewardCount??null,
        objectiveRewardId:rowReward?.id,period:period.kind,periodInfo:period,
        deadline:objectiveDeadline(feeder,line),seriesId:String(feeder.id)});
    }
    for(const group of analysis.groups||[]){
      const indexes=group.actions.map(index=>indexMap.get(index)).filter(index=>index!==undefined);
      if(indexes.length)groups.push({...group,key:`${feeder.id}:${group.key}`,actions:indexes});
    }
    for(const lever of analysis.strategyLevers||analysis.levers||[]){
      const unlockedActions=(lever.unlockedActions||[]).filter(item=>indexMap.has(item.index))
        .map(item=>{
          const row=rewardRows[item.index];
          return {...item,index:indexMap.get(item.index),points:row?.points??null};
        });
      if(unlockedActions.length)strategyLevers.push({...lever,uncappedPoints:0,unlockedActions});
    }
    for(const source of analysis.uncappedSources||[]){
      // These points belong to the feeder score, not necessarily the parent phase.
      uncappedSources.push({...source,seriesId:String(feeder.id)});
    }
    for(const entry of analysis.unparsed||[]){
      if(entry.source==="uncapped"){
        unparsed.push({...entry,seriesId:String(feeder.id),period:"unknown",deadline:objectiveDeadline(feeder)});
        continue;
      }
      const line=raw[entry.index],row=rewardRows[entry.index],period=objectivePeriod(feeder,line);
      unparsed.push({...entry,seriesId:String(feeder.id),period:period.kind,periodInfo:period,
        deadline:objectiveDeadline(feeder,line),phasePoints:row?.points??null,
        directRewards:row?.rewards??null,unknownRewardCount:row?.unknownRewardCount??null});
    }
  }
  return {supported:true,event:{id:String(wrapper.id),name:wrapper.name,points,
    progressState:points===null?"unknown":"available",endTime:Number(wrapper.endTime),
    currentTier:finiteNonNegative(parentProgress?.completedTier)?parentProgress.completedTier+offset:null},
    tiers,actions,groups,strategyLevers,levers:strategyLevers,uncappedResources:[],unparsed,objectiveRewards,recurringProjections,uncappedSources};
}

// List responses commonly contain just one tier. Presence of that tier does
// not establish that rewards for every scoring line have been loaded.
export function hasAllObjectiveRewards(event) {
  const lines=event?.milestone?.scoring?.cappedScorings;
  const tiers=commandCenterTiersFromDetail(event);
  return Array.isArray(lines)&&lines.length>0&&lines.every(line=>
    finiteNonNegative(line?.rewardTier)&&line.rewardTier>0&&
    Array.isArray(tiers?.[String(line.rewardTier-1)]?.rewards));
}
