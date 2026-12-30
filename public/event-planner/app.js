import {frenchCount,actionCountLabel,mergeRewardItems,upgradeRewardPreview,projectedTierRewards,projectedTierRows,investmentSequence,objectiveRewardRows,tierRewardEntries,rewardChoiceLabel,actionMembersForCharacter,directRewardGroupsForActionMembers} from "./lib/objective-ledger.js";
import {teamAliases} from "./lib/combat-language.js";
import {BALANCE_RESOURCES,parseBalanceInput,normalizePersonalBalances} from "./lib/personal-balances.js";
import {secondsRemaining,deadlineUrgent,durationLabel,remainingActionsLabel} from "./lib/deadlines.js";
import {overviewProgress,overviewCostRows,overviewFeasibility,overviewCategory,descriptionBlocks,overviewTargetTier,overviewFreeWithoutCounter,gearRequirementLabel,isoRequirementLabel} from "./lib/overview-presentation.js";
import {gearResourceRoutes} from "./lib/gear-resources.js";
import { analyzeMilestoneEvent, withPersonalScoring } from "./lib/event-analysis.js";
import { RESOURCES, classifyObjective, observeEvent, resourcesInUse, declareResource, refreshResource, estimateResource, parseQuantity, buildIsoCrystalMatrix, evaluateIsoClassEligibility, parseIsoCrystalId, normalizeInventoryQuantity, optimizeTrainingRoutes, resolveYellowStarShardCost, sharedUpgradeRecommendations, buildStrategicOptimization, missingStrategicPrerequisiteLevers } from "./lib/index.js";
import { installCalendarSnapshot, selectCalendar, personalEventEligibility, enrichCalendarEvents, mergeCalendarEvent, calendarGroups } from "./lib/calendar.js";
import { resolveCharacterNames } from "./lib/character-catalog.js";
import { buildStrategicProfiles, strategicRelevance } from "./lib/strategic-relevance.js";
import { startDynamicSearchWorker } from "./lib/strategy-search-client.js";
import { summarizeStrategyProfile } from "./lib/strategy-profile.js";
import { selectCostCandidates } from "./lib/candidate-selection.js";
import { summarizePlayableActions, summarizeSharedPlayableActions, summarizeConditionalActions } from "./lib/strategy-model.js";
import {upgradeIdentity,normalizePersonalChoices,selectPersonalUpgrade,reconcilePersonalChoices,personalCostSummary,rewardSearchRows,groupRewardSearchRows,possibleUpgradeOption,personalProjectedScores} from "./lib/personal-planning.js";
import { buildCommandPlanningAnalysis, buildCommandCenter, buildMissionPlan, commandCenterFeeders, commandCenterPeriodLabel, commandCenterTiersFromDetail, isCommandCenterFeeder, isCommandCenterWrapper, hasAllObjectiveRewards, summarizeFeederProgress } from "./lib/command-center.js";

const $=id=>document.getElementById(id);
const API="/admin/api/event-planner";
const CATALOG_BASE="https://keryas777.github.io/msf/data/";
const RESOURCE_CATALOG_URL="/admin/events-planner/data/msf-resource-catalog.json";
const STORAGE_KEY="losp-event-planner-v32";
const DETAIL_BUDGET_KEY="losp-event-planner-detail-budget-v2";
const ROSTER_SESSION_PREFIX="losp-event-planner-roster-session-v1:";
const ROSTER_SESSION_ACTIVE_KEY=ROSTER_SESSION_PREFIX+"active-namespace";
const ROSTER_FALLBACK_MAX_AGE_MS=15*60*1000;
const UPGRADE_COST_RETRY_MS=60*1000;
const UPGRADE_COST_TIMEOUT_MS=12000;
const DETAIL_BUDGET_MAX=12;
const DETAIL_CONCURRENCY=3;
const SESSION_NAMESPACE_RX=/^[a-f0-9]{64}$/;
const number=new Intl.NumberFormat("fr-FR");
const date=new Intl.DateTimeFormat("fr-FR",{weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
const syncDate=new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium",timeStyle:"short"});
const trainingRouteCache=new WeakMap();
const state={personalGeneration:0,detailRefreshEpoch:0,eventsEnRetrievedAt:null,eventsEn:[],eventsFr:[],calendarEvents:[],eligibleEventIds:null,calendarError:null,roster:null,rosterRetrievedAt:null,rosterResolved:false,rosterStale:false,rosterAgeMs:null,overviewRequestId:0,characters:[],resourceCatalog:[],storageNamespace:null,inventory:null,inventoryReason:null,inventoryTypes:{},recommendationPriority:"points",strategyTargets:{},soloTargets:{},strategyBudgets:{},strategyBudgetDrafts:{},strategyBudgetResource:"SC",strategyDiscoveryLimit:192,traitCatalog:[],itemReferences:new Map(),itemReferenceRequests:new Set(),strategyCriterion:"strategic",strategyPriorityEventId:null,strategyCostRequestKey:null,strategyCandidateScope:null,strategyCandidateTargetKeys:[],strategySearchWorker:null,strategySearchRequestId:0,strategySearchBudget:10000,eventFilter:"current",skipped:new Set(),stock:{},history:[],details:new Map(),rewardDetails:new Map(),personalRequests:new Map(),upgradeCosts:new Map(),upgradeCostRequests:new Map(),upgradeCostFailures:new Map(),manualStock:new Map(),detailRequestIds:(()=>{try{const ids=JSON.parse(sessionStorage.getItem(DETAIL_BUDGET_KEY)||"[]");return new Set(Array.isArray(ids)?ids.filter(id=>typeof id==="string"):[]);}catch{return new Set();}})(),selectedId:null,analysis:null,observations:[],drafts:{},tab:"todo",personal:{targets:{},upgrades:{}},personalOptions:new Map(),loadingStock:false,refreshing:false,detailLoading:false,listScrollY:0,detailLimitReached:false,initialEventId:(()=>{const id=new URLSearchParams(location.search).get("eventId");return id&&/^[A-Za-z0-9_.:-]{1,160}$/.test(id)?id:null;})()};
state.teamAliases=[];state.balances={};state.balanceStatus="idle";
let manualInventoryRevision=0,manualInventoryCache={source:null,revision:-1,value:null};

function el(tag,cls,text){const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined&&text!==null)node.textContent=String(text);return node;}
function fmt(value){return value==null?"Données indisponibles":number.format(value);}
function pointCount(value){return fmt(value)+" "+(value===1?"pt":"pts");}
function eventDate(seconds){return Number.isFinite(Number(seconds))?date.format(new Date(Number(seconds)*1000)):"Date inconnue";}
function getEvent(id,language="en"){return (language==="en"?state.eventsEn:state.eventsFr).find(item=>String(item.id)===String(id))||null;}
function milestoneObjective(event){return event?.milestone?.brackets?.find(row=>row?.objective)?.objective||null;}
function stripTags(value){return String(value??"").replace(/<[^>]*>/g,"").replace(/\s+/g," ").trim();}
function displayName(event){return stripTags(event?.name)||"Événement sans titre";}
function relativeDuration(seconds){return durationLabel(seconds);}
function eventTimeLabel(event,now=Date.now()/1000){
  const start=Number(event?.startTime),end=Number(event?.endTime);
  if(!Number.isFinite(start)||!Number.isFinite(end))return "Dates indisponibles";
  if(start>now)return "Commence dans "+relativeDuration(start-now);
  if(end>now)return "Se termine dans "+relativeDuration(end-now);
  return "Terminé";
}
function renderEventContext(parent,event){
  const texts=[event?.details,event?.description,event?.popupDetails].map(stripTags).filter((value,index,all)=>value&&all.indexOf(value)===index);
  if(texts.length){
    const section=el("details","event-description"),body=el("div","event-description__body");
    section.append(el("summary","","Description"));
    for(const text of texts)body.append(el("p","event-description__text",text));
    section.append(body);parent.append(section);
  }
  const hints=Array.isArray(event?.locationHints)?event.locationHints.filter(value=>typeof value==="string").map(stripTags).filter(Boolean):[];
  if(hints.length)parent.append(el("p","row-detail event-locations","Emplacements : "+hints.join(", ")));
  if(event?.apiClaimable===true)parent.append(el("p","status status--resource","Récompenses réclamables dans le jeu."));
}
function eventTypeLabel(event){
  if(isCommandCenterWrapper(event))return "Poste de commandement";
  if(isCommandCenterFeeder(event))return "Série du poste de commandement";
  const labels={info:"Information",bonus:"Bonus",blitz:"Choc",episodic:"Épisodique",milestone:"Jalons",raid:"Raid",raidSeason:"Saison de raid",warSeason:"Saison de guerre",donation:"Don",battlePass:"Battle Pass",strikePass:"Strike Pass",tower:"Tour",pickYourPoison:"À vous de choisir"};
  const type=labels[event?.type]||stripTags(event?.type)||"Événement";
  if(event?.type==="milestone"&&event?.milestone?.type)return `${type} · ${event.milestone.type}`;
  return type;
}
function errorText(error){
  if(error?.body?.error==="scope-insufficient")return "Cette autorisation ne donne pas accès à cette donnée.";
  if(error?.body?.reason==="not-connected"||error?.body?.reason==="consent-revoked")return "Compte MSF non connecté ou autorisation révoquée.";
  if(error?.body?.error==="rate-limited")return "Le service limite temporairement les demandes. Réessaie dans un instant.";
  if(error?.body?.error==="scope-or-access-denied")return "Cette demande a été refusée. Les détails sont réservés à l’administration.";
  if(error?.body?.error==="provider-error")return "Les données ne sont pas disponibles pour le moment.";
  return "Donnée indisponible pour le moment.";
}
async function api(params,{timeoutMs=0}={}){
  const query=new URLSearchParams(params),controller=timeoutMs>0?new AbortController():null;
  let timer=0;if(controller)timer=setTimeout(()=>controller.abort(),timeoutMs);
  try{
    const response=await fetch(API+"?"+query.toString(),{method:"GET",credentials:"same-origin",cache:"no-store",
      headers:{Accept:"application/json"},...(controller?{signal:controller.signal}:{})});
    let body;try{body=await response.json();}catch(error){if(controller?.signal.aborted)throw error;body={error:"invalid-response"};}
    if(!response.ok){const error=new Error(body.error||"request-failed");error.status=response.status;error.body=body;throw error;}
    return body;
  }catch(error){
    if(controller?.signal.aborted){const timeout=new Error("request-timeout");timeout.body={error:"request-timeout"};throw timeout;}
    throw error;
  }finally{if(timer)clearTimeout(timer);}
}
function personalApi(params){
  const key=new URLSearchParams(params).toString();
  if(!state.personalRequests.has(key)){
    let request;
    request=api(params).catch(error=>({error})).finally(()=>{
      if(state.personalRequests.get(key)===request)state.personalRequests.delete(key);
    });
    state.personalRequests.set(key,request);
  }
  return state.personalRequests.get(key);
}
function normalizedSessionRoster(characters){
  if(!Array.isArray(characters))return null;
  const integer=value=>Number.isSafeInteger(value)&&value>=0;
  try{return characters.map(raw=>{
    if(!raw||typeof raw!=="object"||Array.isArray(raw)||typeof raw.id!=="string"||!raw.id||raw.id.length>256)throw Error("invalid-roster");
    const item={id:raw.id};
    for(const key of ["power","level","gearTier","activeYellow","activeRed","basic","special","ultimate","passive"])
      if(integer(raw[key]))item[key]=raw[key];
    if(Array.isArray(raw.gearSlots)&&raw.gearSlots.length===6&&raw.gearSlots.every(value=>typeof value==="boolean"))item.gearSlots=[...raw.gearSlots];
    if(typeof raw.iso8==="string")item.iso8=raw.iso8;
    else if(raw.iso8&&typeof raw.iso8==="object"&&!Array.isArray(raw.iso8)){
      const iso8={};for(const key of ["active","activeClass","class","matrixColor","raider","striker","fortifier","healer","skirmisher"])
        if(typeof raw.iso8[key]==="string"||integer(raw.iso8[key]))iso8[key]=raw.iso8[key];
      if(Object.keys(iso8).length)item.iso8=iso8;
    }
    return item;
  });}catch{return null;}
}
function clearSessionRosterSnapshot(){
  try{for(let index=sessionStorage.length-1;index>=0;index--){const key=sessionStorage.key(index);if(key?.startsWith(ROSTER_SESSION_PREFIX))sessionStorage.removeItem(key);}}catch{}
}
function saveSessionRosterSnapshot(namespace,characters,retrievedAt){
  const timestamp=Date.parse(retrievedAt),roster=normalizedSessionRoster(characters);
  if(!roster||!Number.isFinite(timestamp)||timestamp>Date.now()+60000||Date.now()-timestamp>ROSTER_FALLBACK_MAX_AGE_MS){clearSessionRosterSnapshot();return false;}
  try{
    for(let index=sessionStorage.length-1;index>=0;index--){const key=sessionStorage.key(index);if(key?.startsWith(ROSTER_SESSION_PREFIX)&&key!==ROSTER_SESSION_ACTIVE_KEY&&key!==ROSTER_SESSION_PREFIX+namespace)sessionStorage.removeItem(key);}
    sessionStorage.setItem(ROSTER_SESSION_ACTIVE_KEY,namespace);
    sessionStorage.setItem(ROSTER_SESSION_PREFIX+namespace,JSON.stringify({version:1,retrievedAt,roster}));
    return true;
  }catch{clearSessionRosterSnapshot();return false;}
}
function restoreSessionRosterSnapshot(namespace){
  try{
    const active=sessionStorage.getItem(ROSTER_SESSION_ACTIVE_KEY);
    if(active!==namespace){clearSessionRosterSnapshot();return false;}
    const key=ROSTER_SESSION_PREFIX+namespace,payload=JSON.parse(sessionStorage.getItem(key)||"null");
    const timestamp=Date.parse(payload?.retrievedAt),age=Date.now()-timestamp,roster=payload?.version===1?normalizedSessionRoster(payload.roster):null;
    if(!roster||!Number.isFinite(timestamp)||age<0||age>ROSTER_FALLBACK_MAX_AGE_MS){clearSessionRosterSnapshot();return false;}
    state.roster=roster;state.rosterRetrievedAt=new Date(timestamp).toISOString();state.rosterStale=true;state.rosterAgeMs=age;state.rosterResolved=true;
    return true;
  }catch{clearSessionRosterSnapshot();return false;}
}
function rosterAge(){const timestamp=Date.parse(state.rosterRetrievedAt||"");return Number.isFinite(timestamp)?Math.max(0,Date.now()-timestamp):null;}
function transientRosterFailure(error){
  if([401,403].includes(error?.status)||["not-connected","consent-revoked","scope-insufficient","scope-or-access-denied"].includes(error?.body?.reason||error?.body?.error))return false;
  return error?.body?.error==="roster-unavailable"||error?.body?.error==="provider-error"||
    !Number.isInteger(error?.status)||[408,425,429].includes(error.status)||error.status>=500;
}
function upgradeCostKey(target){
  return [target?.id,target?.kind||"gearTier",target?.classId||"",target?.ability||"",
    target?.from,target?.to,Array.isArray(target?.gearSlots)?target.gearSlots.map(value=>value?"1":"0").join(""):""].join("|");
}
function activeIsoClass(characterId,roster=state.roster){
  const entry=roster?.find(item=>String(item?.id)===String(characterId));
  const value=entry?.iso8?.active;
  return ["striker","fortifier","healer","skirmisher","raider"].includes(value)?value:null;
}
function upgradeCostTarget(lever,roster=state.roster){
  const id=lever?.character?.id,from=lever?.from,to=lever?.to;
  if(typeof id!=="string"||!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<0||to<=from)return null;
  if(lever.kind==="gearTier"){
    const entry=roster?.find(item=>String(item?.id)===String(id));
    const gearSlots=Array.isArray(entry?.gearSlots)&&entry.gearSlots.length===6&&
      entry.gearSlots.every(value=>typeof value==="boolean")?entry.gearSlots:undefined;
    const characterLevel=Number.isSafeInteger(entry?.level)?entry.level:undefined;
    return {kind:"gearTier",id,from,to,...(gearSlots?{gearSlots:[...gearSlots]}:{}),
      ...(characterLevel===undefined?{}:{characterLevel})};
  }
  if(lever.kind==="level"&&from>=1)return {kind:"level",id,from,to};
  if(lever.kind==="yellowStars"&&from>=1)return {kind:"yellowStars",id,from,to};
  if(lever.kind==="ability"&&["basic","special","ultimate","passive"].includes(lever.ability)){
    if(from<1)return null;
    const entry=roster?.find(item=>String(item?.id)===id);
    const characterLevel=Number.isSafeInteger(entry?.level)?entry.level:undefined;
    return {kind:"ability",id,ability:lever.ability,from,to,...(characterLevel===undefined?{}:{characterLevel})};
  }
  if(lever.kind==="iso"){
    const classId=activeIsoClass(id,roster);
    return classId?{kind:"iso",id,classId,from,to}:null;
  }
  return null;
}
function upgradeCostTargets(levers){
  const unique=new Map();
  for(const lever of levers||[]){
    const target=upgradeCostTarget(lever);
    if(!target)continue;
    unique.set(upgradeCostKey(target),target);
    if(lever.kind==="iso"){
      const entry=state.roster?.find(item=>String(item?.id)===String(lever.character?.id));
      const characterLevel=Number.isSafeInteger(entry?.level)?entry.level:undefined;
      const matrix={kind:"isoMatrix",id:target.id,from:1,to:4,
        ...(characterLevel===undefined?{}:{characterLevel})};
      unique.set(upgradeCostKey(matrix),matrix);
    }
  }
  return [...unique.values()];
}
async function ensureUpgradeCosts(levers,onProgress=()=>{}){
  const namespace=state.storageNamespace,now=Date.now();
  const targets=upgradeCostTargets(levers).filter(target=>{
    const key=upgradeCostKey(target),failure=state.upgradeCostFailures.get(key);
    if(state.upgradeCosts.has(key)||failure&&failure.retryAt>now)return false;
    if(failure)state.upgradeCostFailures.delete(key);
    return true;
  });
  const pending=new Map(),fresh=[];
  for(const target of targets){
    const existing=state.upgradeCostRequests.get(upgradeCostKey(target));
    if(existing)pending.set(existing,(pending.get(existing)||0)+1);else fresh.push(target);
  }
  let offset=0,completed=0;
  const report=()=>{if(state.storageNamespace===namespace)onProgress(completed,targets.length);};
  async function worker(){
    while(offset<fresh.length&&state.storageNamespace===namespace&&state.tab==="events"&&$("selected-event").querySelector("[data-personal-planning]")?.closest("details")?.open){
      const batch=fresh.slice(offset,offset+10);offset+=10;
      const job=api({resource:"upgrade-costs",targets:JSON.stringify(batch)},{timeoutMs:UPGRADE_COST_TIMEOUT_MS}).then(result=>{
        if(state.storageNamespace!==namespace)return;
        const rows=Array.isArray(result.results)?result.results:[];
        for(const target of batch){
          const key=upgradeCostKey(target),row=rows.find(item=>item.kind===target.kind&&item.id===target.id&&
            item.from===target.from&&item.to===target.to&&(target.kind!=="iso"||item.classId===target.classId)&&
            (target.kind!=="ability"||item.ability===target.ability));
          if(row){state.upgradeCosts.set(key,row);state.upgradeCostFailures.delete(key);}
          else state.upgradeCostFailures.set(key,{reason:"target-result-missing",retryAt:Date.now()+UPGRADE_COST_RETRY_MS});
        }
      }).catch(error=>{
        if(state.storageNamespace!==namespace)return;
        const reason=typeof error?.body?.error==="string"?error.body.error:"request-failed";
        for(const target of batch)state.upgradeCostFailures.set(upgradeCostKey(target),{reason,
          retryAt:Date.now()+UPGRADE_COST_RETRY_MS,...(Number.isInteger(error?.status)?{httpStatus:error.status}:{})});
      }).finally(()=>{
        for(const target of batch){const key=upgradeCostKey(target);if(state.upgradeCostRequests.get(key)===job)state.upgradeCostRequests.delete(key);}
        completed+=batch.length;report();
      });
      for(const target of batch)state.upgradeCostRequests.set(upgradeCostKey(target),job);
      await job;
    }
  }
  const pendingWaiters=[...pending].map(async([job,count])=>{await job;completed+=count;report();});
  const workers=Array.from({length:Math.min(3,Math.ceil(fresh.length/10))},()=>worker());
  await Promise.all([...pendingWaiters,...workers]);
}

function upgradeMaterialName(itemId,kind="gearTier"){
  const official=state.itemReferences.get(itemId);
  if(official?.name&&official.language==="fr")return official.name;
  if(itemId==="HC")return "Noyaux d’énergie";
  const known=inventoryItemName({item:{id:itemId}},itemId);
  if(known!=="Ressource à identifier")return known;
  if(/^SHARD_[A-Z0-9:_-]+$/.test(itemId)){
    const mapped=state.characters.find(item=>item.yellowStarShardItemId===itemId)||
      [...state.upgradeCosts.values()].find(cost=>cost?.yellowStarShardItemId===itemId);
    const character=mapped?.id?state.characters.find(item=>item.id===mapped.id):mapped;
    return character?"Éclats · "+characterNameFr(character):"Éclats à identifier";
  }
  if(kind==="iso"||kind==="isoMatrix")return "Ressource ISO-8 à identifier";
  if(kind==="ability")return "Matériel de capacité à identifier";
  if(kind==="level"&&/^CONSUMABLE_XPLVL/.test(itemId))return "Module d’entraînement à identifier";
  return "Composant d’équipement à identifier";
}
function upgradeStockValue(itemId,kind="gearTier"){
  if(["SC","HC"].includes(itemId)&&state.balances[itemId])return {quantity:state.balances[itemId].quantity,source:"declared"};
  for(const snapshot of Object.values(state.inventoryTypes)){
    const row=(snapshot?.rows||[]).find(item=>inventoryItemId(item)===itemId);
    if(row)return normalizeInventoryQuantity(row?.quantity)===null?null:
      {quantity:normalizeInventoryQuantity(row.quantity),source:"synchronized"};
  }
  if(state.inventory&&Object.hasOwn(state.inventory,itemId)){
    const quantity=normalizeInventoryQuantity(state.inventory[itemId]);
    return quantity===null?null:{quantity,source:"synchronized"};
  }
  if(state.manualStock.has(itemId)){
    const quantity=state.manualStock.get(itemId);
    return Number.isSafeInteger(quantity)&&quantity>=0?{quantity,source:"declared"}:null;
  }
  return null;
}
function inventoryWithManualDeclarations(){
  if(manualInventoryCache.source===state.inventory&&manualInventoryCache.revision===manualInventoryRevision)
    return manualInventoryCache.value;
  const merged={...(state.inventory||{})};
  for(const [itemId,quantity] of state.manualStock)if(!Object.hasOwn(merged,itemId))merged[itemId]=quantity;
  manualInventoryCache={source:state.inventory,revision:manualInventoryRevision,value:merged};
  return merged;
}
function manualStockField(itemId,label){
  const wrapper=el("label","manual-stock-field",label+" · quantité connue");
  const input=el("input","manual-stock-input");input.type="number";input.min="0";input.step="1";
  input.inputMode="numeric";input.autocomplete="off";input.dataset.stockItemId=itemId;
  input.setAttribute("aria-label",label+" · quantité connue");
  input.value=state.manualStock.has(itemId)?String(state.manualStock.get(itemId)):"";
  wrapper.append(input);return wrapper;
}
function cachedTrainingRoutes(cost){
  const inventory=inventoryWithManualDeclarations();
  let routesByCost=trainingRouteCache.get(inventory);
  if(!routesByCost){routesByCost=new WeakMap();trainingRouteCache.set(inventory,routesByCost);}
  if(!routesByCost.has(cost))routesByCost.set(cost,optimizeTrainingRoutes(cost,{inventory}));
  return routesByCost.get(cost);
}
function resolvedUpgradeCost(target){
  const cost=state.upgradeCosts.get(upgradeCostKey(target));
  if(target?.kind==="level"&&cost?.status==="known"){
    const routes=cachedTrainingRoutes(cost);
    const selected=routes.status==="known"?(routes.stockCovered||routes.lowestGold):null;
    if(selected)return {...cost,costs:selected.costs,selectedXpRoute:selected,
      trainingRouteMode:routes.stockCovered?"stock-covered":"minimum-gold",trainingStrategies:routes};
    return cost;
  }
  if(target?.kind==="gearTier")return gearResourceRoutes(cost,id=>upgradeStockValue(id),id=>state.itemReferences.get(id));
  if(target?.kind!=="yellowStars")return cost||null;
  const character=state.characters.find(item=>item.id===target.id);
  const mappedIds=[cost?.yellowStarShardItemId,character?.yellowStarShardItemId].filter(value=>typeof value==="string");
  const shardItemId=new Set(mappedIds).size===1?mappedIds[0]:null;
  return resolveYellowStarShardCost(cost,{shardItemId,
    inventory:inventoryWithManualDeclarations()});
}
function loadLocal(namespace){
  if(!SESSION_NAMESPACE_RX.test(String(namespace||"")))return;
  state.storageNamespace=namespace;
  try{
    const saved=JSON.parse(localStorage.getItem(STORAGE_KEY+":"+namespace)||"{}");
    if(Array.isArray(saved.skipped))state.skipped=new Set(saved.skipped.filter(id=>typeof id==="string"));
    if(saved.stock&&typeof saved.stock==="object"&&!Array.isArray(saved.stock))state.stock=saved.stock;
    if(Array.isArray(saved.history))state.history=saved.history.slice(-500);
    state.personal=normalizePersonalChoices(saved.personal);
    if(["points","steps","efficiency","feasible"].includes(saved.recommendationPriority))state.recommendationPriority=saved.recommendationPriority;
    if(["strategic","points","steps","efficiency","feasible"].includes(saved.strategyCriterion))state.strategyCriterion=saved.strategyCriterion;
    if(saved.strategyTargets&&typeof saved.strategyTargets==="object")state.strategyTargets=saved.strategyTargets;
    if(saved.soloTargets&&typeof saved.soloTargets==="object")state.soloTargets=saved.soloTargets;
    if(saved.strategyBudgets&&typeof saved.strategyBudgets==="object")state.strategyBudgets=Object.fromEntries(
      Object.entries(saved.strategyBudgets).filter(([id,n])=>/^[A-Za-z0-9:_-]{1,120}$/.test(id)&&Number.isSafeInteger(n)&&n>=0));
  }catch{state.skipped=new Set();state.stock={};state.history=[];}
}
function saveLocal(){
  if(!state.storageNamespace||!SESSION_NAMESPACE_RX.test(state.storageNamespace))return;
  try{localStorage.setItem(STORAGE_KEY+":"+state.storageNamespace,JSON.stringify({skipped:[...state.skipped],stock:state.stock,history:state.history.slice(-500),recommendationPriority:state.recommendationPriority,strategyCriterion:state.strategyCriterion,strategyTargets:state.strategyTargets,soloTargets:state.soloTargets,strategyBudgets:state.strategyBudgets,personal:state.personal}));}
  catch{banner("Les réglages locaux ne peuvent pas être enregistrés dans ce navigateur.","warning");}
}
function clearPersonalState(){
  state.balances={};state.balanceStatus="idle";
  state.personalGeneration++;state.detailRefreshEpoch=0;state.eventsEnRetrievedAt=null;
  rewardReferenceQueue.clear();rewardReferenceAttempted.clear();
  clearSessionRosterSnapshot();state.storageNamespace=null;state.eligibility=null;state.eventsEn=[];state.eventsFr=[];state.roster=null;state.rosterRetrievedAt=null;state.rosterResolved=false;state.rosterStale=false;state.rosterAgeMs=null;state.inventory=null;state.inventoryReason=null;state.inventoryTypes={};
  state.recommendationPriority="points";state.strategyTargets={};state.soloTargets={};state.strategyBudgets={};state.strategyBudgetDrafts={};state.strategyBudgetResource="SC";state.strategyCriterion="strategic";state.strategyCandidateScope=null;state.strategyDiscoveryLimit=72;state.strategyDiscoveryJob=null;state.strategyCostRevision=0;state.skipped=new Set();state.stock={};state.history=[];state.details.clear();state.rewardDetails.clear();state.personalRequests.clear();state.upgradeCosts.clear();state.upgradeCostRequests.clear();state.upgradeCostFailures.clear();state.manualStock.clear();state.itemReferences.clear();state.itemReferenceRequests.clear();manualInventoryRevision++;
  invalidatePersonalAnalysis();state.personal=normalizePersonalChoices(null);state.personalOptions.clear();state.selectedId=null;state.analysis=null;state.observations=[];state.drafts={};state.initialEventId=null;
  $("selected-event").hidden=true;$("event-list-view").hidden=false;
}
function banner(message,kind="warning"){
  const box=el("p",kind,message);$("connection").replaceChildren(box);
}
function scrollImmediately(top){
  const root=document.documentElement,previous=root.style.scrollBehavior;
  root.style.scrollBehavior="auto";window.scrollTo(0,top);
  requestAnimationFrame(()=>{root.style.scrollBehavior=previous;});
}
async function loadCatalog(){
  state.catalogStatus="loading";
  const load=async path=>{const response=await fetch(CATALOG_BASE+path,{cache:"force-cache",mode:"cors"});if(!response.ok)throw new Error("catalog-unavailable");return response.json();};
  const loadResourceCatalog=async()=>{
    const response=await fetch(RESOURCE_CATALOG_URL,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
    if(!response.ok)throw new Error("catalog-unavailable");
    return response.json();
  };
  try{
    const [catalog,traits,eventTraits,resourceData,nameData,officialTraits,history,teams,modeEvidence,replacements,policy,officialTeams]=await Promise.all([
      load("msf-characters.json"),load("dd-character-traits.json"),load("dd-event-character-traits.json"),
      loadResourceCatalog().catch(()=>({items:[]})),
      api({resource:"character-names"}).catch(()=>({characters:[]})),load("dd-official-traits.json").catch(()=>({traits:[]})),
      load("msf-release-history.json").catch(()=>null),load("team-recommendations.json").catch(()=>null),
      load("msf-codex-mode-evidence.json").catch(()=>null),load("msf-mode-replacements.json").catch(()=>null),
      fetch("/admin/events-planner/data/strategic-policy.json",{cache:"no-store"}).then(r=>r.ok?r.json():null).catch(()=>null),load("teams.json").catch(()=>[])
    ]);
    state.strategicPolicy=policy?.version===1?policy:null;
    state.strategicProfiles=buildStrategicProfiles(history,teams,state.strategicPolicy,modeEvidence,replacements);
    state.resourceCatalog=Array.isArray(resourceData?.items)?resourceData.items:[];
    state.traitCatalog=Array.isArray(officialTraits?.traits)?officialTraits.traits:[];
    const officialCharacters=new Map((Array.isArray(nameData?.characters)?nameData.characters:[])
      .filter(item=>typeof item?.id==="string"&&typeof item?.nameEn==="string")
      .map(item=>[item.id,item]));
    const regular=traits?.characters||{},special=eventTraits?.characters||{};
    state.catalogStatus="available";
    state.characters=(Array.isArray(catalog)?catalog:[]).filter(item=>item?.id&&item.player_Character===true).map(item=>({
      id:item.id,...resolveCharacterNames(item,officialCharacters.get(item.id)),
      ...(typeof officialCharacters.get(item.id)?.yellowStarShardItemId==="string"?
        {yellowStarShardItemId:officialCharacters.get(item.id).yellowStarShardItemId}:{}),
      portrait:item.portraitUrl||null,traitsKnown:Array.isArray(officialCharacters.get(item.id)?.traits)||Array.isArray(regular[item.id]),
      traits:[...new Set([...(regular[item.id]||[]),...(special[item.id]||[]),...(officialCharacters.get(item.id)?.traits||[])])]
    }));
    state.teamAliases=teamAliases(officialTeams,state.characters,state.traitCatalog);
  }catch{state.catalogStatus="failed";/* Preserve the last available catalogue. */}
}
async function loadCalendar(){
  try{
    const response=await fetch(CATALOG_BASE+"evenements-snapshot.json",{cache:"no-store",mode:"cors"});
    if(!response.ok)throw new Error("catalog-unavailable");
    const installed=installCalendarSnapshot(await response.json());
    state.calendarEvents=installed.events;state.calendarError=null;
    return installed;
  }catch(error){state.calendarEvents=[];state.calendarError=error;return null;}
}
function syncPlannerFocus(){
  document.body.classList.toggle("planner-focused",state.tab==="events"&&!$("selected-event").hidden);
}
function setTab(name){
  if(!["todo","events","rewards","stock"].includes(name))return;
  if(name!=="events"&&state.strategySearchWorker){state.strategySearchWorker.cancel();state.strategySearchWorker=null;state.strategySearchRequestId++;}
  state.tab=name;syncPlannerFocus();
  document.querySelectorAll(".planner-tabs [role=tab]").forEach(button=>{
    const active=button.dataset.tab===name;button.setAttribute("aria-selected",String(active));button.tabIndex=active?0:-1;
  });
  document.querySelectorAll(".tab-panel").forEach(panel=>panel.hidden=panel.id!=="panel-"+name);

  if(name==="todo")renderTodo();
  if(name==="rewards")renderRewardSearch();
  if(name==="stock")renderStock();
}
function eligibilityAvailable(){
  return state.eligibility?.status==="complete"&&
    (!Number.isFinite(state.eligibility.validUntil)||Date.now()<=state.eligibility.validUntil);
}
function calendarSelection(filter="current",informative=true){
  // Classify public metadata first. Personal progress only enriches the result.
  const selected=selectCalendar({catalog:state.calendarEvents,eligibility:state.eligibility,
    now:Date.now(),mode:filter,informative});
  const personal=new Map(state.eventsFr.map(event=>[String(event.id),event]));
  const enrich=event=>({...mergeCalendarEvent(event,personal.get(String(event.id))),
    calendarStatus:event.calendarStatus,calendarEligibility:event.calendarEligibility,
    completed:event.completed,calendarVariantKind:event.calendarVariantKind,
    ...(event.calendarVariants?{calendarVariants:event.calendarVariants.map(v=>mergeCalendarEvent(v,personal.get(String(v.id))))}:{})});
  return {...selected,groups:Object.fromEntries(Object.entries(selected.groups).map(([key,rows])=>[key,rows.map(enrich)])),
    objectiveEvents:selected.objectiveEvents.map(event=>mergeCalendarEvent(event,personal.get(String(event.id))))};
}
function calendarView(filter="current"){return calendarSelection(filter).groups;}
function activeEvents(){return Object.values(calendarSelection("current",false).groups).flat();}
function plannerFeederEvents(language){
  const ids=new Set(calendarSelection("current",false).objectiveEvents.map(event=>String(event.id)));
  return (language==="en"?state.eventsEn:state.eventsFr).filter(event=>ids.has(String(event.id)));
}
function canAnalyze(id){
  const selection=selectCalendar({catalog:state.calendarEvents,eligibility:state.eligibility,
    now:Date.now(),mode:"all",informative:false});
  return selection.allowed.has(String(id))&&
    (Object.values(selection.groups).flat().some(event=>String(event.id)===String(id))||
      selection.objectiveEvents.some(event=>String(event.id)===String(id)));
}
function localizedCalendarEvent(id,language="fr"){
  const catalog=state.calendarEvents.find(item=>String(item.id)===String(id))||null;
  if(!catalog)return null;
  const personal=getEvent(id,language);
  return mergeCalendarEvent(catalog,personal,language);
}
function rewardsFrom(event){
  const objective=milestoneObjective(event),tiers=objective?.tiers||{},rewards={};
  for(const [tier,row] of Object.entries(tiers)){
    const entries=row?.rewards?.allOf||row?.rewards?.anyOf||[];
    rewards[tier]=entries.map(item=>({itemId:item?.item?.id||item?.id,quantity:Number(item?.quantity)||0})).filter(item=>item.itemId);
  }
  return rewards;
}
function buildObservations(){
  state.observations=activeEvents().map(event=>{
    const source=getEvent(event.id,"en")||event;
    return observeEvent(source,state.rewardDetails.get(String(event.id))||rewardsFrom(event));
  });
  for(const resource of Object.keys(state.stock)){
    if(state.stock[resource]?.ledger)state.stock[resource].ledger=refreshResource(state.stock[resource].ledger,resource,state.observations);
  }
  saveLocal();
}
function inventoryValue(resource){
  const itemId=RESOURCES[resource]?.itemId;
  if(!state.inventory||!itemId||!Object.hasOwn(state.inventory,itemId))return null;
  return state.inventory[itemId];
}
function inventoryItemId(row){
  const item=row?.item;
  return typeof item==="string"?item:typeof item?.id==="string"?item.id:typeof row?.id==="string"?row.id:null;
}
function inventoryRows(row){return Array.isArray(row?.data)?row.data:[];}
function installInventoryResult(type,result){
  manualInventoryRevision++;state.strategyCandidateScope=null;
  if(result?.error){
    if(["SHARD","GEAR","ABILITY_MATERIAL"].includes(type)){
      state.inventoryTypes[type]={error:result.error,rows:[],retrievedAt:null,asOf:null,cache:null};
      return;
    }
    const previous=state.inventoryTypes[type];
    state.inventoryTypes[type]=previous?.rows?{...previous,refreshError:result.error}:{error:result.error,rows:[],retrievedAt:null,asOf:null,cache:null};
    return;
  }
  const rows=inventoryRows(result);
  state.inventoryTypes[type]={rows,retrievedAt:result.retrievedAt||null,asOf:result.upstream?.asOf||null,
    unchanged:Boolean(result.upstream?.unchanged),cache:result.cache||null,error:null};
  for(const item of rows){
    const id=inventoryItemId(item),quantity=normalizeInventoryQuantity(item?.quantity);
    if(id&&quantity!==null)state.inventory[id]=quantity;
  }
}
function stockEstimate(resource){
  const ledger=state.stock[resource]?.ledger;if(!ledger)return null;
  const estimate=estimateResource(ledger);
  const progressUnknown=state.observations.some(event=>(event.unknownCounters||[]).some(counter=>counter.resource===resource));
  return progressUnknown?{...estimate,value:Number(ledger.declared)||0,source:"declared",spentSince:null,earnedSince:null,dataUnavailable:true}:estimate;
}
function effectiveStock(){
  const used=[...new Set([...resourcesInUse(state.observations,[...state.skipped]),"GOLD","CORE"])];
  return Object.fromEntries(used.map(key=>{
    const balance=state.balances[key==="GOLD"?"SC":key==="CORE"?"HC":key];
    if(balance)return [key,{value:balance.quantity,source:"declared"}];
    const apiValue=inventoryValue(key);
    const saved=stockEstimate(key);
    if(apiValue!==null)return [key,{value:apiValue,source:"api"}];
    if(saved)return [key,saved];
    return [key,null];
  }).filter(([,value])=>value?.value!=null));
}
function currentAnalysis(){
  if(!state.selectedId||!canAnalyze(state.selectedId))return null;
  const detail=state.details.get(String(state.selectedId))||{};
  const listedEn=getEvent(state.selectedId,"en");
  const newerList=Number.isFinite(Date.parse(state.eventsEnRetrievedAt||""))&&
    (!Number.isFinite(Date.parse(detail.enRetrievedAt||""))||Date.parse(state.eventsEnRetrievedAt)>=Date.parse(detail.enRetrievedAt));
  const eventEn=withPersonalScoring(detail.en||listedEn,
    newerList?[listedEn,detail.progressSource]:[detail.progressSource,listedEn],
    {preferSources:newerList});
  const eventFr=detail.fr||getEvent(state.selectedId,"fr");
  if(!eventEn)return null;
  if(isCommandCenterWrapper(eventEn))return commandPlanningData(eventEn).analysis;
  return analyzeMilestoneEvent({eventEn,eventFr,roster:state.roster||[],rosterKnown:Array.isArray(state.roster),characters:state.characters,traitCatalog:state.traitCatalog,teamAliases:state.teamAliases,resourceCatalog:state.resourceCatalog,stock:effectiveStock()});
}
function appendEventCardProgress(copy,event){
  if(isCommandCenterWrapper(event)){
    const now=Math.floor(Date.now()/1000),wrapperEn=getEvent(event.id,"en")||event,feeders=commandCenterFeeders(wrapperEn,plannerFeederEvents("en"),now),tiersById={},localizedById={};
    for(const item of [wrapperEn,...feeders]){
      const id=String(item.id),detail=state.details.get(id)?.fr,tiers=commandCenterTiersFromDetail(detail||getEvent(id,"fr")||item);
      if(tiers)tiersById[id]=tiers;localizedById[id]=detail||getEvent(id,"fr")||item;
    }
    const summary=buildCommandCenter(event,feeders,tiersById,now,localizedById),reward=summary.rewards,box=el("span","event-card__progress");
    box.setAttribute("aria-label","Progression personnelle");
    if(reward.points!==null)box.append(el("span","",`${reward.tierCount===null?"Palier ":"Palier "}${reward.completedTier===null?"?":fmt(reward.completedTier)}${reward.tierCount===null?"":"/"+fmt(reward.tierCount)} · ${pointCount(reward.points)}`));
    const nextTier=(reward.tiers||[]).find(tier=>tier.reached!==true);
    if(typeof reward.points==="number"&&Number.isFinite(reward.points)&&typeof nextTier?.goal==="number"&&Number.isFinite(nextTier.goal)&&nextTier.goal>0){
      const percent=Math.max(0,Math.min(100,Math.round(reward.points/nextTier.goal*100))),track=el("span","event-card__progress-track"),fill=el("span","event-card__progress-bar");
      track.setAttribute("role","progressbar");track.setAttribute("aria-label","Progression du poste de commandement");track.setAttribute("aria-valuemin","0");track.setAttribute("aria-valuemax","100");track.setAttribute("aria-valuenow",String(percent));
      fill.style.width=percent+"%";track.append(fill);box.append(track);
    }
    if(reward.pointsAvailable!==null&&reward.pointsAvailable>0)box.append(el("span","",`Objectifs en cours : +${pointCount(reward.pointsAvailable)}${reward.reachableTier!==null?` → palier ${fmt(reward.reachableTier)}`:""}`));
    else if(summary.openLines>0)box.append(el("span","",`${fmt(summary.openLines)} objectif(s) à faire ou vérifier`));
    if(summary.claimableCount>0)box.append(el("span","",`${fmt(summary.claimableCount)} récompense(s) à récupérer`));
    if(box.childNodes.length)copy.append(box);
    return;
  }
  if(event?.milestone?.type==="alliance"){
    copy.append(el("span","alliance-progress-unavailable","Scopely ne permet pas le suivi des évents d’alliance"));
    return;
  }
  const progressSources=[...(Array.isArray(event?.brackets)?event.brackets:[]),...(Array.isArray(event?.[event?.type]?.brackets)?event[event.type].brackets:[]),...(Array.isArray(event?.milestone?.brackets)?event.milestone.brackets:[])];
  const progress=progressSources.map(row=>row?.objective?.progress||row?.objective?.contribution).find(value=>value&&typeof value==="object")||null;
  const capped=Array.isArray(event?.milestone?.scoring?.cappedScorings)?event.milestone.scoring.cappedScorings:[];
  const knownRows=capped.filter(row=>typeof row?.soFar==="number"&&Number.isFinite(row.soFar));
  const score=typeof progress?.points==="number"&&Number.isFinite(progress.points)?progress.points:
    capped.length>0&&knownRows.length===capped.length?knownRows.reduce((total,row)=>total+row.soFar,0):null;
  const partialPoints=score===null&&knownRows.length>0?knownRows.reduce((total,row)=>total+row.soFar,0):null;
  const goal=typeof progress?.goal==="number"&&Number.isFinite(progress.goal)&&progress.goal>0?progress.goal:null;
  const claims=[...(Array.isArray(progress?.claimableTiers)?progress.claimableTiers:[]),...(Array.isArray(progress?.claimableTiersPremium)?progress.claimableTiersPremium:[])];
  const hasProgress=score!==null||partialPoints!==null||typeof progress?.completedTier==="number"&&Number.isFinite(progress.completedTier)||claims.length>0;
  if(!hasProgress)return;
  const box=el("span","event-card__progress");box.setAttribute("aria-label","Progression personnelle");
  if(score!==null){
    box.append(el("span","",goal?`${fmt(score)} / ${pointCount(goal)}`:`${pointCount(score)}`));
    if(goal){const track=el("span","event-card__progress-track"),bar=el("span","event-card__progress-bar");track.setAttribute("role","progressbar");track.setAttribute("aria-label","Progression de l’objectif");track.setAttribute("aria-valuemin","0");track.setAttribute("aria-valuemax",String(goal));track.setAttribute("aria-valuenow",String(Math.min(score,goal)));bar.style.width=`${Math.max(0,Math.min(100,Math.round(score/goal*100)))}%`;track.append(bar);box.append(track);}
  }else if(partialPoints!==null)box.append(el("span","",`${pointCount(partialPoints)} recensés · total incomplet`));
  if(progress?.completedTier!=null&&typeof progress.completedTier==="number"&&Number.isFinite(progress.completedTier))box.append(el("span","",`Dernier palier terminé : ${fmt(progress.completedTier+(Number(progress.completionOffset)||0))}`));
  if(claims.length)box.append(el("span","",`${new Set(claims).size} palier(s) à récupérer`));
  copy.append(box);
}
function isAllianceCalendarEvent(event){
  return event?.milestone?.type==="alliance"||event?.milestoneType==="alliance";
}
function renderEventCard(event,categoryLabel){
  const id=String(event.id),localized=localizedCalendarEvent(id,"fr")||event,card=el("article","ev-card planner-event-card");
  card.dataset.eventId=id;card.setAttribute("aria-current",String(id===String(state.selectedId)));
  const command=event.type==="milestone"&&event.locationHints?.includes("lohub_wrapper");
  const candidates=command?[event.icon]:[event.cardArt,event.popupArt,...(Array.isArray(event.hubArt)?event.hubArt:[]),event.icon];
  const imageUrl=candidates.find(url=>typeof url==="string"&&/^https:\/\/assets\.marvelstrikeforce\.com\/(?:key_art|imgs)\/[\w.%-]+\.(?:png|jpg|jpeg|webp)$/i.test(url))||"";
  const cover=el("div","ev-cover"+(command?" ev-cover--command":"")+(!imageUrl?" ev-cover--placeholder":""));
  const fallback=el("span","ev-cover-fallback",({milestone:"🏆",episodic:"⚔️",pickYourPoison:"🔥"})[event.type]||"✦");
  fallback.hidden=Boolean(imageUrl);cover.append(fallback);
  if(imageUrl){const image=el("img",command?"ev-command-icon":imageUrl.includes("/imgs/")?"ev-icon-img":"");image.alt="";image.loading="lazy";image.decoding="async";image.src=imageUrl;
    image.addEventListener("error",()=>{image.remove();fallback.hidden=false;cover.className+=" ev-cover--placeholder";},{once:true});cover.append(image);}
  const copy=el("div","ev-card-copy"),top=el("div","ev-card-top");top.append(el("span","ev-category",categoryLabel));
  if(event.type==="milestone")top.append(el("span","ev-scope",event.milestone?.type==="alliance"?"Alliance":"Solo"));
  if(event.calendarVariantKind==="tiers")top.append(el("span","ev-tier-tag",`${event.calendarVariants.length} paliers`));
  if(event.completed===true)top.append(el("span","ev-completed-tag","Objectifs terminés"));
  copy.append(top,el("h3","",displayName(localized)));
  const subtitle=stripTags(localized.subName||localized.details||"");if(subtitle)copy.append(el("p","ev-sub",subtitle));
  appendEventCardProgress(copy,event);
  const eventStatus=event.calendarStatus||"current",timeTarget=eventStatus==="future"?Number(event.startTime):Number(event.endTime);
  const left=secondsRemaining(timeTarget);
  copy.append(el("div","ev-dates",`${eventDate(event.startTime)} → ${eventDate(event.endTime)}`));
  const relativeText=event.completed===true?"Objectifs terminés":left===null?"Date inconnue":eventStatus==="future"&&left>0?`Commence dans ${durationLabel(left)}`:left<=0?"Terminé":`Fin dans ${durationLabel(left)}`;
  const actions=el("div","ev-card-actions"),relative=el("span","ev-relative",relativeText);
  const select=el("button","ev-detail-btn","Analyser");select.type="button";select.dataset.action="select";select.dataset.eventId=id;
  if(event.calendarEligibility!=="eligible"){select.disabled=true;top.append(el("span","ev-scope","Éligibilité à confirmer"));}
  const skip=el("button","planner-skip-button button-ignore","Ignorer");skip.type="button";skip.dataset.action="skip";skip.dataset.eventId=id;skip.setAttribute("aria-label","Ignorer "+displayName(event));
  relative.dataset.timeTarget=String(timeTarget);relative.dataset.timeStatus=eventStatus;
  actions.append(relative,select,skip);copy.append(actions);card.append(cover,copy);
  const allianceNotice=copy.querySelector(".alliance-progress-unavailable");
  if(allianceNotice)card.append(allianceNotice);
  return card;
}
function renderEvents(){
  const groups=calendarView(state.eventFilter),events=Object.values(groups).flat();
  const groupedFeederIds=new Set(events.filter(isCommandCenterWrapper)
    .flatMap(wrapper=>commandCenterFeeders(wrapper,plannerFeederEvents("fr")).map(feeder=>String(feeder.id))));
  const visible=events.filter(event=>!state.skipped.has(String(event.id))&&!groupedFeederIds.has(String(event.id)));
  const alliances=visible.filter(isAllianceCalendarEvent);
  const ignored=events.filter(event=>state.skipped.has(String(event.id))).length;
  const filterLabel=({current:"en cours",upcoming:"à venir",past:"terminés",all:"toutes les périodes"})[state.eventFilter]||"en cours";
  $("event-list-view").querySelector(".section-heading h2").textContent=state.eventFilter==="all"?"Tous les événements":`Événements ${filterLabel}`;
  document.querySelectorAll("[data-event-filter]").forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.eventFilter===state.eventFilter)));
  $("event-count").textContent=state.calendarError||!eligibilityAvailable()?"Calendrier indisponible · liste masquée":
    `${visible.length} événement${visible.length===1?"":"s"} ${visible.length===1?"affiché":"affichés"} · ${ignored} ignoré${ignored===1?"":"s"} · ${filterLabel}`;
  const list=$("events-list");list.replaceChildren();
  if(state.calendarError){list.append(el("div","empty-card","Le calendrier LoSP n’a pas pu être chargé. La liste des événements reste masquée."));}
  else if(!eligibilityAvailable()){list.append(el("div","empty-card","Éligibilité personnelle indisponible ou périmée. Actualise les événements pour reprendre la planification."));}
  else if(!visible.length){list.append(el("div","empty-card",events.length?"Tous les événements de cette période sont ignorés.":`Aucun événement n’est ${filterLabel}.`));}
  for(const group of calendarGroups){
    const entries=(groups[group.key]||[]).filter(event=>!state.skipped.has(String(event.id))&&
      !groupedFeederIds.has(String(event.id))&&!isAllianceCalendarEvent(event));
    if(!entries.length)continue;
    const section=el("section","ev-calendar-group"),head=el("div","ev-calendar-group-head");
    head.append(el("h3","ev-calendar-group-title",group.icon+" "+group.label),el("span","ev-calendar-group-count",entries.length));
    const grid=el("div","ev-grid");
    for(const event of entries)grid.append(renderEventCard(event,group.label));
    section.append(head,grid);list.append(section);
  }
  if(alliances.length){
    const section=el("details","ev-alliance-group"),grid=el("div","ev-grid");
    section.append(el("summary","","Événements d’alliance · "+alliances.length));
    for(const event of alliances)grid.append(renderEventCard(event,"Alliance"));
    section.append(grid);list.append(section);
  }
  const skippedList=$("skipped-list");skippedList.replaceChildren();
  const skipped=events.filter(event=>state.skipped.has(String(event.id)));
  if(!skipped.length){skippedList.append(el("p","muted","Aucun événement ignoré."));}
  for(const event of skipped){
    const row=el("div","event-card");row.append(el("span","",displayName(getEvent(event.id,"fr")||event)));
    const inspect=el("button","ev-detail-btn","Analyser");inspect.type="button";inspect.dataset.action="select";inspect.dataset.eventId=String(event.id);
    inspect.disabled=event.calendarEligibility!=="eligible";
    const restore=el("button","small-button button-restore","Réintégrer");restore.type="button";restore.dataset.action="restore";restore.dataset.eventId=String(event.id);
    row.append(inspect,restore);skippedList.append(row);
  }
  if(state.selectedId&&!events.some(event=>String(event.id)===String(state.selectedId))){state.selectedId=null;$("selected-event").hidden=true;$("event-list-view").hidden=false;}
}
function statusTag(status){const labels={done:"Terminé confirmé",doable:"Faisable gratuitement",resource:"Ressource à prévoir",blocked:"Personnages à améliorer",unknown:"Progression ou faisabilité inconnue"};return labels[status]||"Données indisponibles";}
function modeLabelFr(mode){
  const labels={raid:"Raid",war:"Guerre",arena:"Arène",blitz:"Choc",crucible:"Épreuve cosmique",rta:"Arène en temps réel",campaign:"Campagne",battleworld:"Battleworld",dimensionArena:"Arène dimensionnelle",countdownGroel:"Compte à rebours de Groël",any:"combat"};
  return labels[mode]||null;
}
function characterNameFr(character){
  const entry=state.characters.find(item=>String(item.id)===String(character?.id));
  const supplied=typeof character?.name==="string"&&character.name!==character.id?character.name:null;
  return entry?.nameFr||character?.nameFr||entry?.nameEn||character?.nameEn||supplied||"Nom du personnage indisponible";
}
function objectiveLabelFr(action){
  const french=String(action.label||"").trim(),english=String(action.labelEn||"").trim();
  if(french&&(french!==english||/^(?:Combattre|Dépenser|Défendre|Terminer|Éliminer|Jouer|Connexion|Améliorer|Utiliser|Récupérer|Obtenir|Gagner)\b/i.test(french)))
    return french.replace(/\bblitz\b/gi,"Choc");
  if(action.kind==="login")return "Connexion quotidienne";
  if(action.kind==="free")return "Récupérer l’offre gratuite";
  if(action.kind==="fight"){
    const modes=(action.modes||[]).map(modeLabelFr).filter(Boolean);
    if(!modes.length&&modeLabelFr(action.mode))modes.push(modeLabelFr(action.mode));
    const modeText=modes.length?" en "+modes.join(" et "):" dans un mode de jeu admissible";
    const subject=action.character?.id?" avec "+characterNameFr(action.character):
      (action.subject?.type==="trait"||action.subject?.type==="team")?" avec une équipe remplissant les critères":" avec un personnage admissible";
    const req=action.requirements||{},conditions=[];
    if(Number.isFinite(req.yellowStars))conditions.push(req.yellowStars+" étoiles jaunes");
    if(Number.isFinite(req.redStars))conditions.push(req.redStars+" étoiles rouges");
    if(Number.isFinite(req.gearTier))conditions.push("équipement "+req.gearTier);
    if(Number.isFinite(req.level))conditions.push("niveau "+req.level);
    return "Effectuer des combats"+modeText+subject+(conditions.length?" ("+conditions.join(", ")+")":"");
  }
  if(action.kind==="mode"){
    const modes=(action.modes||[]).map(modeLabelFr).filter(Boolean);
    if(!modes.length&&modeLabelFr(action.mode))modes.push(modeLabelFr(action.mode));
    return modes.length?"Effectuer des combats de "+modes.join(" et "):"Effectuer un combat dans le mode indiqué par l’événement";
  }
  if(action.kind==="spend"||action.kind==="spendEnergy"){
    const resource=action.resourceLabel||"la ressource indiquée";
    return action.kind==="spendEnergy"?"Utiliser l’énergie requise ("+resource+")":"Dépenser "+resource;
  }
  if(action.kind==="external")return "Action liée à une offre ou à un achat; progression non estimée";
  if(action.kind==="upgrade")return "Améliorer un personnage éligible selon les conditions de l’événement";
  return "Objectif à vérifier · libellé français indisponible";
}
function rosterRequirementText(code,reason){
  const have=Number.isFinite(reason?.have)?reason.have:null,need=Number.isFinite(reason?.need)?reason.need:null;
  if(code==="yellowStars"||code==="redStars"){
    const label=code==="yellowStars"?"étoiles jaunes":"étoiles rouges";
    return have===null||need===null?"Prérequis de "+label+" non rempli.":have+"/"+need+" "+label+" · "+Math.max(0,need-have)+" supplémentaire(s) nécessaire(s)";
  }
  if(code==="gearTier")return have===null||need===null?"Palier d’équipement requis indisponible.":"Équipement : palier "+have+"/"+need;
  if(code==="level")return have===null||need===null?"Niveau requis indisponible.":"Niveau : "+have+"/"+need;
  return null;
}
function reasonLabel(code){const labels={unknownName:"Personnage non identifié",unknownTrait:"Trait à identifier",ambiguousName:"Nom de personnage ambigu",unknownResource:"Ressource non reconnue",unknownIon:"Ion ISO-8 non reconnu",unknownMode:"Mode de jeu non reconnu",unknownForm:"Condition non interprétée",multiMethod:"Plusieurs actions combinées",meta:"Points portés par un sous-événement",earn:"Gain non calculable"};return labels[code]||"Données nécessaires indisponibles";}
function unparsedObjectiveLabel(item){
  if(item?.label&&item?.label!==item?.labelEn)return item.label;
  return "Objectif à vérifier · "+reasonLabel(item?.reason);
}
function objectiveGroup(action){
  if(action.character?.id)return {key:"character:"+action.character.id,label:characterNameFr(action.character),portrait:action.character.portrait||null};
  if(action.subject?.type==="trait"||action.subject?.type==="team")return {key:"team:"+String(action.mode||"general"),label:"Équipe · "+(modeLabelFr(action.mode)||"actions associées"),portrait:null};
  if(action.mode&&action.mode!=="any")return {key:"mode:"+action.mode,label:"Actions · "+(modeLabelFr(action.mode)||"mode de jeu"),portrait:null};
  return {key:"general",label:"Actions générales",portrait:null};
}
function renderObjectiveGroups(rows,target){
  const groups=new Map();
  for(const action of rows){const meta=objectiveGroup(action);if(!groups.has(meta.key))groups.set(meta.key,{...meta,actions:[]});groups.get(meta.key).actions.push(action);}
  for(const group of groups.values()){
    const completed=group.actions.filter(action=>action.status==="done"),remaining=group.actions.filter(action=>action.status!=="done");
    const card=el("details","objective-group");card.open=remaining.length>0&&group.actions.length<=4;
    const summary=el("summary","objective-group-summary");
    if(group.portrait)addSafeImage(summary,group.portrait,"objective-group-portrait",group.label);
    summary.append(el("strong","",group.label),el("span","objective-group-count",remaining.length+" à faire ou vérifier · "+completed.length+" terminé"+(completed.length===1?"":"s")));card.append(summary);
    const content=el("div","objective-group-content");
    if(remaining.length){const list=el("ul","action-list");for(const action of remaining)addActionRow(list,action,{portrait:false});content.append(list);}
    if(completed.length){const done=el("details","objective-completed");done.append(el("summary","objective-completed-summary","Terminés confirmés · "+completed.length));const list=el("ul","action-list");for(const action of completed)addActionRow(list,action,{portrait:false});done.append(list);content.append(done);}
    card.append(content);target.append(card);
  }
}
function hasCompleteTierRewards(event){
  const tiers=commandCenterTiersFromDetail(event);
  return Boolean(tiers&&Object.keys(tiers).length&&Object.values(tiers).every(tier=>Array.isArray(tier.rewards)));
}
function saveDetailBudget(){
  try{sessionStorage.setItem(DETAIL_BUDGET_KEY,JSON.stringify([...state.detailRequestIds].slice(-DETAIL_BUDGET_MAX)));}catch{}
}
function loadPersonalDetail(id,{refresh=false,frenchOnly=false}={}){
  const key=String(id),listed=getEvent(key,"fr");
  const cached=state.details.get(key);
  if(!refresh&&cached&&Date.now()-cached.loadedAt<300000&&(frenchOnly||cached.fullLanguage))return Promise.resolve(cached);
  refresh=refresh||state.detailRefreshEpoch>0||Boolean(cached);
  const existing=state.details.get("loading:"+key);if(existing)return existing;
  if(!state.detailRequestIds.has(key)&&state.detailRequestIds.size>=DETAIL_BUDGET_MAX)
    return Promise.resolve({fr:listed,detailLimitReached:true});
  state.detailRequestIds.add(key);saveDetailBudget();
  const generation=state.personalGeneration;
  const refreshParam=refresh?{refresh:"1"}:{};
  const task=Promise.all([frenchOnly?Promise.resolve({data:cached?.en||getEvent(key,"en")}):
    personalApi({resource:"detail",eventId:key,lang:"en",...refreshParam}),
    personalApi({resource:"detail",eventId:key,lang:"fr",...refreshParam})]).then(([english,french])=>{
    if(generation!==state.personalGeneration)return {superseded:true};
    const pair={en:english.error?getEvent(key,"en"):english.data,
      fr:french.error?listed:french.data,progressSource:!french.error?french.data:null,
      enRetrievedAt:english.retrievedAt||state.eventsEnRetrievedAt||null,fullLanguage:!frenchOnly,loadedAt:Date.now(),...(english.error||french.error?{error:english.error||french.error}:{})};
    if(pair.error&&cached)return {...cached,error:pair.error};
    state.details.set(key,pair);invalidatePersonalAnalysis();
    if(pair.fr)state.rewardDetails.set(key,rewardsFrom(pair.fr));
    return pair;
  }).finally(()=>{if(state.details.get("loading:"+key)===task)state.details.delete("loading:"+key);});
  state.details.set("loading:"+key,task);return task;
}
async function loadCommandCenterDetails(id,options={}){
  const key=String(id),wrapperEn=getEvent(key,"en")||getEvent(key,"fr"),wrapperFr=getEvent(key,"fr");
  if(!isCommandCenterWrapper(wrapperEn))return {fr:wrapperFr};
  const feeders=commandCenterFeeders(wrapperEn,plannerFeederEvents("en"),Date.now()/1000);
  const candidates=[wrapperEn,...feeders];
  const generation=state.personalGeneration;
  const needed=candidates.filter(event=>{
    const loaded=state.details.get(String(event.id))?.fr;
    if(options.refresh)return true;
    if(loaded)return false;
    return isCommandCenterWrapper(event)?true:!hasAllObjectiveRewards(event);
  });
  let detailLimitReached=false;
  for(let offset=0;offset<needed.length;offset+=DETAIL_CONCURRENCY){
    const batch=needed.slice(offset,offset+DETAIL_CONCURRENCY),allowed=[];
    for(const item of batch){
      const eventId=String(item.id);
      if(!state.detailRequestIds.has(eventId)&&state.detailRequestIds.size>=DETAIL_BUDGET_MAX){detailLimitReached=true;continue;}
      if(!state.detailRequestIds.has(eventId)){state.detailRequestIds.add(eventId);saveDetailBudget();}
      allowed.push(eventId);
    }
    await Promise.all(allowed.map(eventId=>loadPersonalDetail(eventId,{...options,frenchOnly:true})));
    if(generation!==state.personalGeneration)return {superseded:true};
  }
  state.detailLimitReached=detailLimitReached;
  buildObservations();
  const loaded=state.details.get(key);
  return {fr:loaded?.fr||wrapperFr,error:loaded?.error||null,detailLimitReached};
}
async function loadSelectedDetail(id,options={}){
  const key=String(id),listed=getEvent(key,"fr"),listedEn=getEvent(key,"en");
  if(isCommandCenterWrapper(listedEn||listed))return loadCommandCenterDetails(key,options);
  const pair=await loadPersonalDetail(key,options);
  if(pair.fr)buildObservations();
  return pair;
}
let detailViewRequest=0;
async function showSelected(id,options={}){
  const viewRequest=++detailViewRequest;
  if(!canAnalyze(id))return;
  const reopening=!options.silent&&state.selectedId!==String(id)&&state.details.has(String(id))&&!state.refreshing;
  if(state.selectedId!==String(id))state.listScrollY=window.scrollY;
  state.selectedId=String(id);state.detailLoading=true;
  const root=$("selected-event");root.dataset.costsReady="false";$("event-list-view").hidden=true;root.hidden=false;syncPlannerFocus();
  if(!options.silent){root.replaceChildren();
  const bar=el("div","planner-detail-bar");
  const loading=el("div","loading-state");loading.setAttribute("role","status");loading.setAttribute("aria-live","polite");
  loading.append(el("span","loading-spinner"),el("span","","Récupération de la progression, des objectifs et des récompenses…"));
  root.append(bar,loading);scrollImmediately(0);}
  state.detailLimitReached=false;
  // Reopening a previously viewed event also refreshes its personal snapshot.
  // loadOverview clears the old details before returning to this view.
  if(reopening){await loadOverview({refreshRoster:true});return;}
  const pair=await loadSelectedDetail(id,options);
  if(pair.superseded||viewRequest!==detailViewRequest||state.selectedId!==String(id))return;
  if(options.silent&&pair.error){state.detailLoading=false;return;}
  state.detailLoading=false;
  const curated=state.calendarEvents.find(item=>String(item.id)===String(id))||null;
  const event=mergeCalendarEvent(curated,pair.fr||getEvent(id,"fr"));
  const fr=event||mergeCalendarEvent(curated,getEvent(id,"fr"));
  if(!event){root.replaceChildren(el("p","error","Les détails de cet événement n’ont pas été reçus."));return;}
  const analysis=currentAnalysis();state.analysis=analysis;
  renderSelected(event,fr,analysis,pair.error,options.silent);
  if(analysis?.supported)void loadOverviewCosts(analysis,String(id));
  if(pair.detailLimitReached&&!isCommandCenterWrapper(getEvent(id,"en")||event)){
    const target=isCommandCenterFeeder(getEvent(id,"en")||event)?"cette série":"cet événement";
    root.append(el("p","warning",`La fiche complète de ${target} n’a pas été chargée : limite de ${DETAIL_BUDGET_MAX} fiches détaillées dans cette session. Les informations déjà reçues restent affichées.`));
  }
if(state.tab==="stock")renderStock();
}
function returnToList(){
  ++detailViewRequest;state.detailLoading=false;state.selectedId=null;state.analysis=null;
  $("selected-event").replaceChildren();delete $("selected-event").dataset.eventId;
  $("selected-event").hidden=true;$("event-list-view").hidden=false;syncPlannerFocus();
  requestAnimationFrame(()=>scrollImmediately(state.listScrollY));
}
function addActionRow(list,action,{portrait=true}={}){
  const row=el("li","action-row"),name=objectiveLabelFr(action);
  const portraitSlot=el("span","action-row__portrait-slot");
  if(portrait)addSafeImage(portraitSlot,action.character?.portrait,"character-portrait",action.character?.name||"");
  row.append(portraitSlot);
  const copy=el("div","action-row__copy");copy.append(el("strong","",name),el("span","status status--"+action.status,statusTag(action.status)));
  const details=[];
  if(action.premium)details.push("Objectif associé au Passe Premium · indication fournie par le jeu");
  if(action.progressState==="unknown")details.push("Progression : données indisponibles");
  else if(Number.isFinite(action.progress)&&Number.isFinite(action.cap))details.push(fmt(action.progress)+" / "+pointCount(action.cap));
  if(action.remainingUnits!=null)details.push(fmt(action.soFarUnits)+" / "+fmt(action.capUnits)+" unités");
  if(action.kind==="login"&&action.remainingActions!=null&&action.loginResetWindows!=null){
    const remaining=action.remainingActions,windows=action.loginResetWindows;
    details.push(`${fmt(windows)} connexion${windows===1?"":"s"} restante${windows===1?"":"s"} estimée${windows===1?"":"s"}`);
    if(windows===0)details.push("La connexion d’aujourd’hui n’est pas fournie par le compteur.");
  }
  else if(action.fightsLeft!=null)details.push(actionCountLabel(action.fightsLeft,action.unit));
  else if(action.status==="unknown")details.push("Nombre d’actions restantes indéterminé");
  if(action.reason?.code){
    const rosterText=rosterRequirementText(action.reason.code,action.reason);
    if(rosterText)details.push(rosterText);
    else if(action.reason.code==="traitShort")details.push("Équipe : "+action.reason.have+"/"+action.reason.need+" personnages admissibles");
    else if(action.reason.code==="external")details.push("Objectif associé à une offre ou un achat; faisabilité hors jeu non vérifiée");
    else if(action.reason.code==="rosterUnavailable")details.push("Ton équipe n’est pas disponible; faisabilité inconnue");
    else if(action.reason.code==="noCharacter")details.push("Aucun de tes personnages ne remplit les prérequis");
    else details.push(reasonText(action));
  }
  if(action.resourceLabel)details.push(action.resourceLabel);
  if(action.assumptions?.length)details.push("Hypothèse : "+action.assumptions.map(value=>value==="trait-fight-full-squad"?"Équipe complète correspondant au critère supposée":"Estimation du planificateur").join(", "));
  if(details.length)copy.append(el("p","row-detail",details.join(" · ")));
  if(action.progressState==="available"&&Number.isFinite(action.progress)&&Number.isFinite(action.cap)&&action.cap>0){
    const percent=Math.max(0,Math.min(100,action.progress/action.cap*100)),track=el("div","objective-progress");
    track.setAttribute("role","progressbar");track.setAttribute("aria-label","Progression de "+name);
    track.setAttribute("aria-valuemin","0");track.setAttribute("aria-valuemax",String(action.cap));track.setAttribute("aria-valuenow",String(Math.max(0,Math.min(action.progress,action.cap))));
    const fill=el("span");fill.style.width=percent+"%";track.append(fill);copy.append(track);
  }
  row.append(copy);list.append(row);
}
function reasonText(action){
  const reason=action.reason||{};
  if(reason.code==="notOwned")return "Personnage non présent dans ton équipe";
  if(reason.code==="noCharacter")return "Aucun de tes personnages ne remplit les prérequis";
  if(reason.code==="rosterUnavailable")return "Ton équipe n’est pas disponible; faisabilité inconnue";
  if(reason.code==="external")return "Objectif associé à une offre ou un achat";
  if(reason.code==="traitShort")return Number.isFinite(reason.have)&&Number.isFinite(reason.need)?"Équipe : "+reason.have+"/"+reason.need+" personnages admissibles":"Prérequis d’équipe non remplis";
  return rosterRequirementText(reason.code,reason)||"Condition de personnage non remplie";
}
function objectiveSection(title,rows,emptyText){
  const section=el("section","panel-card");section.append(el("h3","",title));
  if(!rows.length){section.append(el("p","muted",emptyText));return section;}
  if(title==="Objectifs terminés"){
    const details=el("details","completed-objectives"),list=el("ul","action-list");
    details.append(el("summary","",`Consulter les ${rows.length} objectifs terminés`));
    rows.forEach(action=>addActionRow(list,action));details.append(list);section.append(details);return section;
  }
  const list=el("ul","action-list");rows.forEach(action=>addActionRow(list,action));section.append(list);return section;
}
function addSafeImage(parent,url,className,alt=""){
  if(typeof url!=="string"||!/^https:\/\/assets\.marvelstrikeforce\.com\//.test(url))return;
  const image=el("img",className);image.src=url;image.alt=alt;image.loading="lazy";parent.append(image);
}
function rewardNameFr(item){
  const id=typeof item?.id==="string"?item.id:null;
  const reference=id?state.itemReferences.get(id):null;
  if(typeof item?.characterId==="string"){
    const character=state.characters.find(entry=>String(entry.id)===item.characterId);
    if(character)return characterNameFr(character);
  }
  const catalog=id?inventoryCatalogItem(id):null;
  if(typeof catalog?.names?.fr==="string"&&catalog.names.fr.trim())return catalog.names.fr;
  if(reference?.language==="fr"&&typeof reference.name==="string"&&reference.name)return reference.name;
  const supplied=typeof item?.name==="string"?stripTags(item.name):"";
  if(supplied&&supplied!==id)return supplied;
  return "Récompense non identifiée";
}
// Resolve missing official illustrations in bounded batches from existing archives.
let rewardReferenceJob=null;
const rewardReferenceQueue=new Set(),rewardReferenceAttempted=new Set();
function queueRewardReferences(rewards){
  if(!state.storageNamespace)return;
  for(const reward of rewards||[]){
    const id=reward?.id;
    if(typeof id!=="string"||!(/^[A-Za-z0-9:_-]{1,120}$/).test(id)||id.startsWith("EVTA_META_")||
      state.itemReferences.has(id)||inventoryCatalogItem(id)?.icon||reward.icon||
      rewardReferenceAttempted.has(id)||rewardReferenceAttempted.size+rewardReferenceQueue.size>=48)continue;
    rewardReferenceQueue.add(id);
  }
  if(rewardReferenceJob||!rewardReferenceQueue.size)return;
  const namespace=state.storageNamespace,generation=state.personalGeneration;
  rewardReferenceJob=Promise.resolve().then(async()=>{
    let changed=false;
    while(rewardReferenceQueue.size&&generation===state.personalGeneration){
      const ids=[...rewardReferenceQueue].slice(0,6);
      ids.forEach(id=>{rewardReferenceQueue.delete(id);rewardReferenceAttempted.add(id);});
      try{
        const result=await api({resource:"item-references",ids:JSON.stringify(ids)});
        if(generation!==state.personalGeneration||namespace!==state.storageNamespace)return;
        for(const ref of result.items||[])if(ids.includes(ref.id)){
          state.itemReferences.set(ref.id,ref);changed ||= Boolean(ref.icon||ref.name);
        }
      }catch{}
    }
    if(!changed||generation!==state.personalGeneration)return;
    for(const node of document.querySelectorAll("[data-reward-reference]")){
      const ref=state.itemReferences.get(node.dataset.rewardReference);
      if(!ref)continue;
      if(!node.querySelector(".reward-icon,.planner-mini-portrait")&&ref.icon)
        addSafeImage(node,ref.icon,"reward-icon");
      const label=node.querySelector("[data-reward-label]");
      if(label&&ref.language==="fr"&&ref.name)label.textContent=node.dataset.rewardNameOnly==="true"
        ?ref.name:fmt(Number(node.dataset.rewardQuantity))+" "+ref.name;
    }
    if(state.tab==="rewards")renderRewardSearch();
  }).finally(()=>{
    rewardReferenceJob=null;
    if(rewardReferenceQueue.size)queueRewardReferences([]);
  });
}
function renderCommandCenterReward(reward){
  const row=el("span","cc-reward");
  const icon=reward.icon||state.itemReferences.get(reward.id)?.icon||inventoryCatalogItem(reward.id)?.icon;
  if(icon)addSafeImage(row,icon,"reward-icon");
  const label=reward.id?.startsWith("EVTA_META_")?"points de phase":rewardNameFr(reward);
  const copy=el("span","",`${fmt(reward.quantity)} ${label}`);copy.dataset.rewardLabel="";
  row.dataset.rewardReference=reward.id||"";row.dataset.rewardQuantity=String(reward.quantity);
  row.append(copy);
  const choice=rewardChoiceLabel(reward);
  if(choice)row.append(el("span","status status--unknown",choice));
  queueRewardReferences([reward]);
  return row;
}
function renderCommandCenterLines(parent,mission){
  if(!mission?.lines?.length)return;
  const list=el("ul","cc-lines");
  for(const line of mission.lines){
    const row=el("li","cc-line"+(line.done?" cc-line--done":line.progressKnown?"":" cc-line--unknown"));
    const copy=el("div","cc-line__text"),label=el("span","cc-line__label",line.label||"Action sans libellé");
    if(line.premium)label.append(el("span","status status--unknown","Passe Premium"));
    if(line.claimable===true)label.append(el("span","status status--resource","À récupérer"));
    copy.append(label);
    copy.append(el("span","cc-line__progress",line.progressKnown?`${fmt(line.soFar)} / ${fmt(line.cap)}`:"Progression inconnue"));
    row.append(copy);
    if(line.rewards?.length){const rewards=el("div","cc-plan-rewards");line.rewards.forEach(reward=>rewards.append(renderCommandCenterReward(reward)));row.append(rewards);}
    if(line.unknownRewardCount>0)row.append(el("span","row-detail","Récompense non identifiée"));
    if(Number.isFinite(line.deadline))row.append(el("span","row-detail","Fin dans "+durationLabel(line.deadline-Date.now()/1000)));
    if(line.points!==null&&line.points>0)row.append(el("strong","cc-line__points",`+${pointCount(line.points)} de phase`));
    list.append(row);
  }
  parent.append(list);
}
function rewardListRows(parent,rewards){
  const values=tierRewardEntries(rewards);
  if(!values.length)return;
  const list=el("ul","event-data-rewards"),lookup=[];
  for(const entry of values){
    const item=entry?.item&&typeof entry.item==="object"?entry.item:entry;
    const id=typeof item?.id==="string"?item.id:"";
    const reference=id?state.itemReferences.get(id):null,catalog=id?inventoryCatalogItem(id):null;
    const label=rewardNameFr(item),row=el("li","event-data-reward");
    row.dataset.rewardReference=id;
    row.dataset.rewardQuantity=String(entry?.quantity??"");
    row.dataset.rewardNameOnly="true";
    const icon=item?.icon||reference?.icon||catalog?.icon;
    if(typeof icon==="string")addSafeImage(row,icon,"reward-icon");
    const name=el("span","",label);name.dataset.rewardLabel="";
    row.append(name);
    if(typeof entry?.quantity==="number"&&Number.isFinite(entry.quantity))row.append(el("strong","",`×${fmt(entry.quantity)}`));
    const choice=rewardChoiceLabel(entry);if(choice)row.append(el("span","status status--unknown",choice));
    list.append(row);
    if(id)lookup.push({...item,quantity:entry?.quantity??null});
  }
  parent.append(list);
  queueRewardReferences(lookup);
}
function renderMilestoneData(parent,milestone,title="Paliers et objectifs"){
  if(!milestone||typeof milestone!=="object")return;
  const scoring=milestone.scoring&&typeof milestone.scoring==="object"?milestone.scoring:{};
  const brackets=Array.isArray(milestone.brackets)?milestone.brackets:[];
  const methods=Array.isArray(scoring.methods)?scoring.methods:[],cappedScorings=Array.isArray(scoring.cappedScorings)?scoring.cappedScorings:[];
  if(!methods.length&&!cappedScorings.length&&!brackets.length)return;
  const section=el("details","event-source-details");section.append(el("summary","",title));
  if(typeof scoring.description==="string"&&scoring.description.trim())section.append(el("p","row-detail",stripTags(scoring.description)));
  if(typeof milestone.typeName==="string"&&milestone.typeName.trim())section.append(el("p","row-detail",stripTags(milestone.typeName)));
  if(methods.length){
    section.append(el("h4","","Sources de points"));const rows=el("ul","event-data-list");
    for(const method of methods){const row=el("li","event-data-reward");row.append(el("span","",stripTags(method?.description||"Action")));
      if(typeof method?.points==="number"&&Number.isFinite(method.points))row.append(el("strong","",`+${pointCount(method.points)}`));rows.append(row);}
    section.append(rows);
  }
  if(cappedScorings.length){
    section.append(el("h4","","Actions plafonnées"));const rows=el("ul","event-data-list");
    for(const entry of cappedScorings){
      const row=el("li","event-source-line"),methods=(entry?.methods||[]).map(method=>stripTags(method?.description||"Action")).filter(Boolean);
      row.append(el("strong","",methods.join(" / ")||"Action"));
      const meta=[];
      if(typeof entry?.cap==="number"&&Number.isFinite(entry.cap))meta.push(`Plafond : ${fmt(entry.cap)}`);
      if(typeof entry?.rewardTier==="number"&&Number.isFinite(entry.rewardTier))meta.push(`Palier de récompense : ${fmt(entry.rewardTier)}`);
      if(typeof entry?.soFar==="number"&&Number.isFinite(entry.soFar))meta.push(`Progression : ${fmt(entry.soFar)}${typeof entry.cap==="number"&&Number.isFinite(entry.cap)?` / ${fmt(entry.cap)}`:""}`);
      else meta.push("Progression inconnue");
      row.append(el("span","row-detail",meta.join(" · ")));if(entry?.isPremium)row.append(el("span","status status--unknown","Passe Premium"));rows.append(row);
    }
    section.append(rows);
  }
  for(const bracket of brackets){
    const objective=bracket?.objective&&typeof bracket.objective==="object"?bracket.objective:{},tiers=objective.tiers&&typeof objective.tiers==="object"?objective.tiers:{};
    const ranges=Array.isArray(bracket?.ranges)?bracket.ranges:[];
    const rows=el("div","event-tier-data");
    for(const [tierId,tier] of Object.entries(tiers).sort(([a],[b])=>Number(a)-Number(b))){
      const row=el("article","event-data-tier"),head=el("div","event-data-tier__head");
      head.append(el("strong","",`Palier ${tierId}`));if(typeof tier?.goal==="number"&&Number.isFinite(tier.goal))head.append(el("span","",`${pointCount(tier.goal)}`));
      row.append(head);rewardListRows(row,tier?.rewards);rows.append(row);
    }
    for(const [key,value] of Object.entries(objective)){
      if(["tiers","progress","contribution","cappedScorings"].includes(key)||value==null||typeof value==="object")continue;
      const row=el("p","row-detail",`${key.replace(/([A-Z])/g," $1").replace(/^./,letter=>letter.toUpperCase())} : ${String(value)}`);rows.append(row);
    }
    for(const range of ranges){
      const row=el("article","event-data-tier"),kind=range?.type==="rank"?"Classement":"Meilleurs classements";
      row.append(el("strong","",`${kind} · ${range?.start===range?.stop?`#${range?.start}`:`#${range?.start}–${range?.stop}`}`));
      if(typeof range?.minRangeScore==="number"&&Number.isFinite(range.minRangeScore))row.append(el("p","row-detail",`Score minimum : ${pointCount(range.minRangeScore)}`));
      rewardListRows(row,range?.rewards);rows.append(row);
    }
    if(rows.childNodes.length){const details=el("details","event-bracket-details");details.append(el("summary","",`${bracket?.id&&bracket.id!=="default"?`Objectifs · ${bracket.id}`:"Objectifs"}`),rows);section.append(details);}
  }
  parent.append(section);
}
function renderPlayerProgress(parent,event){
  const progressBrackets=[...(Array.isArray(event?.brackets)?event.brackets:[]),...(Array.isArray(event?.[event?.type]?.brackets)?event[event.type].brackets:[]),...(Array.isArray(event?.milestone?.brackets)?event.milestone.brackets:[])];
  const active=progressBrackets.find(bracket=>bracket?.objective?.progress||bracket?.objective?.contribution);
  const objective=active?.objective,progress=objective?.progress||objective?.contribution||null;
  const capped=Array.isArray(objective?.cappedScorings)&&objective.cappedScorings.length?objective.cappedScorings:event?.milestone?.scoring?.cappedScorings;
  if(!progress&&!(Array.isArray(capped)&&capped.length))return;
  const section=el("section","panel-card event-player-progress");section.append(el("h3","","Ta progression"+(active?.id&&active.id!=="default"?" · "+active.id:"")));
  const facts=[];
  if(typeof progress?.points==="number"&&Number.isFinite(progress.points)&&typeof progress?.goal==="number"&&Number.isFinite(progress.goal)&&progress.goal>0)facts.push(`${fmt(progress.points)} / ${fmt(progress.goal)} points`);
  if(typeof progress?.goalTier==="number"&&Number.isFinite(progress.goalTier))facts.push(`Palier visé : ${fmt(progress.goalTier+(Number(progress.completionOffset)||0))}`);
  if(typeof progress?.rank==="number"&&Number.isFinite(progress.rank))facts.push(`Classement : #${fmt(progress.rank)}`);
  if(typeof progress?.completedTier==="number"&&Number.isFinite(progress.completedTier))facts.push(`Dernier palier terminé : ${fmt(progress.completedTier+(Number(progress.completionOffset)||0))}`);
  if(typeof progress?.playerContribution==="number"&&Number.isFinite(progress.playerContribution))facts.push(`Ta contribution : ${fmt(progress.playerContribution)} points`);
  if(facts.length)facts.forEach(text=>section.append(el("p","row-detail",text)));
  const offset=Number.isFinite(Number(progress?.completionOffset))?Number(progress.completionOffset):0;
  const tiers=value=>Array.isArray(value)?[...new Set(value.map(tier=>typeof tier==="number"&&Number.isFinite(tier)&&tier>=0?tier:typeof tier==="string"&&/^\d+$/.test(tier.trim())?Number(tier):null).filter(Number.isFinite).map(tier=>tier+offset))]:[];
  const regularClaims=tiers(progress?.claimableTiers),premiumClaims=tiers(progress?.claimableTiersPremium),claimable=[...new Set([...regularClaims,...premiumClaims])];
  if(claimable.length)section.append(el("p","status status--resource",`Paliers à récupérer dans le jeu : ${claimable.map(tier=>`${fmt(tier)}${premiumClaims.includes(tier)?" Premium":""}`).join(", ")}.`));
  if(typeof progress?.points==="number"&&Number.isFinite(progress.points)&&typeof progress?.goal==="number"&&Number.isFinite(progress.goal)&&progress.goal>0){
    const percent=Math.max(0,Math.min(100,Math.round(progress.points/progress.goal*100))),track=el("div","event-player-progress-track");
    track.setAttribute("role","progressbar");track.setAttribute("aria-label","Progression de l’objectif");track.setAttribute("aria-valuemin","0");track.setAttribute("aria-valuemax","100");track.setAttribute("aria-valuenow",String(percent));
    const fill=el("span","event-player-progress-bar");fill.style.width=percent+"%";track.append(fill);section.append(track);
  }
  if(Array.isArray(capped)&&capped.length){const details=el("details","event-progress-details"),list=el("ul","event-progress-caps");details.append(el("summary","","Progression par action"));for(const [index,line] of capped.entries()){
    const label=(line?.methods||[]).map(method=>stripTags(method?.description||"")).filter(Boolean).join(" / ")||"Action";
    const row=el("li","event-progress-cap");row.append(el("span","",label));
    const known=typeof line?.soFar==="number"&&Number.isFinite(line.soFar)&&typeof line?.cap==="number"&&Number.isFinite(line.cap);
    row.append(el("strong","",known?`${fmt(line.soFar)} / ${fmt(line.cap)}`:"Progression inconnue"));
    if(line?.isPremium)row.append(el("span","status status--unknown","Passe Premium"));list.append(row);
  }details.append(list);section.append(details);}
  parent.append(section);
}
function renderUncappedSources(parent,event){
  const methods=Array.isArray(event?.milestone?.scoring?.methods)?event.milestone.scoring.methods:[];
  if(!methods.length)return;
  const section=el("section","panel-card event-uncapped-sources");section.append(el("h3","","Sources de points sans plafond"));
  const list=el("ul","event-data-list");
  for(const method of methods){
    const row=el("li","event-data-reward"),label=stripTags(method?.description||"Action");row.append(el("span","",label||"Action"));
    if(typeof method?.points==="number"&&Number.isFinite(method.points))row.append(el("strong","",`+${pointCount(method.points)}`));
    list.append(row);
  }
  section.append(list);parent.append(section);
}
function eventDataKeyLabel(key){
  const labels={gearTier:"Palier d’équipement",level:"Niveau"};
  return labels[key]||key.replace(/([A-Z])/g," $1").replace(/^./,letter=>letter.toUpperCase());
}
function renderEventData(parent,value,title,depth=0){
  if(value==null||depth>3)return;
  if(typeof value!=="object"){
    if(typeof value==="string"&&/^https?:\/\//i.test(value)){const link=el("a","", "Voir le contenu");link.href=value;link.target="_blank";link.rel="noreferrer";parent.append(link);}
    else parent.append(el("span","",typeof value==="boolean"?(value?"Oui":"Non"):typeof value==="string"?stripTags(value):String(value)));
    return;
  }
  const entries=Array.isArray(value)?value.slice(0,100).map((item,index)=>[String(index+1),item]):Object.entries(value).slice(0,100);
  const section=depth===0?el("details",`event-data event-data--depth-${depth}`):el("dl",`event-data-list event-data--depth-${depth}`),list=depth===0?el("dl","event-data-list"):section;
  if(depth===0)section.append(el("summary","",title));
  for(const [key,item] of entries){const row=el("div","event-data-entry");row.append(el("dt","",eventDataKeyLabel(key)));
    const body=el("dd");renderEventData(body,item,"",depth+1);row.append(body);list.append(row);}
  if(depth===0)section.append(list);parent.append(section);
}
function commandPlanReason(reason){
  const codes={notOwned:"Personnage absent du roster",yellowStars:"Étoiles jaunes insuffisantes",redStars:"Étoiles rouges insuffisantes",gearTier:"Équipement insuffisant",level:"Niveau insuffisant",traitShort:"Pas assez de personnages admissibles",rosterUnavailable:"Roster indisponible",unknownName:"Personnage non identifié",unknownTrait:"Trait non identifié",unknownMode:"Mode de jeu non reconnu",unknownForm:"Forme d’objectif non reconnue",progressUnavailable:"Progression inconnue",feasibilityUnavailable:"Faisabilité inconnue"};
  return codes[typeof reason==="string"?reason:reason?.code]||"Condition à vérifier";
}
function appendCommandCombatPlan(parent,plan){
  const verdict=plan?.verdict;
  if(!verdict){parent.append(el("p","warning","Faisabilité indisponible."));return;}
  const feasible=(verdict.doable||0)+(verdict.resource||0);
  const label=verdict.status==="done"?"Toutes les actions sont terminées":
    verdict.status==="all"?`Tout est faisable avec ton roster · ${fmt(verdict.open)} objectif(s)`:
    verdict.status==="partial"?`${fmt(feasible)} objectif(s) faisable(s) sur ${fmt(verdict.open)}`:
    verdict.unknown?"Progression ou faisabilité inconnue":"Aucune action faisable avec ce roster";
  const verdictBox=el("p",verdict.status==="all"||verdict.status==="done"?"cc-verdict cc-verdict--ok":verdict.status==="partial"?"cc-verdict cc-verdict--warn":"cc-verdict cc-verdict--muted",label);
  parent.append(verdictBox);
  if(verdict.points!==null)parent.append(el("p","row-detail",`Gains connus des actions faisables : +${frenchCount(verdict.points,"point")} de phase.`));
  if(plan.actions?.length){
    parent.append(el("h5","cc-plan-heading","Combats et dépenses à faire"));
    for(const action of plan.actions){
      const card=el("article","cc-plan-action"),head=el("div","cc-plan-action-head");
      if(action.character?.portrait)addSafeImage(head,action.character.portrait,"character-portrait",action.title);
      head.append(el("strong","",action.title||"Action"));
      const first=action.lines?.[0],source=action.sourceAction;
      const unit=source?.unit||"combat",noun=({card:"carte",wave:"vague",login:"connexion",activity:"partie"})[unit]||"combat";
      const count=action.kind==="spend"?`${fmt(action.units?.remaining)} ${action.units?.resourceLabel||"à dépenser"}`:
        action.fights==null?"Nombre inconnu":actionCountLabel(action.fights,source?.unit);
      head.append(el("span","cc-plan-action-count",count));card.append(head);
      if(action.points!==null)card.append(el("p","row-detail",`Jusqu’à +${frenchCount(action.points,"point")} de phase.`));
      else card.append(el("p","row-detail","Points de phase indisponibles pour cette série."));
      const lineLabels=(action.lines||[]).map(line=>line.label).filter(Boolean);
      if(lineLabels.length)card.append(el("p","row-detail","Objectifs concernés : "+lineLabels.join(" · ")));
      if(action.rewards?.length){const rewards=el("div","cc-plan-rewards");action.rewards.forEach(reward=>rewards.append(renderCommandCenterReward(reward)));card.append(rewards);}
      parent.append(card);
    }
  }
  if(plan.unlocks?.length){
    parent.append(el("h5","cc-plan-heading","Objectifs à débloquer"));
    for(const unlock of plan.unlocks){
      const card=el("article","cc-plan-action cc-plan-action--blocked");
      card.append(el("strong","",unlock.title||"Personnage ou équipe"));
      card.append(el("p","row-detail",`${fmt(unlock.lines.length)} objectif(s) · ${[...new Set(unlock.lines.map(line=>commandPlanReason(line.reason)))].join(" · ")}`));
      if(unlock.points!==null)card.append(el("p","row-detail",`Potentiel de la série : +${frenchCount(unlock.points,"point")} de phase si les prérequis sont remplis.`));
      parent.append(card);
    }
  }
  if(plan.unknown?.length){
    const unknown=el("details","cc-plan-unknown");unknown.append(el("summary","",`Objectifs non analysés ou progression inconnue · ${plan.unknown.length}`));
    for(const item of plan.unknown)unknown.append(el("p","row-detail",`${item.label||"Objectif sans libellé"} · ${commandPlanReason(item.reason)}${item.premium?" · objectif Passe Premium":""}`));
    parent.append(unknown);
  }
}
function commandPlanningData(wrapper,{roster=state.roster,stock=effectiveStock(),now=Math.floor(Date.now()/1000),simulatedPoints={}}={}){
  const en=getEvent(wrapper?.id,"en")||wrapper,feeders=commandCenterFeeders(en,plannerFeederEvents("en"),now);
  const tiersById={},series=[];
  for(const item of [en,...feeders]){
    const id=String(item.id),pair=state.details.get(id),detail=pair?.fr||getEvent(id,"fr")||item;
    const tiers=commandCenterTiersFromDetail(detail);if(tiers)tiersById[id]=tiers;
  }
  for(const feeder of feeders){
    const id=String(feeder.id),pair=state.details.get(id);
    const listed=getEvent(id,"en")||feeder;
    const newerList=Number.isFinite(Date.parse(state.eventsEnRetrievedAt||""))&&
      (!Number.isFinite(Date.parse(pair?.enRetrievedAt||""))||Date.parse(state.eventsEnRetrievedAt)>=Date.parse(pair.enRetrievedAt));
    const eventEn=withPersonalScoring(pair?.en||listed,
      newerList?[listed,pair?.progressSource]:[pair?.progressSource,listed],{preferSources:newerList});
    const analysis=analyzeMilestoneEvent({eventEn,eventFr:pair?.fr||getEvent(id,"fr"),
      roster:roster||[],rosterKnown:Array.isArray(roster),characters:state.characters,traitCatalog:state.traitCatalog,teamAliases:state.teamAliases,resourceCatalog:state.resourceCatalog,stock});
    series.push({feeder:eventEn,analysis});
  }
  const analysis=buildCommandPlanningAnalysis({wrapper:en,series,tiersById,occurrences:state.eventsEn,now});
  const added=simulatedPoints?.[String(en.id)]||0;
  if(Number.isSafeInteger(analysis.event.points)&&Number.isSafeInteger(added))analysis.event.points+=added;
  analysis.event.name=displayName(getEvent(en.id,"fr")||en);
  return {analysis,series,tiersById};
}
function compactDetails(parent,title,build){
  const details=el("details","planner-more");details.append(el("summary","",title));
  let built=false;
  details.buildContent=()=>{if(!built){built=true;build(details);}};
  details.addEventListener("toggle",()=>{
    if(details.open)details.buildContent();
  });
  parent.append(details);return details;
}
function compactMode(mode){return ({blitz:"Choc",war:"Guerre",raid:"Raid",arena:"Arène",campaign:"Campagne",crucible:"Épreuve cosmique",rta:"Arène en temps réel",battleworld:"Battleworld",dimensionArena:"Arène dimensionnelle",dangerRoom:"Salle des dangers",countdownGroel:"Compte à rebours de Groël"})[mode]||"Combat";}
function compactActionLabel(group){
  if(group.login)return "Connexion quotidienne";
  const names=group.characters.map(characterNameFr);
  const subject=names.length?names.join(" + "):group.trait?"Équipe de trait":"Personnage de votre choix";
  return compactMode(group.mode)+" · "+subject;
}
function compactActionList(parent,groups,{phase=false}={}){
  const list=el("ul","planner-compact-list");
  for(const group of groups){
    const row=el("li","planner-compact-row"),copy=el("div","planner-compact-copy");
    addSafeImage(row,group.characters[0]?.portrait,"planner-mini-portrait");
    const count=actionCountLabel(group.uses,group.login?"login":group.unit||"combat");
    copy.append(el("strong","",compactActionLabel(group)),el("span","row-detail",count+(group.rows.some(item=>item.premium)?" · Passe Premium":"")));
    row.append(copy);if(group.points>0)row.append(el("span","planner-gain",`+${fmt(group.points)}`+(phase?" pts de phase":" pts")));
    list.append(row);
  }
  parent.append(list);
}
function compactSummary(parent,analysis,{phase=false}={}){
  if(analysis.event?.collective){
    parent.append(el("p","alliance-progress-unavailable","Scopely ne permet pas le suivi des évents d’alliance"));return;
  }
  const event=analysis.event,known=Number.isSafeInteger(event.points)&&["available","estimated"].includes(event.progressState);
  const groups=summarizePlayableActions(analysis),gain=groups.reduce((sum,g)=>sum+g.points,0);
  const {projected,target,current,segments,missing}=overviewProgress(analysis,gain);
  const partial=(analysis.actions||[]).some(a=>overviewFreeWithoutCounter(a));
  const block=el("section","planner-compact-block planner-summary"),metrics=el("div","planner-summary-metrics");
  const metric=(label,value,extra,cls)=>{const box=el("div"),number=el("strong","planner-score");
    number.textContent=typeof value==="number"?pointCount(value):value;
    box.append(el("span","",label),number);
    if(extra)box.append(el("small",cls||"row-detail",extra));return box;};
  metrics.append(metric(phase?"Points de phase":"Score actuel",known?event.points:"Inconnu",current?`Palier ${current.tier} atteint`:null),
    metric(phase?"Projection de phase":partial?"Projection gratuite partielle":"Projection gratuite",projected===null?"Inconnue":projected,
      known?`+${frenchCount(gain,"pt","gratuit")}`:"Gains à vérifier","planner-free-gain"));
  block.append(metrics);
  if(target&&target.goal>0){
    const progress=el("div","planner-summary-progress");
    progress.append(el("strong","",`Prochain palier : ${target.tier} — ${pointCount(target.goal)}`));
    const bar=el("div","progress-track planner-progress-segments");bar.setAttribute("role","progressbar");
    bar.setAttribute("aria-label","Progression vers le prochain palier");bar.setAttribute("aria-valuemin","0");
    bar.setAttribute("aria-valuemax",String(target.goal));bar.setAttribute("aria-valuenow",String(Math.min(event.points,target.goal)));
    for(const [cls,width] of [["acquired",segments[0]],["free",segments[1]],["remaining",segments[2]]]){
      const segment=el("span","planner-segment--"+cls);segment.style.width=width+"%";bar.append(segment);
    }
    progress.append(bar);
    progress.append(el("span",projected===null?"row-detail":missing?"row-detail":"planner-accessible",
      projected===null||partial?"Projection à vérifier":missing?`${frenchCount(missing,"pt","supplémentaire")} nécessaire${missing===1?"":"s"}`:"Accessible gratuitement"));
    block.append(progress);
  }else if(known)block.append(el("p","row-detail","Dernier palier atteint"));
  if(known&&event.progressState==="estimated")block.append(el("p","row-detail","Score estimé"));
  if(phase){
    const future=analysis.recurringProjections||[];
    if(future.length){
      for(const certainty of ["certain","conditional"]){
        const points=future.filter(row=>row.certainty===certainty).reduce((sum,row)=>sum+row.points,0);
        if(points)block.append(el("p","row-detail",(certainty==="certain"?"Occurrences futures":"Occurrences futures conditionnelles")+" · +"+frenchCount(points,"pt")+" de phase"));
      }
    }
    const conditional=(analysis.actions||[]).filter(a=>a.status==="unknown"&&a.progressState==="unknown"&&Number.isSafeInteger(a.phasePoints)&&a.phasePoints>0&&["fight","mode","login"].includes(a.kind));
    const possible=conditional.reduce((sum,a)=>sum+a.phasePoints,0);
    if(possible)block.append(el("p","row-detail",`Jusqu’à +${pointCount(possible)} de phase à vérifier`));
  }
  parent.append(block);
}
function planningCompactSummary(parent,analysis,{phase=false}={}){
  const event=analysis.event,known=Number.isSafeInteger(event.points)&&["available","estimated"].includes(event.progressState);
  const groups=summarizePlayableActions(analysis),gain=groups.reduce((sum,group)=>sum+group.points,0);
  const projected=known?event.points+gain:null;
  const target=known?overviewTargetTier(analysis,state.soloTargets[String(event.id)]):null;
  const reached=known?analysis.tiers.filter(tier=>tier.goal<=projected).at(-1):null;
  const block=el("section","planner-compact-block planner-summary");
  const metrics=el("div","planner-summary-metrics");
  const metric=(label,value)=>{const box=el("div"),number=el("strong","planner-score");
    if(typeof value==="number")number.textContent=pointCount(value);else number.textContent=value;
    box.append(el("span","",label),number);return box;};
  metrics.append(metric(phase?"Points de phase":"Score actuel",known?event.points:"Inconnu"),
    metric(phase?"Projection de phase":"Projection gratuite",projected===null?"Inconnue":projected));
  block.append(metrics);
  if(target){
    const progress=el("div","planner-summary-progress");
    const bar=el("div","progress-track");bar.setAttribute("role","progressbar");bar.setAttribute("aria-label","Progression vers le palier visé");
    bar.setAttribute("aria-valuemin","0");bar.setAttribute("aria-valuemax",String(target.goal));bar.setAttribute("aria-valuenow",String(Math.min(event.points,target.goal)));
    const fill=el("span");fill.style.width=Math.max(0,Math.min(100,event.points/target.goal*100))+"%";bar.append(fill);
    const current=analysis.tiers.filter(tier=>tier.goal<=event.points).at(-1);
    const missing=Math.max(0,target.goal-(projected??event.points));
    progress.append(el("span","",`Palier visé ${target.tier} · ${pointCount(target.goal)}`),bar);
    progress.append(el("span","row-detail",`${fmt(missing)} pt${missing===1?"":"s"} restant${missing===1?"":"s"} après projection`+
      (current?` · palier atteint ${current.tier}`:"")));
    block.append(progress);
  }
  if(reached||gain)block.append(el("p","row-detail",`+${pointCount(gain)} d’actions identifiées`+
    (reached?` · palier projeté ${reached.tier}`:"")+(event.progressState==="estimated"?" · score estimé":"")));
  if(phase){
    const future=analysis.recurringProjections||[];
    if(future.length){
      for(const certainty of ["certain","conditional"]){
        const points=future.filter(row=>row.certainty===certainty).reduce((sum,row)=>sum+row.points,0);
        if(points)block.append(el("p","row-detail",(certainty==="certain"?"Occurrences futures":"Occurrences futures conditionnelles")+" · +"+frenchCount(points,"pt")+" de phase"));
      }
    }
    const conditional=(analysis.actions||[]).filter(a=>a.status==="unknown"&&a.progressState==="unknown"&&
      Number.isSafeInteger(a.phasePoints)&&a.phasePoints>0&&["fight","mode","login"].includes(a.kind));
    const possible=conditional.reduce((sum,a)=>sum+a.phasePoints,0);
    if(possible)block.append(el("p","row-detail",`Jusqu’à +${fmt(possible)} pt${possible===1?"":"s"} de phase à vérifier`));
  }
  if(!known)block.append(el("p","row-detail","Le score global reste à vérifier."));
  parent.append(block);
}
function compactRewards(parent,analysis){
  const tiers=(analysis.tiers||[]).filter(tier=>tier.rewards?.length||tier.rewardDataKnown===false);
  if(!tiers.length)return;
  compactDetails(parent,"Récompenses et paliers",details=>{
    const renderTier=(parent,tier)=>{
      const score=analysis.event.points,claimable=analysis.event.claimableTiers;
      const status=Array.isArray(claimable)&&claimable.includes(tier.tier)?"À réclamer":
        Number.isSafeInteger(score)&&score>=tier.goal?"Atteint":"À venir";
      const row=el("div","planner-reward-line");row.append(el("strong","",`Palier ${tier.tier} · ${pointCount(tier.goal)} · ${status}`));
      if(tier.rewards?.length){
        for(const reward of tier.rewards){
          const chip=el("span","planner-reward-chip");addSafeImage(chip,reward.icon,"planner-mini-portrait");
          chip.append(el("span","row-detail",`${fmt(reward.quantity)} · ${rewardNameFr(reward)}`+
            (rewardChoiceLabel(reward)?" · "+rewardChoiceLabel(reward):"")+(reward.premium?" · Passe Premium":"")));row.append(chip);
        }
      }else row.append(el("span","row-detail","Détails des récompenses indisponibles."));
      parent.append(row);
    };
    const past=tiers.filter(t=>Number.isSafeInteger(analysis.event.points)&&t.goal<=analysis.event.points);
    const future=tiers.filter(t=>!past.includes(t));
    for(const tier of future)renderTier(details,tier);
    if(past.length)compactDetails(details,`Paliers atteints · ${past.length}`,body=>{
      for(const tier of past)renderTier(body,tier);
    });
  });
}
function compactDescription(parent,event){
  const texts=[event?.details,event?.description,event?.popupDetails].filter((text,index,all)=>
    typeof text==="string"&&text.trim()&&all.indexOf(text)===index);
  if(texts.length)compactDetails(parent,"Description",details=>{
    for(const text of texts){
      let list=null,topic=null,group=null;
      for(const block of descriptionBlocks(text)){
        if(block.kind==="break"){list=null;continue;}
        if(!group||topic!==block.topic){
          topic=block.topic;group=el("div","event-description-section event-description-section--"+topic);
          details.append(group);list=null;
        }
        if(block.kind==="bullet"){
          if(!list){list=el("ul","event-description-bullets");group.append(list);}
          list.append(el("li","",block.text));
        }else{list=null;group.append(el("p","event-description-text",block.text));}
      }
    }
  });
}
function objectiveStateLabel(action){
  if(action.status==="done")return "Terminé";
  if(action.eligibilityState==="unmet")return "Prérequis non satisfait";
  if(action.progressState==="unknown")return "Compteur à vérifier";
  if(action.status==="doable")return "Faisable gratuitement";
  if(action.status==="resource")return "Dépense nécessaire";
  if(action.status==="blocked")return "Prérequis non satisfait";
  if(action.reason?.code==="statUnavailable"||action.reason?.code==="rosterUnavailable")return "Éligibilité à vérifier";
  return "À vérifier";
}
// Character facts remain visible even when the event counter is missing.
function overviewTarget(character,fact){
  if(!character?.id||!["gearTier","level","yellowStars","iso"].includes(fact.code)||
    !Number.isSafeInteger(fact.have)||fact.have>=fact.need)return null;
  return upgradeCostTarget({kind:fact.code,character,from:fact.have,to:fact.need});
}
function overviewRows(target){
  const raw=state.upgradeCosts.get(upgradeCostKey(target));
  if(!raw||raw.status!=="known")return [];
  const cost=target.kind==="yellowStars"?raw:resolvedUpgradeCost(target);
  const character=state.characters.find(item=>item.id===target.id);
  const ids=[raw.yellowStarShardItemId,character?.yellowStarShardItemId].filter(Boolean);
  const shardItemId=new Set(ids).size===1?ids[0]:null;
  return overviewCostRows(cost,{shardItemId,stockFor:id=>upgradeStockValue(id,target.kind)});
}
function overviewAssessment(action){
  if(action.status==="done")return "done";
  const groups=(action.requirementDetails||[]).flatMap(group=>group.facts?
    group.facts.map(fact=>({fact,character:group.character||action.character})):
    [{fact:group,character:action.character}]);
  const unmet=groups.filter(({fact})=>fact.status==="unmet");
  if(!unmet.length)return null;
  const results=unmet.map(({fact,character})=>{
    const target=overviewTarget(character,fact),cost=target&&state.upgradeCosts.get(upgradeCostKey(target));
    if(!cost)return "unknown";
    const rows=overviewRows(target);
    const resolved=resolvedUpgradeCost(target)||cost;
    if(resolved.prerequisite?.status==="unmet"||resolved.costQuality==="partial")return "unknown";
    if(rows.length&&rows.every(row=>row.status==="covered"||
      row.status==="unknown"&&["SC","HC"].includes(row.id)))return "doable";
    return overviewFeasibility(rows,{quality:cost.costQuality==="verified-upper-bound"?
      "verified-upper-bound":"exact"});
  });
  if(results.includes("resource"))return "resource";
  if(results.every(result=>result==="doable")&&!groups.some(({fact})=>fact.status==="unknown"))return "doable";
  return null;
}
let overviewCostLoadVersion=0;
async function loadOverviewCosts(analysis,id){
  const version=++overviewCostLoadVersion;
  $("selected-event").dataset.costsReady="false";
  const targets=new Map();
  for(const action of analysis?.actions||[]){
    if(action.status==="done")continue;
    for(const group of action.requirementDetails||[]){
      const facts=group.facts||[group],character=group.character||action.character;
      for(const fact of facts){
        const target=overviewTarget(character,fact);
        if(target&&!state.upgradeCosts.has(upgradeCostKey(target)))targets.set(upgradeCostKey(target),target);
      }
    }
  }
  const namespace=state.storageNamespace,rows=[...targets.values()];
  if(!rows.length){$("selected-event").dataset.costsReady="true";return;}
  let next=0,changed=false;
  async function worker(){
    while(next<rows.length&&state.storageNamespace===namespace){
      const batch=rows.slice(next,next+10);next+=10;
      try{
        const response=await api({resource:"upgrade-costs",targets:JSON.stringify(batch)});
        if(state.storageNamespace!==namespace)return;
        for(const target of batch){
          const row=response.results?.find(item=>item.id===target.id&&item.kind===target.kind&&
            item.from===target.from&&item.to===target.to);
          if(row){state.upgradeCosts.set(upgradeCostKey(target),row);changed=true;}
        }
      }catch{}
    }
  }
  await Promise.all(Array.from({length:Math.min(3,Math.ceil(rows.length/10))},()=>worker()));
  if(version!==overviewCostLoadVersion)return;
  if(changed&&state.selectedId===id&&state.tab==="events"&&!$("selected-event").hidden){
    const host=$("selected-event");
    const detail=state.details.get(id)?.fr||getEvent(id,"fr");
    const event=mergeCalendarEvent(state.calendarEvents.find(row=>String(row.id)===id),detail);
    if(!event)return;
    state.analysis=currentAnalysis();renderSelected(event,event,state.analysis,null,true);
  }
  if(state.selectedId===id)$("selected-event").dataset.costsReady="true";
}
function requirementResources(parent,character,fact){
  const target=overviewTarget(character,fact);
  if(!target)return;
  const details=el("details","planner-more"),body=el("div","planner-requirement-resources");
  details.append(el("summary","","Ressources nécessaires"),body);parent.append(details);
  let loaded=false;
  details.addEventListener("toggle",async()=>{
    if(!details.open||loaded)return;
    loaded=true;body.replaceChildren(el("p","row-detail","Chargement des ressources…"));
    const namespace=state.storageNamespace,key=upgradeCostKey(target);
    try{
      if(!state.upgradeCosts.has(key)){
        const response=await api({resource:"upgrade-costs",targets:JSON.stringify([target])});
        if(state.storageNamespace!==namespace)return;
        const row=response.results?.find(item=>item.id===target.id&&item.kind===target.kind&&item.from===target.from&&item.to===target.to);
        if(row)state.upgradeCosts.set(key,row);
      }
      const raw=state.upgradeCosts.get(key);
      if(raw?.status!=="known"){body.replaceChildren(el("p","row-detail","Coût à vérifier."));return;}
      let rows=overviewRows(target);
      const ids=[...new Set(rows.map(row=>row.id).filter(Boolean))].filter(id=>!state.itemReferences.has(id));
      for(let i=0;i<ids.length;i+=6){
        try{
          const refs=await api({resource:"item-references",ids:JSON.stringify(ids.slice(i,i+6))});
          if(state.storageNamespace!==namespace)return;
          for(const row of refs.items||[])state.itemReferences.set(row.id,row);
        }catch{}
      }
      if(state.storageNamespace!==namespace)return;
      body.replaceChildren();
      if(raw.costQuality==="verified-upper-bound")body.append(el("p","row-detail","Coût maximal · pièces équipées à vérifier."));
      if(!rows.length){body.append(el("p","row-detail","Coût à vérifier."));return;}
      const grid=el("div","overview-resource-grid");
      for(const row of rows){
        const name=target.kind==="yellowStars"&&row.id!=="SC"?"Éclats · "+characterNameFr(character):
          row.id?upgradeMaterialName(row.id,fact.code):"Éclats à identifier";
        const icon=state.itemReferences.get(row.id)?.icon||inventoryCatalogItem(row.id)?.icon||
          (target.kind==="yellowStars"&&row.id!=="SC"?character?.portrait:null);
        if(row.id==="SC"){
          const gold=el("div","overview-gold");addSafeImage(gold,icon,"overview-resource-icon");
          const text=el("div","overview-gold-copy");text.append(el("strong","",name),
            el("span","",fmt(row.required)+" nécessaires"),
            el("span","row-detail",row.held===null?"Solde inconnu":fmt(row.held)+" détenu"+(row.held===1?"":"s")+
              (row.missing?" · "+fmt(row.missing)+" manquants":" · suffisant")));
          gold.append(text);body.append(gold);continue;
        }
        if(target.kind==="yellowStars"){
          const line=el("div","overview-shards");addSafeImage(line,icon,"overview-resource-icon");
          const text=el("div","overview-gold-copy");text.append(el("strong","",characterNameFr(character)),
            el("span","",fmt(row.required)+" éclats nécessaires"),
            el("span","row-detail",row.held===null?"Éclats détenus inconnus":
              fmt(row.held)+" éclat"+(row.held===1?"":"s")+" détenu"+(row.held===1?"":"s")+" · "+fmt(row.missing)+" éclat"+(row.missing===1?"":"s")+" manquant"+(row.missing===1?"":"s")));
          line.append(text);body.append(line);continue;
        }
        const cell=el("details","overview-resource-cell is-"+row.status),summary=el("summary");
        summary.setAttribute("aria-label",name+" · "+fmt(row.required)+" nécessaires · "+
          (row.status==="unknown"?"Stock inconnu":fmt(row.held)+" détenus · "+
            (row.status==="covered"?"Stock suffisant":fmt(row.missing)+" manquants")));
        const art=el("span","overview-resource-art");
        if(row.status!=="unknown")art.append(el("span","overview-resource-indicator",row.status==="covered"?"✅":"🚫"));
        addSafeImage(art,icon,"overview-resource-icon");summary.append(art);
        summary.append(el("strong","overview-resource-required",fmt(row.required)+" requis"),
          el("span","overview-resource-held",row.held===null?"Stock inconnu":fmt(row.held)+" détenus"));
        if(row.status==="missing")summary.append(el("span","overview-resource-state",fmt(row.missing)+" manquants"));
        cell.append(summary,el("span","overview-resource-name",name));grid.append(cell);
      }
      if(grid.childNodes.length)body.append(grid);
    }catch{loaded=false;body.replaceChildren(el("p","row-detail","Ressources temporairement indisponibles."));}
  });
}
function renderRequirementFacts(parent,action){
  const details=action.requirementDetails||[];
  const groups=details.length&&details[0]?.facts?details:[{facts:details}];
  const labels={yellowStars:"étoiles jaunes",redStars:"étoiles rouges",gearTier:"paliers d’équipement",level:"niveaux",iso:"ISO-8"};
  for(const group of groups){
    if(!group.facts?.length)continue;
    if(group.character)parent.append(el("span","row-detail",characterNameFr(group.character)));
    for(const fact of group.facts){
      const line=el("div","planner-requirement");
      if(fact.code==="yellowStars"||fact.code==="redStars"){
        if(fact.have!==null){
          const stars=el("span","planner-stars"+(fact.code==="redStars"?" planner-stars--red":""));
          stars.setAttribute("aria-label",`${fact.have}/${fact.need} ${labels[fact.code]}`);
          for(let i=0;i<Math.max(7,fact.need);i++){
            const star=el("span",i<fact.have?"is-owned":"", "★");star.setAttribute("aria-hidden","true");stars.append(star);
          }
          line.append(stars);
        }
      }
      if(fact.code==="gearTier")line.append(el("strong","",gearRequirementLabel(fact.have,fact.need)));
      else if(fact.code==="iso")line.append(el("span",fact.status==="met"?"status status--done":"",
        isoRequirementLabel(fact.have,fact.need)));
      else line.append(el("span","",fact.have===null?`Objectif · ${fact.need} ${labels[fact.code]}`:`${fact.have}/${fact.need} ${labels[fact.code]}`));
      if(fact.missing>0){
        const noun=fact.code==="gearTier"?"palier":fact.code==="level"?"niveau":"étoile";
        const plural=fact.missing!==1?"s":"",adjective=noun==="étoile"?"manquante":"manquant";
        const suffix=fact.code==="yellowStars"?" jaune":fact.code==="redStars"?" rouge":"";
        line.append(el("span","row-detail",`${fact.missing} ${noun}${plural}${suffix}${suffix?plural:""} ${adjective}${plural}`));
      }
      if(fact.status==="unknown")line.append(el("span","row-detail","Valeur actuelle à vérifier"));
      parent.append(line);
      requirementResources(parent,group.character||action.character,fact);
    }
  }
}
function compactObjectiveRows(parent,actions,{phase=false}={}){
  const list=el("ul","planner-compact-list");
  for(const action of actions){
    const row=el("li","planner-compact-row"),copy=el("div","planner-compact-copy");
    row.dataset.objectiveIndex=String(action.index);
    if(action.subject?.type==="team"&&action.subject.characters?.length){
      const portraits=el("div","team-portraits");
      for(const person of action.subject.characters)addSafeImage(portraits,person.portrait,"team-portrait",characterNameFr(person));
      row.append(portraits);row.classList.add("objective-team-row");
    }else addSafeImage(row,action.character?.portrait,"planner-mini-portrait");
    const label=action.subject?.type==="team"?action.subject.name||objectiveLabelFr(action):objectiveLabelFr(action);
    const progress=Number.isSafeInteger(action.progress)&&Number.isSafeInteger(action.cap)
      ?` · ${fmt(action.progress)} / ${fmt(action.cap)}`:"";
    const count=action.status!=="done"&&Number.isSafeInteger(action.fightsLeft)&&action.fightsLeft>0
      ?` · ${actionCountLabel(action.fightsLeft,action.unit)}`:"";
    const requirement=action.status==="blocked"&&action.reason?rosterRequirementText(action.reason.code,action.reason):null;
    copy.append(el("strong","",label));
    if(action.subject?.type==="team")copy.append(el("span","row-detail",combatInstruction(action.mode,action.combatRole,action.subject.all,action.winRequired)));
    const assessment=overviewAssessment(action);
    const status=assessment==="resource"?"Ressources supplémentaires nécessaires":
      assessment==="doable"?"Amélioration possible":action.requirementDetails?.length&&action.eligibilityState==="unmet"?
      "Amélioration possible":objectiveStateLabel(action);
    if(status||progress||count)copy.append(el("span","row-detail",status+progress+count));
    if(action.requirementDetails?.length)renderRequirementFacts(copy,action);
    else if(requirement)copy.append(el("span","row-detail",requirement));
    if(phase&&Number.isSafeInteger(action.phasePoints)&&action.status!=="done")
      copy.append(el("span","row-detail",fmt(action.phasePoints)+" pt"+(action.phasePoints===1?"":"s")+" de phase"));
    if(phase&&action.directRewards?.length){
      const rewards=el("div","cc-plan-rewards");
      for(const reward of action.directRewards)rewards.append(renderCommandCenterReward(reward));
      copy.append(rewards);
    }
    if(phase&&action.unknownRewardCount>0)copy.append(el("span","row-detail","Récompense non identifiée"));
    if(phase&&Number.isFinite(action.deadline)&&action.status!=="done")
      copy.append(el("span","row-detail","Fin dans "+durationLabel(action.deadline-Date.now()/1000)));
    row.append(copy);list.append(row);
  }
  parent.append(list);
}
function targetRewardPreview(parent,tier,{phase=false}={}){
  if(!tier?.rewards?.length)return;
  const row=el("div","planner-target-rewards");
  row.append(el("span","row-detail","Récompenses du palier "+tier.tier));
  const items=el("div","planner-reward-preview");
  for(const reward of tier.rewards.slice(0,3)){
    const item=el("span","planner-reward-chip");
    addSafeImage(item,reward.icon,"planner-mini-portrait");
    item.append(el("span","",`${fmt(reward.quantity)} · ${rewardNameFr(reward)||reward.name||"Récompense"}`));
    items.append(item);
  }
  if(tier.rewards.length>3)items.append(el("span","row-detail",`+ ${tier.rewards.length-3} autres`));
  row.append(items);parent.append(row);
}
function compactEventSections(parent,analysis,{phase=false}={}){
  const groups=summarizePlayableActions(analysis);
  const unquantified=(analysis.actions||[]).filter(overviewFreeWithoutCounter);
  if(groups.length||unquantified.length){
    const individual=groups.flatMap(group=>group.rows);
    const section=el("section","planner-compact-block planner-priority");
    section.append(el("h3","",`Actions gratuites restantes · ${individual.length+unquantified.length}`));
    for(const action of individual){
      const single=summarizePlayableActions({...analysis,actions:[action]})[0];
      if(!single)continue;
      const row=el("div","planner-compact-row"),copy=el("div","planner-compact-copy");
      addSafeImage(row,action.character?.portrait,"planner-mini-portrait");
      const count=action.kind==="login"?`${fmt(single.uses)} connexion${single.uses===1?"":"s"}`:
        `${fmt(single.uses)} combat${single.uses===1?"":"s"} restant${single.uses===1?"":"s"}`;
      copy.append(el("strong","",action.kind==="login"?"Connexion quotidienne":objectiveLabelFr(action)),
        el("span","row-detail",count));
      if(Number.isSafeInteger(action.progress)&&Number.isSafeInteger(action.cap))
        copy.append(el("span","row-detail",`${fmt(action.progress)} / ${pointCount(action.cap)}`));
      if(action.requirementDetails?.length)renderRequirementFacts(copy,action);
      row.append(copy,el("span","planner-gain",`+${pointCount(single.points)}`));section.append(row);
    }
    for(const group of groups.filter(g=>g.rows.length>1&&!g.login)){
      const mode=compactMode(group.mode),uses=fmt(group.uses);
      section.append(el("p","planner-shared-advice",`${mode} mutualisable · ${uses} combat${group.uses===1?"":"s"} au total`+
        (group.characters.length>1?" avec "+group.characters.map(characterNameFr).join(" et ")+" dans la même équipe":"")));
    }
    if(unquantified.length)compactDetails(section,`Actions à progression inconnue · ${unquantified.length}`,body=>{
      for(const action of unquantified)body.append(el("p","row-detail",objectiveLabelFr(action)+" · progression inconnue"));
    });
    parent.append(section);
  }
  const actions=analysis.actions||[];
  const category=a=>overviewCategory(a,overviewAssessment(a));
  const unknown=actions.filter(a=>category(a)==="unknown"&&!overviewFreeWithoutCounter(a));
  const done=actions.filter(a=>category(a)==="done");
  const unparsed=(analysis.unparsed||[]);
  for(const [keys,title] of [[["doable"],"Améliorations possibles"],
    [["upgrade","resource"],"Objectifs nécessitant un investissement"]]){
    const rows=actions.filter(a=>keys.includes(category(a))&&a.status!=="doable");
    if(rows.length)compactDetails(parent,`${title} · ${rows.length}`,body=>compactObjectiveRows(body,rows,{phase}));
  }
  if(unknown.length||unparsed.length)compactDetails(parent,`À vérifier · ${unknown.length+unparsed.length}`,body=>{
    if(unknown.length)compactObjectiveRows(body,unknown,{phase});
    for(const item of unparsed)body.append(el("p","row-detail",unparsedObjectiveLabel(item)+" · objectif non interprété"));
  });
  const sources=[
    ...(analysis.uncappedResources||[]).map(x=>({key:x.resource,action:"spend",
      label:x.resourceLabel||x.label,points:x.pointsPerUnit})),
    ...(analysis.offRoster||[]).map(x=>({action:"other",label:x.label,points:x.points})),
    ...(analysis.upgradeSources||[]).map(x=>({action:"upgrade",target:x.target,
      tier:x.isoTier,level:x.isoLevel,threshold:x.threshold,points:x.pointsPerAction}))
  ];
  const seen=new Set(),unique=sources.filter(x=>{const key=JSON.stringify(x);if(seen.has(key))return false;seen.add(key);return true;});
  if(unique.length)compactDetails(parent,`Sources sans plafond · ${unique.length}`,body=>{
    const list=el("ul","overview-source-list");body.append(list);
    for(const source of unique){
      const row=el("li","overview-source"),icon=el("span","overview-source-art");
      const itemId=RESOURCES[source.key]?.itemId;
      if(itemId){
        const ref=state.itemReferences.get(itemId)||inventoryCatalogItem(itemId);
        addSafeImage(icon,ref?.icon,"overview-resource-icon");
        if(!ref?.icon)void api({resource:"item-references",ids:JSON.stringify([itemId])}).then(result=>{
          const item=result.items?.find(row=>row.id===itemId);
          if(item){state.itemReferences.set(itemId,item);addSafeImage(icon,item.icon,"overview-resource-icon");}
        }).catch(()=>{});
      }
      let label;
      if(source.action==="spend")label="Dépenser "+(source.key==="CORE"?"des ":"")+(source.label||"la ressource indiquée");
      else if(source.action==="upgrade"){
        const target=source.target;
        label=target==="level"?`Passer un personnage au niveau ${source.threshold}`:
          target==="gearTier"?`Passer un personnage G${source.threshold}`:
          target==="iso"?`Passer un personnage en ISO-8 P${source.tier} niveau ${source.level}`:
          `Améliorer un personnage · ${upgradeKindLabel(target)} ${source.threshold}`;
      }else label=stripTags(source.label)||"Obtenir des points de phase";
      const copy=el("span","overview-source-label",label);
      const points=el("strong","overview-source-points",`+${fmt(source.points)} pt${source.points===1?"":"s"}`+
        (source.action==="spend"?(source.key==="CORE"?" par noyau":" par unité"):""));
      if(itemId)row.append(icon);else row.classList.add("overview-source--no-art");
      row.append(copy,points);list.append(row);
    }
  });
  compactRewards(parent,analysis);
  if(done.length)compactDetails(parent,`Objectifs terminés · ${done.length}`,body=>compactObjectiveRows(body,done,{phase}));
}
function overviewDetailKey(details){
  return JSON.stringify([details.querySelector(":scope > summary")?.textContent,
    details.closest("[data-objective-index]")?.dataset.objectiveIndex??null]);
}
// Patch unchanged nodes in place so open menus, focus and scroll survive refresh.
function patchDetailNode(oldNode,newNode){
  if(oldNode.nodeType!==newNode.nodeType||oldNode.nodeName!==newNode.nodeName){oldNode.replaceWith(newNode);return;}
  if(oldNode instanceof HTMLDetailsElement && newNode instanceof HTMLDetailsElement && newNode.buildContent){
    if(oldNode.open){
      newNode.buildContent();newNode.open=true;
      const opened=new Set([...oldNode.querySelectorAll("details[open]")].map(overviewDetailKey));
      for(const nested of newNode.querySelectorAll("details"))if(opened.has(overviewDetailKey(nested))){nested.buildContent?.();nested.open=true;}
    }
    const focused=oldNode.querySelector(":scope > summary")===document.activeElement;
    oldNode.replaceWith(newNode);
    if(focused)newNode.querySelector(":scope > summary")?.focus({preventScroll:true});
    return;
  }
  if(oldNode.nodeType===Node.TEXT_NODE){if(oldNode.textContent!==newNode.textContent)oldNode.textContent=newNode.textContent;return;}
  if(oldNode.nodeType!==Node.ELEMENT_NODE)return;
  for(const attr of [...oldNode.attributes])if(attr.name!=="open"&&!newNode.hasAttribute(attr.name))oldNode.removeAttribute(attr.name);
  for(const attr of [...newNode.attributes])if(attr.name!=="open"&&oldNode.getAttribute(attr.name)!==attr.value)oldNode.setAttribute(attr.name,attr.value);
  const oldChildren=[...oldNode.childNodes],newChildren=[...newNode.childNodes];
  for(let i=0;i<Math.max(oldChildren.length,newChildren.length);i++){
    if(!newChildren[i])oldChildren[i]?.remove();
    else if(!oldChildren[i])oldNode.append(newChildren[i]);
    else patchDetailNode(oldChildren[i],newChildren[i]);
  }
}
function renderSelected(event,fr,analysis,detailError=null,silent=false){
  const live=$("selected-event"),host=silent?document.createElement("article"):live;
  if(silent)host.dataset.eventId=live.dataset.eventId;
  const open=host.dataset.eventId===String(state.selectedId)?
    new Set([...host.querySelectorAll("details[open]")].map(overviewDetailKey)):new Set();
  host.dataset.eventId=String(state.selectedId);
  host.replaceChildren();
  const root=el("div","planner-detail-content");

  const header=el("header","planner-compact-heading");
  const heading=el("div","planner-heading-copy");
  const countdown=el("p","row-detail",eventTimeLabel(event));countdown.dataset.eventCountdown=String(event.id);
  heading.append(el("h2","",displayName(fr||event)),countdown);
  const image=[event.cardArt,event.popupArt,event.icon].find(url=>typeof url==="string"&&
    /^https:\/\/assets\.marvelstrikeforce\.com\/(?:key_art|imgs)\/[\w.%-]+\.(?:png|jpg|jpeg|webp)$/i.test(url));
  if(image)addSafeImage(header,image,"planner-heading-art");
  header.append(heading);root.append(header);host.append(root);
  const actions=el("div","detail-action-bar planner-detail-actions");


  const selectedKey=String(state.selectedId||event.id);
  const skip=el("button","button "+(state.skipped.has(selectedKey)?"button-restore":"button-ignore"),state.skipped.has(selectedKey)?"Réintégrer":"Ignorer");
  skip.type="button";skip.dataset.action=state.skipped.has(selectedKey)?"restore":"skip";skip.dataset.eventId=selectedKey;
  root.append(actions);actions.append(skip);
  const command=isCommandCenterWrapper(getEvent(event?.id,"en")||event);
  const resolved=command?commandPlanningData(event).analysis:analysis;
  if(resolved?.supported){
    compactSummary(root,resolved,{phase:command});
    const target=overviewTargetTier(resolved);
    targetRewardPreview(root,target,{phase:command});
    if(command){
      const periods=[["day","Aujourd’hui"],["week","Cette semaine"],["month","Ce mois-ci"],
        ["event","Pendant l’événement"],["custom","Périodes personnalisées"],["once","Objectifs uniques"]];
      for(const [period,label] of periods){
        const rows=resolved.actions.filter(a=>a.period===period&&a.status!=="done");
        if(rows.length)compactDetails(root,`${label} · ${rows.length}`,body=>compactObjectiveRows(body,rows,{phase:true}));
      }
      const other=new Map();
      for(const row of resolved.actions.filter(a=>a.period==="unknown"&&a.status!=="done")){
        if(!other.has(row.seriesId))other.set(row.seriesId,[]);
        other.get(row.seriesId).push(row);
      }
      for(const rows of other.values()){
        const end=Math.min(...rows.map(row=>row.deadline).filter(Number.isFinite));
        const title=Number.isFinite(end)?"Série · fin dans "+durationLabel(end-Date.now()/1000):"Autres périodes";
        compactDetails(root,`${title} · ${rows.length}`,body=>compactObjectiveRows(body,rows,{phase:true}));
      }
      const done=resolved.actions.filter(a=>a.status==="done");
      if(done.length)compactDetails(root,`Objectifs terminés · ${done.length}`,body=>compactObjectiveRows(body,done,{phase:true}));
      if(resolved.uncappedSources?.length)compactDetails(root,`Sources sans plafond · ${resolved.uncappedSources.length}`,body=>{
        for(const source of resolved.uncappedSources)if(source.label)body.append(el("p","row-detail",source.label));
      });
      const unknown=(resolved.unparsed||[]).filter(a=>a.source==="capped");
      if(unknown.length)compactDetails(root,`À vérifier · ${unknown.length}`,body=>compactObjectiveRows(body,unknown,{phase:true}));
    }else compactEventSections(root,resolved);
    compactRewards(root,resolved);
    const data=fr||event;
    // Keep the full milestone source available for inspection even when analysis
    // succeeds; the compact planner summary is not a substitute for source rows.
    if(data?.milestone)
      compactDetails(root,"Paliers et sources de points",details=>renderMilestoneData(details,data.milestone));
    else if(data?.blitz)
      compactDetails(root,"Paliers et classements",details=>renderMilestoneData(details,data.blitz));
  }else{
    root.append(el("p","muted","La planification reste indisponible avec les données reçues."));
    const data=fr||event;
    if(data?.milestone)compactDetails(root,"Paliers et sources de points",details=>renderMilestoneData(details,data.milestone));
    else if(data?.blitz)compactDetails(root,"Paliers et classements",details=>renderMilestoneData(details,data.blitz));
    else if(data?.episodic)compactDetails(root,"Détails de l’événement",details=>renderEventData(details,data.episodic,"Détails"));
  }
  if(resolved?.supported&&!resolved.event?.collective&&!state.skipped.has(String(event.id))){
    compactDetails(root,"Planification",body=>renderEmbeddedPlanning(body,resolved));
  }
  compactDescription(root,fr||event);
  if(detailError)root.append(el("p","warning","Certains détails restent indisponibles."));
  for(let pass=0;pass<5;pass++){
    let restored=false;
    for(const details of host.querySelectorAll("details")){
      if(!details.open&&open.has(overviewDetailKey(details))){
        details.buildContent?.();details.open=true;restored=true;
      }
    }
    if(!restored)break;
  }
  if(silent){
    const y=window.scrollY;
    const previous=[...live.childNodes],next=[...host.childNodes];
    for(let i=0;i<Math.max(previous.length,next.length);i++){
      if(!next[i])previous[i]?.remove();
      else if(!previous[i])live.append(next[i]);
      else patchDetailNode(previous[i],next[i]);
    }
    if(window.scrollY!==y)scrollImmediately(y);
  }

}
function resourcePlanLabel(item){
  const names=(item.resources||[item.resource]).filter(Boolean).map(key=>RESOURCES[key]?.label?.fr||"ressource non identifiée").join(" / ");
  return `${fmt(item.units)} ${names}${item.perDay?` · ${fmt(item.perDay)} par jour`:""}${item.points?` · ${pointCount(item.points)}`:""}`;
}
function upgradeKindLabel(kind,lever=null){
  if(kind==="ability")return "capacité "+({basic:"de base",special:"spéciale",ultimate:"ultime",passive:"passive"}[lever?.ability]||"");
  return ({yellowStars:"étoiles jaunes",redStars:"étoiles rouges",gearTier:"palier d’équipement",level:"niveau",iso:"ISO-8",iso8:"ISO-8"})[kind]||"amélioration du personnage";
}
function stepUpgradeCostAssessment(step,plan){
  let remaining=Number(step.leverPoints)||0;
  if(remaining<=0)return {status:"none",materials:[],unknownStock:[],shortfalls:[],declaredStock:false};
  const selected=[];
  for(const lever of plan.levers||[]){
    if(remaining<=0)break;
    selected.push(lever);remaining-=Number(lever.points)||0;
  }
  if(remaining>0||!selected.length)return {status:"unknown",materials:[],unknownStock:[],shortfalls:[],declaredStock:false};
  // A higher target from the same starting roster state already includes all
  // intermediate tiers. Count its recipe once if both thresholds were picked.
  const distinctSelected=new Map();
  for(const lever of selected){
    const key=String(lever.character?.id||"")+"|"+lever.kind+"|"+(lever.ability||""),prior=distinctSelected.get(key);
    if(!prior||Number(lever.to)>Number(prior.to))distinctSelected.set(key,lever);
  }
  const materials=new Map();let isoClassOnly=false,gearRecipeOnly=false,upperBoundOnly=false,
    partialYellowStars=false,prerequisiteUnknown=false,prerequisiteUnmet=false;
  for(const lever of distinctSelected.values()){
    const target=upgradeCostTarget(lever);
    if(!target)return {status:"unknown",materials:[...materials.values()],unknownStock:[],shortfalls:[],declaredStock:false};
    const cost=resolvedUpgradeCost(target);
    if(cost?.status!=="known")return {status:"unknown",materials:[...materials.values()],unknownStock:[],shortfalls:[],declaredStock:false};
    if(lever.kind==="iso"&&cost.costScope!=="complete-iso-upgrade")isoClassOnly=true;
    if(lever.kind==="gearTier"&&cost.costQuality==="verified-upper-bound")gearRecipeOnly=true;
    if(cost.costQuality==="verified-upper-bound")upperBoundOnly=true;
    if(lever.kind==="yellowStars"&&cost.costQuality==="partial")partialYellowStars=true;
    prerequisiteUnknown||=cost.prerequisite?.status==="unknown";
    prerequisiteUnmet||=cost.prerequisite?.status==="unmet";
    for(const item of cost.costs||[]){
      const current=materials.get(item.itemId)||{itemId:item.itemId,quantity:0,kind:lever.kind};
      current.quantity+=item.quantity;materials.set(item.itemId,current);
    }
  }
  if(!materials.size){
    const uncertain=isoClassOnly||gearRecipeOnly||upperBoundOnly||partialYellowStars||prerequisiteUnknown;
    const status=prerequisiteUnmet?"blocked":uncertain?"unknown":"available";
    return {status,materials:[],unknownStock:[],shortfalls:[],declaredStock:false,
      free:status==="available",isoClassOnly,gearRecipeOnly,upperBoundOnly,partialYellowStars,
      prerequisiteUnknown,prerequisiteUnmet};
  }
  const unknownStock=[],shortfalls=[];let declaredStock=false;
  for(const item of materials.values()){
    const stock=upgradeStockValue(item.itemId,item.kind);
    item.name=upgradeMaterialName(item.itemId,item.kind);
    if(!stock){unknownStock.push(item.name);continue;}
    if(stock.source==="declared")declaredStock=true;
    if(stock.quantity<item.quantity)shortfalls.push({name:item.name,quantity:item.quantity-stock.quantity,kind:item.kind});
  }
  const gearRecipeShort=gearRecipeOnly&&shortfalls.some(item=>item.kind==="gearTier");
  const upperBoundShort=upperBoundOnly&&shortfalls.some(item=>item.kind==="level");
  const classShortfalls=isoClassOnly?shortfalls.filter(item=>item.kind==="iso"):[];
  const exactShortfalls=shortfalls.filter(item=>
    !(item.kind==="gearTier"&&gearRecipeOnly)&&!(item.kind==="level"&&upperBoundOnly)&&!(item.kind==="iso"&&isoClassOnly));
  return {status:prerequisiteUnmet?"blocked":unknownStock.length||isoClassOnly||gearRecipeShort||upperBoundShort||
      partialYellowStars||prerequisiteUnknown?"unknown":shortfalls.length?"short":"available",
    materials:[...materials.values()],unknownStock,shortfalls:exactShortfalls,classShortfalls,declaredStock,
    isoClassOnly,gearRecipeOnly,gearRecipeShort,upperBoundOnly,upperBoundShort,
    partialYellowStars,prerequisiteUnknown,prerequisiteUnmet};
}
function appendStepUpgradeCosts(parent,assessment){
  if(assessment.free)parent.append(el("p","ok","Aucun matériau n’est requis selon les coûts officiels archivés."));
  for(const item of assessment.materials||[])parent.append(el("p","row-detail","Coût estimé : "+fmt(item.quantity)+" · "+item.name));
  if(assessment.gearRecipeOnly)parent.append(el("p","row-detail","La recette d’équipement est une borne haute : les emplacements déjà équipés ne sont pas détaillés dans le roster."));
  if(assessment.isoClassOnly)parent.append(el("p","warning","Le coût ISO connu couvre uniquement les ions de la classe de combat; cristaux, matrice, fusions et prérequis restent inconnus."));
  if(assessment.gearRecipeShort)parent.append(el("p","warning","Le stock est inférieur à la recette complète, mais le coût restant est inconnu sans l’état des six pièces équipées."));
  if(assessment.upperBoundShort)parent.append(el("p","warning","Le stock ne couvre pas la route haute officielle d’entraînement; l’XP partielle réelle manque, donc cela ne prouve pas une impossibilité."));
  if(assessment.partialYellowStars)parent.append(el("p","warning","Le coût en or est connu. Les éclats du personnage restent à vérifier."));
  if(assessment.prerequisiteUnmet)parent.append(el("p","warning","Un prérequis officiel de niveau bloque au moins une amélioration retenue."));
  if(assessment.prerequisiteUnknown)parent.append(el("p","warning","Un prérequis officiel ne peut pas être vérifié avec les données personnelles disponibles."));
  if(assessment.classShortfalls?.length)parent.append(el("p","warning","Ions manquants pour la classe de combat : "+assessment.classShortfalls.map(item=>fmt(item.quantity)+" "+item.name).join(" · ")+". La faisabilité ISO complète reste inconnue."));
  if(assessment.shortfalls?.length)
    parent.append(el("p","warning",(assessment.declaredStock?"Matériaux manquants selon le stock connu (synchronisé ou saisi) : ":"Matériaux manquants dans le stock synchronisé : ")+assessment.shortfalls.map(item=>fmt(item.quantity)+" "+item.name).join(" · ")));
  if(assessment.unknownStock?.length)
    parent.append(el("p","warning","Stock inconnu pour "+assessment.unknownStock.join(" · ")+"; les quantités absentes ne sont pas traitées comme zéro."));
  if(assessment.status==="unknown"&&!assessment.unknownStock?.length&&!assessment.isoClassOnly&&!assessment.gearRecipeShort)
    parent.append(el("p","warning","Le coût d’au moins une amélioration n’est pas disponible; sa faisabilité reste inconnue."));
  else if(assessment.status==="available")
    parent.append(el("p","ok",assessment.declaredStock?"Les quantités saisies couvrent le coût estimé.":"Les matériaux nécessaires sont présents dans le stock synchronisé."));
}
let personalAnalysisRevision=0,analysisCache=null;
function invalidatePersonalAnalysis(){personalAnalysisRevision++;analysisCache=null;}
function strategicAnalyses(now){
  const key=personalAnalysisRevision+":"+Math.floor(now/60);
  if(analysisCache?.key===key)return analysisCache.rows;
  const selection=calendarSelection("current",false);
  const candidates=[...new Map([...Object.values(selection.groups).flat(),...selection.objectiveEvents]
    .map(item=>[String(item.id),item])).values()];
  const rows=candidates.filter(item=>!state.skipped.has(String(item.id))&&
    Number(item.startTime)<=now&&Number(item.endTime)>now&&!isCommandCenterFeeder(item))
    .map(item=>{
      const id=String(item.id),detail=state.details.get(id)||{},eventEn=detail.en||getEvent(id,"en"),
        eventFr=detail.fr||getEvent(id,"fr")||localizedCalendarEvent(id,"fr");
      if(isCommandCenterWrapper(eventEn||item)){
        const {analysis}=commandPlanningData(eventEn||item);
        return {analysis,item,name:displayName(eventFr||item),command:true};
      }
      if(!eventEn?.milestone)return null;
      const analysis=analyzeMilestoneEvent({eventEn,eventFr,roster:state.roster||[],rosterKnown:Array.isArray(state.roster),
        characters:state.characters,traitCatalog:state.traitCatalog,teamAliases:state.teamAliases,now,stock:effectiveStock()});
      return {analysis:analysis.supported?{...analysis,event:{...analysis.event,name:displayName(eventFr||item)}}:analysis,
        item,name:displayName(eventFr||item)};
    }).filter(Boolean);
  analysisCache={key,rows};return rows;
}
function plannerYield(){return new Promise(resolve=>setTimeout(resolve,0));}
async function strategicAnalysesCooperative(now,isCancelled=()=>false){
  const key=personalAnalysisRevision+":"+Math.floor(now/60);
  if(analysisCache?.key===key)return analysisCache.rows;
  await plannerYield();if(isCancelled())return [];
  const selection=calendarSelection("current",false);
  const candidates=[...new Map([...Object.values(selection.groups).flat(),...selection.objectiveEvents]
    .map(item=>[String(item.id),item])).values()];
  const rows=[];
  for(let index=0;index<candidates.length;index++){
    if(index%2===0)await plannerYield();
    if(isCancelled())return [];
    const item=candidates[index];
    if(state.skipped.has(String(item.id))||Number(item.startTime)>now||Number(item.endTime)<=now||isCommandCenterFeeder(item))continue;
    const id=String(item.id),detail=state.details.get(id)||{},eventEn=detail.en||getEvent(id,"en"),
      eventFr=detail.fr||getEvent(id,"fr")||localizedCalendarEvent(id,"fr");
    if(isCommandCenterWrapper(eventEn||item)){
      const {analysis}=commandPlanningData(eventEn||item);
      rows.push({analysis,item,name:displayName(eventFr||item),command:true});
    }else if(eventEn?.milestone){
      const analysis=analyzeMilestoneEvent({eventEn,eventFr,roster:state.roster||[],rosterKnown:Array.isArray(state.roster),
        characters:state.characters,traitCatalog:state.traitCatalog,teamAliases:state.teamAliases,now,stock:effectiveStock()});
      rows.push({analysis:analysis.supported?{...analysis,event:{...analysis.event,name:displayName(eventFr||item)}}:analysis,
        item,name:displayName(eventFr||item)});
    }
  }
  if(isCancelled())return [];
  analysisCache={key,rows};return rows;
}
function requestStrategicDetails(rows){
  if(state.strategyDetailRequestRunning)return;
  const targets=rows.filter(row=>{
    const id=String(row.item.id);
    if(row.command){
      const feeders=commandCenterFeeders(getEvent(id,"en")||row.item,state.eventsEn,Date.now()/1000);
      return [row.item,...feeders].some(item=>!state.details.has(String(item.id))&&
        !hasAllObjectiveRewards(item)&&!state.detailRequestIds.has(String(item.id)));
    }
    return row.analysis.supported&&!state.details.has(id)&&!state.detailRequestIds.has(id);
  });
  const allowed=targets.slice(0,Math.max(0,DETAIL_BUDGET_MAX-state.detailRequestIds.size));
  if(!allowed.length)return;
  state.strategyDetailRequestRunning=true;
  (async()=>{
    for(let offset=0;offset<allowed.length;offset+=DETAIL_CONCURRENCY)
      await Promise.all(allowed.slice(offset,offset+DETAIL_CONCURRENCY).map(row=>
        row.command?loadCommandCenterDetails(row.item.id):loadPersonalDetail(row.item.id)));
  })().finally(()=>{
    state.strategyDetailRequestRunning=false;
    refreshStrategyView();
  });
}
function strategyResourceMetadata(){
  const metadata={};
  for(const item of state.resourceCatalog){
    if(typeof item?.id!=="string")continue;
    metadata[item.id]={name:item.names?.fr||item.nameFr||item.id,
      ...(item.group==="training"?{category:"training"}:{}),
      ...(item.rarity==="rare"?{rarity:"rare"}:{})};
  }
  metadata.SC={...(metadata.SC||{}),name:"Or",category:"gold"};
  for(const [key,resource] of Object.entries(RESOURCES))if(resource?.itemId){
    const category=key.toLowerCase().includes("energy")?"energy":null;
    metadata[resource.itemId]={...(metadata[resource.itemId]||{}),name:resource.itemId==="HC"?"Noyaux de puissance":resource.label?.fr||key,
      ...(category?{category}:{})};
  }
  for(const id of Object.keys(state.inventory||{}))if(!metadata[id])metadata[id]={name:upgradeMaterialName(id)};
  for(const cost of state.upgradeCosts.values())for(const item of cost?.costs||[]){
    if(!metadata[item.itemId])metadata[item.itemId]={name:upgradeMaterialName(item.itemId,cost.kind),
      ...(item.rarity==="rare"?{rarity:"rare"}:{})};
  }
  return metadata;
}
async function loadStrategyItemReferences(strategies,options=[]){
  const wanted=new Set(strategies.flatMap(strategy=>(strategy?.costs||[]).map(cost=>cost.resource)));
  const byId=new Map(options.map(option=>[option.id,option]));
  for(const strategy of strategies)for(const choice of strategy?.selected||[]){
    const presentation=byId.get(choice.id)?.presentation;
    if(presentation?.kind!=="gearTier")continue;
    const target=upgradeCostTarget(presentation),cost=target?state.upgradeCosts.get(upgradeCostKey(target)):null;
    for(const piece of cost?.gearPieces||[])wanted.add(piece.itemId);
  }
  // Request the next level of documented recipes as previous levels arrive.
  const queue=[...wanted],visited=new Set();
  while(queue.length&&visited.size<300){
    const id=queue.shift();if(!id||visited.has(id))continue;visited.add(id);
    for(const part of state.itemReferences.get(id)?.directCost||[]){
      if(!part?.id||wanted.has(part.id))continue;
      wanted.add(part.id);queue.push(part.id);
    }
  }
  const ids=[...wanted]
    .filter(id=>id&&!state.itemReferences.has(id)&&!state.itemReferenceRequests.has(id));
  if(!ids.length)return;
  for(const id of ids)state.itemReferenceRequests.add(id);
  let changed=false;
  try{
    for(let i=0;i<ids.length;i+=6){
      const batch=ids.slice(i,i+6);
      try{
        const result=await api({resource:"item-references",ids:JSON.stringify(batch)});
        for(const row of result.items||[])if(batch.includes(row.id)){
          state.itemReferences.set(row.id,row);changed ||= Boolean(row.name||row.icon||row.directCost?.length);
        }
      }catch{for(const id of batch)state.itemReferences.set(id,{status:"unknown"});}
    }
  }finally{for(const id of ids)state.itemReferenceRequests.delete(id);}
  if(changed){state.strategyCandidateScope=null;state.strategyCostRevision=(state.strategyCostRevision||0)+1;refreshStrategyView();}
}
function refreshStrategyView(){
  if(state.tab!=="events"||!state.selectedId)return;
  const host=$("selected-event").querySelector("[data-personal-planning]");
  if(!host||!host.closest("details")?.open)return;
  const key=d=>d.querySelector(":scope > summary")?.textContent?.replace(/ · \d+$/,"");
  const opened=new Set([...host.querySelectorAll("details[open]")].map(key));
  const active=host.contains(document.activeElement)?{target:document.activeElement.dataset.personalTarget,
    option:document.activeElement.dataset.personalOption}:null;
  const y=window.scrollY;
  renderEmbeddedPlanning(host,state.analysis,true).then(()=>{
    if(!host.isConnected)return;
    for(const detail of host.querySelectorAll("details"))if(opened.has(key(detail))){
      detail.buildContent?.();detail.open=true;
    }
    if(active){
      const control=[...host.querySelectorAll("[data-personal-target],[data-personal-option]")].find(node=>
        active.target?node.dataset.personalTarget===active.target:active.option&&node.dataset.personalOption===active.option);
      control?.focus({preventScroll:true});
    }
    if(window.scrollY!==y)scrollImmediately(y);
  });
}
function appendStrategy(panel,strategy,options,rows,{conditional=false,priorityEventId=null}={}){
  if(!strategy)return;
  const outcomes=el("section","planner-compact-block");
  outcomes.append(el("h4","",conditional?"Recommandation conditionnelle":"Recommandations"));
  const priorityEvent=priorityEventId?strategy.events.find(event=>String(event.id)===String(priorityEventId)):null;
  const benefited=strategy.events.filter(event=>event.pointsGained>0)
    .sort((a,b)=>Number(b.id===priorityEventId)-Number(a.id===priorityEventId));
  const visible=priorityEventId?(priorityEvent?[priorityEvent]:[]):benefited;
  const resultRow=event=>{
    const row=el("div","planner-result-row");
    row.append(el("strong","",event.name),el("span","row-detail",`${fmt(event.currentPoints)} → ${pointCount(event.pointsAfter)}`+
      (event.tiersReached.length?` · palier ${event.reachedTier}`:` · cible ${event.targetTier} à atteindre`)));
    if(event.freePoints>0)row.append(el("span","row-detail",`dont ${pointCount(event.freePoints)} d’actions gratuites`));
    if(event.tiersReached.some(t=>t.rewards?.length))compactDetails(row,"Récompenses",details=>{
      for(const tier of event.tiersReached)for(const reward of tier.rewards||[])
        details.append(el("p","row-detail",`Palier ${tier.tier} · ${fmt(reward.quantity)} ${rewardNameFr(reward)||"Récompense"}`));
    });
    return row;
  };
  for(const event of visible)outcomes.append(resultRow(event));
  const partial=priorityEventId?[]:benefited.filter(event=>!visible.includes(event));
  if(partial.length)compactDetails(outcomes,`Progression sans nouveau palier · ${partial.length}`,details=>{
    for(const event of partial)details.append(resultRow(event));
  });
  if(!benefited.length&&!priorityEvent)outcomes.append(el("p","row-detail","Aucun gain confirmé."));
  panel.append(outcomes);
  const steps=el("section","planner-compact-block"),list=el("ul","planner-compact-list");
  steps.append(el("h4","","Actions proposées"));
  const byId=new Map(options.map(option=>[option.id,option]));
  let stepNumber=0;
  for(const choice of strategy.selected){
    const option=byId.get(choice.id);if(!option)continue;
    const row=el("li","planner-compact-row"),copy=el("div","planner-compact-copy"),p=option.presentation;
    copy.append(el("span","row-detail",`Étape ${++stepNumber} · ordre d’exécution`));
    if(choice.kind==="upgrade"&&p?.character){
      addSafeImage(row,p.character.portrait,"planner-mini-portrait");
      copy.append(el("strong","",`${characterNameFr(p.character)} · ${upgradeKindLabel(p.kind,p)} ${p.from} → ${p.to}`));
      const modeLabels={raid:"Raid",war:"Guerre",battleworld:"Battleworld",crucible:"Épreuve cosmique",arena:"Arène",dimensionArena:"Arène dimensionnelle"};
      if(option.strategic?.reason)copy.append(el("span","row-detail",option.strategic.reason+
        (modeLabels[option.strategic.mode]&&!option.strategic.reason.includes(modeLabels[option.strategic.mode])?" · "+modeLabels[option.strategic.mode]:"")+
        (Number.isFinite(option.strategic.age)?` · ${Math.round(option.strategic.age)} mois`:"")));
      else copy.append(el("span","row-detail","Pertinence stratégique à vérifier"));
      for(const [eventId,points] of Object.entries(option.gains||{})){
        const name=rows.length>1?rows.find(row=>String(row.analysis.event.id)===eventId)?.name:null;
        copy.append(el("span","row-detail",`+${fmt(points)} points${name?" · "+name:""}`));
      }
      if(!Object.keys(option.gains||{}).length&&option.enables?.length)
        copy.append(el("span","row-detail","Débloque une action à réaliser ensuite."));
      if(option.costs?.length){
        const preview=option.costs.slice(0,2).map(item=>`${fmt(item.quantity)} · ${upgradeMaterialName(item.resource,p.kind)}`);
        copy.append(el("span","row-detail",preview.join(" · ")+(option.costs.length>2?` · + ${option.costs.length-2} ressources`:"")));
        if(option.costs.some(item=>!upgradeStockValue(item.resource,p.kind)))
          copy.append(el("span","row-detail","Stock à vérifier"));
      }
      personalUpgradeButton(copy,option);
      if(option.costs?.length)compactDetails(copy,"Coût de cette amélioration",details=>{
        for(const item of option.costs){
          const stock=upgradeStockValue(item.resource,p.kind);
          details.append(el("p","row-detail",`${fmt(item.quantity)} · ${upgradeMaterialName(item.resource,p.kind)}`+
            (stock?` · ${fmt(stock.quantity)} disponibles`:" · stock à vérifier")));
        }
      });
    }else if(choice.kind==="claim"&&p?.claim){
      copy.append(el("strong","","Récupérer les récompenses · palier "+fmt(p.tier)));
      if(p.rewards?.length)copy.append(el("span","row-detail",p.rewards.map(reward=>
        fmt(reward.quantity)+" · "+rewardNameFr({id:reward.resource,quantity:reward.quantity})).join(" · ")));
    }else if(choice.kind==="action"&&p){
      addSafeImage(row,p.characters?.[0]?.portrait,"planner-mini-portrait"); 
      if(p.login)copy.append(el("span","row-detail","Une connexion après chaque réinitialisation quotidienne · gains futurs conditionnels."));
      const count=fmt(choice.uses);
      copy.append(el("strong","",compactActionLabel(p)),el("span","row-detail",p.login?
        `${count} connexion${choice.uses===1?"":"s"} estimée${choice.uses===1?"":"s"}`:
        `${count} combat${choice.uses===1?"":"s"}`));
    }else{
      const resource=option.costsPerUse?.[0]?.resource;
      copy.append(el("strong","",resource?`Dépenser ${fmt(choice.uses)} · ${upgradeMaterialName(resource)}`:option.label||"Action"));
    }
    const ids=p?.events||[...new Set((option.gainRows||[]).map(item=>item.eventId)),...Object.keys(option.gains||{})];
    const names=[...new Set(ids)].map(id=>rows.find(r=>String(r.analysis.event.id)===id)?.name).filter(Boolean);
    if(rows.length>1&&names.length)copy.append(el("span","row-detail",names.join(" · ")));
    if(choice.costQuality==="verified-upper-bound")copy.append(el("span","row-detail","Coût à la borne haute"));
    row.append(copy);list.append(row);
  }
  if(list.childElementCount){
    const remaining=[...list.children].slice(2);
    for(const row of remaining)row.remove();
    steps.append(list);
    if(remaining.length)compactDetails(steps,`Autres actions · ${remaining.length}`,details=>{
      const extra=el("ul","planner-compact-list");extra.append(...remaining);details.append(extra);
    });
    panel.append(steps);
  }
  if(strategy.costs.length){
    const names=strategy.costs.slice(0,2).map(cost=>`${fmt(cost.quantity)} · ${upgradeMaterialName(cost.resource)}`);
    panel.append(el("p","row-detail planner-cost-preview",names.join(" · ")+(strategy.costs.length>2?` · + ${strategy.costs.length-2} ressources`:"")));
  }
  if(strategy.incompleteCosts?.length)panel.append(el("p","warning","ISO-8 à vérifier · seuls les ions de classe connus sont comptés. Cristaux, matrice et prérequis restent à confirmer."));
  if(strategy.costs.length)compactDetails(panel,"Ressources nécessaires",details=>{
    for(const cost of strategy.costs){
      const stock=upgradeStockValue(cost.resource);
      const row=el("div","planner-result-row"),icon=state.itemReferences.get(cost.resource)?.icon||inventoryCatalogItem(cost.resource)?.icon;
      if(icon)addSafeImage(row,icon,"planner-mini-portrait");
      row.append(el("span","row-detail",`${fmt(cost.quantity)} · ${upgradeMaterialName(cost.resource)}`+
        (stock?` · ${fmt(stock.quantity)} détenus · ${fmt(Math.max(0,cost.quantity-stock.quantity))} manquants`:" · stock à vérifier")));details.append(row);
    }
  });
  if(strategy.costs.length){
    const rewards=(strategy.receipts||[]).map(receipt=>{
      const item=inventoryCatalogItem(receipt.resource);
      return {id:receipt.resource,quantity:receipt.quantity,name:item?.names?.fr||receipt.resource,icon:item?.icon};
    });
    if(rewards.length)compactDetails(panel,"Coût et récompenses possibles",details=>{
      details.append(el("p","row-detail","Chaque étape doit être financée avant de récupérer ses récompenses."));
      const chips=el("div","cc-plan-rewards");
      for(const reward of rewards)chips.append(renderCommandCenterReward(reward));
      details.append(chips);
      for(const cost of strategy.costs){
        const net=strategy.netCosts?.find(r=>r.resource===cost.resource);
        if(net&&net.quantity!==cost.quantity)details.append(el("p","row-detail",upgradeMaterialName(cost.resource)+" · coût brut "+
          fmt(cost.quantity)+" · coût net projeté "+fmt(net.quantity)));
      }
    });
  }
  if(conditional&&strategy.missingStocks?.length)panel.append(el("p","row-detail","Vérifie les stocks indiqués avant de suivre ce plan."));
}
function startStrategyFrameMonitor(profile){
  if(typeof requestAnimationFrame!=="function")return ()=>{};
  let active=true,lastFrame=null,frameId=0;
  const tick=stamp=>{
    if(!active)return;
    if(lastFrame!==null){
      const gap=Math.max(0,stamp-lastFrame);
      profile.maxFrameGapMs=Math.max(profile.maxFrameGapMs||0,gap);
      if(gap>=100)profile.frameGapsOver100ms=(profile.frameGapsOver100ms||0)+1;
    }
    lastFrame=stamp;frameId=requestAnimationFrame(tick);
  };
  frameId=requestAnimationFrame(tick);
  return ()=>{active=false;if(frameId&&typeof cancelAnimationFrame==="function")cancelAnimationFrame(frameId);};
}
function renderStrategyProfilePanel(){
  const panel=el("details","strategy-profile"),status=el("p","row-detail","Profil de calcul local · rien n’est transmis.");
  panel.open=true;
  const output=el("textarea","strategy-profile-output");
  output.readOnly=true;output.rows=8;output.setAttribute("aria-label","Mesures agrégées du moteur de calcul");
  const copy=el("button","button button-secondary","Copier les mesures");copy.type="button";
  copy.addEventListener("click",async()=>{
    try{
      if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(output.value);
      else{output.focus();output.select();document.execCommand?.("copy");}
      status.textContent="Profil copié.";
    }catch{
      output.focus();output.select();status.textContent="Profil sélectionné · copie possible depuis le menu iOS.";
    }
  });
  panel.append(el("summary","","Profil de calcul (local)"),status,output,copy);
  return {element:panel,update(profile){output.value=JSON.stringify(summarizeStrategyProfile(profile),null,2);}};
}
let plannerRenderSequence=0;
function renderEmbeddedPlanning(parent,analysis,redraw=false){
  if(!analysis?.supported||!state.storageNamespace)return Promise.resolve();
  if(state.strategySearchWorker){state.strategySearchWorker.cancel();state.strategySearchWorker=null;}
  const token=++plannerRenderSequence;
  let host=parent;
  if(!redraw){host=el("div","personal-planning");host.dataset.personalPlanning="";parent.append(host);}
  host.replaceChildren();
  const loading=el("div","loading-state"),spinner=el("span","loading-spinner");
  const loadingText=el("span","","Préparation de la planification…");
  loading.dataset.plannerLoading="";loading.setAttribute("role","status");loading.setAttribute("aria-live","polite");
  spinner.setAttribute("aria-hidden","true");loading.append(spinner,loadingText);
  const content=el("div","planner-async-content");host.append(loading,content);
  return new Promise(resolve=>requestAnimationFrame(()=>setTimeout(()=>{
    if(token!==plannerRenderSequence||!host.isConnected){resolve();return;}
    renderEmbeddedPlanningWork(content,analysis,redraw,loading,loadingText,token)
      .catch(error=>{
        if(token===plannerRenderSequence){
          spinner.remove();loadingText.textContent="La planification n’a pas pu être préparée.";
          content.replaceChildren(el("p","warning",String(error?.message||"Échec du calcul.")));
        }
      }).finally(resolve);
  },0)));
}
async function renderEmbeddedPlanningWork(parent,analysis,redraw,loading,loadingText,renderToken){
  if(!analysis?.supported||!state.storageNamespace||renderToken!==plannerRenderSequence)return;
  const profileEnabled=new URLSearchParams(location.search).get("maddoxxProfile")==="1";
  const profile=profileEnabled?{schema:"maddoxx-strategy-profile-v1",redraw,startedAt:performance.now(),
    inputPreparationMs:0,strategyAnalysisMs:0,projectionMs:0,prerequisitePreparationMs:0,candidateSelectionMs:0,
    snapshotBuildMs:0,workerSetupMs:0,costRequestsCompleted:0,costRequestsTotal:0,
    dynamicDiscoverCalls:0,dynamicEventAnalysisMs:0,maxDynamicEventAnalysisMs:0,
    modelBuildMs:0,maxModelBuildMs:0,dynamicDiscoverMs:0,maxDynamicDiscoverMs:0,
    eventsReanalyzed:0,optionsReturned:0,optimizerMs:0,renderMs:0,workerMode:false,firstResultMs:null,
    maxFrameGapMs:0,frameGapsOver100ms:0}:null;
  let activeProfile=profile;
  let stopFrameMonitor=profile?startStrategyFrameMonitor(profile):()=>{};
  let host=parent;
  host.replaceChildren();
  const profilePanel=profile?renderStrategyProfilePanel():null;
  if(profilePanel){profilePanel.update(profile);host.append(profilePanel.element);}
  const id=String(analysis.event.id),score=analysis.event.points;
  const tiers=analysis.tiers.filter(t=>Number.isSafeInteger(score)&&t.goal>score);
  if(!tiers.length){host.append(el("p","row-detail","Aucun palier restant accessible avec les données actuelles."));loading.hidden=true;return;}
  const selectedTier=tiers.some(t=>t.tier===state.personal.targets[id])?state.personal.targets[id]:tiers[0].tier;
  const label=el("label","planner-target","Palier visé"),select=el("select","strategy-target-select");
  select.dataset.personalTarget=id;
  for(const tier of tiers){const option=el("option","",`Palier ${tier.tier} · ${pointCount(tier.goal)}`);option.value=String(tier.tier);select.append(option);}
  select.value=String(selectedTier);label.append(select);host.append(label);
  const target=tiers.find(t=>t.tier===selectedTier)||tiers[0];
  const free=summarizePlayableActions(analysis).filter(g=>!g.conditionalProgress).reduce((n,g)=>n+g.points,0);
  host.append(el("p","row-detail",`${frenchCount(Math.max(0,target.goal-score),"pt","nécessaire")} · +${frenchCount(free,"pt","gratuit")} accessible${free===1?"":"s"}`));
  const now=Math.floor(Date.now()/1000),analysisStartedAt=performance.now();
  loadingText.textContent="Analyse des événements actifs…";
  const rows=(await strategicAnalysesCooperative(now,()=>renderToken!==plannerRenderSequence))
    .filter(row=>row.analysis?.supported&&Number.isSafeInteger(row.analysis.event.points));
  if(renderToken!==plannerRenderSequence)return;
  if(!rows.some(row=>String(row.analysis.event.id)===id))rows.push({analysis,name:analysis.event.name});
  if(profile)profile.strategyAnalysisMs=performance.now()-analysisStartedAt;
  await plannerYield();if(renderToken!==plannerRenderSequence)return;
  const projectionStartedAt=performance.now(),projected=personalProjection(rows)[id];
  if(profile)profile.projectionMs=performance.now()-projectionStartedAt;
  if(Object.keys(state.personal.upgrades).length&&Number.isSafeInteger(projected))
    host.append(el("p","row-detail",`Avec les choix planifiés · ${fmt(score)} → ${pointCount(projected)} projetés`));
  // Other active events provide context without creating a player choice.
  const requested=Object.fromEntries(rows.map(row=>{
    const current=row.analysis.event.points;
    const next=row.analysis.tiers.find(t=>t.goal>current);
    return [String(row.analysis.event.id),next?.tier];
  }));
  Object.assign(requested,state.personal.targets,{[id]:selectedTier});
  const selectedRows=rows.filter(row=>Number.isSafeInteger(requested[String(row.analysis.event.id)])&&
    row.analysis.tiers.some(t=>t.tier===requested[String(row.analysis.event.id)]&&t.goal>row.analysis.event.points));
  const targets=Object.fromEntries(selectedRows.map(row=>[String(row.analysis.event.id),requested[String(row.analysis.event.id)]]));
  if(profile){profile.inputPreparationMs=performance.now()-profile.startedAt;profile.eventCount=selectedRows.length;
    profile.rosterRows=Array.isArray(state.roster)?state.roster.length:0;}
  const getCost=lever=>resolvedUpgradeCost(upgradeCostTarget(lever)||{});
  const stockFor=(resource,kind)=>upgradeStockValue(resource,kind);
  const strategicFor=character=>strategicRelevance(state.strategicProfiles?.get(character),state.strategicPolicy,new Date(now*1000));
  const levers=selectedRows.flatMap(row=>row.analysis.strategyLevers||row.analysis.levers||[]);
  await plannerYield();if(renderToken!==plannerRenderSequence)return;
  const prerequisiteStartedAt=performance.now();
  const prerequisites=missingStrategicPrerequisiteLevers(selectedRows.map(row=>row.analysis),getCost);
  if(profile)profile.prerequisitePreparationMs=performance.now()-prerequisiteStartedAt;
  // Bound candidate selection before invoking the existing strategic engine.
  const scope=JSON.stringify({targets,revision:state.strategyCostRevision||0,namespace:state.storageNamespace,
    inventory:manualInventoryRevision,roster:state.roster?.map(r=>[r.id,r.level,r.gearTier,r.activeYellow]),budgets:state.strategyBudgets});
  const candidateStartedAt=performance.now();
  if(state.strategyCandidateScope!==scope){
    const freeGains=Object.fromEntries(selectedRows.map(row=>[String(row.analysis.event.id),summarizePlayableActions(row.analysis).reduce((n,g)=>n+g.points,0)]));
    const selection=selectCostCandidates(selectedRows,{targets,freeGains,keyFor:lever=>{
      const target=upgradeCostTarget(lever);return target?upgradeCostKey(target):null;
    },getCost,stockFor,strategicFor,limit:state.strategyDiscoveryLimit,economicCoefficient:state.strategicPolicy?.economicCoefficient});
    state.strategyCandidateScope=scope;state.strategyCandidateTargetKeys=selection.keys;state.strategyCandidateTotal=selection.total;
  }
  if(profile)profile.candidateSelectionMs=performance.now()-candidateStartedAt;
  const keys=new Set(state.strategyCandidateTargetKeys);
  // Preload the existing archived cost data for every current roster lever once.
  // The bounded search must be able to discover a later lever after a simulated reward.
  const discovery=[...levers,...prerequisites];
  const missing=upgradeCostTargets(discovery).filter(target=>{
    const key=upgradeCostKey(target),failure=state.upgradeCostFailures.get(key);
    return !state.upgradeCosts.has(key)&&(!failure||failure.retryAt<=Date.now());
  });
  let costStatus=null,costCount=null;
  const createCostStatus=()=>{
    const box=el("div","loading-state planner-cost-status"),spin=el("span","loading-spinner");
    const copy=el("span","","Vérification des coûts disponibles…"),count=el("span","row-detail");
    spin.setAttribute("aria-hidden","true");box.setAttribute("role","status");box.setAttribute("aria-live","polite");
    box.append(spin,copy,count);costStatus=box;costCount=count;return box;
  };
  if(missing.length&&!state.strategyDiscoveryJob){
    const namespace=state.storageNamespace,box=createCostStatus();
    host.append(box);state.strategyDiscoveryProgress={done:0,total:missing.length};
    const job=ensureUpgradeCosts(discovery,(done,total)=>{
      if(state.storageNamespace!==namespace)return;
      state.strategyDiscoveryProgress={done,total};
      if(activeProfile){activeProfile.costRequestsCompleted=done;activeProfile.costRequestsTotal=total;}
      if(costCount)costCount.textContent=total?` · ${fmt(done)}/${fmt(total)}`:"";
    });
    state.strategyDiscoveryJob=job;
    job.finally(()=>{
      if(state.strategyDiscoveryJob===job)state.strategyDiscoveryJob=null;
      state.strategyDiscoveryProgress=null;
      if(state.storageNamespace===namespace){state.strategyCostRevision=(state.strategyCostRevision||0)+1;refreshStrategyView();}
    });
  }
  if(state.strategyDiscoveryJob){
    if(!costStatus){
      const progress=state.strategyDiscoveryProgress||{done:0,total:missing.length};
      createCostStatus();costCount.textContent=progress.total?` · ${fmt(progress.done)}/${fmt(progress.total)}`:"";
    }
    if(!costStatus.isConnected)host.append(costStatus);
  }else{
    const costStates=discovery.map(lever=>getCost(lever)?.status||"unavailable");
    if(costStates.length&&costStates.some(status=>status!=="known")){
      const failures=discovery.map(lever=>upgradeCostTarget(lever)).filter(Boolean)
        .filter(target=>state.upgradeCostFailures.get(upgradeCostKey(target))?.retryAt>Date.now());
      const label=costStates.some(status=>status==="known")?"Coûts partiellement disponibles":"Coûts indisponibles";
      host.append(el("p","row-detail",label+(failures.length?` · ${failures.length} vérification(s) à relancer`:"")));
      if(failures.length){
        const retry=el("button","button button-secondary","Réessayer les coûts");retry.type="button";
        retry.addEventListener("click",()=>{for(const target of failures)state.upgradeCostFailures.delete(upgradeCostKey(target));
          state.strategyCostRevision=(state.strategyCostRevision||0)+1;refreshStrategyView();});
        host.append(retry);
      }
    }
  }
  const analyses=selectedRows.map(row=>({...row.analysis,event:{...row.analysis.event,name:row.name},strategyLevers:(row.analysis.strategyLevers||row.analysis.levers||[])
    .filter(lever=>{const target=upgradeCostTarget(lever);return target&&keys.has(upgradeCostKey(target));})}));
  const resourceFor=key=>{const resource=RESOURCES[key],item=inventoryCatalogItem(key);return resource?.itemId?{itemId:resource.itemId,label:resource.label?.fr||key}:item?.id?{itemId:item.id,label:item.names?.fr||key}:null;};
  const dynamicDiscover=simulated=>{
    const discoverStartedAt=activeProfile?performance.now():0;
    const dynamicStockFor=(resource,kind)=>{
      const base=stockFor(resource,kind),rewarded=Number.isSafeInteger(simulated.receipts?.[resource])?simulated.receipts[resource]:0;
      if(base&&Number.isSafeInteger(base.quantity))return {...base,quantity:base.quantity+rewarded};
      return rewarded>0?{quantity:rewarded,source:"récompense simulée"}:base;
    };
    const analysisStartedAt=activeProfile?performance.now():0;
    const simulatedAnalyses=selectedRows.map(source=>{
      const eventId=String(source.analysis.event.id);
      if(source.command){
        const wrapper=getEvent(eventId,"en")||source.analysis.event;
        const planned=commandPlanningData(wrapper,{roster:simulated.roster,stock:dynamicStockFor,now,simulatedPoints:simulated.points});
        return planned.analysis?.supported?{...planned.analysis,event:{...planned.analysis.event,name:source.name}}:null;
      }
      const pair=state.details.get(eventId)||{},eventEn=pair.en||getEvent(eventId,"en"),
        eventFr=pair.fr||getEvent(eventId,"fr")||localizedCalendarEvent(eventId,"fr");
      if(!eventEn?.milestone)return null;
      const nextAnalysis=analyzeMilestoneEvent({eventEn,eventFr,roster:simulated.roster,rosterKnown:Array.isArray(simulated.roster),
        characters:state.characters,traitCatalog:state.traitCatalog,teamAliases:state.teamAliases,now,stock:dynamicStockFor});
      return nextAnalysis.supported?{...nextAnalysis,event:{...nextAnalysis.event,
        points:nextAnalysis.event.points+(simulated.points?.[eventId]||0),name:source.name}}:null;
    }).filter(Boolean);
    if(activeProfile){const elapsed=performance.now()-analysisStartedAt;
      activeProfile.dynamicEventAnalysisMs+=elapsed;activeProfile.maxDynamicEventAnalysisMs=Math.max(activeProfile.maxDynamicEventAnalysisMs||0,elapsed);
      activeProfile.eventsReanalyzed+=selectedRows.length;}
    const modelStartedAt=activeProfile?performance.now():0;
    const discovered=buildStrategicOptimization({analyses:simulatedAnalyses,targets,now,
      getCost:lever=>{const target=upgradeCostTarget(lever,simulated.roster);return target?resolvedUpgradeCost(target):null;},
      stockFor:dynamicStockFor,resourceFor,resourceMeta:strategyResourceMetadata(),
      criterion:"priority",priorityEventId:id,budgets:state.strategyBudgets,strategicFor,strategicPolicy:state.strategicPolicy,discoverOnly:true});
    if(activeProfile){const modelElapsed=performance.now()-modelStartedAt,discoverElapsed=performance.now()-discoverStartedAt;
      activeProfile.modelBuildMs+=modelElapsed;activeProfile.maxModelBuildMs=Math.max(activeProfile.maxModelBuildMs||0,modelElapsed);
      activeProfile.dynamicDiscoverMs+=discoverElapsed;activeProfile.maxDynamicDiscoverMs=Math.max(activeProfile.maxDynamicDiscoverMs||0,discoverElapsed);
      activeProfile.dynamicDiscoverCalls++;activeProfile.optionsReturned+=(discovered.options||[]).length;}
    return (discovered.options||[]).map(option=>{
      if(option.kind==="action"&&Array.isArray(option.presentation?.sourceKeys)&&option.presentation.sourceKeys.length)
        option.transitionKey="action:"+option.presentation.sourceKeys.join("&");
      return option;
    });
  };
  const dynamicDiscoverCooperative=async(simulated,{signal}={})=>{
    const discoverStartedAt=activeProfile?performance.now():0;
    const dynamicStockFor=(resource,kind)=>{
      const base=stockFor(resource,kind),rewarded=Number.isSafeInteger(simulated.receipts?.[resource])?simulated.receipts[resource]:0;
      if(base&&Number.isSafeInteger(base.quantity))return {...base,quantity:base.quantity+rewarded};
      return rewarded>0?{quantity:rewarded,source:"récompense simulée"}:base;
    };
    const simulatedAnalyses=[];
    for(const source of selectedRows){
      await new Promise(resolve=>setTimeout(resolve,0));
      if(signal?.aborted)return [];
      const eventStartedAt=activeProfile?performance.now():0,eventId=String(source.analysis.event.id);
      if(source.command){
        const wrapper=getEvent(eventId,"en")||source.analysis.event;
        const planned=commandPlanningData(wrapper,{roster:simulated.roster,stock:dynamicStockFor,now,simulatedPoints:simulated.points});
        if(planned.analysis?.supported)simulatedAnalyses.push({...planned.analysis,event:{...planned.analysis.event,name:source.name}});
      }else{
        const pair=state.details.get(eventId)||{},eventEn=pair.en||getEvent(eventId,"en"),
          eventFr=pair.fr||getEvent(eventId,"fr")||localizedCalendarEvent(eventId,"fr");
        if(eventEn?.milestone){
          const nextAnalysis=analyzeMilestoneEvent({eventEn,eventFr,roster:simulated.roster,rosterKnown:Array.isArray(simulated.roster),
            characters:state.characters,traitCatalog:state.traitCatalog,teamAliases:state.teamAliases,now,stock:dynamicStockFor});
          if(nextAnalysis.supported)simulatedAnalyses.push({...nextAnalysis,event:{...nextAnalysis.event,
            points:nextAnalysis.event.points+(simulated.points?.[eventId]||0),name:source.name}});
        }
      }
      if(activeProfile){const elapsed=performance.now()-eventStartedAt;
        activeProfile.dynamicEventAnalysisMs+=elapsed;activeProfile.maxDynamicEventAnalysisMs=Math.max(activeProfile.maxDynamicEventAnalysisMs||0,elapsed);
        activeProfile.eventsReanalyzed++;}
    }
    if(signal?.aborted)return [];
    const modelStartedAt=activeProfile?performance.now():0;
    const discovered=buildStrategicOptimization({analyses:simulatedAnalyses,targets,now,
      getCost:lever=>{const target=upgradeCostTarget(lever,simulated.roster);return target?resolvedUpgradeCost(target):null;},
      stockFor:dynamicStockFor,resourceFor,resourceMeta:strategyResourceMetadata(),
      criterion:"priority",priorityEventId:id,budgets:state.strategyBudgets,strategicFor,strategicPolicy:state.strategicPolicy,discoverOnly:true});
    if(activeProfile){const modelElapsed=performance.now()-modelStartedAt,discoverElapsed=performance.now()-discoverStartedAt;
      activeProfile.modelBuildMs+=modelElapsed;activeProfile.maxModelBuildMs=Math.max(activeProfile.maxModelBuildMs||0,modelElapsed);
      activeProfile.dynamicDiscoverMs+=discoverElapsed;activeProfile.maxDynamicDiscoverMs=Math.max(activeProfile.maxDynamicDiscoverMs||0,discoverElapsed);
      activeProfile.dynamicDiscoverCalls++;activeProfile.optionsReturned+=(discovered.options||[]).length;}
    return (discovered.options||[]).map(option=>{
      if(option.kind==="action"&&Array.isArray(option.presentation?.sourceKeys)&&option.presentation.sourceKeys.length)
        option.transitionKey="action:"+option.presentation.sourceKeys.join("&");
      return option;
    });
  };
  if(new URLSearchParams(location.search).get("maddoxxWorker")!=="0"&&typeof Worker==="function"){
    const workerResultHost=el("div","planner-worker-results"),status=el("p","row-detail","Recherche en arrière-plan…");
    const budgetLabel=el("label","planner-target","Budget de transitions"),budgetSelect=el("select","strategy-worker-budget");
    for(const budget of [1200,2500,5000,10000]){
      const option=el("option","",fmt(budget)+" transitions");option.value=String(budget);budgetSelect.append(option);
    }
    budgetSelect.value=String([1200,2500,5000,10000].includes(state.strategySearchBudget)?state.strategySearchBudget:10000);
    budgetLabel.append(budgetSelect);
    const cancelButton=el("button","button button-secondary","Annuler la recherche");cancelButton.type="button";
    host.append(budgetLabel,status,cancelButton,workerResultHost);
    if(profilePanel)host.append(profilePanel.element);
    const buildWorkerSnapshot=async()=>{
      const sources=selectedRows.map(source=>{
        const eventId=String(source.analysis.event.id);
        if(source.command){
          const wrapper=getEvent(eventId,"en")||source.analysis.event;
          const listedEvents=plannerFeederEvents("en");
          const feederRows=commandCenterFeeders(wrapper,listedEvents,now);
          const tiersById={};
          for(const item of [wrapper,...feederRows]){
            const itemId=String(item.id),pair=state.details.get(itemId)||{};
            const detail=pair.fr||getEvent(itemId,"fr")||item;
            const tiers=commandCenterTiersFromDetail(detail);
            if(tiers)tiersById[itemId]=tiers;
          }
          const feeders=feederRows.map(feeder=>{
            const itemId=String(feeder.id),pair=state.details.get(itemId)||{};
            const listed=getEvent(itemId,"en")||feeder;
            const newerList=Number.isFinite(Date.parse(state.eventsEnRetrievedAt||""))&&
              (!Number.isFinite(Date.parse(pair.enRetrievedAt||""))||Date.parse(state.eventsEnRetrievedAt)>=Date.parse(pair.enRetrievedAt));
            const feederEn=withPersonalScoring(pair.en||listed,
              newerList?[listed,pair.progressSource]:[pair.progressSource,listed],{preferSources:newerList});
            return {feeder:feederEn,eventFr:pair.fr||getEvent(itemId,"fr")||null};
          });
          return {kind:"command",id:eventId,name:source.name,wrapper,feeders,tiersById};
        }
        const pair=state.details.get(eventId)||{};
        return {kind:"milestone",id:eventId,name:source.name,
          eventEn:pair.en||getEvent(eventId,"en"),eventFr:pair.fr||getEvent(eventId,"fr")||localizedCalendarEvent(eventId,"fr")};
      });
      const costTargets=upgradeCostTargets(discovery);
      const costs={};
      const stockIds=new Set(["SC","HC"]);
      const resourceKeys=new Set(Object.keys(RESOURCES));
      let scanned=0;
      for(const item of state.resourceCatalog||[]){
        if(typeof item?.id==="string"){resourceKeys.add(item.id);stockIds.add(item.id);}
        if(++scanned%250===0)await plannerYield();if(renderToken!==plannerRenderSequence)return null;
      }
      for(const resource of Object.values(RESOURCES))if(typeof resource?.itemId==="string")stockIds.add(resource.itemId);
      for(const [itemId] of state.manualStock)stockIds.add(itemId);
      for(const itemId of Object.keys(state.inventory||{})){
        stockIds.add(itemId);if(++scanned%250===0)await plannerYield();if(renderToken!==plannerRenderSequence)return null;
      }
      for(const itemId of Object.keys(state.balances||{})){
        stockIds.add(itemId);if(++scanned%250===0)await plannerYield();if(renderToken!==plannerRenderSequence)return null;
      }
      for(const snapshot of Object.values(state.inventoryTypes||{}))for(const row of snapshot?.rows||[]){
        const itemId=inventoryItemId(row);if(typeof itemId==="string")stockIds.add(itemId);
        if(++scanned%250===0)await plannerYield();if(renderToken!==plannerRenderSequence)return null;
      }
      for(let index=0;index<costTargets.length;index++){
        const target=costTargets[index],key=upgradeCostKey(target),cost=resolvedUpgradeCost(target);
        costs[key]=cost;
        for(const item of cost?.costs||[])if(typeof item?.itemId==="string")stockIds.add(item.itemId);
        if(index%40===39)await plannerYield();if(renderToken!==plannerRenderSequence)return null;
      }
      const stock={};scanned=0;
      for(const itemId of stockIds){
        stock[itemId]=stockFor(itemId);
        if(++scanned%250===0)await plannerYield();if(renderToken!==plannerRenderSequence)return null;
      }
      const resourceByKey={};scanned=0;
      for(const key of resourceKeys){
        resourceByKey[key]=resourceFor(key);
        if(++scanned%250===0)await plannerYield();if(renderToken!==plannerRenderSequence)return null;
      }
      const strategicProfiles=[];
      if(state.strategicProfiles instanceof Map){
        scanned=0;
        for(const [key,value] of state.strategicProfiles){
          const id=typeof key==="string"?key:String(key?.id||"");
          if(id)strategicProfiles.push([id,value]);
          if(++scanned%250===0)await plannerYield();if(renderToken!==plannerRenderSequence)return null;
        }
      }
      return {analyses,targets,now,priorityEventId:id,budgets:state.strategyBudgets,
        resourceMeta:strategyResourceMetadata(),resourceByKey,stock,costs,
        strategicProfiles,strategicPolicy:state.strategicPolicy,
        roster:Array.isArray(state.roster)?state.roster:[],
        characters:state.characters,traitCatalog:state.traitCatalog,teamAliases:state.teamAliases,
        resourceCatalog:state.resourceCatalog,occurrences:state.eventsEn,sources};
    };
    await plannerYield();if(renderToken!==plannerRenderSequence)return null;if(renderToken!==plannerRenderSequence)return;
    const snapshotStartedAt=performance.now(),workerSnapshot=await buildWorkerSnapshot();
    if(profile)profile.snapshotBuildMs=performance.now()-snapshotStartedAt;
    if(renderToken!==plannerRenderSequence||!workerSnapshot)return;
    const startWorkerSearch=()=>{
      if(state.strategySearchWorker){state.strategySearchWorker.cancel();state.strategySearchWorker=null;}
      const requestId=++state.strategySearchRequestId,budget=Number(budgetSelect.value);
      state.strategySearchBudget=budget;workerResultHost.replaceChildren();
      status.textContent="Recherche en arrière-plan · "+fmt(budget)+" transitions maximum.";
      loading.hidden=false;loadingText.textContent=status.textContent;cancelButton.disabled=false;
      const workerStartedAt=performance.now(),workerProfile=profile?{...profile,startedAt:workerStartedAt,
        inputPreparationMs:performance.now()-profile.startedAt,dynamicDiscoverCalls:0,dynamicEventAnalysisMs:0,maxDynamicEventAnalysisMs:0,
        modelBuildMs:0,maxModelBuildMs:0,dynamicDiscoverMs:0,maxDynamicDiscoverMs:0,
        eventsReanalyzed:0,optionsReturned:0,optimizerMs:0,renderMs:0,workerMode:true,firstResultMs:null,
        maxFrameGapMs:0,frameGapsOver100ms:0}:null;
      activeProfile=workerProfile;
      if(workerProfile){
        stopFrameMonitor();
        workerProfile.maxFrameGapMs=profile?.maxFrameGapMs||0;
        workerProfile.frameGapsOver100ms=profile?.frameGapsOver100ms||0;
        stopFrameMonitor=startStrategyFrameMonitor(workerProfile);
      }
      let profileRecorded=false;
      if(profilePanel)profilePanel.update(workerProfile);
      let provisionalKey=null,lastProgressRenderAt=0;
      const input={searchSnapshot:workerSnapshot,initialState:{roster:workerSnapshot.roster},
        maxStates:24,maxNodes:budget,maxDepth:32,maxAlternatives:5};
      const recordProfile=()=>{
        if(!workerProfile||profileRecorded)return;
        profileRecorded=true;stopFrameMonitor();
        workerProfile.optimizerMs=performance.now()-workerStartedAt;
        workerProfile.renderStartedAt=workerProfile.renderStartedAt||performance.now();
        workerProfile.renderMs=performance.now()-workerProfile.renderStartedAt;
        workerProfile.totalMs=performance.now()-workerProfile.startedAt;workerProfile.recordedAt=Date.now();
        if(profilePanel)profilePanel.update(workerProfile);
        const runs=Array.isArray(window.__MADDOXX_PROFILE_RUNS__)?window.__MADDOXX_PROFILE_RUNS__:[];
        runs.push(workerProfile);if(runs.length>50)runs.splice(0,runs.length-50);window.__MADDOXX_PROFILE_RUNS__=runs;
      };
      try{
        loadingText.textContent="Démarrage du moteur en arrière-plan…";
        const setupStartedAt=performance.now();
        const run=startDynamicSearchWorker({input,
          onProgress:result=>{
            if(requestId!==state.strategySearchRequestId)return;
            if(workerProfile&&result.profile)Object.assign(workerProfile,result.profile);
            const candidate=result.strategies?.[0],candidateKey=candidate?.steps?.length?JSON.stringify(candidate):null,nowAt=performance.now();
            if(candidateKey&&candidateKey!==provisionalKey&&(!provisionalKey||nowAt-lastProgressRenderAt>=1000)){
              renderDynamicWorkerResult(workerResultHost,result,analysis,selectedRows,id,missing,keys,getCost,stockFor);
              provisionalKey=candidateKey;lastProgressRenderAt=nowAt;
              if(workerProfile&&workerProfile.firstResultMs===null)workerProfile.firstResultMs=nowAt-workerStartedAt;
            }
            status.textContent="Résultat provisoire · "+fmt(result.nodes||0)+" transitions · profondeur "+
              fmt(result.strategies?.[0]?.steps?.length||0)+" · recherche en cours.";
            loadingText.textContent=status.textContent;
            if(profilePanel)profilePanel.update(workerProfile);
          },
          onComplete:result=>{
            if(requestId!==state.strategySearchRequestId)return;
            state.strategySearchWorker=null;
            if(workerProfile){
              Object.assign(workerProfile,result.profile||{});
              workerProfile.transitions=result.nodes??null;workerProfile.statesExplored=result.statesExplored??null;
              workerProfile.truncated=result.truncated===true;workerProfile.strategyCount=result.strategies?.length||0;recordProfile();
            }
            renderDynamicWorkerResult(workerResultHost,result,analysis,selectedRows,id,missing,keys,getCost,stockFor);
            loading.hidden=true;
            status.textContent=result.truncated?
              "Recherche terminée avec une limite atteinte · "+fmt(result.nodes||0)+" transitions.":
              "Recherche terminée · "+fmt(result.nodes||0)+" transitions.";
            cancelButton.disabled=true;
          },
          onError:error=>{
            if(requestId!==state.strategySearchRequestId)return;
            state.strategySearchWorker=null;status.textContent="Worker indisponible · "+String(error?.message||"échec du calcul");
            loadingText.textContent=status.textContent;loading.querySelector(".loading-spinner")?.remove();
            cancelButton.disabled=true;if(workerProfile){workerProfile.workerError=true;recordProfile();}
          }
        });
        if(workerProfile)workerProfile.workerSetupMs=performance.now()-setupStartedAt;
        state.strategySearchWorker=run;
        cancelButton.onclick=()=>{
          if(requestId!==state.strategySearchRequestId)return;
          run.cancel();state.strategySearchWorker=null;state.strategySearchRequestId++;
          status.textContent="Recherche annulée · résultat provisoire conservé.";
          loading.hidden=true;cancelButton.disabled=true;if(workerProfile){workerProfile.cancelled=true;recordProfile();}
        };
      }catch(error){
        status.textContent="Worker indisponible · "+String(error?.message||"échec du calcul");
        loadingText.textContent=status.textContent;loading.querySelector(".loading-spinner")?.remove();
        cancelButton.disabled=true;if(workerProfile){workerProfile.workerError=true;recordProfile();}
      }
    };
    budgetSelect.addEventListener("change",startWorkerSearch);
    startWorkerSearch();
    return;
  }
  const optimizerStartedAt=profile?performance.now():0;
  const result=buildStrategicOptimization({analyses,targets,now,getCost,stockFor,resourceFor,resourceMeta:strategyResourceMetadata(),
    criterion:"priority",priorityEventId:id,budgets:state.strategyBudgets,strategicFor,strategicPolicy:state.strategicPolicy,
    dynamicRoster:state.roster,dynamicDiscover,dynamicLimits:{maxStates:24,maxNodes:1200,maxDepth:32,maxAlternatives:5}});
  if(profile){profile.optimizerMs=performance.now()-optimizerStartedAt;profile.transitions=result.nodes??null;
    profile.statesExplored=result.statesExplored??null;profile.truncated=result.truncated===true;
    profile.strategyCount=result.strategies?.length||0;profile.renderStartedAt=performance.now();}
  const optionMap=new Map();
  for(const option of [...(result.options||[]),...(result.conditionalOptions||[]),...(result.partialCostOptions||[])])
    if(option.kind==="upgrade"){
      if(option.presentation?.kind==="iso")option.presentation.isoClass=activeIsoClass(option.presentation.character?.id);
      if(upgradeIdentity(option.presentation))optionMap.set(option.id,option);
    }
  state.personalOptions=optionMap;
  const chosen=result.strategies?.[0],conditional=result.conditionalStrategies?.[0];
  if(chosen)appendStrategy(host,chosen,result.options,selectedRows,{priorityEventId:id});
  if(conditional&&conditional.selected.some(choice=>choice.kind==="upgrade"))
    compactDetails(host,"Recommandation conditionnelle",body=>appendStrategy(body,conditional,result.conditionalOptions,selectedRows,{conditional:true,priorityEventId:id}));
  // Possible upgrades are independent of the optimizer's recommendation.
  const possible=[];
  for(const lever of analysis.strategyLevers||analysis.levers||[]){
    const target=upgradeCostTarget(lever),raw=target?getCost(lever):null;
    const option=possibleUpgradeOption(lever,{target,cost:raw,stockFor});
    if(!option)continue;
    if(possible.some(o=>o.id===option.id))continue;
    optionMap.set(option.id,option);possible.push(option);
  }
  if(possible.length)compactDetails(host,`Améliorations possibles · ${possible.length}`,body=>{
    for(const option of possible){
      const p=option.presentation,row=el("div","planner-result-row");
      addSafeImage(row,p.character?.portrait,"planner-mini-portrait");
      row.append(el("strong","",`${characterNameFr(p.character)} · ${upgradeKindLabel(p.kind,p)} ${p.from} → ${p.to}`));
      row.append(el("span","row-detail",option.costs.map(c=>`${fmt(c.quantity)} · ${upgradeMaterialName(c.resource,p.kind)}`).join(" · ")));
      personalUpgradeButton(row,option);body.append(row);
    }
  });
  if(!chosen&&!conditional&&!missing.length)host.append(el("p","row-detail","Aucune recommandation confirmée pour ce palier."));
  if(state.strategyCandidateTotal>keys.size){
    const more=el("button","button button-secondary","Examiner d’autres améliorations");more.type="button";
    more.dataset.expandPersonalSearch="";host.append(more);
  }
  if(result.searchMode==="bounded")host.append(el("p","row-detail","Une meilleure combinaison peut exister."));
  loading.hidden=true;
  if(profilePanel)host.append(profilePanel.element);
  if(profile){
    stopFrameMonitor();
    profile.renderMs=performance.now()-profile.renderStartedAt;profile.totalMs=performance.now()-profile.startedAt;
    profile.recordedAt=Date.now();
    if(profilePanel)profilePanel.update(profile);
    const runs=Array.isArray(window.__MADDOXX_PROFILE_RUNS__)?window.__MADDOXX_PROFILE_RUNS__:[];
    runs.push(profile);if(runs.length>50)runs.splice(0,runs.length-50);
    window.__MADDOXX_PROFILE_RUNS__=runs;
  }
}
function renderDynamicWorkerResult(host,result,analysis,selectedRows,priorityEventId,missing,keys,getCost,stockFor){
  host.replaceChildren();
  const optionMap=new Map();
  for(const option of [...(result.options||[]),...(result.conditionalOptions||[]),...(result.partialCostOptions||[])])
    if(option.kind==="upgrade"){
      if(option.presentation?.kind==="iso")option.presentation.isoClass=activeIsoClass(option.presentation.character?.id);
      if(upgradeIdentity(option.presentation))optionMap.set(option.id,option);
    }
  state.personalOptions=optionMap;
  const chosen=result.strategies?.[0],conditional=result.conditionalStrategies?.[0];
  if(chosen)appendStrategy(host,chosen,result.options,selectedRows,{priorityEventId});
  if(conditional&&conditional.selected.some(choice=>choice.kind==="upgrade"))
    compactDetails(host,"Recommandation conditionnelle",body=>appendStrategy(body,conditional,result.conditionalOptions,selectedRows,{conditional:true,priorityEventId}));
  const possible=[];
  for(const lever of analysis.strategyLevers||analysis.levers||[]){
    const target=upgradeCostTarget(lever),raw=target?getCost(lever):null;
    const option=possibleUpgradeOption(lever,{target,cost:raw,stockFor});
    if(!option||possible.some(row=>row.id===option.id))continue;
    optionMap.set(option.id,option);possible.push(option);
  }
  if(possible.length)compactDetails(host,`Améliorations possibles · ${possible.length}`,body=>{
    for(const option of possible){
      const presentation=option.presentation,row=el("div","planner-result-row");
      addSafeImage(row,presentation.character?.portrait,"planner-mini-portrait");
      row.append(el("strong","",`${characterNameFr(presentation.character)} · ${upgradeKindLabel(presentation.kind,presentation)} ${presentation.from} → ${presentation.to}`));
      row.append(el("span","row-detail",option.costs.map(cost=>`${fmt(cost.quantity)} · ${upgradeMaterialName(cost.resource,presentation.kind)}`).join(" · ")));
      personalUpgradeButton(row,option);body.append(row);
    }
  });
  if(!chosen&&!conditional&&!missing.length)host.append(el("p","row-detail","Aucune recommandation confirmée pour ce palier."));
  if(state.strategyCandidateTotal>keys.size){
    const more=el("button","button button-secondary","Examiner d’autres améliorations");more.type="button";
    more.dataset.expandPersonalSearch="";host.append(more);
  }
  if(result.truncated)host.append(el("p","row-detail","Une meilleure combinaison peut exister."));
}
function personalUpgradeButton(parent,option){
  const identity=upgradeIdentity(option.presentation);if(!identity)return;
  const selected=Boolean(state.personal.upgrades[identity.key]);
  const button=el("button","button "+(selected?"button-restore":"button-secondary"),selected?"Retirer de À faire":"Ajouter à À faire");
  button.type="button";button.dataset.personalOption=option.id;parent.append(button);
}
function renderCurrentPanel(){
  if(state.tab==="todo")renderTodo();
  else if(state.tab==="rewards")renderRewardSearch();
  else if(state.tab==="stock")renderStock();
  else if(state.tab==="events")refreshStrategyView();
}
function openPersonalEvent(id){
  if(!canAnalyze(id)||state.skipped.has(String(id)))return;
  setTab("events");void showSelected(id);
}
function personalProjection(rows,choices=state.personal.upgrades){
  const free=summarizeSharedPlayableActions(rows.map(row=>row.analysis));
  return personalProjectedScores(rows,free,choices,lever=>{
    const classId=lever.kind==="iso"?activeIsoClass(lever.character?.id):null;
    return upgradeIdentity({...lever,isoClass:classId});
  });
}
function combatInstruction(mode,role,all,win){
  const place=mode==="war"?"de guerre d’alliances":mode==="crucible"?"de l’Épreuve cosmique":"en "+compactMode(mode);
  const position=role==="either"?" en attaque ou en défense":role==="attack"?" en attaque":role==="defense"?" en défense":"";
  return (win?"Remporter un combat":all?"Combattre avec toute l’équipe":"Utiliser l’équipe")+position+" "+place;
}
// A single timer updates visible deadlines. No network request is made.
let deadlineTimer;
function scheduleDeadlines(){
  clearTimeout(deadlineTimer);
  if(document.visibilityState==="hidden")return;
  const now=Date.now()/1000;
  let next=60-(Date.now()%60000)/1000;
  for(const node of document.querySelectorAll("[data-deadline]")){
    const end=Number(node.dataset.deadline);
    for(const boundary of [end-86400,end])if(boundary>now)next=Math.min(next,boundary-now);
  }
  deadlineTimer=setTimeout(updateDeadlines,Math.max(30,next*1000+30));
}
function updateDeadlines(){
  const now=Date.now()/1000;
  let expired=false;
  for(const node of document.querySelectorAll("[data-deadline]")){
    const end=Number(node.dataset.deadline);
    node.classList.toggle("is-urgent",deadlineUrgent(end,now));
    if(end<=now)expired=true;
  }
  for(const node of document.querySelectorAll("[data-time-target]")){
    const left=secondsRemaining(Number(node.dataset.timeTarget),now);
    node.textContent=node.dataset.timeStatus==="future"&&left>0?"Commence dans "+durationLabel(left):
      left>0?"Fin dans "+durationLabel(left):"Terminé";
  }
  for(const node of document.querySelectorAll("[data-event-countdown]")){
    const event=getEvent(node.dataset.eventCountdown,"fr")||getEvent(node.dataset.eventCountdown,"en");
    if(event)node.textContent=eventTimeLabel(event,now);
  }
  if(expired&&state.tab==="todo"){invalidatePersonalAnalysis();renderTodo();}
  scheduleDeadlines();
}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")updateDeadlines();else clearTimeout(deadlineTimer);});
let commandRewardJob=null;
const commandRewardAttempts=new Set();
function requestCommandRewards(rows){
  const namespace=state.storageNamespace;
  const targets=rows.filter(row=>row.command&&!commandRewardAttempts.has(namespace+":"+row.item.id))
    .filter(row=>commandCenterFeeders(getEvent(row.item.id,"en")||row.item,state.eventsEn,Date.now()/1000)
      .some(event=>!state.details.has(String(event.id))&&!hasAllObjectiveRewards(event)));
  if(commandRewardJob||!targets.length)return;
  for(const row of targets)commandRewardAttempts.add(namespace+":"+row.item.id);
  commandRewardJob=(async()=>{
    for(const row of targets){
      if(state.storageNamespace!==namespace)break;
      await loadCommandCenterDetails(row.item.id);
    }
  })().finally(()=>{
    commandRewardJob=null;
    if(state.storageNamespace){
      invalidatePersonalAnalysis();
      if(state.tab==="todo")renderTodo();
      else if(state.tab==="rewards")renderRewardSearch();
    }
  });
}
function renderTodo(){
  const root=$("todo-view");root.replaceChildren();
  if(!state.storageNamespace||!eligibilityAvailable()){
    root.append(el("p","muted","Connecte ton compte pour retrouver tes actions."));return;
  }
  const rows=strategicAnalyses(Math.floor(Date.now()/1000));
  requestCommandRewards(rows);
  const free=summarizeSharedPlayableActions(rows.map(row=>row.analysis));
  const section=el("section","planner-compact-block");section.append(el("h3","","Actions gratuites · "+free.length));
  const entries=[];
  for(const group of free){
    if(group.teamSubject){
      entries.push({group,team:true,members:group.members||[],events:group.events,uses:group.uses});
    }else if(group.characters.length){
      for(const [personIndex,person] of group.characters.entries()){
        const members=actionMembersForCharacter(group.members,person.id,personIndex===0);
        if(members.length){
          const events=new Map();
          for(const m of members){
            if(!events.has(m.event.id))events.set(m.event.id,{...m.event,points:0});
            events.get(m.event.id).points+=m.event.points;
          }
          entries.push({group,person,members,events:[...events.values()],uses:Math.max(...members.map(m=>m.available))});
        }
      }
    }else entries.push({group,members:group.members||[],events:group.events,uses:group.uses});
  }
  const firstDeadline=events=>Math.min(...events.map(e=>Number(e.endTime)).filter(t=>t>Date.now()/1000));
  entries.sort((a,b)=>firstDeadline(a.events)-firstDeadline(b.events));
  for(const entry of entries){
    const {group,person,events,uses,team,members:entryMembers=group.members||[]}=entry;
    const row=el("div","planner-result-row personal-action"),copy=el("div","planner-compact-copy");
    row.dataset.deadline=String(firstDeadline(events));
    row.classList.toggle("is-urgent",deadlineUrgent(firstDeadline(events)));
    if(team){
      const portraits=el("div","team-portraits");
      for(const c of group.teamSubject.characters)addSafeImage(portraits,c.portrait,"team-portrait",characterNameFr(c));
      row.append(portraits);
    }else if(person)addSafeImage(row,person.portrait,"planner-mini-portrait",characterNameFr(person));
    const source=group.members?.find(m=>person&&m.action.character?.id===person.id)?.action||group.members?.[0]?.action;
    const name=group.login?"Connexion quotidienne":team?group.teamSubject.name:
      source?objectiveLabelFr(source):
      compactMode(group.mode)+(group.trait?" · Personnages de trait":"");
    copy.append(el("strong","",name),el("span","row-detail","Action gratuite"));
    if(team)copy.append(el("span","row-detail",combatInstruction(group.mode,group.role,group.teamSubject.all,group.winRequired)));
    if(person){
      const seen=new Set();
      for(const m of group.members.filter(m=>m.action.character?.id===person.id)){
        const key=m.event.id+":"+m.action.index;if(seen.has(key))continue;seen.add(key);
        if(Number.isSafeInteger(m.action.progress)&&Number.isSafeInteger(m.action.cap))
          copy.append(el("span","row-detail",m.event.name+" · "+fmt(m.action.progress)+" / "+pointCount(m.action.cap)));
      }
    }
    const unit=group.members?.[0]?.action.unit|| (group.login?"login":"combat");
    const units={card:"carte",wave:"vague",activity:"partie",login:"connexion",combat:"combat"};
    const noun=units[unit]||"combat",adjective=["carte","vague","partie","connexion"].includes(noun)?"restante":"restant";
    copy.append(el("span","row-detail",frenchCount(uses,noun,adjective)));
    for(const rewardGroup of directRewardGroupsForActionMembers(entryMembers,uses)){
      copy.append(el("span","row-detail","Récompenses directes · "+rewardGroup.eventName));
      const chips=el("div","cc-plan-rewards");
      for(const item of rewardGroup.items)chips.append(renderCommandCenterReward(item));
      copy.append(chips);
    }
    const end=firstDeadline(events);
    const countdown=el("span","row-detail","À terminer dans "+durationLabel(end-Date.now()/1000));
    countdown.dataset.timeTarget=String(end);copy.append(countdown);
    for(const event of events){
      const link=el("button","personal-event-link",event.name+" · +"+pointCount(event.points)+" · "+eventDate(event.endTime));
      link.type="button";link.dataset.openPersonalEvent=event.id;copy.append(link);
    }
    row.append(copy);section.append(row);
  }
  section.querySelector("h3").textContent="Actions gratuites · "+entries.length;
  if(!free.length)section.append(el("p","muted","Aucune action gratuite confirmée à faire pour le moment."));
  root.append(section);

  const tierRows=rows.filter(row=>row.analysis?.event&&Number.isSafeInteger(row.analysis.event.points));
  const currentScores=Object.fromEntries(tierRows.map(row=>[String(row.analysis.event.id),row.analysis.event.points]));
  const projectedScores=personalProjection(tierRows,{});
  const crossedTiers=projectedTierRows(tierRows,currentScores,projectedScores);
  const tierGroups=new Map();
  for(const source of crossedTiers){
    const key=String(source.eventId)+":"+String(source.tier);
    if(!tierGroups.has(key))tierGroups.set(key,{...source,rewards:[],rewardDataKnown:false});
    const group=tierGroups.get(key);
    group.rewards.push(...source.rewards);
    group.rewardDataKnown=group.rewardDataKnown||source.rewardDataKnown;
  }
  if(tierGroups.size)compactDetails(root,`Paliers accessibles avec ces actions · ${tierGroups.size}`,body=>{
    body.append(el("p","row-detail","Projection conditionnelle : termine les actions affichées, puis réclame chaque palier dans le jeu."));
    for(const source of tierGroups.values()){
      const row=el("div","planner-result-row personal-action"),copy=el("div","planner-compact-copy");
      copy.append(el("strong","",source.eventName+" · Palier "+source.tier));
      copy.append(el("span","row-detail",fmt(source.goal)+" pts · score projeté "+fmt(source.score)+" pts"));
      const chips=el("div","cc-plan-rewards");
      for(const reward of mergeRewardItems(source.rewards))chips.append(renderCommandCenterReward(reward));
      if(chips.childElementCount)copy.append(chips);
      else copy.append(el("span","row-detail",source.rewardDataKnown
        ?"Aucune récompense déclarée pour ce palier dans les données reçues."
        :"Détails des récompenses indisponibles pour ce palier."));
      const link=el("button","personal-event-link",source.eventName);
      link.type="button";link.dataset.openPersonalEvent=source.eventId;copy.append(link);
      row.append(copy);body.append(row);
    }
  });

  const conditional=summarizeConditionalActions(rows.map(row=>row.analysis),Math.floor(Date.now()/1000));
  if(conditional.length)compactDetails(root,`Disponibilité à vérifier · ${conditional.length}`,body=>{
    for(const entry of conditional){
      const {action}=entry,row=el("div","planner-result-row personal-action"),copy=el("div","planner-compact-copy");
      row.dataset.deadline=String(entry.deadline);row.classList.toggle("is-urgent",deadlineUrgent(entry.deadline));
      addSafeImage(row,action.character?.portrait,"planner-mini-portrait",action.character?.name||"");
      copy.append(el("strong","",objectiveLabelFr(action)));
      copy.append(el("span","row-detail",entry.reason==="combatUnavailable"?
        "Mode actuellement indisponible":"Disponibilité du mode à vérifier"));
      if(Number.isSafeInteger(action.progress)&&Number.isSafeInteger(action.cap))
        copy.append(el("span","row-detail",`${fmt(action.progress)} / ${pointCount(action.cap)}`));
      if(Number.isSafeInteger(action.fightsLeft)&&action.fightsLeft>0)
        copy.append(el("span","row-detail",`${actionCountLabel(action.fightsLeft,action.unit)} si le mode devient accessible`));
      if(action.requirementDetails?.length)renderRequirementFacts(copy,action);
      const points=Number.isSafeInteger(action.phasePoints)?action.phasePoints:action.pointsPerAction;
      if(Number.isSafeInteger(points)&&points>0)copy.append(el("span","row-detail",`À la validation · +${pointCount(points)} · ${entry.eventName}`));
      if(Array.isArray(action.directRewards)&&action.directRewards.length){
        copy.append(el("span","row-detail","Récompense directe à la validation de cet objectif"));
        const chips=el("div","cc-plan-rewards");
        for(const reward of action.directRewards)chips.append(renderCommandCenterReward(reward));
        copy.append(chips);
      }
      const deadline=el("span","row-detail","Échéance · "+eventDate(entry.deadline));
      deadline.dataset.timeTarget=String(entry.deadline);copy.append(deadline);
      const link=el("button","personal-event-link",entry.eventName);link.type="button";link.dataset.openPersonalEvent=entry.eventId;copy.append(link);
      row.append(copy);body.append(row);
    }
  });

  const possibleById=new Map(),plannedKeys=new Set(Object.values(state.personal.upgrades).map(item=>item.key));
  for(const source of rows)for(const lever of source.analysis.strategyLevers||source.analysis.levers||[]){
    const target=upgradeCostTarget(lever),cost=target?resolvedUpgradeCost(target):null;
    const option=possibleUpgradeOption(lever,{target,cost,stockFor:id=>upgradeStockValue(id,lever.kind)});
    if(!option)continue;
    const identity=upgradeIdentity(option.presentation);
    if(!identity||plannedKeys.has(identity.key))continue;
    option.presentation.events=[String(source.analysis.event.id)];
    const prior=possibleById.get(option.id);
    if(prior&&!prior.presentation.events.includes(String(source.analysis.event.id)))
      prior.presentation.events.push(String(source.analysis.event.id));
    else if(!prior)possibleById.set(option.id,option);
  }
  const possible=[...possibleById.values()];
  if(possible.length)compactDetails(root,`Améliorations possibles · ${possible.length}`,body=>{
    for(const option of possible){
      const p=option.presentation,row=el("div","planner-result-row");
      addSafeImage(row,p.character?.portrait,"planner-mini-portrait");
      const copy=el("div","planner-compact-copy");
      copy.append(el("strong","",`${characterNameFr(p.character)} · ${upgradeKindLabel(p.kind,p)} ${p.from} → ${p.to}`));
      copy.append(el("span","row-detail",option.costs.map(c=>`${fmt(c.quantity)} · ${upgradeMaterialName(c.resource,p.kind)}`).join(" · ")));
      const unknownMoney=option.costs.filter(c=>["SC","HC"].includes(c.resource)&&!upgradeStockValue(c.resource,p.kind));
      if(unknownMoney.length)copy.append(el("span","row-detail","Composants disponibles · solde "+unknownMoney.map(c=>upgradeMaterialName(c.resource)).join(" et ")+" à confirmer"));
      else copy.append(el("span","row-detail","Composants nécessaires disponibles · recommandation non automatique"));
      for(const eventId of p.events||[]){
        const event=rows.find(source=>String(source.analysis.event.id)===eventId);
        if(event){const link=el("button","personal-event-link",event.name);link.type="button";link.dataset.openPersonalEvent=eventId;copy.append(link);}
      }
      row.append(copy);personalUpgradeButton(row,option);body.append(row);
    }
  });
  const planned=Object.values(state.personal.upgrades),visiblePlanned=[];
  const investments=el("section","planner-compact-block");investments.append(el("h3","","Améliorations planifiées · "+planned.length));
  for(const item of planned){
    const row=el("div","planner-result-row personal-action"),character=state.characters.find(c=>c.id===item.characterId);
    addSafeImage(row,character?.portrait,"planner-mini-portrait");
    const copy=el("div","planner-compact-copy");
    copy.append(el("strong","",characterNameFr(character||{id:item.characterId})+" · "+upgradeKindLabel(item.kind,item)+" "+item.from+" → "+item.to));
    if(item.costs)copy.append(el("span","row-detail",item.costs.map(c=>fmt(c.quantity)+" · "+upgradeMaterialName(c.resource,item.kind)).join(" · ")));
    else copy.append(el("span","row-detail","Coût à vérifier"));
    const deadlines=[];
    for(const source of rows){
      const matches=(source.analysis.strategyLevers||source.analysis.levers||[]).some(lever=>{
        const target=upgradeCostTarget(lever);
        return upgradeIdentity({...lever,isoClass:target?.classId})?.key===item.key;
      });
      if(matches){deadlines.push(source.item.endTime);const link=el("button","personal-event-link",source.name);link.type="button";link.dataset.openPersonalEvent=String(source.analysis.event.id);copy.append(link);}
    }
    const end=Math.min(...deadlines.filter(t=>t>Date.now()/1000));
    if(!Number.isFinite(end))continue;
    visiblePlanned.push(item);copy.append(el("span","row-detail","Amélioration planifiée"));
    row.dataset.deadline=String(end);row.classList.toggle("is-urgent",deadlineUrgent(end));
    const remove=el("button","button button-secondary","Retirer");remove.type="button";remove.dataset.removePersonal=item.key;
    row.append(copy,remove);investments.append(row);
  }
  investments.querySelector("h3").textContent="Améliorations planifiées · "+visiblePlanned.length;
  if(!visiblePlanned.length)investments.append(el("p","muted","Aucune amélioration choisie."));
  if(visiblePlanned.length){
    const summary=personalCostSummary(Object.fromEntries(visiblePlanned.map(item=>[item.key,item])),id=>upgradeStockValue(id));
    for(const cost of summary.resources)investments.append(el("p","row-detail",
      fmt(cost.quantity)+" · "+upgradeMaterialName(cost.resource)+(cost.held===null?" · solde inconnu":
        cost.missing?" · "+fmt(cost.missing)+" manquants":" · stock suffisant")));
    if(summary.incomplete)investments.append(el("p","row-detail","Certains coûts restent à vérifier."));
    if(summary.resources.some(c=>c.held===null||c.missing>0))
      investments.append(el("p","row-detail","Les projections restent conditionnelles aux ressources nécessaires."));
    const projected=personalProjection(rows);
    const previews=rows.flatMap(row=>upgradeRewardPreview(row.analysis,state.personal.upgrades));
    const unique=new Map(previews.map(row=>[row.id,row]));
    const tierRewards=projectedTierRewards(rows,personalProjection(rows,{}),projected);
    const rewards=mergeRewardItems([...unique.values()].flatMap(row=>row.rewards).concat(tierRewards));
    const balances=Object.fromEntries(summary.resources.map(row=>[row.resource,row.held]));
    const sequence=investmentSequence(visiblePlanned.map(item=>({id:item.key,costs:item.costs,costQuality:item.costQuality})),balances);
    if(sequence.steps.some(step=>step.status!=="funded"))
      investments.append(el("p","row-detail","Le financement initial reste à vérifier dans l’ordre des choix."));
    if(rewards.length){
      investments.append(el("p","row-detail","Récompenses conditionnelles des objectifs et paliers supplémentaires"));
      const chips=el("div","cc-plan-rewards");
      for(const reward of rewards)chips.append(renderCommandCenterReward(reward));
      investments.append(chips);
      for(const cost of summary.resources){
        const receipt=rewards.find(r=>r.id===cost.resource)?.quantity||0;
        if(receipt>0)investments.append(el("p","row-detail",
          upgradeMaterialName(cost.resource)+" · coût brut "+fmt(cost.quantity)+" · coût net conditionnel "+fmt(cost.quantity-receipt)));
      }
    }
    for(const row of rows){
      const id=String(row.analysis.event.id),score=row.analysis.event.points;
      if(Number.isSafeInteger(projected[id])&&projected[id]>score)
        investments.append(el("p","row-detail",row.name+" · "+fmt(score)+" → "+pointCount(projected[id])+" projeté"+(projected[id]===1?"":"s")));
    }
  }
  root.append(investments);
  const agenda=el("section","planner-compact-block personal-agenda");
  agenda.append(el("h3","","Actions par échéance"));
  const actions=[...section.querySelectorAll(":scope > .personal-action"),...investments.querySelectorAll(":scope > .personal-action")]
    .sort((a,b)=>Number(a.dataset.deadline)-Number(b.dataset.deadline));
  for(const action of actions)agenda.append(action);
  if(actions.length){section.remove();root.prepend(agenda);}
  scheduleDeadlines();
}
function rewardAnalysis(event){
  const id=String(event.id),pair=state.details.get(id),fr=pair?.fr||getEvent(id,"fr")||event;
  const en=pair?.en||getEvent(id,"en")||event;
  if(isCommandCenterWrapper(en)){
    const analysis=commandPlanningData(en).analysis;
    return {...analysis,event:{...analysis.event,name:displayName(fr),startTime:event.startTime,endTime:event.endTime}};
  }
  const bracket=en?.milestone?.brackets?.find(b=>b?.objective)||en?.brackets?.find(b=>b?.objective);
  const local=fr?.milestone?.brackets?.find(b=>b?.objective)||fr?.brackets?.find(b=>b?.objective);
  const objective=bracket?.objective,collective=en?.milestone?.type==="alliance";
  const progress=collective?{}:objective?.progress||objective?.contribution||{};
  const offset=Number.isFinite(Number(progress.completionOffset))?Number(progress.completionOffset):0;
  const claims=Array.isArray(progress.claimableTiers)?progress.claimableTiers.map(t=>Number(t)+offset):null;
  const tiers=Object.entries(objective?.tiers||{}).map(([key,tier])=>{
    const localized=local?.objective?.tiers?.[key]||tier;
    const items=localized?.rewards?.allOf||localized?.rewards?.anyOf||[];
    return {tier:Number(key)+offset,goal:Number(tier.goal),rewards:items.map(r=>{
      const item=r.item||r,entry={id:item.id,name:item.name,characterId:item.characterId,icon:item.icon,
        quantity:r.quantity,premium:Boolean(r.isPremium||item.isPremium)};
      return {...entry,nameFr:rewardNameFr(entry),icon:entry.icon||inventoryCatalogItem(entry.id)?.icon||null};
    })};
  });
  const eventRow={id,name:displayName(fr),startTime:event.startTime,endTime:event.endTime,
    points:Number.isSafeInteger(progress.points)?progress.points:null,claimableTiers:claims,
    claimableTiersPremium:Array.isArray(progress.claimableTiersPremium)?progress.claimableTiersPremium.map(t=>Number(t)+offset):null,
    claimedTiers:Array.isArray(progress.claimedTiers)?progress.claimedTiers.map(t=>Number(t)+offset):null};
  const directTiers=commandCenterTiersFromDetail(en)||{};
  const objectiveRewards=objectiveRewardRows(en,directTiers,event);
  const sourceLines=local?.milestone?.scoring?.cappedScorings||[];
  for(const rewardRow of objectiveRewards){
    const method=sourceLines[rewardRow.index]?.methods?.map(item=>stripTags(item.description||"")).filter(Boolean).join(" / ");
    if(method)rewardRow.label=method;
  }
  return {event:eventRow,objectiveRewards,tiers};
}
function renderRewardSearch(){
  const results=$("reward-results"),picker=$("reward-event-picker"),previous=picker.value;results.replaceChildren();picker.replaceChildren();
  if(!state.storageNamespace||!eligibilityAvailable()){results.append(el("p","muted","Les récompenses personnelles sont indisponibles."));return;}
  const selection=calendarSelection("all",false);
  const events=[...new Map([...Object.values(selection.groups).flat()]
    .filter(e=>!state.skipped.has(String(e.id))&&selection.allowed.has(String(e.id))&&
      Number(e.startTime)<=Date.now()/1000&&Number(e.endTime)>Date.now()/1000)
    .map(e=>[String(e.id),e])).values()];
  for(const event of events){const option=el("option","",displayName(event));option.value=String(event.id);picker.append(option);}
  if(events.some(e=>String(e.id)===previous))picker.value=previous;
  $("load-reward-event").disabled=!events.length;
  const analyses=events.map(rewardAnalysis);
  queueRewardReferences(analyses.flatMap(analysis=>[
    ...(analysis.objectiveRewards||[]).flatMap(objective=>objective.rewards||[]),
    ...(analysis.tiers||[]).flatMap(tier=>tier.rewards||[])]));
  requestCommandRewards(strategicAnalyses(Math.floor(Date.now()/1000)));
  const projected=personalProjection(strategicAnalyses(Math.floor(Date.now()/1000)));
  const reference=reward=>{
    const ref=state.itemReferences.get(reward.id),catalog=inventoryCatalogItem(reward.id);
    return {...reward,nameFr:ref?.language==="fr"?ref.name:catalog?.names?.fr||reward.nameFr};
  };
  const searchable=analyses.map(analysis=>({...analysis,
    objectiveRewards:(analysis.objectiveRewards||[]).map(objective=>({...objective,
      rewards:Array.isArray(objective.rewards)?objective.rewards.map(reference):null})),
    tiers:(analysis.tiers||[]).map(tier=>({...tier,rewards:(tier.rewards||[]).map(reference)}))}));
  const matches=rewardSearchRows(searchable,{query:$("reward-query").value,projected});
  const grouped=groupRewardSearchRows(matches,{filter:$("reward-filter").value||"remaining"});
  if(!grouped.length)results.append(el("p","muted","Aucune récompense correspondante dans les données disponibles."));
  const statusLabels={claimable:"À réclamer",earned:"Déjà obtenue",reached:"Palier atteint",completed:"Objectif terminé",conditional:"Conditionnelle",projected:"Projetée",available:"À atteindre",unknown:"Progression inconnue"};
  for(const group of grouped){
    const details=el("details","reward-resource"),summary=el("summary","reward-resource__summary");
    addSafeImage(summary,group.reward.icon||state.itemReferences.get(group.reward.id)?.icon||inventoryCatalogItem(group.reward.id)?.icon,"reward-resource__icon");
    const title=el("span","reward-resource__title",rewardNameFr(group.reward));
    const meta=el("span","reward-resource__meta",group.sources.length+" source"+(group.sources.length===1?"":"s"));
    summary.append(title,meta);
    if(group.claimableQuantity>0)summary.append(el("span","reward-resource__claimable",fmt(group.claimableQuantity)+" à réclamer"));
    if(group.claimableChoiceSources>0)summary.append(el("span","reward-resource__claimable","Choix disponibles"));
    details.append(summary);
    const body=el("div","reward-resource__sources");
    for(const match of group.sources){
      const row=el("div","reward-source"),copy=el("div","planner-compact-copy");
      const origin=match.source==="objective"?"Objectif · "+(match.objectiveLabel||"Action"):"Palier "+match.tier;
      copy.append(el("strong","",match.eventName+" · "+origin));
      copy.append(el("span","row-detail",fmt(match.reward.quantity)+" · "+rewardNameFr(match.reward)+" · "+statusLabels[match.status]+
        (rewardChoiceLabel(match.reward)?" · "+rewardChoiceLabel(match.reward):"")));
      if(Number.isSafeInteger(match.progress)&&Number.isSafeInteger(match.cap))
        copy.append(el("span","row-detail",fmt(match.progress)+" / "+fmt(match.cap)));
      if(match.score!==null&&Number.isSafeInteger(match.goal))copy.append(el("span","row-detail",fmt(match.score)+" / "+pointCount(match.goal)));
      if(match.reward.premium)copy.append(el("span","row-detail","Passe Premium"));
      if(match.source==="objective"&&match.objectiveLabel)
        copy.append(el("span","row-detail","Récompense directe de cet objectif"));
      copy.append(el("span","row-detail","Échéance · "+eventDate(match.endTime)));
      const link=el("button","personal-event-link","Ouvrir "+match.eventName);link.type="button";link.dataset.openPersonalEvent=match.eventId;copy.append(link);
      row.append(copy);body.append(row);
    }
    details.append(body);results.append(details);
  }
}
function resourceLabel(key){return RESOURCES[key]?.label?.fr||"Ressource non identifiée";}
function resourceForItemId(id){return Object.values(RESOURCES).find(resource=>resource.itemId===id)||null;}
function isoCrystalCatalogItem(id){
  const parsed=parseIsoCrystalId(id);
  if(parsed.status==="unknown")return null;
  return {
    id,names:{fr:`Cristal ISO-8 · ${parsed.characterClass} · ${parsed.tier} niveau ${parsed.level} · ${parsed.category}`},
    categoryLabelFr:`Cristal ISO-8 · ${parsed.tier} · niveau ${parsed.level}`,
    iso8Crystal:parsed,identificationStatus:parsed.status
  };
}
function inventoryItemName(item,id){
  const record=state.resourceCatalog.find(entry=>entry.id===id)||isoCrystalCatalogItem(id);
  if(record?.names?.fr)return record.names.fr;
  const resource=resourceForItemId(id);
  if(resource?.names?.fr)return resource.names.fr;
  if(resource?.label?.fr)return resource.label.fr;
  return "Ressource à identifier";
}
function inventoryCatalogItem(id){return state.resourceCatalog.find(entry=>entry.id===id)||isoCrystalCatalogItem(id);}
function safeInventoryIcon(item,id){
  const url=item?.icon||item?.item?.icon||inventoryCatalogItem(id)?.icon;
  return typeof url==="string"&&/^https:\/\/assets\.marvelstrikeforce\.com\//i.test(url)?url:null;
}
function inventoryQuantityText(item){
  if(!item||!Object.hasOwn(item,"quantity")||item.quantity===null||item.quantity===undefined)return "Inconnue";
  const quantity=Number(item.quantity);
  return Number.isFinite(quantity)?fmt(quantity):"Inconnue";
}
function inventoryAllRows(){
  const rows=[];
  for(const [type,snapshot] of Object.entries(state.inventoryTypes)){
    for(const item of snapshot?.rows||[]){const id=inventoryItemId(item);if(id)rows.push({type,item,id});}
  }
  return rows;
}
function renderInventoryItemRow(row){
  const {item,id}=row,line=el("div","inventory-row inventory-row--priority");
  const icon=safeInventoryIcon(item,id);
  if(icon){const image=el("img","inventory-icon");image.src=icon;image.alt="";image.loading="lazy";line.append(image);}
  else line.append(el("span","inventory-icon inventory-icon--empty","◈"));
  const copy=el("div");copy.append(el("strong","inventory-name",inventoryItemName(item,id)));
  line.append(copy,el("strong","inventory-quantity",inventoryQuantityText(item)));return line;
}
function renderSyncedInventory(){
  const priority=$("inventory-priority"),matrix=$("inventory-iso-matrix");
  priority.replaceChildren();matrix.replaceChildren();
  if(!state.inventory){
    priority.append(el("p","muted","L’inventaire n’est pas disponible pour le moment."));
    matrix.append(el("p","muted","Les quantités de cristaux ISO-8 ne sont pas disponibles."));
  }
  const rows=inventoryAllRows(),byId=new Map(rows.map(row=>[row.id,row]));
  const groups={gold:"Or",cores:"Noyaux de puissance",training:"Modules d’entraînement",iso8Ions:"Ions ISO-8"};
  const priorities=state.resourceCatalog.filter(item=>item.priority===true).sort((a,b)=>(a.sortOrder||99)-(b.sortOrder||99));
  const priorityIds=new Set(priorities.map(item=>item.id));
  if(!priorities.length)priority.append(el("p","muted","Les ressources principales ne sont pas encore disponibles."));
  for(const groupKey of Object.keys(groups)){
    const items=priorities.filter(item=>item.group===groupKey);if(!items.length)continue;
    const section=el("section","inventory-summary-group"),heading=el("h4","",groups[groupKey]),list=el("div","inventory-priority-list");
    section.append(heading);let unavailable=0;
    for(const record of items){
      const row=byId.get(record.id);
      if(row)list.append(renderInventoryItemRow(row));
      else{unavailable++;list.append(manualStockField(record.id,record.names?.fr||record.nameFr||record.id));}
    }
    if(list.childElementCount)section.append(list);
    if(unavailable)section.append(el("p","muted","Certaines quantités ne sont pas disponibles."));
    priority.append(section);
  }
  const extraConsumables=rows.filter(row=>row.type==="CONSUMABLE"&&!priorityIds.has(row.id));
  if(extraConsumables.length){
    const details=el("details","inventory-extra-details"),summary=el("summary","",`Autres composants et consommables · ${fmt(extraConsumables.length)}`),list=el("div","inventory-extra-list");
    details.append(summary);let rendered=false;
    details.addEventListener("toggle",()=>{if(!details.open||rendered)return;rendered=true;
      for(const row of extraConsumables)list.append(renderInventoryItemRow(row));details.append(list);});
    priority.append(details);
  }
  const shards=rows.filter(row=>row.type==="SHARD");
  if(shards.length){
    const details=el("details","inventory-extra-details inventory-shard-details"),summary=el("summary","",`Éclats de personnages · ${fmt(shards.length)} · mémoire de session`),list=el("div","inventory-extra-list");
    details.append(summary);let rendered=false;
    details.addEventListener("toggle",()=>{if(!details.open||rendered)return;rendered=true;
      for(const row of shards){const character=state.characters.find(item=>item.yellowStarShardItemId===row.id),line=el("div","inventory-row inventory-row--priority");
        if(character?.portrait)addSafeImage(line,character.portrait,"inventory-icon");else line.append(el("span","inventory-icon inventory-icon--empty","◈"));
        line.append(el("strong","inventory-name",character?"Éclats · "+characterNameFr(character):"Éclats à identifier"),el("strong","inventory-quantity",inventoryQuantityText(row.item)));list.append(line);}
      details.append(list);});
    priority.append(details);
  }
  const isoRows=rows.filter(row=>row.type==="ISOITEM");
  matrix.append(el("h4","","Cristaux ISO-8"));
  matrix.append(el("p","muted","— indique une quantité inconnue. Le niveau accessible ne confirme ni l’amélioration ni son coût."));
  const controls=el("div","iso-matrix-controls");
  const tierSelect=el("select","iso-matrix-select"),levelSelect=el("select","iso-matrix-select");
  tierSelect.id="iso-tier-select";levelSelect.id="iso-level-select";
  tierSelect.setAttribute("aria-label","Palier ISO-8 des cristaux");
  levelSelect.setAttribute("aria-label","Niveau des cristaux ISO-8");
  for(const [value,label] of [["P1","P1 · vert"],["P2","P2 · bleu"],["P3","P3 · violet"],["P4","P4 · orange"]]){
    const option=el("option","",label);option.value=value;tierSelect.append(option);
  }
  for(let level=1;level<=5;level++){const option=el("option","",`Niveau ${level}`);option.value=String(level);levelSelect.append(option);}
  const tierField=el("div","iso-matrix-field"),tierLabel=el("label","","Palier");tierLabel.htmlFor=tierSelect.id;tierField.append(tierLabel,tierSelect);
  const levelField=el("div","iso-matrix-field"),levelLabel=el("label","","Niveau");levelLabel.htmlFor=levelSelect.id;levelField.append(levelLabel,levelSelect);
  controls.append(tierField,levelField);matrix.append(controls);
  const tableHost=el("div","iso-matrix-scroll");matrix.append(tableHost);
  const renderTable=()=>{
    const normalized=isoRows.map(({item,id})=>{
      const raw=item?.quantity;
      const quantity=typeof raw==="number"&&Number.isSafeInteger(raw)&&raw>=0?raw:
        typeof raw==="string"&&/^\d+$/.test(raw.trim())&&Number.isSafeInteger(Number(raw))?Number(raw):null;
      return {id,quantity};
    });
    const model=buildIsoCrystalMatrix(normalized,tierSelect.value,Number(levelSelect.value));
    const table=el("table","iso-matrix");table.dataset.tier=tierSelect.value;
    const head=el("tr");head.append(el("th","","Classe"));
    for(const category of model.categories)head.append(el("th","",category));
    head.append(el("th","","Niveau accessible"));
    const thead=el("thead");thead.append(head);const tbody=el("tbody");
    for(const className of model.classes){
      const line=el("tr");line.append(el("th","",className));
      for(const category of model.categories){
        const cell=model.cells[className][category],td=el("td","iso-matrix-cell iso-matrix-cell--"+cell.state);
        td.textContent=cell.state==="known"?fmt(cell.quantity):"—";
        td.setAttribute("aria-label",cell.state==="known"?`${category} : ${fmt(cell.quantity)}`:`${category} : quantité inconnue`);
        line.append(td);
      }
      const classCodes={Cogneur:"BRAWLER",Tireur:"BLASTER",Contrôleur:"CONTROLLER",Protecteur:"PROTECTOR",Soutien:"SUPPORT"};
      const eligibility=evaluateIsoClassEligibility(normalized,classCodes[className],tierSelect.value,Number(levelSelect.value));
      const eligibilityCell=el("td","iso-matrix-cell iso-matrix-cell--"+eligibility.status);
      eligibilityCell.textContent=eligibility.status==="eligible"?`Niv. ${eligibility.eligibleCombatIsoLevel}`:eligibility.status==="ineligible"?"Cristaux insuffisants":"À vérifier";
      eligibilityCell.setAttribute("aria-label",eligibility.status==="eligible"?"Niveau accessible; amélioration non effectuée et coût non établi":eligibility.status==="ineligible"?"Cristaux insuffisants":"Disponibilité inconnue");
      line.append(eligibilityCell);
      tbody.append(line);
    }
    table.append(thead,tbody);tableHost.replaceChildren(table);
  };
  tierSelect.addEventListener("change",renderTable);levelSelect.addEventListener("change",renderTable);renderTable();
  const dates=Object.values(state.inventoryTypes).map(item=>item?.retrievedAt).filter(Boolean).map(Date.parse).filter(Number.isFinite);
  const latest=dates.length?new Date(Math.max(...dates)):null;
  $("inventory-sync-status").textContent=latest?`Dernière synchronisation : ${syncDate.format(latest)}.`:"Date de mise à jour indisponible.";
}
async function loadBalances(namespace){
  state.balanceStatus="loading";
  try{
    const result=await api({resource:"balances"});
    if(state.storageNamespace!==namespace)return;
    state.balances=normalizePersonalBalances(result.balances);state.balanceStatus="ready";
  }catch{
    if(state.storageNamespace!==namespace)return;
    state.balanceStatus="unavailable";
  }
  invalidatePersonalAnalysis();state.strategyCandidateScope=null;
  if(state.tab==="stock")renderBalances();
  else if(state.tab==="todo")renderTodo();
  else if(state.selectedId)refreshStrategyView();
}
async function saveBalance(field,quantity,feedback){
  const namespace=state.storageNamespace;
  if(!namespace||state.balanceStatus!=="ready")return;
  feedback.textContent="Enregistrement…";
  try{
    const response=await fetch(API+"?resource=balances-v32",{method:"PUT",credentials:"same-origin",cache:"no-store",
      headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({[field]:quantity})});
    const body=await response.json();
    if(!response.ok)throw Error(response.status===409?"conflict":"unavailable");
    if(state.storageNamespace!==namespace)return;
    state.balances=normalizePersonalBalances(body.balances);
    invalidatePersonalAnalysis();state.strategyCandidateScope=null;
    renderBalances();renderSyncedInventory();
  }catch(error){
    if(state.storageNamespace!==namespace)return;
    feedback.textContent=error.message==="conflict"?"Le solde a changé sur un autre appareil. Recharge les soldes.":"Enregistrement indisponible.";
    if(error.message==="conflict"){const retry=el("button","small-button","Recharger");retry.type="button";retry.onclick=()=>loadBalances(namespace);feedback.append(" ",retry);}
  }
}
function renderBalances(){
  const root=$("personal-balances");if(!root)return;
  root.replaceChildren();
  if(state.balanceStatus!=="ready"){
    root.append(el("p","muted",state.balanceStatus==="loading"?"Chargement des soldes…":
      state.balanceStatus==="unavailable"?"Soldes privés indisponibles pour cette connexion. Reconnecte ton compte MSF pour les enregistrer.":"Connecte ton compte pour renseigner tes soldes."));
    return;
  }
  for(const [field,label] of Object.entries(BALANCE_RESOURCES)){
    const row=el("form","personal-balance-row"),record=state.balances[field],icon=inventoryCatalogItem(field)?.icon;
    addSafeImage(row,icon,"inventory-icon");
    const text=el("label","personal-balance-label",label),input=el("input");
    input.type="text";input.inputMode="numeric";input.autocomplete="off";input.placeholder="Inconnu";
    input.value=record?String(record.quantity):"";text.append(input);row.append(text);
    const save=el("button","button button-secondary","Enregistrer");save.type="submit";row.append(save);
    const feedback=el("span","row-detail personal-balance-feedback",record?"Mis à jour le "+syncDate.format(new Date(record.updatedAt)):"Solde inconnu");
    row.append(feedback);
    row.addEventListener("submit",event=>{
      event.preventDefault();const parsed=parseBalanceInput(input.value);
      if(!parsed.valid){feedback.textContent="Saisis un nombre entier positif ou nul.";return;}
      void saveBalance(field,parsed.quantity,feedback);
    });
    root.append(row);
  }
}
function renderStock(){
  renderBalances();
  renderSyncedInventory();
  const root=$("stock-view");root.replaceChildren();const unknown=$("unavailable-stock");unknown.replaceChildren();
  const used=resourcesInUse(state.observations,[...state.skipped]);
  if(!state.eventsEn.length){root.append(el("p","warning","Les événements du compte ne sont pas disponibles; les ressources utiles à la planification restent inconnues."));unknown.append(el("p","muted","Les quantités restent inconnues tant que les événements du compte ne sont pas disponibles."));return;}
  if(!used.length)root.append(el("p","muted","Aucun besoin de ressources n’est confirmé à partir des événements disponibles."));
  for(const key of used){
    const card=el("article","stock-card");card.append(el("h3","",resourceLabel(key)));
    const involved=state.observations.filter(item=>item.uses.includes(key)).map(item=>displayName(getEvent(item.id,"fr")||getEvent(item.id,"en")||activeEvents().find(event=>String(event.id)===String(item.id))||{}));
    card.append(el("p","stock-note",involved.length?"Demandé par : "+[...new Set(involved)].join(", "):"Demandé par les événements en cours."));
    const apiValue=inventoryValue(key),saved=stockEstimate(key);
    if(apiValue!==null)card.append(el("p","ok",`Inventaire synchronisé : ${fmt(apiValue)}. Il reste séparé des quantités ajoutées manuellement.`));
    if(saved){
      card.append(el("p","row-detail",`${saved.source==="estimated"?"Estimation calculée":"Dernière déclaration manuelle"} : ${fmt(saved.value)}${saved.declaredAt?` · mise à jour ${syncDate.format(new Date(saved.declaredAt))}`:""}${saved.spentSince?` · ${fmt(saved.spentSince)} dépensées estimées`:""}${saved.earnedSince?` · ${fmt(saved.earnedSince)} reçues estimées`:""}`));
      if(saved.dataUnavailable)card.append(el("p","warning","Des compteurs manquent; les dépenses et l’estimation ne sont pas confirmées."));
      if(saved.declaredAt&&Date.now()-saved.declaredAt>86400000)card.append(el("p","warning","Cette déclaration date de plus de 24 h; vérifie-la avant de planifier."));
    }
    const row=el("div","stock-row"),label=el("label","","Quantité ajoutée");
    const input=el("input");input.type="text";input.inputMode="decimal";input.autocomplete="off";input.placeholder="Quantité inconnue";input.value=state.drafts[key]??"";input.dataset.stockKey=key;label.append(input);row.append(label);
    const save=el("button","button button-secondary","Enregistrer");save.type="button";save.setAttribute("aria-label","Enregistrer la déclaration de "+resourceLabel(key));save.dataset.action="save-stock";save.dataset.resource=key;row.append(save);
    if(saved&&saved.source==="estimated"){const confirm=el("button","small-button","Confirmer cette estimation");confirm.type="button";confirm.dataset.action="confirm-stock";confirm.dataset.resource=key;row.append(confirm);}
    card.append(row);root.append(card);
    if(apiValue===null){
      const unavailable=el("article","unknown-resource-row");
      const message=saved?.source==="estimated"?`Estimation calculée : ${fmt(saved.value)}. Cette estimation reste séparée de ton inventaire.`:saved?.source==="declared"?`Quantité ajoutée : ${fmt(saved.value)}. Elle reste séparée de ton inventaire synchronisé.`:"Quantité inconnue dans les données synchronisées.";
      unavailable.append(el("strong","",resourceLabel(key)),el("p","",message));
      unknown.append(unavailable);
    }
  }
  if(state.loadingStock)root.prepend(el("p","muted","Lecture des détails d’événements pour actualiser les récompenses des événements…"));
  if(state.history.length){const details=el("details","stock-card");details.append(el("summary","","Historique des déclarations · "+state.history.length));for(const entry of state.history.slice(-20).reverse())details.append(el("p","row-detail",`${resourceLabel(entry.resource)} · ${eventDate(entry.at/1000)} · ${fmt(entry.estimated)} → ${fmt(entry.declared)}`));root.append(details);}
}
async function refreshLedger(){
  buildObservations();renderStock();
}
async function refreshInventory(){
  if(!state.storageNamespace)return;
  const button=$("refresh-inventory");button.disabled=true;$("inventory-sync-status").textContent="Actualisation de l’inventaire personnel…";
  try{
    const safe=itemType=>personalApi({resource:"inventory",itemType,lang:"fr"});
    const [consumables,isoitems,shards,gear,abilities]=await Promise.all(["CONSUMABLE","ISOITEM","SHARD","GEAR","ABILITY_MATERIAL"].map(safe));
    installInventoryResult("CONSUMABLE",consumables);installInventoryResult("ISOITEM",isoitems);installInventoryResult("SHARD",shards);installInventoryResult("GEAR",gear);installInventoryResult("ABILITY_MATERIAL",abilities);
    const hasKnown=Object.values(state.inventoryTypes).some(item=>Array.isArray(item.rows)&&!item.error);
    state.inventory=hasKnown?{}:null;state.inventoryReason=consumables.error||isoitems.error||shards.error||null;
    if(state.inventory)for(const snapshot of Object.values(state.inventoryTypes))for(const item of snapshot.rows||[]){
      const id=inventoryItemId(item),quantity=normalizeInventoryQuantity(item?.quantity);
      if(id&&quantity!==null)state.inventory[id]=quantity;
    }
    renderStock();if(state.selectedId){state.analysis=currentAnalysis();invalidatePersonalAnalysis();renderSelected(getEvent(state.selectedId,"en"),getEvent(state.selectedId,"fr"),state.analysis,null,true);renderCurrentPanel();}
  }finally{button.disabled=false;}
}
function declareStock(key,input,confirm=false){
  const result=parseQuantity(input);if(result.error){banner(`Quantité non reconnue pour ${resourceLabel(key)}.`,"error");return;}
  const prior=state.stock[key]?.ledger;
  const estimate=prior?estimateResource(refreshResource(prior,key,state.observations)):null;
  const value=confirm?(estimate?.value??result.value):result.value;
  state.history.push({resource:key,at:Date.now(),estimated:estimate?.value??null,declared:value});
  state.stock[key]={...(state.stock[key]||{}),ledger:declareResource({resource:key,value,now:Date.now(),observations:state.observations})};
  delete state.drafts[key];saveLocal();renderStock();
  if(state.selectedId){state.analysis=currentAnalysis();renderSelected(getEvent(state.selectedId,"en"),getEvent(state.selectedId,"fr"),state.analysis);}
}
const rosterDate=new Intl.DateTimeFormat("fr-FR",{day:"2-digit",month:"2-digit",year:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
function renderConnection(status){
  const box=$("connection");box.replaceChildren();box.hidden=false;
  if(status.status!=="connected"){
    box.append(el("strong","","Connexion requise"),el("p","row-detail",errorText({body:{reason:status.reason}})));
    const link=el("a","button","Connecter mon compte MSF");link.href="/admin/login/planner?returnTo=events-planner";box.append(link);return;
  }
  const missing=["m3p.f.pr.act","m3p.f.pr.ros"].filter(scope=>!status.scopes.includes(scope));
  if(missing.length){
    box.append(el("p","","Ton compte MSF ne donne pas accès aux données personnelles nécessaires."));
    const link=el("a","button","Autoriser l’accès personnel requis");link.href="/admin/login/planner?returnTo=events-planner";box.append(link);return;
  }
  if(state.refreshing){
    const loading=el("div","roster-loading");loading.setAttribute("role","status");
    loading.append(el("span","","Mise à jour des données"),el("span","roster-loading-bar"));box.append(loading);return;
  }
  if(Array.isArray(state.roster)&&Number.isFinite(Date.parse(state.rosterRetrievedAt||""))){
    const parts=Object.fromEntries(rosterDate.formatToParts(new Date(state.rosterRetrievedAt)).map(p=>[p.type,p.value]));
    box.append(el("p","roster-freshness",`Roster à jour du ${parts.day}/${parts.month}/${parts.year} à ${parts.hour}h${parts.minute}`));
    if(state.rosterRefreshFailed)box.append(el("p","warning","L’actualisation a échoué. Les recommandations utilisent le dernier roster disponible."));
  }else if(state.rosterResolved)box.append(el("p","warning","Le roster est indisponible. Réessaie pour actualiser les recommandations."));
  if(state.catalogStatus==="failed")box.append(el("p","warning","Certains personnages ne peuvent pas encore être identifiés. Réessaie l’actualisation."));
  box.hidden=!box.childElementCount;
}
let overviewInFlight=null;
function loadOverview(options={}){
  if(overviewInFlight)return overviewInFlight;
  const task=performOverview(options).finally(()=>{if(overviewInFlight===task)overviewInFlight=null;});
  overviewInFlight=task;return task;
}
async function performOverview({refreshRoster=false}={}){
  const requestId=++state.overviewRequestId;
  state.refreshing=true;state.rosterRefreshFailed=false;
  if(!Array.isArray(state.roster))state.rosterResolved=false;
  // The explicit page refresh can refresh the in-memory roster cache. Tab
  // changes and event analysis reuse the current in-memory response.
  if(refreshRoster){
    commandRewardAttempts.clear();
    state.personalGeneration++;state.detailRefreshEpoch++;
    state.personalRequests.clear();
    // Keep the displayed snapshot while new personal data is fetched.
  }
  $("refresh").disabled=true;$("event-count").textContent="Chargement des événements personnels…";
  const session=await api({resource:"status"}).catch(error=>({status:"disconnected",reason:error?.body?.reason||error?.body?.error||"session-unavailable"}));
  if(requestId!==state.overviewRequestId)return;
  const namespace=typeof session.storageNamespace==="string"&&SESSION_NAMESPACE_RX.test(session.storageNamespace)?session.storageNamespace:null;
  if(session.reason==="session-unavailable"&&state.storageNamespace){
    state.refreshing=false;$("refresh").disabled=false;
    banner("Actualisation temporairement indisponible. Les dernières données sont conservées.","warning");return;
  }
  if(session.status!=="connected"||!namespace||!Array.isArray(session.scopes)||!session.scopes.includes("m3p.f.pr.ros")){
    clearPersonalState();state.refreshing=false;renderConnection(session);renderEvents();renderCurrentPanel();
    state.refreshing=false;$("refresh").disabled=false;return;
  }
  let sessionNamespace=null;try{sessionNamespace=sessionStorage.getItem(ROSTER_SESSION_ACTIVE_KEY);}catch{}
  const priorNamespace=state.storageNamespace||sessionNamespace;
  if(priorNamespace!==namespace){const requestedEventId=state.initialEventId;clearPersonalState();state.initialEventId=requestedEventId;loadLocal(namespace);}
  else if(!state.storageNamespace)loadLocal(namespace);
  if(!Array.isArray(state.roster))restoreSessionRosterSnapshot(namespace);
  else{
    const age=rosterAge();
    if(age===null||age>ROSTER_FALLBACK_MAX_AGE_MS){state.roster=null;state.rosterRetrievedAt=null;state.rosterStale=false;state.rosterAgeMs=null;state.rosterResolved=false;clearSessionRosterSnapshot();}
    else{state.rosterAgeMs=age;state.rosterStale=state.rosterStale||age>5*60*1000;}
  }
  renderConnection(session);
  if(state.balanceStatus==="idle")void loadBalances(namespace);
  const [french,english,roster,consumables,isoitems,shards,gear,abilities]=await Promise.all([
    personalApi({resource:"events",lang:"fr",...(refreshRoster?{refresh:"1"}:{})}),
    personalApi({resource:"events",lang:"en",...(refreshRoster?{refresh:"1"}:{})}),
    personalApi({resource:"roster",lang:"fr",...(refreshRoster?{refresh:"1"}:{})}),
    ...["CONSUMABLE","ISOITEM","SHARD","GEAR","ABILITY_MATERIAL"].map(itemType=>
      personalApi({resource:"inventory",itemType,lang:"fr",...(refreshRoster?{refresh:"1"}:{})})),
    Promise.all([loadCatalog(),loadCalendar()])
  ]);
  if(requestId!==state.overviewRequestId||state.storageNamespace!==namespace)return;
  const hasRosterScope=session.scopes.includes("m3p.f.pr.ros");
  if(roster&&!roster.error&&Array.isArray(roster.data)){
    const normalized=normalizedSessionRoster(roster.data);
    const retrievedAt=Date.parse(roster.retrievedAt||"");
    const priorTime=Date.parse(state.rosterRetrievedAt||"");
    if(normalized&&Number.isFinite(retrievedAt)&&retrievedAt<=Date.now()+60000&&
      (!Number.isFinite(priorTime)||retrievedAt>=priorTime)){
      state.roster=roster.data;state.rosterRetrievedAt=new Date(retrievedAt).toISOString();state.rosterStale=false;state.rosterAgeMs=Math.max(0,Date.now()-retrievedAt);state.rosterResolved=true;
      saveSessionRosterSnapshot(namespace,normalized,state.rosterRetrievedAt);
    }else if(Number.isFinite(priorTime)&&retrievedAt<priorTime&&Array.isArray(state.roster)){
      state.rosterResolved=true;state.rosterAgeMs=rosterAge();
    }else if(!Array.isArray(state.roster)){
      state.roster=null;state.rosterRetrievedAt=null;state.rosterStale=false;state.rosterAgeMs=null;state.rosterResolved=true;clearSessionRosterSnapshot();
    }else{
      const age=rosterAge();
      if(hasRosterScope&&age!==null&&age<=ROSTER_FALLBACK_MAX_AGE_MS){state.rosterStale=true;state.rosterAgeMs=age;state.rosterResolved=true;}
      else{state.roster=null;state.rosterRetrievedAt=null;state.rosterStale=false;state.rosterAgeMs=null;state.rosterResolved=true;clearSessionRosterSnapshot();}
    }
  }else{
    state.rosterRefreshFailed=true;
    const rosterError=roster?.error||new Error("invalid-roster-response"),age=rosterAge();
    const mayKeep=hasRosterScope&&transientRosterFailure(rosterError)&&Array.isArray(state.roster)&&age!==null&&age<=ROSTER_FALLBACK_MAX_AGE_MS;
    if(mayKeep){state.rosterStale=true;state.rosterAgeMs=age;state.rosterResolved=true;}
    else{state.roster=null;state.rosterRetrievedAt=null;state.rosterStale=false;state.rosterAgeMs=null;state.rosterResolved=true;clearSessionRosterSnapshot();}
  }
  state.refreshing=false;renderConnection(session);
  if(french.error&&state.eventsFr.length&&!([401,403].includes(french.error.status))){
    state.refreshing=false;$("refresh").disabled=false;
    banner("Actualisation temporairement indisponible. Les dernières données sont conservées.","warning");return;
  }
  state.eligibility=personalEventEligibility(french);
  if(french.error){state.eventsFr=[];state.eventsEn=[];state.selectedId=null;state.analysis=null;state.observations=[];banner("Les événements ne sont pas disponibles pour le moment.","error");$("event-count").textContent="Événements indisponibles";$("events-list").replaceChildren(el("p","warning","Le compte est connecté, mais la liste des événements n’est pas disponible."));
    if(state.selectedId){state.analysis=currentAnalysis();renderCurrentPanel();}
    state.refreshing=false;$("refresh").disabled=false;return;}
  state.eventsFr=Array.isArray(french.data)?french.data:[];
  // The action classifier consumes the English API copy; French stays the source
  // for labels and event presentation.
  state.eventsEn=Array.isArray(english.data)?english.data:state.eventsFr;
  state.eventsEnRetrievedAt=english.retrievedAt||null;
  const invOk=[consumables,isoitems,shards,gear,abilities].some(result=>!result.error);
  state.inventory=invOk?{}:null;state.inventoryReason=consumables.error||isoitems.error||shards.error||null;
  const previousInventoryTypes=state.inventoryTypes;
  state.inventoryTypes={};
  if(state.inventory){
    for(const [type,result] of [["CONSUMABLE",consumables],["ISOITEM",isoitems],["SHARD",shards],["GEAR",gear],["ABILITY_MATERIAL",abilities]]){
      const previous=previousInventoryTypes[type],oldTime=Date.parse(previous?.retrievedAt||""),newTime=Date.parse(result?.retrievedAt||"");
      if(!result.error&&Number.isFinite(oldTime)&&Number.isFinite(newTime)&&newTime<oldTime&&Array.isArray(previous?.rows)){
        installInventoryResult(type,{data:previous.rows,retrievedAt:previous.retrievedAt,
          upstream:{asOf:previous.asOf},cache:previous.cache});
      }else installInventoryResult(type,result);
    }
  }
  invalidatePersonalAnalysis();
  if(!state.rosterStale&&!state.rosterRefreshFailed&&Array.isArray(state.roster)&&
    Number.isFinite(rosterAge())&&rosterAge()<=ROSTER_FALLBACK_MAX_AGE_MS&&reconcilePersonalChoices(state.personal,state.roster))saveLocal();
  buildObservations();renderEvents();
  if(state.tab!=="events")renderCurrentPanel();
  if(french.cache?.stale){
    const observed=Date.parse(french.retrievedAt||"");
    banner(Number.isFinite(observed)?"Dernière sélection personnelle valide du "+
      new Date(observed).toLocaleString("fr-FR")+". Actualisation temporairement indisponible.":
      "Dernière sélection personnelle temporairement conservée.","warning");
  }
  if(state.initialEventId){
    const requestedId=state.initialEventId;state.initialEventId=null;
    const requested=activeEvents().find(event=>String(event.id)===requestedId&&!state.skipped.has(requestedId));
    if(requested)showSelected(requested.id);
    else{const notice=el("p","warning","Cet événement ne figure pas dans le calendrier LoSP actif ou est ignoré. Aucune fiche personnelle supplémentaire n’a été demandée.");notice.setAttribute("role","status");$("events-list").prepend(notice);}
  }else if(state.selectedId){
    state.analysis=currentAnalysis();
    if(state.tab==="events")await showSelected(state.selectedId,{refresh:refreshRoster,silent:true});
    else renderCurrentPanel();
  }
  if(state.tab!=="events")renderCurrentPanel();
  if(state.eligibility?.status!=="complete")banner("Éligibilité personnelle indisponible. Les recommandations sont suspendues.","warning");
  if(state.calendarError)banner("Le catalogue de présentation LoSP est indisponible : les événements personnels non filtrés sont masqués.","warning");
  state.refreshing=false;$("refresh").disabled=false;
}

$("refresh").addEventListener("click",()=>{state.upgradeCostFailures.clear();loadOverview({refreshRoster:true});});
// Returning from the game refreshes one coherent snapshot. Background tabs do
// not poll; overlapping requests are superseded by the overview generation.
let wasHidden=document.visibilityState==="hidden";
function resumePersonalOverview(){
  if(!wasHidden||document.visibilityState==="hidden")return;
  wasHidden=false;
  if(state.storageNamespace&&!state.refreshing)void loadOverview({refreshRoster:true});
}
document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState==="hidden")wasHidden=true;
  else resumePersonalOverview();
});
window.addEventListener("pageshow",event=>{
  if(event.persisted){wasHidden=true;resumePersonalOverview();}
});
document.querySelectorAll(".planner-tabs [role=tab]").forEach(button=>button.addEventListener("click",()=>{
  if(button.dataset.tab==="events"&&state.selectedId)returnToList();
  setTab(button.dataset.tab);
}));
document.querySelectorAll("[data-event-filter]").forEach(button=>button.addEventListener("click",()=>{state.eventFilter=button.dataset.eventFilter;renderEvents();}));
function setEventIgnored(id,ignored){
  if(typeof id!=="string"||!state.calendarEvents.some(event=>String(event.id)===id))return;
  if(ignored)state.skipped.add(id);else state.skipped.delete(id);
  invalidatePersonalAnalysis();
  state.strategyCandidateScope=null;saveLocal();
  // Update the open detail in place, preserving expanded sections and focus.
  syncIgnoredDetail(id);
  if(state.selectedId===id&&state.tab==="events"){
    const detail=state.details.get(id)?.fr||getEvent(id,"fr");
    const event=mergeCalendarEvent(state.calendarEvents.find(row=>String(row.id)===id),detail);
    if(event){state.analysis=currentAnalysis();renderSelected(event,event,state.analysis,null,true);}
  }
  renderEvents();
}
function syncIgnoredDetail(id){
  if(state.selectedId!==id)return;
  const host=$("selected-event"),button=host.querySelector(".planner-detail-actions [data-event-id]");
  if(!button||button.dataset.eventId!==id)return;
  const ignored=state.skipped.has(id);
  button.dataset.action=ignored?"restore":"skip";
  button.classList.toggle("button-restore",ignored);
  button.classList.toggle("button-ignore",!ignored);
  button.textContent=ignored?"Réintégrer":"Ignorer";

}
$("events-list").addEventListener("click",event=>{
  const button=event.target.closest("[data-action]");if(!button)return;
  if(button.dataset.action==="select")showSelected(button.dataset.eventId);
  if(button.dataset.action==="skip")setEventIgnored(button.dataset.eventId,true);
});
$("skipped-list").addEventListener("click",event=>{
  const button=event.target.closest("[data-action]");if(!button)return;
  if(button.dataset.action==="select")showSelected(button.dataset.eventId);
  if(button.dataset.action==="restore")setEventIgnored(button.dataset.eventId,false);
});
$("selected-event").addEventListener("click",event=>{
  const button=event.target.closest("[data-action]");if(!button)return;
  // A click can change the button's action synchronously.
  const action=button.dataset.action,id=button.dataset.eventId||state.selectedId;
  if(action==="back-list"){returnToList();return;}
  if(action==="select-feeder"){showSelected(id);return;}
  if(action==="skip")setEventIgnored(id,true);
  else if(action==="restore")setEventIgnored(id,false);
});
$("selected-event").addEventListener("click",event=>{
  const expand=event.target.closest("[data-expand-personal-search]");
  if(expand){state.strategyDiscoveryLimit+=72;state.strategyCandidateScope=null;refreshStrategyView();return;}
  const button=event.target.closest("[data-personal-option]");if(!button)return;
  const option=state.personalOptions.get(button.dataset.personalOption),identity=upgradeIdentity(option?.presentation);
  if(!identity)return;
  if(state.personal.upgrades[identity.key])delete state.personal.upgrades[identity.key];
  else if(!selectPersonalUpgrade(state.personal,option)){
    button.textContent="Une autre amélioration de ce type est déjà planifiée";return;
  }
  saveLocal();refreshStrategyView();
});
$("selected-event").addEventListener("change",event=>{
  const select=event.target.closest("[data-personal-target]");if(!select)return;
  const tier=Number(select.value);
  if(Number.isSafeInteger(tier)&&tier>0){state.personal.targets[select.dataset.personalTarget]=tier;state.strategyCandidateScope=null;saveLocal();refreshStrategyView();}
});

$("refresh-todo").addEventListener("click",()=>{state.upgradeCostFailures.clear();void loadOverview({refreshRoster:true});});
$("reward-query").addEventListener("input",()=>{
  // Keep the search field and the selected event intact while updating results.
  renderRewardSearch();
});
$("reward-filter").addEventListener("change",()=>renderRewardSearch());
$("load-reward-event").addEventListener("click",async()=>{
  const id=$("reward-event-picker").value;if(!id||!canAnalyze(id))return;
  const button=$("load-reward-event");button.disabled=true;
  const en=getEvent(id,"en");
  const pair=await (isCommandCenterWrapper(en)?loadCommandCenterDetails(id):loadPersonalDetail(id));
  if(state.tab==="rewards")renderRewardSearch();
  if(pair?.detailLimitReached&&state.tab==="rewards")$("reward-results").prepend(el("p","row-detail","Détails indisponibles dans cette session."));
  button.disabled=false;
});
for(const root of [$("todo-view"),$("reward-results")])root.addEventListener("click",event=>{
  const open=event.target.closest("[data-open-personal-event]"),remove=event.target.closest("[data-remove-personal]");
  if(open)openPersonalEvent(open.dataset.openPersonalEvent);
  if(remove&&state.personal.upgrades[remove.dataset.removePersonal]){
    delete state.personal.upgrades[remove.dataset.removePersonal];saveLocal();renderTodo();
  }
});
window.addEventListener("storage",event=>{
  if(!state.storageNamespace||event.key!==STORAGE_KEY+":"+state.storageNamespace)return;
  try{
    const saved=JSON.parse(event.newValue||"{}");
    state.skipped=new Set(Array.isArray(saved.skipped)?saved.skipped.filter(id=>typeof id==="string"):[]);
    state.personal=normalizePersonalChoices(saved.personal);invalidatePersonalAnalysis();
    state.strategyCandidateScope=null;renderEvents();renderCurrentPanel();
    if(state.selectedId)syncIgnoredDetail(state.selectedId);
  }catch{}
});
$("refresh-ledger").addEventListener("click",refreshLedger);
$("refresh-inventory").addEventListener("click",refreshInventory);
$("stock-view").addEventListener("input",event=>{const input=event.target.closest("[data-stock-key]");if(input)state.drafts[input.dataset.stockKey]=input.value;});
document.addEventListener("change",event=>{
  const input=event.target.closest("[data-stock-item-id]");if(!input)return;
  const id=input.dataset.stockItemId,value=input.value.trim();
  if(!/^(?:0|[1-9]\d*)$/.test(value)||!Number.isSafeInteger(Number(value)))state.manualStock.delete(id);
  else state.manualStock.set(id,Number(value));
  manualInventoryRevision++;
  invalidatePersonalAnalysis();
  if(state.tab==="stock")renderStock();
  else if(state.selectedId)renderSelected(getEvent(state.selectedId,"en"),getEvent(state.selectedId,"fr"),currentAnalysis(),null,true);
});
$("stock-view").addEventListener("click",event=>{
  const button=event.target.closest("[data-action]");if(!button)return;
  const key=button.dataset.resource;
  if(button.dataset.action==="save-stock")declareStock(key,state.drafts[key]||"");
  if(button.dataset.action==="confirm-stock")declareStock(key,String(estimateResource(state.stock[key].ledger).value),true);
});
loadLocal();renderTodo();loadOverview().catch(()=>{state.refreshing=false;$("refresh").disabled=false;banner("Actualisation temporairement indisponible.","warning");});
