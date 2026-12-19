import { analyzeMilestoneEvent } from "./lib/event-analysis.js";
import { RESOURCES, classifyObjective, observeEvent, resourcesInUse, declareResource, refreshResource, estimateResource, parseQuantity, buildIsoCrystalMatrix, evaluateIsoClassEligibility, parseIsoCrystalId, normalizeInventoryQuantity, optimizeTrainingRoutes, resolveYellowStarShardCost, sharedUpgradeRecommendations, buildStrategicOptimization, missingStrategicPrerequisiteLevers } from "./lib/index.js";
import { installCalendarSnapshot, selectCalendar, personalEventEligibility, enrichCalendarEvents, mergeCalendarEvent, calendarGroups } from "./lib/calendar.js";
import { resolveCharacterNames } from "./lib/character-catalog.js";
import { buildCommandCenter, buildMissionPlan, commandCenterFeeders, commandCenterPeriodLabel, commandCenterTiersFromDetail, isCommandCenterFeeder, isCommandCenterWrapper, summarizeFeederProgress } from "./lib/command-center.js";

const $=id=>document.getElementById(id);
const API="/admin/api/event-planner";
const CATALOG_BASE="https://keryas777.github.io/msf/data/";
const RESOURCE_CATALOG_URL="/admin/events-planner/data/msf-resource-catalog.json";
const STORAGE_KEY="losp-event-planner-v1";
const DETAIL_BUDGET_KEY="losp-event-planner-detail-budget-v2";
const ROSTER_SESSION_PREFIX="losp-event-planner-roster-session-v1:";
const ROSTER_SESSION_ACTIVE_KEY=ROSTER_SESSION_PREFIX+"active-namespace";
const ROSTER_FALLBACK_MAX_AGE_MS=15*60*1000;
const UPGRADE_COST_RETRY_MS=5000;
const DETAIL_BUDGET_MAX=12;
const DETAIL_CONCURRENCY=3;
const SESSION_NAMESPACE_RX=/^[a-f0-9]{64}$/;
const number=new Intl.NumberFormat("fr-FR");
const date=new Intl.DateTimeFormat("fr-FR",{weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",timeZone:"Europe/Paris"});
const syncDate=new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Paris"});
const trainingRouteCache=new WeakMap();
const state={eventsEn:[],eventsFr:[],calendarEvents:[],eligibleEventIds:null,calendarError:null,roster:null,rosterRetrievedAt:null,rosterResolved:false,rosterStale:false,rosterAgeMs:null,overviewRequestId:0,characters:[],resourceCatalog:[],storageNamespace:null,inventory:null,inventoryReason:null,inventoryTypes:{},recommendationPriority:"points",strategyTargets:{},strategyCriterion:"balanced",strategyPriorityEventId:null,strategyCostRequestKey:null,strategyCandidateScope:null,strategyCandidateTargetKeys:[],eventFilter:"current",skipped:new Set(),stock:{},history:[],details:new Map(),rewardDetails:new Map(),personalRequests:new Map(),upgradeCosts:new Map(),upgradeCostRequests:new Map(),upgradeCostFailures:new Map(),manualStock:new Map(),detailRequestIds:(()=>{try{const ids=JSON.parse(sessionStorage.getItem(DETAIL_BUDGET_KEY)||"[]");return new Set(Array.isArray(ids)?ids.filter(id=>typeof id==="string"):[]);}catch{return new Set();}})(),selectedId:null,analysis:null,observations:[],drafts:{},tab:"events",loadingStock:false,refreshing:false,detailLoading:false,listScrollY:0,detailLimitReached:false,initialEventId:(()=>{const id=new URLSearchParams(location.search).get("eventId");return id&&/^[A-Za-z0-9_.:-]{1,160}$/.test(id)?id:null;})()};
let manualInventoryRevision=0,manualInventoryCache={source:null,revision:-1,value:null};

function el(tag,cls,text){const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined&&text!==null)node.textContent=String(text);return node;}
function fmt(value){return value==null?"Données indisponibles":number.format(value);}
function eventDate(seconds){return Number.isFinite(Number(seconds))?date.format(new Date(Number(seconds)*1000)):"Date inconnue";}
function getEvent(id,language="en"){return (language==="en"?state.eventsEn:state.eventsFr).find(item=>String(item.id)===String(id))||null;}
function milestoneObjective(event){return event?.milestone?.brackets?.find(row=>row?.objective)?.objective||null;}
function stripTags(value){return String(value??"").replace(/<[^>]*>/g,"").replace(/\s+/g," ").trim();}
function displayName(event){return stripTags(event?.name)||"Événement sans titre";}
function relativeDuration(seconds){
  const totalMinutes=Math.max(0,Math.floor(Number(seconds)/60)),days=Math.floor(totalMinutes/1440),hours=Math.floor((totalMinutes%1440)/60),minutes=totalMinutes%60;
  if(days)return `${days} j ${hours} h ${minutes} min`;
  if(hours)return `${hours} h ${minutes} min`;
  return `${minutes} min`;
}
function eventTimeLabel(event,now=Date.now()/1000){
  const start=Number(event?.startTime),end=Number(event?.endTime);
  if(!Number.isFinite(start)||!Number.isFinite(end))return "Dates indisponibles";
  if(start>now)return `Commence dans ${relativeDuration(start-now)}`;
  if(end>now)return `Se termine dans ${relativeDuration(end-now)}`;
  return `Terminé depuis ${relativeDuration(now-end)}`;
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
  const labels={info:"Information",bonus:"Bonus",blitz:"Blitz",episodic:"Épisodique",milestone:"Jalons",raid:"Raid",raidSeason:"Saison de raid",warSeason:"Saison de guerre",donation:"Don",battlePass:"Battle Pass",strikePass:"Strike Pass",tower:"Tour",pickYourPoison:"À vous de choisir"};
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
async function api(params){
  const query=new URLSearchParams(params);
  const response=await fetch(API+"?"+query.toString(),{method:"GET",credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
  let body;try{body=await response.json();}catch{body={error:"invalid-response"};}
  if(!response.ok){const error=new Error(body.error||"request-failed");error.status=response.status;error.body=body;throw error;}
  return body;
}
function personalApi(params){
  const key=new URLSearchParams(params).toString();
  if(!state.personalRequests.has(key)){
    let request;
    request=api(params).catch(error=>{
      if(state.personalRequests.get(key)===request)state.personalRequests.delete(key);
      return {error};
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
function activeIsoClass(characterId){
  const entry=state.roster?.find(item=>String(item?.id)===String(characterId));
  const value=entry?.iso8?.active;
  return ["striker","fortifier","healer","skirmisher","raider"].includes(value)?value:null;
}
function upgradeCostTarget(lever){
  const id=lever?.character?.id,from=lever?.from,to=lever?.to;
  if(typeof id!=="string"||!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<0||to<=from)return null;
  if(lever.kind==="gearTier"){
    const entry=state.roster?.find(item=>String(item?.id)===String(id));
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
    const entry=state.roster?.find(item=>String(item?.id)===id);
    const characterLevel=Number.isSafeInteger(entry?.level)?entry.level:undefined;
    return {kind:"ability",id,ability:lever.ability,from,to,...(characterLevel===undefined?{}:{characterLevel})};
  }
  if(lever.kind==="iso"){
    const classId=activeIsoClass(id);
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
async function ensureUpgradeCosts(levers){
  const now=Date.now();
  const targets=upgradeCostTargets(levers).filter(target=>{
    const key=upgradeCostKey(target),failure=state.upgradeCostFailures.get(key);
    if(state.upgradeCosts.has(key))return false;
    if(failure&&failure.retryAt>now)return false;
    if(failure)state.upgradeCostFailures.delete(key);
    return true;
  });
  if(!targets.length)return false;
  const pending=new Set(),fresh=[];
  for(const target of targets){
    const key=upgradeCostKey(target),existing=state.upgradeCostRequests.get(key);
    if(existing)pending.add(existing);else fresh.push(target);
  }
  for(let offset=0;offset<fresh.length;offset+=10){
    const batch=fresh.slice(offset,offset+10),requestKey=JSON.stringify(batch);
    const job=api({resource:"upgrade-costs",targets:requestKey}).then(result=>{
      const rows=Array.isArray(result.results)?result.results:[];
      for(const target of batch){
        const key=upgradeCostKey(target),row=rows.find(item=>item.kind===target.kind&&item.id===target.id&&
          item.from===target.from&&item.to===target.to&&
          (target.kind!=="iso"||item.classId===target.classId)&&
          (target.kind!=="ability"||item.ability===target.ability));
        if(row){state.upgradeCosts.set(key,row);state.upgradeCostFailures.delete(key);}
        else state.upgradeCostFailures.set(key,{reason:"target-result-missing",retryAt:Date.now()+UPGRADE_COST_RETRY_MS});
      }
      return true;
    }).catch(error=>{
      const reason=typeof error?.body?.error==="string"?error.body.error:"request-failed";
      const diagnostic=typeof error?.body?.diagnostic?.error==="string"?error.body.diagnostic.error:null;
      for(const target of batch)state.upgradeCostFailures.set(upgradeCostKey(target),{reason,retryAt:Date.now()+UPGRADE_COST_RETRY_MS,
        ...(Number.isInteger(error?.status)?{httpStatus:error.status}:{}),...(diagnostic?{diagnostic}: {})});
      return false;
    }).finally(()=>{
      for(const target of batch){const key=upgradeCostKey(target);if(state.upgradeCostRequests.get(key)===job)state.upgradeCostRequests.delete(key);}
    });
    for(const target of batch)state.upgradeCostRequests.set(upgradeCostKey(target),job);
    pending.add(job);
  }
  await Promise.all(pending);
  return true;
}
function upgradeMaterialName(itemId,kind="gearTier"){
  const known=inventoryItemName({item:{id:itemId}},itemId);
  if(known!=="Ressource à identifier")return known;
  if(/^SHARD_[A-Z0-9:_-]+$/.test(itemId)){
    const mapped=state.characters.find(item=>item.yellowStarShardItemId===itemId)||
      [...state.upgradeCosts.values()].find(cost=>cost?.yellowStarShardItemId===itemId);
    const character=mapped?.id?state.characters.find(item=>item.id===mapped.id):mapped;
    return character?"Fragments · "+characterNameFr(character):"Fragments de personnage à identifier";
  }
  if(kind==="iso"||kind==="isoMatrix")return "Ressource ISO-8 à identifier";
  if(kind==="ability")return "Matériel de capacité à identifier";
  if(kind==="level"&&/^CONSUMABLE_XPLVL/.test(itemId))return "Module d’entraînement à identifier";
  const ids=[...new Set([...state.upgradeCosts.values()]
    .filter(cost=>cost?.status==="known")
    .flatMap(cost=>Array.isArray(cost.costs)?cost.costs.map(item=>item.itemId):[]))].sort();
  const index=ids.indexOf(itemId);
  return index>=0?"Composant d’équipement "+(index+1):"Composant d’équipement à identifier";
}
function upgradeStockValue(itemId,kind="gearTier"){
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
  if(target?.kind!=="yellowStars")return cost||null;
  const character=state.characters.find(item=>item.id===target.id);
  const mappedIds=[cost?.yellowStarShardItemId,character?.yellowStarShardItemId].filter(value=>typeof value==="string");
  const shardItemId=new Set(mappedIds).size===1?mappedIds[0]:null;
  return resolveYellowStarShardCost(cost,{shardItemId,
    inventory:inventoryWithManualDeclarations()});
}
function appendUpgradeCost(parent,lever){
  if(!["gearTier","iso","level","yellowStars","ability"].includes(lever?.kind))return;
  const target=upgradeCostTarget(lever);
  if(!target){parent.append(el("p","warning",lever.kind==="iso"?"Classe ISO-8 active indisponible; coût et faisabilité inconnus.":"Identité du personnage indisponible; coût et faisabilité inconnus."));return;}
  const cost=resolvedUpgradeCost(target);
  const isIso=lever.kind==="iso";
  const labels={iso:"Coût de classe ISO-8",gearTier:"Recette complète d’équipement",
    level:"Coût d’entraînement",yellowStars:"Coût d’amélioration des étoiles jaunes",
    ability:"Coût de capacité"};
  const label=labels[lever.kind]||"Coût d’amélioration";
  if(!cost){const failure=state.upgradeCostFailures.get(upgradeCostKey(target));
    parent.append(el("p",failure?"warning":"row-detail",failure?
      `${label} : récupération temporairement en échec; nouvelle tentative possible après quelques secondes. Les coûts restent inconnus.`:
      label+" : vérification des données officielles archivées…"));
    if(isIso)appendIsoMatrixReference(parent,lever);return;}
  if(cost.status!=="known"){
    parent.append(el("p","warning",label+" indisponible ou incomplet; la faisabilité reste inconnue."));
    if(isIso)appendIsoMatrixReference(parent,lever);return;
  }
  const materials=Array.isArray(cost.costs)?cost.costs:[];
  const quality=cost.costQuality;
  const summaryLabel=quality==="exact"?"Coût exact vérifié":
    quality==="verified-upper-bound"?"Borne haute vérifiée":
    quality==="partial"?"Coût partiel vérifié":
    isIso?"Coût de classe ISO-8 connu":"Coût officiel connu";
  const details=el("details","upgrade-cost"),summary=el("summary","",summaryLabel+" · "+fmt(materials.length)+" matériau(x)");
  details.append(summary);
  details.append(el("p","row-detail",isIso?
    "Cette table couvre uniquement les ions de la classe de combat. Cristaux, niveaux de matrice, fusions et prérequis restent non qualifiés.":
    lever.kind==="gearTier"?(cost.costQuality==="exact"?
      "Les emplacements déjà équipés au palier de départ sont retirés; les emplacements vides et les paliers suivants sont comptés.":
      "La recette couvre les emplacements des paliers demandés. Sans état des six emplacements du roster, elle constitue une borne haute."):
    lever.kind==="level"?"La progression XP partielle manque. Les routes combinent les modules officiels; une route n’est marquée couverte que si chaque module et l’or sont explicitement présents dans l’inventaire synchronisé.":
    lever.kind==="yellowStars"?(cost.costQuality==="exact"?
      "Le seuil officiel, les fragments explicitement présents dans l’inventaire et le coût en or déterminent le coût restant exact.":
      "Le coût en or est calculé; les fragments restants forment un intervalle tant que l’identifiant officiel ou le stock explicite du personnage manque."):
    lever.kind==="ability"?"Les coûts de cette capacité sont exacts pour le rang demandé. Les prérequis de niveau sont vérifiés séparément.":
    "Coût officiel archivé."));
  const list=el("ul","upgrade-cost-list"),shortfalls=[];let stockKnown=true,hasManual=false;
  for(const item of materials){
    const name=upgradeMaterialName(item.itemId,lever.kind);
    list.append(el("li","row-detail",fmt(item.quantity)+" · "+name));
    const stock=upgradeStockValue(item.itemId,lever.kind);
    if(!stock){
      stockKnown=false;
      list.append(manualStockField(item.itemId,name));
      continue;
    }
    if(stock.source==="declared")hasManual=true;
    if(stock.quantity<item.quantity)shortfalls.push({name,quantity:item.quantity-stock.quantity});
  }
  details.append(list);
  if(cost.prerequisite?.status==="unmet")details.append(el("p","warning","Prérequis de niveau personnage non atteint : "+fmt(cost.prerequisite.currentCharacterLevel)+"/"+fmt(cost.prerequisite.characterLevel)+"."));
  if(cost.prerequisite?.status==="unknown")details.append(el("p","warning","Prérequis de niveau personnage non vérifiable; le coût est affiché sans confirmer sa faisabilité."));
  if(cost.xpRange){
    const route=cost.selectedXpRoute||cost.xpRoute;
    const modules=Array.isArray(route?.modules)?route.modules:
      route?.moduleId?[{moduleId:route.moduleId,moduleCount:route.moduleCount}]:[];
    const label=modules.length?modules.map(item=>fmt(item.moduleCount)+" × "+upgradeMaterialName(item.moduleId,"level")).join(" + "):"route officielle indisponible";
    const gold=Number.isSafeInteger(route?.goldCost)?route.goldCost:
      Number(route?.moduleCount)*Number(route?.goldPerModule);
    const mode=cost.trainingRouteMode==="stock-covered"?"Route couverte par le stock synchronisé":
      cost.trainingRouteMode==="minimum-gold"?"Route officielle au coût d’or minimal; stock à vérifier":"Route haute officielle";
    details.append(el("p","row-detail","XP restant vérifié : "+fmt(cost.xpRange.minimum)+" à "+fmt(cost.xpRange.maximum)+"; "+mode+" : "+label+", "+fmt(route?.xpGranted)+" XP et "+fmt(gold)+" or."));
    const seenStrategies=new Set([JSON.stringify(route?.costs||[])]);
    for(const [key,title] of [["lowestGold","Alternative au coût d’or minimal"],["leastOverfill","Alternative avec le plus faible surplus"]]){
      const alternative=cost.trainingStrategies?.[key],signature=JSON.stringify(alternative?.costs||[]);
      if(!alternative||seenStrategies.has(signature))continue;
      seenStrategies.add(signature);
      const alternativeLabel=alternative.modules.map(item=>fmt(item.moduleCount)+" × "+upgradeMaterialName(item.moduleId,"level")).join(" + ");
      details.append(el("p","row-detail",title+" (stock à vérifier) : "+alternativeLabel+", "+fmt(alternative.xpGranted)+" XP et "+fmt(alternative.goldCost)+" or."));
    }
  }
  if(cost.shardRange)details.append(el("p","row-detail",cost.costQuality==="exact"?
    "Fragments jaunes restants selon l’inventaire personnel : "+fmt(cost.shardRange.minimum)+"." :
    "Fragments jaunes restants : "+fmt(cost.shardRange.minimum)+" à "+fmt(cost.shardRange.maximum)+"; le stock propre au personnage n’est pas établi."));
  const shardItemId=cost.yellowStarShardItemId||state.characters.find(item=>item.id===target.id)?.yellowStarShardItemId;
  if(lever.kind==="yellowStars"&&cost.shardRange&&typeof shardItemId==="string"&&!upgradeStockValue(shardItemId,"yellowStars"))
    details.append(manualStockField(shardItemId,"Fragments détenus · "+characterNameFr(lever.character)));
  if(!materials.length)details.append(el("p",isIso?"warning":"ok",isIso?
    "La classe de combat ne demande aucun ion dans la portion vérifiée; le coût ISO complet reste inconnu.":"Aucun composant n’est requis selon les données officielles."));
  else if(!stockKnown)details.append(el("p","row-detail",isIso?
    "Stock d’ions inconnu; il n’est pas assimilé à zéro. La faisabilité ISO complète reste inconnue.":
    "Stock partiellement inconnu : les quantités synchronisées et celles saisies ici sont comparées. La saisie reste en mémoire pendant cette ouverture uniquement; un composant absent n’est jamais ramené à zéro."));
  else if(shortfalls.length)details.append(el("p","warning",isIso?
    "Ions manquants pour le coût de classe connu : "+shortfalls.map(item=>fmt(item.quantity)+" "+item.name).join(" · ")+". Les autres coûts ISO restent inconnus.":
    lever.kind==="gearTier"&&cost.costQuality==="verified-upper-bound"?"Le stock est inférieur à la recette complète; les emplacements déjà équipés ne sont pas détaillés, donc le coût restant est inconnu.":
    lever.kind==="gearTier"?"Le stock connu ne couvre pas le coût restant exact des emplacements non équipés.":
    lever.kind==="level"?"Le stock ne couvre pas cette route officielle pour la borne XP haute; l’XP partielle réelle et la faisabilité exacte restent inconnues.":
    lever.kind==="yellowStars"&&cost.costQuality!=="exact"?"Le stock d’or connu ne couvre pas le coût officiel de promotion. Le stock de fragments reste distinct et inconnu.":
    "Le stock connu ne couvre pas le coût exact de cette amélioration."));
  else if(stockKnown)details.append(el("p",isIso?"warning":"ok",isIso?
    "Le stock couvre les ions de classe connus; cela ne confirme pas la faisabilité ISO complète.":
    lever.kind==="level"?(hasManual?"Le stock saisi couvre la borne haute officielle.":"L’inventaire couvre la borne haute officielle.")+
      " Vérifie aussi que le niveau de joueur autorise cette cible.":
    lever.kind==="yellowStars"?(cost.costQuality==="exact"?
      "L’inventaire couvre le coût exact en or et fragments de cette promotion.":
      "Le stock d’or couvre le coût de promotion, mais les fragments personnels restent inconnus."):
    cost.prerequisite?.status==="unmet"?"Les ressources sont présentes, mais le prérequis de niveau bloque l’amélioration.":
    lever.kind==="ability"?cost.prerequisite?.status==="met"?"L’inventaire couvre le coût exact et le prérequis de niveau est satisfait.":
      "L’inventaire couvre le coût exact, sous réserve de confirmer le prérequis de niveau.":
    (hasManual?"Le stock saisi couvre la recette complète, qui constitue une borne haute.":"L’inventaire couvre la recette complète, qui constitue une borne haute.")));
  if(cost.storedAt&&Number.isFinite(Date.parse(cost.storedAt)))details.append(el("p","row-detail","Coûts officiels archivés le "+syncDate.format(new Date(cost.storedAt))+"."));
  parent.append(details);
  if(isIso)appendIsoMatrixReference(parent,lever);
}
function appendIsoMatrixReference(parent,lever){
  const target=upgradeCostTargets([lever]).find(item=>item.kind==="isoMatrix");
  if(!target)return;
  const cost=state.upgradeCosts.get(upgradeCostKey(target));
  if(!cost){parent.append(el("p","row-detail","Matrice ISO-8 : vérification des coûts officiels archivés…"));return;}
  if(cost.status!=="known"){
    parent.append(el("p","warning","Coût de matrice ISO-8 indisponible; cristaux installés et faisabilité restent inconnus."));return;
  }
  const details=el("details","upgrade-cost"),summary=el("summary","","Référence de matrice ISO-8 · niveaux 1 → 4");
  details.append(summary,el("p","row-detail","Coût cumulé officiel de matrice à partir du niveau 1. Le roster ne transmet pas le niveau de matrice actuellement installé; cette référence ne représente donc pas le coût restant du personnage."));
  const list=el("ul","upgrade-cost-list");
  for(const item of cost.costs||[]){
    const stock=upgradeStockValue(item.itemId,"isoMatrix");
    list.append(el("li","row-detail",fmt(item.quantity)+" · "+upgradeMaterialName(item.itemId,"isoMatrix")+
      (stock?" · stock "+fmt(stock.quantity):" · stock inconnu")));
  }
  details.append(list);
  const prerequisite=cost.prerequisite;
  details.append(el("p",prerequisite?.status==="met"?"row-detail":"warning",
    prerequisite?.status==="met"?"Prérequis de niveau vérifié : "+fmt(prerequisite.characterLevel)+".":
    prerequisite?.status==="unmet"?"Prérequis non atteint : niveau "+fmt(prerequisite.currentCharacterLevel)+" / "+fmt(prerequisite.characterLevel)+".":
    "Prérequis de niveau non vérifiable; les coûts ne confirment pas la faisabilité."));
  parent.append(details);
}
function loadLocal(namespace){
  if(!SESSION_NAMESPACE_RX.test(String(namespace||"")))return;
  state.storageNamespace=namespace;
  try{
    const saved=JSON.parse(localStorage.getItem(STORAGE_KEY+":"+namespace)||"{}");
    if(Array.isArray(saved.skipped))state.skipped=new Set(saved.skipped.filter(id=>typeof id==="string"));
    if(saved.stock&&typeof saved.stock==="object"&&!Array.isArray(saved.stock))state.stock=saved.stock;
    if(Array.isArray(saved.history))state.history=saved.history.slice(-500);
    if(["points","steps","efficiency","feasible"].includes(saved.recommendationPriority))state.recommendationPriority=saved.recommendationPriority;
  }catch{state.skipped=new Set();state.stock={};state.history=[];}
}
function saveLocal(){
  if(!state.storageNamespace||!SESSION_NAMESPACE_RX.test(state.storageNamespace))return;
  try{localStorage.setItem(STORAGE_KEY+":"+state.storageNamespace,JSON.stringify({skipped:[...state.skipped],stock:state.stock,history:state.history.slice(-500),recommendationPriority:state.recommendationPriority}));}
  catch{banner("Les réglages locaux ne peuvent pas être enregistrés dans ce navigateur.","warning");}
}
function clearPersonalState(){
  clearSessionRosterSnapshot();state.storageNamespace=null;state.eligibility=null;state.eventsEn=[];state.eventsFr=[];state.roster=null;state.rosterRetrievedAt=null;state.rosterResolved=false;state.rosterStale=false;state.rosterAgeMs=null;state.inventory=null;state.inventoryReason=null;state.inventoryTypes={};
  state.recommendationPriority="points";state.skipped=new Set();state.stock={};state.history=[];state.details.clear();state.rewardDetails.clear();state.personalRequests.clear();state.upgradeCosts.clear();state.upgradeCostRequests.clear();state.upgradeCostFailures.clear();state.manualStock.clear();manualInventoryRevision++;
  state.selectedId=null;state.analysis=null;state.observations=[];state.drafts={};state.initialEventId=null;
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
  const load=async path=>{const response=await fetch(CATALOG_BASE+path,{cache:"force-cache",mode:"cors"});if(!response.ok)throw new Error("catalog-unavailable");return response.json();};
  const loadResourceCatalog=async()=>{
    const response=await fetch(RESOURCE_CATALOG_URL,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
    if(!response.ok)throw new Error("catalog-unavailable");
    return response.json();
  };
  try{
    const [catalog,traits,eventTraits,resourceData,nameData]=await Promise.all([
      load("msf-characters.json"),load("dd-character-traits.json"),load("dd-event-character-traits.json"),
      loadResourceCatalog().catch(()=>({items:[]})),
      api({resource:"character-names"}).catch(()=>({characters:[]}))
    ]);
    state.resourceCatalog=Array.isArray(resourceData?.items)?resourceData.items:[];
    const officialCharacters=new Map((Array.isArray(nameData?.characters)?nameData.characters:[])
      .filter(item=>typeof item?.id==="string"&&typeof item?.nameEn==="string")
      .map(item=>[item.id,item]));
    const regular=traits?.characters||{},special=eventTraits?.characters||{};
    state.characters=(Array.isArray(catalog)?catalog:[]).filter(item=>item?.id&&item.player_Character===true).map(item=>({
      id:item.id,...resolveCharacterNames(item,officialCharacters.get(item.id)),
      ...(typeof officialCharacters.get(item.id)?.yellowStarShardItemId==="string"?
        {yellowStarShardItemId:officialCharacters.get(item.id).yellowStarShardItemId}:{}),
      portrait:item.portraitUrl||null,traits:[...new Set([...(regular[item.id]||[]),...(special[item.id]||[])])]
    }));
  }catch{state.characters=[];state.resourceCatalog=[];}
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
function setTab(name){
  state.tab=name;
  document.querySelectorAll(".planner-tabs [role=tab]").forEach(button=>{
    const active=button.dataset.tab===name;button.setAttribute("aria-selected",String(active));button.tabIndex=active?0:-1;
  });
  document.querySelectorAll(".tab-panel").forEach(panel=>panel.hidden=panel.id!=="panel-"+name);
  if(name==="objectives")renderObjectives();
  if(name==="plan")renderPlan();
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
  return mergeCalendarEvent(catalog,personal);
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
  if(result?.error){
    if(type==="SHARD"){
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
  const used=resourcesInUse(state.observations,[...state.skipped]);
  return Object.fromEntries(used.map(key=>{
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
  const eventEn=detail.en||getEvent(state.selectedId,"en");
  const eventFr=detail.fr||getEvent(state.selectedId,"fr");
  if(!eventEn)return null;
  return analyzeMilestoneEvent({eventEn,eventFr,roster:state.roster||[],rosterKnown:Array.isArray(state.roster),characters:state.characters,stock:effectiveStock()});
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
    if(reward.points!==null)box.append(el("span","",`${reward.tierCount===null?"Palier ":"Palier "}${reward.completedTier===null?"?":fmt(reward.completedTier)}${reward.tierCount===null?"":"/"+fmt(reward.tierCount)} · ${fmt(reward.points)} pts`));
    const nextTier=(reward.tiers||[]).find(tier=>tier.reached!==true);
    if(typeof reward.points==="number"&&Number.isFinite(reward.points)&&typeof nextTier?.goal==="number"&&Number.isFinite(nextTier.goal)&&nextTier.goal>0){
      const percent=Math.max(0,Math.min(100,Math.round(reward.points/nextTier.goal*100))),track=el("span","event-card__progress-track"),fill=el("span","event-card__progress-bar");
      track.setAttribute("role","progressbar");track.setAttribute("aria-label","Progression du poste de commandement");track.setAttribute("aria-valuemin","0");track.setAttribute("aria-valuemax","100");track.setAttribute("aria-valuenow",String(percent));
      fill.style.width=percent+"%";track.append(fill);box.append(track);
    }
    if(reward.pointsAvailable!==null&&reward.pointsAvailable>0)box.append(el("span","",`Objectifs en cours : +${fmt(reward.pointsAvailable)} pts${reward.reachableTier!==null?` → palier ${fmt(reward.reachableTier)}`:""}`));
    else if(summary.openLines>0)box.append(el("span","",`${fmt(summary.openLines)} objectif(s) à faire ou vérifier`));
    if(summary.claimableCount>0)box.append(el("span","",`${fmt(summary.claimableCount)} récompense(s) à récupérer`));
    if(box.childNodes.length)copy.append(box);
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
    box.append(el("span","",goal?`${fmt(score)} / ${fmt(goal)} pts`:`${fmt(score)} pts`));
    if(goal){const track=el("span","event-card__progress-track"),bar=el("span","event-card__progress-bar");track.setAttribute("role","progressbar");track.setAttribute("aria-label","Progression de l’objectif");track.setAttribute("aria-valuemin","0");track.setAttribute("aria-valuemax",String(goal));track.setAttribute("aria-valuenow",String(Math.min(score,goal)));bar.style.width=`${Math.max(0,Math.min(100,Math.round(score/goal*100)))}%`;track.append(bar);box.append(track);}
  }else if(partialPoints!==null)box.append(el("span","",`${fmt(partialPoints)} pts recensés · total incomplet`));
  if(progress?.completedTier!=null&&typeof progress.completedTier==="number"&&Number.isFinite(progress.completedTier))box.append(el("span","",`Dernier palier terminé : ${fmt(progress.completedTier+(Number(progress.completionOffset)||0))}`));
  if(claims.length)box.append(el("span","",`${new Set(claims).size} palier(s) à récupérer`));
  copy.append(box);
}
function renderEvents(){
  const groups=calendarView(state.eventFilter),events=Object.values(groups).flat();
  const groupedFeederIds=new Set(events.filter(isCommandCenterWrapper)
    .flatMap(wrapper=>commandCenterFeeders(wrapper,plannerFeederEvents("fr")).map(feeder=>String(feeder.id))));
  const visible=events.filter(event=>!state.skipped.has(String(event.id))&&!groupedFeederIds.has(String(event.id)));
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
    const entries=(groups[group.key]||[]).filter(event=>!state.skipped.has(String(event.id))&&!groupedFeederIds.has(String(event.id)));
    if(!entries.length)continue;
    const section=el("section","ev-calendar-group"),head=el("div","ev-calendar-group-head");
    head.append(el("h3","ev-calendar-group-title",group.icon+" "+group.label),el("span","ev-calendar-group-count",entries.length));
    const grid=el("div","ev-grid");
    for(const event of entries){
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
      const copy=el("div","ev-card-copy"),top=el("div","ev-card-top");top.append(el("span","ev-category",group.label));
      if(event.type==="milestone")top.append(el("span","ev-scope",event.milestone?.type==="alliance"?"Alliance":"Solo"));
      if(event.calendarVariantKind==="tiers")top.append(el("span","ev-tier-tag",`${event.calendarVariants.length} paliers`));
      if(event.completed===true)top.append(el("span","ev-completed-tag","Objectifs terminés"));
      copy.append(top,el("h3","",displayName(localized)));
      const subtitle=stripTags(localized.subName||localized.details||"");if(subtitle)copy.append(el("p","ev-sub",subtitle));
      appendEventCardProgress(copy,event);
      const eventStatus=event.calendarStatus||"current",timeTarget=eventStatus==="future"?Number(event.startTime):Number(event.endTime);
      const dayEnd=Math.max(0,Math.ceil(Math.abs(timeTarget*1000-Date.now())/86400000));
      copy.append(el("div","ev-dates",`${eventDate(event.startTime)} → ${eventDate(event.endTime)}`));
      const relativeText=event.completed===true?"Objectifs terminés":eventStatus==="future"?`Commence dans ${dayEnd} j`:eventStatus==="past"?`Terminé depuis ${dayEnd} j`:`Fin dans ${dayEnd} j`;
      const actions=el("div","ev-card-actions"),relative=el("span","ev-relative",relativeText);
      const select=el("button","ev-detail-btn","Analyser  ›");select.type="button";select.dataset.action="select";select.dataset.eventId=id;
      if(event.calendarEligibility!=="eligible"){select.disabled=true;top.append(el("span","ev-scope","Éligibilité à confirmer"));}
      const skip=el("button","planner-skip-button","Ignorer");skip.type="button";skip.dataset.action="skip";skip.dataset.eventId=id;skip.setAttribute("aria-label","Ignorer "+displayName(event));
      actions.append(relative,select,skip);copy.append(actions);card.append(cover,copy);grid.append(card);
    }
    section.append(head,grid);list.append(section);
  }
  const skippedList=$("skipped-list");skippedList.replaceChildren();
  const skipped=events.filter(event=>state.skipped.has(String(event.id)));
  if(!skipped.length){skippedList.append(el("p","muted","Aucun événement ignoré."));}
  for(const event of skipped){const row=el("div","event-card");row.append(el("span","",displayName(getEvent(event.id,"fr")||event)));const restore=el("button","small-button","Réintégrer");restore.type="button";restore.dataset.action="restore";restore.dataset.eventId=String(event.id);row.append(restore);skippedList.append(row);}
  if(state.selectedId&&!events.some(event=>String(event.id)===String(state.selectedId))){state.selectedId=null;$("selected-event").hidden=true;$("event-list-view").hidden=false;}
}
function statusTag(status){const labels={done:"Terminé confirmé",doable:"Faisable gratuitement",resource:"Ressource à prévoir",blocked:"Personnages à améliorer",unknown:"Progression ou faisabilité inconnue"};return labels[status]||"Données indisponibles";}
function modeLabelFr(mode){
  const labels={raid:"Raid",war:"Guerre",arena:"Arène",blitz:"Blitz",crucible:"Épreuve cosmique",rta:"Arène en temps réel",campaign:"Campagne",battleworld:"Battleworld",any:"combat"};
  return labels[mode]||null;
}
function characterNameFr(character){
  const entry=state.characters.find(item=>String(item.id)===String(character?.id));
  const supplied=typeof character?.name==="string"&&character.name!==character.id?character.name:null;
  return entry?.nameFr||character?.nameFr||entry?.nameEn||character?.nameEn||supplied||"Nom du personnage indisponible";
}
function objectiveLabelFr(action){
  const french=String(action.label||"").trim(),english=String(action.labelEn||"").trim();
  if(french&&french!==english)return french;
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
function reasonLabel(code){const labels={unknownName:"Personnage non identifié",ambiguousName:"Nom de personnage ambigu",unknownResource:"Ressource non reconnue",unknownIon:"Ion ISO-8 non reconnu",unknownMode:"Mode de jeu non reconnu",unknownForm:"Condition non interprétée",multiMethod:"Plusieurs actions combinées",meta:"Points portés par un sous-événement",earn:"Gain non calculable"};return labels[code]||"Données nécessaires indisponibles";}
function unparsedObjectiveLabel(item){
  if(item?.label&&item?.label!==item?.labelEn)return item.label;
  if(item?.labelEn)return "À analyser · libellé original : "+stripTags(item.labelEn);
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
function loadPersonalDetail(id){
  const key=String(id),listed=getEvent(key,"fr");
  if(state.details.has(key))return Promise.resolve(state.details.get(key));
  const existing=state.details.get("loading:"+key);if(existing)return existing;
  if(!state.detailRequestIds.has(key)&&state.detailRequestIds.size>=DETAIL_BUDGET_MAX)
    return Promise.resolve({fr:listed,detailLimitReached:true});
  state.detailRequestIds.add(key);saveDetailBudget();
  const task=personalApi({resource:"detail",eventId:key,lang:"en"}).then(english=>
    personalApi({resource:"detail",eventId:key,lang:"fr"}).then(french=>[english,french])).then(([english,french])=>{
    const pair={en:english.error?getEvent(key,"en"):english.data,
      fr:french.error?listed:french.data,...(english.error||french.error?{error:english.error||french.error}:{})};
    state.details.set(key,pair);
    if(pair.fr)state.rewardDetails.set(key,rewardsFrom(pair.fr));
    return pair;
  }).finally(()=>state.details.delete("loading:"+key));
  state.details.set("loading:"+key,task);return task;
}
async function loadCommandCenterDetails(id){
  const key=String(id),wrapperEn=getEvent(key,"en")||getEvent(key,"fr"),wrapperFr=getEvent(key,"fr");
  if(!isCommandCenterWrapper(wrapperEn))return {fr:wrapperFr};
  const feeders=commandCenterFeeders(wrapperEn,plannerFeederEvents("en"),Date.now()/1000);
  const candidates=[wrapperEn,...feeders];
  const needed=candidates.filter(event=>{
    const loaded=state.details.get(String(event.id))?.fr;
    return !hasCompleteTierRewards(loaded||event);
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
    await Promise.all(allowed.map(loadPersonalDetail));
  }
  state.detailLimitReached=detailLimitReached;
  buildObservations();
  const loaded=state.details.get(key);
  return {fr:loaded?.fr||wrapperFr,error:loaded?.error||null,detailLimitReached};
}
async function loadSelectedDetail(id){
  const key=String(id),listed=getEvent(key,"fr"),listedEn=getEvent(key,"en");
  if(isCommandCenterWrapper(listedEn||listed))return loadCommandCenterDetails(key);
  const pair=await loadPersonalDetail(key);
  if(pair.fr)buildObservations();
  return pair;
}
async function showSelected(id){
  if(!canAnalyze(id))return;
  state.listScrollY=window.scrollY;state.selectedId=String(id);state.detailLoading=true;
  const root=$("selected-event");$("event-list-view").hidden=true;root.hidden=false;root.replaceChildren();
  const bar=el("div","planner-detail-bar"),back=el("button","planner-back","‹  Liste des événements");
  back.type="button";back.dataset.action="back-list";bar.append(back,el("span","planner-detail-state","Chargement des détails personnels…"));
  const loading=el("div","loading-state");loading.setAttribute("role","status");loading.setAttribute("aria-live","polite");
  loading.append(el("span","loading-spinner"),el("span","","Récupération de la progression, des objectifs et des récompenses…"));
  root.append(bar,loading);scrollImmediately(0);
  state.detailLimitReached=false;
  const pair=await loadSelectedDetail(id);state.detailLoading=false;
  if(state.selectedId!==String(id))return;
  const curated=state.calendarEvents.find(item=>String(item.id)===String(id))||null;
  const event=mergeCalendarEvent(curated,pair.fr||getEvent(id,"fr"));
  const fr=event||mergeCalendarEvent(curated,getEvent(id,"fr"));
  if(!event){root.replaceChildren(bar,el("p","error","Les détails de cet événement n’ont pas été reçus."));return;}
  const analysis=currentAnalysis();state.analysis=analysis;
  renderSelected(event,fr,analysis,pair.error);
  if(pair.detailLimitReached&&!isCommandCenterWrapper(getEvent(id,"en")||event)){
    const target=isCommandCenterFeeder(getEvent(id,"en")||event)?"cette série":"cet événement";
    root.append(el("p","warning",`La fiche complète de ${target} n’a pas été chargée : limite de ${DETAIL_BUDGET_MAX} fiches détaillées dans cette session. Les informations déjà reçues restent affichées.`));
  }
  if(state.tab==="objectives")renderObjectives();if(state.tab==="plan")renderPlan();if(state.tab==="stock")renderStock();
}
function returnToList(){
  $("selected-event").hidden=true;$("event-list-view").hidden=false;
  requestAnimationFrame(()=>scrollImmediately(state.listScrollY));
}
function addActionRow(list,action,{portrait=true}={}){
  const row=el("li","action-row"),name=objectiveLabelFr(action);
  if(portrait)addSafeImage(row,action.character?.portrait,"character-portrait");
  const copy=el("div","action-row__copy");copy.append(el("strong","",name),el("span","status status--"+action.status,statusTag(action.status)));
  const details=[];
  if(action.premium)details.push("Objectif associé au Passe Premium · indication fournie par le jeu");
  if(action.progressState==="unknown")details.push("Progression : données indisponibles");
  else if(Number.isFinite(action.progress)&&Number.isFinite(action.cap))details.push(fmt(action.progress)+" / "+fmt(action.cap)+" pts");
  if(action.remainingUnits!=null)details.push(fmt(action.soFarUnits)+" / "+fmt(action.capUnits)+" unités");
  if(action.kind==="login"&&action.remainingActions!=null&&action.loginResetWindows!=null){
    const remaining=action.remainingActions,windows=action.loginResetWindows;
    details.push(`${fmt(remaining)} connexion${remaining===1?"":"s"} restante${remaining===1?"":"s"} · ${fmt(windows)} réinitialisation${windows===1?"":"s"} avant la fin`);
    if(windows===0)details.push("La connexion d’aujourd’hui n’est pas fournie par le compteur.");
  }
  else if(action.fightsLeft!=null)details.push(fmt(action.fightsLeft)+" action(s) restante(s)");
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
  if(typeof item?.characterId==="string"){
    const character=state.characters.find(entry=>String(entry.id)===item.characterId);
    if(character)return characterNameFr(character);
  }
  const catalog=id?inventoryCatalogItem(id):null;
  if(typeof catalog?.names?.fr==="string"&&catalog.names.fr.trim())return catalog.names.fr;
  const supplied=typeof item?.name==="string"?stripTags(item.name):"";
  if(supplied&&supplied!==id)return supplied;
  return "Récompense non identifiée";
}
function appendRewardReference(parent,id,label){
  if(typeof id!=="string"||!id||label!=="Récompense non identifiée")return;
  const details=el("details","reward-reference"),code=el("code","",id);
  details.append(el("summary","","Référence technique"),code);parent.append(details);
}
function renderCommandCenterReward(reward){
  const row=el("span","cc-reward");
  if(reward.icon)addSafeImage(row,reward.icon,"reward-icon");
  const label=reward.id?.startsWith("EVTA_META_")?"points de phase":rewardNameFr(reward);
  row.append(el("span","",`${fmt(reward.quantity)} ${label}`));
  appendRewardReference(row,reward.id,label);return row;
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
    if(line.points!==null&&line.points>0)row.append(el("strong","cc-line__points",`+${fmt(line.points)} points de phase`));
    list.append(row);
  }
  parent.append(list);
}
function rewardListRows(parent,rewards){
  const values=Array.isArray(rewards?.allOf)?rewards.allOf:Array.isArray(rewards?.anyOf)?rewards.anyOf:[];
  if(!values.length)return;
  const list=el("ul","event-data-rewards");
  for(const entry of values){
    const item=entry?.item&&typeof entry.item==="object"?entry.item:entry;
    const label=rewardNameFr(item);
    const row=el("li","event-data-reward");
    if(typeof item?.icon==="string")addSafeImage(row,item.icon,"reward-icon");
    row.append(el("span","",label));
    if(typeof entry?.quantity==="number"&&Number.isFinite(entry.quantity))row.append(el("strong","",`×${fmt(entry.quantity)}`));
    appendRewardReference(row,item?.id,label);
    list.append(row);
  }
  parent.append(list);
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
      if(typeof method?.points==="number"&&Number.isFinite(method.points))row.append(el("strong","",`+${fmt(method.points)} pts`));rows.append(row);}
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
      head.append(el("strong","",`Palier ${tierId}`));if(typeof tier?.goal==="number"&&Number.isFinite(tier.goal))head.append(el("span","",`${fmt(tier.goal)} pts`));
      row.append(head);rewardListRows(row,tier?.rewards);rows.append(row);
    }
    for(const [key,value] of Object.entries(objective)){
      if(["tiers","progress","contribution","cappedScorings"].includes(key)||value==null||typeof value==="object")continue;
      const row=el("p","row-detail",`${key.replace(/([A-Z])/g," $1").replace(/^./,letter=>letter.toUpperCase())} : ${String(value)}`);rows.append(row);
    }
    for(const range of ranges){
      const row=el("article","event-data-tier"),kind=range?.type==="rank"?"Classement":"Meilleurs classements";
      row.append(el("strong","",`${kind} · ${range?.start===range?.stop?`#${range?.start}`:`#${range?.start}–${range?.stop}`}`));
      if(typeof range?.minRangeScore==="number"&&Number.isFinite(range.minRangeScore))row.append(el("p","row-detail",`Score minimum : ${fmt(range.minRangeScore)} pts`));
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
    if(typeof method?.points==="number"&&Number.isFinite(method.points))row.append(el("strong","",`+${fmt(method.points)} pts`));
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
  if(verdict.points!==null)parent.append(el("p","row-detail",`Gains connus des actions faisables : +${fmt(verdict.points)} points de phase.`));
  if(plan.actions?.length){
    parent.append(el("h5","cc-plan-heading","Combats et dépenses à faire"));
    for(const action of plan.actions){
      const card=el("article","cc-plan-action"),head=el("div","cc-plan-action-head");
      if(action.character?.portrait)addSafeImage(head,action.character.portrait,"character-portrait",action.title);
      head.append(el("strong","",action.title||"Action"));
      const count=action.kind==="spend"?`${fmt(action.units?.remaining)} ${action.units?.resourceLabel||"à dépenser"}`:
        action.kind==="login"?`${fmt(action.fights)} connexion(s)`:
        action.fights==null?"Nombre inconnu":`${fmt(action.fights)} combat(s)`;
      head.append(el("span","cc-plan-action-count",count));card.append(head);
      if(action.points!==null)card.append(el("p","row-detail",`Jusqu’à +${fmt(action.points)} points de phase.`));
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
      if(unlock.points!==null)card.append(el("p","row-detail",`Potentiel de la série : +${fmt(unlock.points)} points de phase si les prérequis sont remplis.`));
      parent.append(card);
    }
  }
  if(plan.unknown?.length){
    const unknown=el("details","cc-plan-unknown");unknown.append(el("summary","",`Objectifs non analysés ou progression inconnue · ${plan.unknown.length}`));
    for(const item of plan.unknown)unknown.append(el("p","row-detail",`${item.label||"Objectif sans libellé"} · ${commandPlanReason(item.reason)}${item.premium?" · objectif Passe Premium":""}`));
    parent.append(unknown);
  }
}
function renderCommandCenterMissions(wrapper){
  const wrapperEn=getEvent(wrapper?.id,"en")||wrapper;
  if(!isCommandCenterWrapper(wrapperEn))return null;
  const now=Math.floor(Date.now()/1000),all=commandCenterFeeders(wrapperEn,plannerFeederEvents("en"),now);
  const visible=all.filter(feeder=>!state.skipped.has(String(feeder.id)));
  const tiersById={},localizedById={};
  for(const item of [wrapperEn,...all]){
    const id=String(item.id),detail=state.details.get(id)?.fr;
    const tiers=commandCenterTiersFromDetail(detail||getEvent(id,"fr")||item);
    if(tiers)tiersById[id]=tiers;
    localizedById[id]=detail||getEvent(id,"fr")||item;
  }
  const parentDetail=state.details.get(String(wrapperEn.id))?.fr;
  const parentData=parentDetail||wrapper;
  const command=buildCommandCenter(parentData,all,tiersById,now,localizedById);
  const section=el("section","panel-card command-center-missions");
  section.append(el("h3","","Poste de commandement · progression et récompenses"));
  const parentSummary=el("div","cc-parent-summary");
  const reward=command.rewards;
  parentSummary.append(el("strong","",reward.points===null?"Progression personnelle indisponible":`${fmt(reward.points)} points de phase`));
  parentSummary.append(el("span","row-detail",`Dernier palier réclamé : ${reward.completedTier===null?"indisponible":fmt(reward.completedTier)} · total de paliers : ${reward.tierCount===null?"non confirmé":fmt(reward.tierCount)}`));
  parentSummary.append(el("span","row-detail",command.openLines?`${fmt(command.openLines)} objectif(s) non terminé(s) ou à vérifier dans les séries en cours.`:"Aucun objectif ouvert confirmé dans les séries disponibles."));
  parentSummary.append(el("span","row-detail",reward.pointsAvailable===null?"Points potentiels du poste indisponibles tant qu’un compteur ou une récompense reste inconnu.":`Points de phase disponibles dans les séries en cours : +${fmt(reward.pointsAvailable)}${reward.reachableTier!==null?` · palier projeté ${fmt(reward.reachableTier)}`:""}.`));
  parentSummary.append(el("span","row-detail",command.claimableCount===null?"Récompenses à récupérer : donnée indisponible.":command.claimableCount?`${fmt(command.claimableCount)} récompense(s) à récupérer dans le jeu.`:"Aucune récompense à récupérer confirmée."));
  section.append(parentSummary);
  const parentTiers=reward.tiers||[];
  if(parentTiers.length){
    const tierDetails=el("details","cc-parent-tiers"),tierList=el("ol","cc-parent-tier-list");
    tierDetails.append(el("summary","",`Seuils et récompenses fournis · ${parentTiers.length}`));
    for(const tier of parentTiers){
      const row=el("li","cc-parent-tier");
      const reached=tier.reached===null?"Progression inconnue":tier.reached?"Atteint selon le dernier palier confirmé":"À atteindre";
      row.append(el("strong","",`Palier ${fmt(tier.tier)} · ${tier.goal===null?"seuil indisponible":fmt(tier.goal)+" pts"}`),el("span","row-detail",reached));
      if(tier.claimable===true)row.append(el("span","status status--resource","À récupérer"));
      if(tier.rewards?.length){const rewards=el("div","cc-plan-rewards");tier.rewards.forEach(item=>rewards.append(renderCommandCenterReward(item)));row.append(rewards);}
      tierList.append(row);
    }
    tierDetails.append(tierList);section.append(tierDetails);
  }else section.append(el("p","warning","Les seuils ou récompenses complets du poste ne sont pas fournis dans les fiches chargées."));
  section.append(el("h3","","Séries d’objectifs en cours"));
  if(!all.length){
    section.append(el("p","muted","Aucune série d’objectifs en cours n’a été identifiée. Cela ne confirme pas que le poste de commandement est terminé."));
    return section;
  }
  if(!visible.length){section.append(el("p","muted","Toutes les séries identifiées sont ignorées dans cette session."));return section;}
  section.append(el("p","row-detail","Chaque série conserve sa progression propre. Seules les récompenses EVTA_META_* des lignes sont additionnées aux points du poste parent."));
  const list=el("div","cc-mission-list");
  for(const feeder of visible){
    const id=String(feeder.id),localized=localizedById[id]||feeder;
    const detail=state.details.get(id)?.fr;
    const analysis=analyzeMilestoneEvent({eventEn:feeder,eventFr:detail||getEvent(id,"fr"),roster:state.roster||[],rosterKnown:Array.isArray(state.roster),characters:state.characters,now});
    const mission=command.missions.find(item=>item.id===id);
    const plan=buildMissionPlan({analysis,feeder,tiers:tiersById[id]||null});
    const card=el("article","cc-mission-card"),header=el("div","cc-mission-head");
    header.append(el("strong","",displayName(localized)),el("span","status status--"+(mission?.lineStatus==="complete-lines"?"done":mission?.lineStatus==="open-lines"?"doable":"unknown"),mission?.lineStatus==="complete-lines"?"Terminée confirmée":mission?.lineStatus==="open-lines"?"Actions restantes":"Progression à vérifier"));
    card.append(header);
    const lineProgress=mission?.total?`${fmt(mission.done)}/${fmt(mission.total)} ligne(s) terminée(s) confirmée(s)${mission.unknown?` · ${fmt(mission.unknown)} progression(s) inconnue(s)`:""}`:"Compteurs d’objectifs indisponibles";
    const progressParts=[commandCenterPeriodLabel(feeder),`${eventDate(feeder.startTime)} – ${eventDate(feeder.endTime)}`,lineProgress];
    if(mission?.objectivePoints!==null&&mission?.objectivePoints!==undefined)progressParts.push(`${fmt(mission.objectivePoints)} points personnels`);
    else progressParts.push("points personnels indisponibles");
    if(mission?.completedTier!==null&&mission?.completedTier!==undefined)progressParts.push(`dernier palier ${fmt(mission.completedTier)}`);
    if(mission?.nextTier)progressParts.push(`prochain palier ${fmt(mission.nextTier.tier)} · ${fmt(mission.nextTier.goal)} pts`);
    card.append(el("p","row-detail",progressParts.join(" · ")));
    renderCommandCenterLines(card,mission);
    if(mission?.claimable!==null&&mission?.claimable!==undefined&&mission.claimable>0)card.append(el("p","status status--resource",`${fmt(mission.claimable)} objectif(s) à récupérer dans le jeu.`));
    appendCommandCombatPlan(card,plan);
    const button=el("button","button button-secondary cc-open-mission","Ouvrir l’analyse détaillée de cette série");
    button.type="button";button.dataset.action="select-feeder";button.dataset.eventId=id;card.append(button);
    list.append(card);
  }
  section.append(list);
  if(state.detailLimitReached)section.append(el("p","warning",`Les récompenses complètes ne sont pas disponibles pour toutes les séries : limite de ${DETAIL_BUDGET_MAX} fiches détaillées dans cette session.`));
  if(!Array.isArray(state.roster))section.append(el("p","warning","Le roster personnel n’est pas disponible; la faisabilité des combats reste inconnue."));
  return section;
}
function renderSelected(event,fr,analysis,detailError=null){
  const host=$("selected-event");host.replaceChildren();
  const bar=el("div","planner-detail-bar"),back=el("button","planner-back","‹  Liste des événements");
  back.type="button";back.dataset.action="back-list";bar.append(back,el("span","planner-detail-state","Fiche d’événement"));
  const root=el("div","planner-detail-content");host.append(bar,root);
  const hero=el("header","planner-detail-hero"),imageUrl=event.cardArt||event.popupArt||event.icon;
  if(typeof imageUrl==="string"&&/^https:\/\/assets\.marvelstrikeforce\.com\/(?:key_art|imgs)\/[\w.%-]+\.(?:png|jpg|jpeg|webp)$/i.test(imageUrl)){const img=el("img");img.alt="";img.src=imageUrl;img.loading="lazy";img.decoding="async";hero.append(img);}
  const copy=el("div","planner-detail-hero-copy");copy.append(el("span","ev-category",eventTypeLabel(event)),el("h2","",displayName(fr||event)),el("p","",eventTimeLabel(event)),el("p","row-detail",`${eventDate(event.startTime)} → ${eventDate(event.endTime)}`));hero.append(copy);root.append(hero);
  renderEventContext(root,fr||event);
  const commandCenter=renderCommandCenterMissions(event);if(commandCenter)root.append(commandCenter);
  const actions=el("div","detail-action-bar"),skip=el("button","button button-secondary",state.skipped.has(String(event.id))?"Réintégrer":"Ignorer cet événement");
  skip.type="button";skip.dataset.action=state.skipped.has(String(event.id))?"restore":"skip";skip.dataset.eventId=String(event.id);
  const planLink=el("button","button","Planifier cet événement →");planLink.type="button";planLink.dataset.action="open-plan";actions.append(planLink,skip);root.append(actions);
  if(detailError)root.append(el("p","warning","Les détails de cet événement ne sont pas disponibles pour le moment. Les informations déjà reçues restent visibles."));
  if(!state.roster){root.append(el("p","warning","Ton équipe n’est pas disponible. Les objectifs qui en dépendent ne peuvent pas encore être évalués."));}
  else if(state.rosterStale)root.append(el("p","warning",`Les recommandations utilisent temporairement le dernier roster valide (${state.roster.length} personnages). Certaines conditions futures doivent être reconfirmées après une nouvelle lecture.`));
  if(isCommandCenterWrapper(getEvent(event.id,"en")||event)){
    renderObjectives();renderPlan();return;
  }
  if(!analysis){root.append(el("p","warning","Données de calcul des points indisponibles. Aucun objectif n’est déclaré terminé."));renderObjectives();renderPlan();return;}
  if(!analysis.supported){
    const message=event.type!=="milestone"?"Événement classé et consultable. La planification est disponible pour les événements à jalons disposant des données de calcul des points; le calendrier garde les détails des autres événements.":"Données de calcul des points insuffisantes. Les lignes reconnues seront analysées lorsque leurs valeurs seront disponibles.";
    root.append(el("p","warning",message));
    renderPlayerProgress(root,fr||event);
    if(event.type==="milestone")renderMilestoneData(root,(fr||event).milestone,"Paliers et sources de points");
    if(event.type==="blitz")renderMilestoneData(root,(fr||event).blitz,"Paliers et classements du Blitz");
    if(event.type==="pickYourPoison")renderMilestoneData(root,(fr||event).pickYourPoison,"Paliers et objectifs");
    if(event.type==="episodic")renderEventData(root,(fr||event).episodic,"Détails de l’événement");
    if(event.type==="tower")renderEventData(root,(fr||event).tower,"Détails de la tour");
    if(!["milestone","blitz","pickYourPoison","episodic","tower"].includes(event.type))renderEventData(root,event,"Données de l’événement");
    renderObjectives();renderPlan();return;
  }
  const metrics=el("div","metric-row");
  const progressLabel=analysis.event.progressState==="available"?`${fmt(analysis.event.points)} pts · progression confirmée`:
    analysis.event.progressState==="estimated"?`${fmt(analysis.event.points)} pts · estimation calculée`:
    analysis.event.progressState==="partial"?`${fmt(analysis.event.reportedActionPoints)} pts recensés · total incomplet`:
    "Données indisponibles";
  metrics.append(el("span","metric",`Progression : ${progressLabel}`));
  const sourceProgress=(fr||event)?.milestone?.brackets?.map(bracket=>bracket?.objective?.progress||bracket?.objective?.contribution).find(value=>value&&typeof value==="object")||null;
  if(typeof sourceProgress?.goalTier==="number"&&Number.isFinite(sourceProgress.goalTier))metrics.append(el("span","metric",`Palier visé : ${fmt(sourceProgress.goalTier+(Number(sourceProgress.completionOffset)||0))}`));
  if(typeof sourceProgress?.rank==="number"&&Number.isFinite(sourceProgress.rank))metrics.append(el("span","metric",`Classement : #${fmt(sourceProgress.rank)}`));
  metrics.append(el("span","metric",`Actions gratuites connues : ${fmt(analysis.event.doablePoints)} pts`));
  metrics.append(el("span","metric",`Personnages : ${Array.isArray(state.roster)?state.roster.length:"indisponible"}`));root.append(metrics);
  renderPlayerProgress(root,fr||event);
  renderUncappedSources(root,fr||event);
  const rows=el("div","analysis-grid");
  const done=analysis.actions.filter(action=>action.status==="done");
  const remaining=analysis.actions.filter(action=>action.status!=="done");
  rows.append(objectiveSection("Objectifs terminés",done,"Aucun objectif terminé n’est confirmé par les données reçues."));
  rows.append(objectiveSection("Objectifs restants",remaining,"Tous les compteurs reçus sont terminés."));
  const tiers=el("section","panel-card");tiers.append(el("h3","","Paliers et récompenses"));
  if(!analysis.tiers.length)tiers.append(el("p","muted","Paliers indisponibles."));
  else{
    const tierList=(items)=>{const list=el("ul","tier-list");for(const tier of items){
      const row=el("li","tier-row"),mark=analysis.event.completedTierKnown?Number(tier.tier)<=analysis.event.currentTier?"✓":"·":"?";
      row.append(el("span","tier-number",`${mark} ${tier.tier}`));const info=el("div");info.append(el("strong","",`${fmt(tier.goal)} points`));
      if(tier.rewards?.length){const rewardList=el("ul","tier-rewards");for(const reward of tier.rewards){const rewardRow=el("li","reward-row");addSafeImage(rewardRow,reward.icon,"reward-icon");rewardRow.append(el("span","",`${fmt(reward.quantity)} ${reward.name}`));rewardList.append(rewardRow);}info.append(rewardList);}
      row.append(info);list.append(row);
    }return list;};
    const completed=analysis.event.completedTierKnown?analysis.tiers.filter(tier=>Number(tier.tier)<=analysis.event.currentTier):[];
    const upcoming=analysis.tiers.filter(tier=>!analysis.event.completedTierKnown||Number(tier.tier)>analysis.event.currentTier);
    if(upcoming.length)tiers.append(tierList(upcoming));else tiers.append(el("p","muted","Aucun palier suivant n’est fourni dans les données reçues."));
    if(completed.length){const prior=el("details","completed-tiers");prior.append(el("summary","",`Paliers déjà terminés · ${completed.length}`),tierList(completed));tiers.append(prior);}
  }
  const claim=analysis.event.claimableTiersKnown?analysis.event.claimableTiers.length?analysis.event.claimableTiers.join(", "):"Aucun":"Données indisponibles";
  const premium=Array.isArray(analysis.event.claimableTiersPremium)?analysis.event.claimableTiersPremium.length?analysis.event.claimableTiersPremium.join(", "):"Aucun":"Données indisponibles";
  tiers.append(el("p","row-detail",`Paliers terminés confirmés : ${analysis.event.completedTierKnown?fmt(analysis.event.currentTier):"Données indisponibles"} · À réclamer : ${claim} · Premium : ${premium}`));rows.append(tiers);
  const grouped=el("section","panel-card");grouped.append(el("h3","","Actions et améliorations de personnages"));
  if(analysis.groups.length){const list=el("ul","action-list");for(const group of analysis.groups){const representative=analysis.actions.find(action=>group.actions.includes(action.index));if(representative)addActionRow(list,{...representative,status:group.status,doablePoints:group.doablePoints,remaining:representative.remaining,fightsLeft:group.fightsLeft});}grouped.append(list);}
  else grouped.append(el("p","muted","Aucune action n’a pu être identifiée à partir des données de calcul des points."));
  if(analysis.levers.length){grouped.append(el("h4","","Améliorations possibles"));const list=el("ul","action-list");for(const lever of analysis.levers){const li=el("li","action-row");addSafeImage(li,lever.character.portrait,"character-portrait");const copy=el("div");copy.append(el("strong","",`${characterNameFr(lever.character)} · ${upgradeKindLabel(lever.kind,lever)} ${lever.from} → ${lever.to}`),el("p","row-detail",`+${fmt(lever.gain)} pts · ${lever.steps} niveau(x)`));appendUpgradeCost(copy,lever);li.append(copy);list.append(li);}grouped.append(list);}
  rows.append(grouped);root.append(rows);
  if(analysis.unparsed.length){const unknown=el("details","panel-card");unknown.append(el("summary","","Lignes non analysées · "+analysis.unparsed.length));const list=el("ul","action-list");for(const item of analysis.unparsed){const li=el("li","action-row");li.append(el("strong","",unparsedObjectiveLabel(item)),el("p","row-detail",reasonLabel(item.reason)+(item.premium?" · Objectif associé au Passe Premium":"")));list.append(li);}unknown.append(list);root.append(unknown);}
  renderObjectives();renderPlan();
  const costTargets=upgradeCostTargets(analysis.levers||[]);
  if(costTargets.some(item=>!state.upgradeCosts.has(upgradeCostKey(item))))ensureUpgradeCosts(analysis.levers||[]).then(changed=>{
    if(changed&&state.selectedId===String(event.id)){state.analysis=currentAnalysis();renderSelected(event,fr,state.analysis,detailError);}
  });
}
function renderObjectives(){
  const target=$("objectives-view");target.replaceChildren();
  if(!eligibilityAvailable()||(state.selectedId&&!canAnalyze(state.selectedId))){
    target.append(el("p","warning","Éligibilité personnelle indisponible ou périmée. Actualise les événements."));return;
  }
  const selected=state.selectedId&&(localizedCalendarEvent(state.selectedId,"fr")||getEvent(state.selectedId,"fr"));
  if(selected&&isCommandCenterWrapper(getEvent(state.selectedId,"en")||selected)){
    target.append(renderCommandCenterMissions(state.details.get(String(state.selectedId))?.fr||selected));return;
  }
  const analysis=state.analysis;
  if(!analysis?.supported){target.append(el("p","warning",!state.roster?"Ton équipe n’est pas disponible; progression et faisabilité restent inconnues.":"Choisis un événement dont les données de calcul des points sont disponibles."));return;}
  renderObjectiveGroups(analysis.actions,target);
  if(!analysis.actions.length)target.append(el("p","muted","Aucun objectif individuel exploitable n’a été reçu."));
  if(analysis.event.progressState==="unknown")target.append(el("p","warning","Le score global et les compteurs utiles ne sont pas fournis. Le plan ne leur substitue pas zéro."));
  if(analysis.event.progressState==="partial")target.append(el("p","warning",fmt(analysis.event.reportedActionPoints)+" points de compteurs sont lisibles, mais au moins un compteur manque : le total et les paliers restent inconnus."));
}
function resourcePlanLabel(item){
  const names=(item.resources||[item.resource]).filter(Boolean).map(key=>RESOURCES[key]?.label?.fr||"ressource non identifiée").join(" / ");
  return `${fmt(item.units)} ${names}${item.perDay?` · ${fmt(item.perDay)} par jour`:""}${item.points?` · ${fmt(item.points)} pts`:""}`;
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
  if(assessment.partialYellowStars)parent.append(el("p","warning","Le coût en or est connu, mais les fragments jaunes et leur stock propre au personnage restent inconnus."));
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
function strategicAnalyses(now){
  return activeEvents().filter(item=>!state.skipped.has(String(item.id))&&
    Number(item.startTime)<=now&&Number(item.endTime)>now&&!isCommandCenterWrapper(item)&&!isCommandCenterFeeder(item))
    .map(item=>{
      const id=String(item.id),detail=state.details.get(id)||{},eventEn=detail.en||getEvent(id,"en"),
        eventFr=detail.fr||getEvent(id,"fr")||localizedCalendarEvent(id,"fr");
      if(!eventEn?.milestone)return null;
      const analysis=analyzeMilestoneEvent({eventEn,eventFr,roster:state.roster||[],rosterKnown:Array.isArray(state.roster),
        characters:state.characters,now,stock:effectiveStock()});
      if(!analysis.supported)return {analysis,item,name:displayName(eventFr||item)};
      return {analysis:{...analysis,event:{...analysis.event,name:displayName(eventFr||item)}},item,name:displayName(eventFr||item)};
    }).filter(Boolean);
}
function requestStrategicDetails(rows){
  if(state.strategyDetailRequestRunning)return;
  const targets=rows.filter(row=>row.analysis.supported&&
    Object.keys((getEvent(String(row.analysis.event.id),"en")?.milestone?.brackets||[])
      .find(bracket=>bracket?.objective)?.objective?.tiers||{}).length<=1&&
    !state.details.has(String(row.analysis.event.id)));
  const allowed=targets.slice(0,Math.max(0,DETAIL_BUDGET_MAX-state.detailRequestIds.size));
  if(!allowed.length)return;
  state.strategyDetailRequestRunning=true;
  (async()=>{
    for(let offset=0;offset<allowed.length;offset+=DETAIL_CONCURRENCY)
      await Promise.all(allowed.slice(offset,offset+DETAIL_CONCURRENCY).map(row=>loadPersonalDetail(row.analysis.event.id)));
  })().finally(()=>{
    state.strategyDetailRequestRunning=false;
    if(state.tab==="plan")renderPlan();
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
    metadata[resource.itemId]={...(metadata[resource.itemId]||{}),name:resource.label?.fr||key,
      ...(category?{category}:{})};
  }
  for(const id of Object.keys(state.inventory||{}))if(!metadata[id])metadata[id]={name:upgradeMaterialName(id)};
  for(const cost of state.upgradeCosts.values())for(const item of cost?.costs||[]){
    if(!metadata[item.itemId])metadata[item.itemId]={name:upgradeMaterialName(item.itemId,cost.kind),
      ...(item.rarity==="rare"?{rarity:"rare"}:{})};
  }
  return metadata;
}
function selectStrategyCandidateCostKeys(rows,limit=48){
  const groups=new Map(),allTargets=new Set(),overflow=(rows||[]).reduce((sum,row)=>sum+(row.analysis.strategyCandidateOverflow||0),0);
  for(const row of rows||[]){
    const analysis=row.analysis,eventId=String(analysis.event.id);
    for(const lever of analysis.strategyLevers||analysis.levers||[]){
      const target=upgradeCostTarget(lever);
      if(!target)continue;
      const key=upgradeCostKey(target);allTargets.add(key);
      const groupKey=`${eventId}|${lever.kind}`;
      if(!groups.has(groupKey))groups.set(groupKey,new Map());
      const group=groups.get(groupKey);
      if(group.has(key))continue;
      const gain=(Number(lever.uncappedPoints)||0)+(Number(lever.unlockedCappedPoints)||0);
      const cost=state.upgradeCosts.get(key);
      group.set(key,{key,cached:cost?.status==="known"?0:cost?2:1,gain,steps:Number(lever.steps)||Math.max(1,lever.to-lever.from)});
    }
  }
  const ordered=[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([,group])=>[...group.values()].sort((a,b)=>
    a.cached-b.cached||(b.gain/Math.max(1,b.steps))-(a.gain/Math.max(1,a.steps))||b.gain-a.gain||a.steps-b.steps||a.key.localeCompare(b.key)));
  const selected=new Set();
  for(let offset=0;selected.size<limit;offset++){
    let added=false;
    for(const group of ordered){
      const candidate=group[offset];
      if(candidate&&!selected.has(candidate.key)&&selected.size<limit){selected.add(candidate.key);added=true;}
    }
    if(!added)break;
  }
  return {keys:[...selected],total:allTargets.size,overflow};
}
function renderStrategicOptimizer(parent){
  const now=Math.floor(Date.now()/1000),rows=strategicAnalyses(now),supported=rows.filter(row=>row.analysis.supported);
  requestStrategicDetails(supported);
  const panel=el("section","panel-card strategic-optimizer");
  panel.append(el("h3","","Comparer des stratégies entre événements"),
    el("p","row-detail","Chaque événement conserve son propre score et ses propres paliers. Une amélioration partagée est facturée une seule fois; les combats qu’elle débloque ne rapportent des points que s’ils sont aussi sélectionnés."));
  if(!supported.length){panel.append(el("p","muted","Aucun événement actif ne fournit actuellement un score, des paliers et des actions exploitables pour cette optimisation."));parent.append(panel);return;}
  const targetControls=el("div","strategy-targets");
  for(const row of supported){
    const analysis=row.analysis,id=String(analysis.event.id),score=analysis.event.points,scoreKnown=
      ["available","estimated"].includes(analysis.event.progressState)&&Number.isSafeInteger(score),
      tiers=scoreKnown?analysis.tiers.filter(tier=>tier.goal>score):[];
    if(!Object.hasOwn(state.strategyTargets,id))state.strategyTargets[id]=
      ["available","estimated"].includes(analysis.event.progressState)&&tiers.length?String(tiers[0].tier):"off";
    const field=el("div","strategy-target-row"),label=el("label","",row.name),select=el("select","strategy-target-select");
    select.setAttribute("aria-label",`Palier cible · ${row.name}`);
    const off=el("option","","Ne pas inclure");off.value="off";select.append(off);
    for(const tier of tiers){const option=el("option","",`Palier ${tier.tier} · ${fmt(tier.goal)} pts`);option.value=String(tier.tier);select.append(option);}
    const target=String(state.strategyTargets[id]);
    if(target!=="off"&&!tiers.some(tier=>String(tier.tier)===target))state.strategyTargets[id]=tiers.length?String(tiers[0].tier):"off";
    select.value=state.strategyTargets[id];
    select.addEventListener("change",()=>{state.strategyTargets[id]=select.value;renderPlan();});
    label.append(select);field.append(label,el("span","row-detail",`${scoreKnown?`${fmt(score)} pts`:"Score indisponible"} · ${eventTimeLabel(row.item,now)}`));targetControls.append(field);
  }
  for(const row of rows.filter(item=>!item.analysis.supported))targetControls.append(el("p","warning",`${row.name} : données de calcul ou de progression indisponibles.`));
  panel.append(targetControls);
  const selectedRows=supported.filter(row=>state.strategyTargets[String(row.analysis.event.id)]!=="off");
  if(!selectedRows.length){panel.append(el("p","muted","Choisis au moins un palier cible."));parent.append(panel);return;}
  const controls=el("div","strategy-controls"),criterionLabel=el("label","row-detail","Classer les alternatives par "),criterion=el("select","strategy-criterion");
  criterion.setAttribute("aria-label","Critère de classement des stratégies");
  for(const [value,label] of [["balanced","Plus de paliers atteints"],["gold","Moins d’or dépensé"],["training","Préserver les modules d’entraînement"],["rare","Préserver les matériaux explicitement rares"],["events","Faire progresser plus d’événements"],["priority","Prioriser un événement"]]){
    const option=el("option","",label);option.value=value;option.selected=state.strategyCriterion===value;criterion.append(option);
  }
  criterion.addEventListener("change",()=>{state.strategyCriterion=criterion.value;renderPlan();});
  criterionLabel.append(criterion);controls.append(criterionLabel);
  const priorityLabel=el("label","row-detail","Événement prioritaire "),priority=el("select","strategy-priority");
  priority.setAttribute("aria-label","Événement à prioriser");
  for(const row of selectedRows){const option=el("option","",row.name);option.value=String(row.analysis.event.id);option.selected=state.strategyPriorityEventId===option.value;priority.append(option);}
  if(!selectedRows.some(row=>String(row.analysis.event.id)===state.strategyPriorityEventId))state.strategyPriorityEventId=String(selectedRows[0].analysis.event.id);
  priority.value=state.strategyPriorityEventId;
  priority.addEventListener("change",()=>{state.strategyPriorityEventId=priority.value;renderPlan();});
  priorityLabel.append(priority);controls.append(priorityLabel);panel.append(controls);

  const targets=Object.fromEntries(selectedRows.map(row=>[
    String(row.analysis.event.id),Number(state.strategyTargets[String(row.analysis.event.id)])]));
  const rosterScope=(state.roster||[]).map(entry=>[entry?.id,entry?.level,entry?.gearTier,entry?.activeYellow,entry?.activeRed,entry?.iso8?.active].join(":"))
    .sort().join(";");
  const scope=JSON.stringify({namespace:state.storageNamespace,targets:Object.entries(targets).sort(([a],[b])=>a.localeCompare(b)),roster:rosterScope});
  if(state.strategyCandidateScope!==scope){
    const candidates=selectStrategyCandidateCostKeys(selectedRows);
    state.strategyCandidateScope=scope;state.strategyCandidateTargetKeys=candidates.keys;
  }
  const selectedCostKeys=new Set(state.strategyCandidateTargetKeys);
  const allCandidateKeys=new Set();let candidateOverflow=0;
  for(const row of selectedRows){
    candidateOverflow+=row.analysis.strategyCandidateOverflow||0;
    for(const lever of row.analysis.strategyLevers||row.analysis.levers||[]){const target=upgradeCostTarget(lever);if(target)allCandidateKeys.add(upgradeCostKey(target));}
  }
  const totalCandidateCount=allCandidateKeys.size+candidateOverflow;
  const optimizerAnalyses=selectedRows.map(row=>({...row.analysis,strategyLevers:(row.analysis.strategyLevers||row.analysis.levers||[])
    .filter(lever=>{const target=upgradeCostTarget(lever);return target&&selectedCostKeys.has(upgradeCostKey(target));})}));
  const getCost=lever=>resolvedUpgradeCost(upgradeCostTarget(lever)||{});
  const stockFor=(itemId,kind)=>upgradeStockValue(itemId,kind);
  const prerequisiteLevers=missingStrategicPrerequisiteLevers(optimizerAnalyses,getCost);
  const requestLevers=[...optimizerAnalyses.flatMap(row=>row.strategyLevers||[]),...prerequisiteLevers];
  const requestTargets=upgradeCostTargets(requestLevers),missingTargets=requestTargets.filter(item=>{
    const key=upgradeCostKey(item),failure=state.upgradeCostFailures.get(key);
    return !state.upgradeCosts.has(key)&&(!failure||failure.retryAt<=Date.now());
  });
  if(missingTargets.length){
    const requestKey=JSON.stringify(missingTargets.map(upgradeCostKey).sort());
    if(state.strategyCostRequestKey!==requestKey){
      state.strategyCostRequestKey=requestKey;
      ensureUpgradeCosts(requestLevers).finally(()=>{
        if(state.strategyCostRequestKey===requestKey)state.strategyCostRequestKey=null;
        if(state.tab==="plan")renderPlan();
      });
    }
    panel.append(el("p","row-detail","Vérification des coûts officiels archivés pour les améliorations utiles aux paliers sélectionnés…"));
  }
  const resourceFor=key=>{const resource=RESOURCES[key];return resource?.itemId?{itemId:resource.itemId,label:resource.label?.fr||key}:null;};
  const result=buildStrategicOptimization({analyses:optimizerAnalyses,targets,now,getCost,stockFor,resourceFor,
    resourceMeta:strategyResourceMetadata(),criterion:state.strategyCriterion,priorityEventId:state.strategyPriorityEventId});
  if(totalCandidateCount>state.strategyCandidateTargetKeys.length)
    panel.append(el("p","warning",`Recherche des coûts bornée à ${fmt(state.strategyCandidateTargetKeys.length)} améliorations candidates sur ${fmt(totalCandidateCount)} générées; d’autres coûts ne sont pas inclus.`));
  if(result.status==="unavailable")panel.append(el("p","muted","Les événements sélectionnés ne disposent pas d’un total confirmé ou d’un palier exploitable."));
  else if(!result.strategies.length)panel.append(el("p","warning","Aucune stratégie calculable avec les coûts et stocks vérifiés actuellement disponibles."));
  if(result.unknown?.cost||result.unknown?.stock||result.unknown?.prerequisite||result.unknown?.insufficientStock||result.unknown?.upperBoundShortfall){
    const notes=[];
    if(result.unknown.cost)notes.push(`${fmt(result.unknown.cost)} option(s) d’amélioration écartée(s), coût incomplet ou inconnu`);
    if(result.unknown.stock)notes.push(`${fmt(result.unknown.stock)} option(s) écartée(s), stock inconnu`);
    if(result.unknown.prerequisite)notes.push(`${fmt(result.unknown.prerequisite)} prérequis non vérifiable(s)`);
    if(result.unknown.insufficientStock)notes.push(`${fmt(result.unknown.insufficientStock)} coût(s) exact(s) supérieur(s) au stock connu`);
    if(result.unknown.upperBoundShortfall)notes.push(`${fmt(result.unknown.upperBoundShortfall)} borne(s) haute(s) officielle(s) non couverte(s); faisabilité exacte non confirmée`);
    panel.append(el("p","warning",notes.join(" · ")+". Les données manquantes ne sont jamais traitées comme un stock nul."));
  }
  if(result.skipped?.overLimit)panel.append(el("p","warning",`${fmt(result.skipped.overLimit)} option(s) dépassant la limite de recherche n’ont pas été explorée(s).`));
  const labels=new Map(result.options.map(option=>[option.id,option.label||option.id]));
  for(const strategy of result.strategies){
    const card=el("article","strategy-card"),heading=el("h4","",`Stratégie ${strategy.rank}`);
    card.append(heading);
    for(const event of strategy.events){
      const reached=event.tiersReached.map(tier=>`palier ${tier.tier}`).join(", ")||"aucun nouveau palier";
      card.append(el("p","row-detail",`${event.name} : ${fmt(event.currentPoints)} → ${fmt(event.pointsAfter)} pts · ${reached}${event.targetReached?" · cible atteinte":" · cible non atteinte"}`));
      for(const tier of event.tiersReached){
        const rewards=(tier.rewards||[]).map(reward=>`${fmt(reward.quantity)} ${reward.name}`).filter(Boolean);
        if(rewards.length){const rewardDetails=el("details","strategy-event-rewards");rewardDetails.append(el("summary","",`Récompenses · palier ${tier.tier}`),el("p","row-detail",rewards.join(" · ")));card.append(rewardDetails);}
      }
    }
    const steps=el("ul","action-list strategy-actions");
    for(const choice of strategy.selected){
      const evidence=choice.kind==="upgrade"&&choice.costQuality==="verified-upper-bound"?" · coût à la borne haute officielle":"";
      steps.append(el("li","",`${fmt(choice.uses)} × ${labels.get(choice.id)||choice.id}${evidence}`));
    }
    if(steps.childElementCount)card.append(steps);
    if(strategy.costs.length){
      const costs=el("p","row-detail","Dépenses réservées une fois pour toute la stratégie : "+strategy.costs.map(item=>`${fmt(item.quantity)} ${item.name||item.resource}`).join(" · "));
      card.append(costs);
    }else card.append(el("p","ok","Aucune dépense de ressource identifiée pour cette stratégie."));
    panel.append(card);
  }
  if(result.searchMode==="bounded")panel.append(el("p","warning","Recherche bornée : ces alternatives sont les meilleures solutions retenues parmi les états explorés, pas une garantie d’optimum global."));
  else if(result.searchMode==="exhaustive"&&result.searchComplete)panel.append(el("p","row-detail","Combinaisons explorées exhaustivement parmi les actions et coûts connus du modèle."));
  if(state.strategyCriterion==="rare"&&!Object.values(strategyResourceMetadata()).some(item=>item.rarity==="rare"))
    panel.append(el("p","warning","Aucun matériau n’est marqué rare par le référentiel actuellement chargé; ce classement n’en déduit pas la rareté depuis son nom."));
  parent.append(panel);
}
function renderPlan(){
  const target=$("plan-view");target.replaceChildren();const analysis=state.analysis;
  if(!eligibilityAvailable()||(state.selectedId&&!canAnalyze(state.selectedId))){
    target.append(el("p","warning","Éligibilité personnelle indisponible ou périmée. Actualise les événements."));return;
  }
  const selected=state.selectedId&&(localizedCalendarEvent(state.selectedId,"fr")||localizedCalendarEvent(state.selectedId,"en")||activeEvents().find(item=>String(item.id)===String(state.selectedId)));
  $("plan-event-name").textContent=selected?displayName(selected):"Aucun événement sélectionné";
  $("plan-back").hidden=!selected;
  if(!selected){target.append(el("p","muted","Sélectionne un événement pour afficher ton plan."));return;}
  if(isCommandCenterWrapper(getEvent(state.selectedId,"en")||selected)){
    target.append(renderCommandCenterMissions(state.details.get(String(state.selectedId))?.fr||selected));return;
  }
  if(!analysis?.supported){target.append(el("p","warning","Les données de calcul des points nécessaires à cette planification ne sont pas disponibles pour l’événement sélectionné."));return;}
  if(analysis.plan?.status==="unavailable"){
    const message=analysis.event.progressState==="partial"?"Une partie des compteurs manque. Le score total et la faisabilité des paliers ne sont pas déterminés à partir de ce relevé.":"Le score ou les paliers n’ont pas été fournis. Aucune quantité manquante n’est remplacée par zéro.";
    target.append(el("p","warning",message));return;
  }
  const plan=analysis.plan,event=analysis.event,score=event.points,scoreKnown=Number.isFinite(score)&&["available","estimated"].includes(event.progressState);
  const rosterDependentUnknown=!Array.isArray(state.roster)&&analysis.actions.some(action=>action.status==="unknown");
  const uncertain=event.progressState==="partial"||event.progressState==="unknown"||rosterDependentUnknown||state.rosterStale||
    analysis.unparsed.length>0||analysis.actions.some(action=>action.status==="unknown");
  const scoreSource=event.progressState==="available"?"Progression personnelle du compte MSF":
    event.progressState==="estimated"?"Estimation à partir des compteurs plafonnés":"Progression indisponible";
  const nextTier=scoreKnown?analysis.tiers.filter(tier=>tier.goal>score).sort((a,b)=>a.goal-b.goal)[0]:null;
  const summary=el("section","plan-event-card");
  summary.append(el("h3","","Événement planifié"),el("p","plan-event-name",displayName(selected||getEvent(state.selectedId,"en")||{})));
  const metrics=el("div","plan-score-grid");
  const metric=(label,value)=>{const cell=el("div","plan-score");cell.append(el("span","plan-score-label",label),el("strong","",value));return cell;};
  metrics.append(metric("Score actuel",scoreKnown?`${fmt(score)} pts`:"Données indisponibles"));
  metrics.append(metric("Dernier palier terminé",event.completedTierKnown?fmt(event.currentTier):"Non confirmé"));
  metrics.append(metric("Temps de planification",`${fmt(plan.planDays)} jour${plan.planDays===1?"":"s"}`));
  const projectionLabel=plan.secure.fromEnergy>0?"Projection conditionnelle · actions + énergie":"Projection gratuite conditionnelle";
  metrics.append(metric(projectionLabel,`${fmt(plan.secure.points)} pts`));summary.append(metrics);
  summary.append(el("p","stock-note",`Points acquis : ${scoreKnown?fmt(score):"données indisponibles"} pts · ${scoreSource}. La projection ajoute ${fmt(plan.secure.fromDoable)} pts d’actions gratuites identifiées et ${fmt(plan.secure.fromEnergy)} pts d’énergie disponible; ces gains restent conditionnels aux actions réalisables avant la fin.`));
  if(nextTier){
    const missing=Math.max(0,nextTier.goal-score),progress=Math.max(0,Math.min(100,score/nextTier.goal*100));
    const progressWrap=el("div","plan-progress-wrap");progressWrap.append(el("p","",`Palier ${nextTier.tier} · ${fmt(nextTier.goal)} points`));
    const track=el("div","plan-progress-track");track.setAttribute("role","progressbar");track.setAttribute("aria-label",`Progression vers le palier ${nextTier.tier}`);track.setAttribute("aria-valuemin","0");track.setAttribute("aria-valuemax",String(nextTier.goal));track.setAttribute("aria-valuenow",String(Math.min(score,nextTier.goal)));
    const fill=el("span");fill.style.width=`${progress}%`;track.append(fill);progressWrap.append(track);
    const label=el("div","plan-progress-label");label.append(el("span","",`${fmt(score)} / ${fmt(nextTier.goal)} pts`),el("strong","",`${fmt(missing)} pts manquants`));progressWrap.append(label);
    if(scoreKnown){const projectedMissing=Math.max(0,nextTier.goal-plan.secure.points);const pace=Math.ceil(projectedMissing/Math.max(1,plan.planDays));
      progressWrap.append(el("p","row-detail",projectedMissing?`Après la projection gratuite, il resterait ${fmt(projectedMissing)} points à obtenir (environ ${fmt(pace)} par jour).`:"La projection gratuite couvre le seuil; elle reste conditionnelle à la réalisation des actions identifiées."));}
    else progressWrap.append(el("p","row-detail","Le rythme quotidien reste indisponible tant que le score actuel n’est pas confirmé."));
    if(nextTier.rewards?.length){const rewards=el("div","plan-rewards");for(const reward of nextTier.rewards){const item=el("span","plan-reward");addSafeImage(item,reward.icon,"reward-icon");item.append(el("span","",`${fmt(reward.quantity)} ${reward.name}`));rewards.append(item);}progressWrap.append(rewards);}
    summary.append(progressWrap);
  }else if(scoreKnown)summary.append(el("p","ok",event.completedTierKnown?"Le score connu dépasse les paliers fournis; le dernier palier réclamé reste celui confirmé dans le compte MSF.":"Aucun palier suivant n’est fourni dans les données reçues."));
  if(event.completedTierKnown)summary.append(el("p","stock-note",`Paliers terminés confirmés dans le compte MSF : jusqu’au palier ${fmt(event.currentTier)}.`));
  else summary.append(el("p","warning","Le nombre de paliers réclamés n’est pas fourni. Le score ne sert pas à inventer un palier terminé."));
  target.append(summary);

  const tierPanel=el("section","panel-card");tierPanel.append(el("h3","","Paliers supplémentaires envisageables"));
  if(!plan.steps.length)tierPanel.append(el("p","muted","Aucun palier supérieur n’est présent dans les données reçues."));
  for(const step of plan.steps){
    const upgradeCost=stepUpgradeCostAssessment(step,plan);
    const stepUnknown=uncertain||Number(step.uncovered||0)>0;
    const needsUnverifiedUpgrades=upgradeCost.status==="unknown";
    const missingUpgradeMaterials=upgradeCost.status==="short";
    const ready=!stepUnknown&&!needsUnverifiedUpgrades&&!missingUpgradeMaterials&&
      (step.coveredByLevers||step.verdict==="feasible");
    const potential=!ready&&!stepUnknown&&(needsUnverifiedUpgrades||missingUpgradeMaterials||step.verdict==="need"||step.verdict==="short"||step.spends?.length||step.shortfall?.length);
    const uncovered=Number(step.uncovered||0)>0;
    const stateKey=ready?"ready":uncovered?"unknown":potential?"potential":"unknown";
    const status=ready?(upgradeCost.declaredStock?"Atteignable selon le stock saisi":"Atteignable avec les données connues"):uncovered?"Points non couverts · action non identifiée":
      needsUnverifiedUpgrades?"Potentiel théorique · coût ou stock inconnu":
      missingUpgradeMaterials?"Potentiel · matériaux manquants":potential?"Potentiel · ressources à réunir":"Faisabilité inconnue";
    const box=el("article","plan-tier"),head=el("div","plan-tier-head");head.append(el("strong","",`Palier ${step.tier} · ${fmt(step.goal)} pts`),el("span","plan-tier-state plan-tier-state--"+stateKey,status));box.append(head);
    box.append(el("p","",`${fmt(step.missing)} points manquent après les actions gratuites identifiées.`));
    if(step.leverPoints)box.append(el("p","",`Potentiel théorique des améliorations listées : jusqu’à ${fmt(step.leverPoints)} pts.`));
    appendStepUpgradeCosts(box,upgradeCost);
    for(const spend of step.spends||[])box.append(el("p","row-detail",`${spend.fromStock?"Pris en compte dans le stock connu : ":"Ressource nécessaire : "}${resourcePlanLabel(spend)}`));
    for(const spend of step.shortfall||[])box.append(el("p","row-detail",`À prévoir : ${resourcePlanLabel(spend)}`));
    for(const alternative of step.alternatives||[])box.append(el("p","row-detail",`Alternative : ${resourcePlanLabel(alternative)}`));
    if(step.uncovered>0)box.append(el("p","warning",`${fmt(step.uncovered)} pts ne sont couverts par aucune action ou ressource actuellement identifiée.`));
    tierPanel.append(box);
  }
  target.append(tierPanel);

  const shared=sharedUpgradeRecommendations({
    events:activeEvents().filter(item=>!state.skipped.has(String(item.id))).map(item=>({en:getEvent(item.id,"en"),fr:getEvent(item.id,"fr")})).filter(item=>item.en),
    roster:state.roster||[],rosterKnown:Array.isArray(state.roster),characters:state.characters,now:Math.floor(Date.now()/1000),priority:state.recommendationPriority,
    costs:state.upgradeCosts,isoClassFor:activeIsoClass,
    costFor:target=>resolvedUpgradeCost(upgradeCostTarget(target)||{}),
    stockFor:(itemId,kind)=>{const stock=upgradeStockValue(itemId,kind);return stock&&{quantity:stock.quantity};}
  });
  const sharedPanel=el("section","panel-card");sharedPanel.append(el("h3","","Améliorations utiles à plusieurs événements"));
  sharedPanel.append(el("p","row-detail","Projection cumulée sur les événements actifs. Les coûts vérifiés et les stocks connus sont détaillés lorsqu’ils sont disponibles; les composants manquants restent inconnus."));
  const priorityLabel=el("label","row-detail","Classer par ");const prioritySelect=el("select","recommendation-priority");prioritySelect.setAttribute("aria-label","Priorité des recommandations partagées");
  for(const [value,label] of [["points","Plus de points cumulés"],["efficiency","Plus de points par palier"],["steps","Moins de paliers à améliorer"],["feasible","Améliorations faisables d’abord"]]){const option=el("option","",label);option.value=value;option.selected=value===state.recommendationPriority;prioritySelect.append(option);}
  priorityLabel.append(prioritySelect);sharedPanel.append(priorityLabel);
  if(!shared.length)sharedPanel.append(el("p","muted","Aucune amélioration commune à plusieurs événements actifs n’a été identifiée dans les données disponibles."));
  else{
    const list=el("ul","action-list shared-upgrade-list");
    for(const item of shared){
      const row=el("li","action-row shared-upgrade-recommendation");addSafeImage(row,item.character.portrait,"character-portrait");
      const copy=el("div","action-row__copy");
      copy.append(el("strong","",`${characterNameFr(item.character)} · ${upgradeKindLabel(item.kind,item)} ${item.from} → ${item.to}`));
      copy.append(el("span","row-detail",`+${fmt(item.points)} pts potentiels dans ${fmt(item.eventCount)} événements`));
      copy.append(el("span","row-detail",item.eventGains.map(event=>`${event.name} : +${fmt(event.points)} pts`).join(" · ")));
      const feasibilityLabels={available:"Coût vérifié couvert · prérequis satisfaits",
        covered:"Composants vérifiés couverts · coût complet ou prérequis à confirmer",
        short:"Stock insuffisant pour le coût exact · ressources à réunir",
        blocked:"Prérequis de niveau non satisfait",unknown:"Coût ou stock partiellement inconnu"};
      const feasibilityClass=item.feasibility==="available"?"status status--done":
        item.feasibility==="short"||item.feasibility==="blocked"?"status status--blocked":"status status--unknown";
      copy.append(el("span",feasibilityClass,feasibilityLabels[item.feasibility]||feasibilityLabels.unknown));
      appendUpgradeCost(copy,item);
      row.append(copy);list.append(row);
    }
    sharedPanel.append(list);
  }
  target.append(sharedPanel);
  renderStrategicOptimizer(target);
  const requestedCostLevers=[...shared,...(plan.levers||[])];
  const neededCosts=upgradeCostTargets(requestedCostLevers);
  const selectedAtRequest=state.selectedId;
  if(neededCosts.some(item=>!state.upgradeCosts.has(upgradeCostKey(item))))ensureUpgradeCosts(requestedCostLevers).then(changed=>{
    if(changed&&state.tab==="plan"&&state.selectedId===selectedAtRequest)renderPlan();
  });

  const actions=el("section","panel-card");actions.append(el("h3","","Actions possibles pour gagner des points"));
  if(analysis.loginResetTimeZone)actions.append(el("p","row-detail",`Estimation : ${analysis.loginResetTimeZone}, à minuit dans le fuseau du navigateur; l’heure réelle de réinitialisation MSF n’est pas confirmée par la source. La connexion d’aujourd’hui n’est pas fournie. Le nombre de réinitialisations peut différer du nombre de jours calendaires affiché.`));
  const actionable=analysis.actions.filter(action=>action.status!=="done");
  if(!actionable.length)actions.append(el("p","muted",analysis.unparsed.length
    ?"Aucune action exploitable n’est confirmée; certains objectifs restent à analyser."
    :"Aucune action restante n’est reconnue dans les données de calcul des points."));
  else{const list=el("ul","action-list");for(const group of analysis.groups){const representative=analysis.actions.find(action=>group.actions.includes(action.index));if(representative)addActionRow(list,{...representative,status:group.status,fightsLeft:group.fightsLeft});}actions.append(list);}
  if(plan.levers?.length){const list=el("ul","action-list");for(const lever of plan.levers){const row=el("li","action-row");addSafeImage(row,lever.character?.portrait,"character-portrait");const copy=el("div","action-row__copy");copy.append(el("strong","",`${characterNameFr(lever.character)} · ${upgradeKindLabel(lever.kind,lever)} ${lever.from} → ${lever.to} · +${fmt(lever.points)} pts potentiels`));appendUpgradeCost(copy,lever);row.append(copy);list.append(row);}actions.append(el("h4","","Améliorations à examiner"),el("p","row-detail","Les gains restent théoriques. Les coûts d’équipement et ISO-8 sont calculés uniquement lorsque les données officielles archivées sont complètes; les autres coûts restent inconnus."),list);}
  target.append(actions);
  if(uncertain){const notes=[];if(event.progressState!=="available")notes.push("le score n’est pas un total confirmé");if(rosterDependentUnknown)notes.push("le roster manque pour vérifier certaines actions futures");if(state.rosterStale)notes.push("le roster provisoire peut avoir changé depuis sa dernière lecture");if(analysis.unparsed.length)notes.push(`${analysis.unparsed.length} objectif(s) dont les points restent à vérifier`);if(analysis.actions.some(action=>action.status==="unknown"))notes.push("certaines conditions restent inconnues");
    const warning=el("section","plan-warning-group");warning.append(el("strong","","À vérifier avant de viser un palier"));const list=el("ul");for(const note of notes)list.append(el("li","",note));warning.append(list);target.append(warning);}
  if(analysis.offRoster.length){const outside=el("section","panel-card");outside.append(el("h3","","Objectifs hors équipe connue"));for(const item of analysis.offRoster)outside.append(el("p","row-detail",`${item.label&&item.label!==item.labelEn?item.label:"Action supplémentaire · détail français indisponible"} · ${fmt(item.points)} pts`));target.append(outside);}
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
  const groups={gold:"Or",cores:"Noyaux d’énergie",training:"Modules d’entraînement",iso8Ions:"Ions ISO-8"};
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
    const details=el("details","inventory-extra-details inventory-shard-details"),summary=el("summary","",`Fragments de personnages · ${fmt(shards.length)} · mémoire de session`),list=el("div","inventory-extra-list");
    details.append(summary);let rendered=false;
    details.addEventListener("toggle",()=>{if(!details.open||rendered)return;rendered=true;
      for(const row of shards){const character=state.characters.find(item=>item.yellowStarShardItemId===row.id),line=el("div","inventory-row inventory-row--priority");
        if(character?.portrait)addSafeImage(line,character.portrait,"inventory-icon");else line.append(el("span","inventory-icon inventory-icon--empty","◈"));
        line.append(el("strong","inventory-name",character?"Fragments · "+characterNameFr(character):"Fragment de personnage à identifier"),el("strong","inventory-quantity",inventoryQuantityText(row.item)));list.append(line);}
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
function renderStock(){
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
    const [consumables,isoitems,shards]=await Promise.all([safe("CONSUMABLE"),safe("ISOITEM"),safe("SHARD")]);
    installInventoryResult("CONSUMABLE",consumables);installInventoryResult("ISOITEM",isoitems);installInventoryResult("SHARD",shards);
    const hasKnown=Object.values(state.inventoryTypes).some(item=>Array.isArray(item.rows)&&!item.error);
    state.inventory=hasKnown?{}:null;state.inventoryReason=consumables.error||isoitems.error||shards.error||null;
    if(state.inventory)for(const snapshot of Object.values(state.inventoryTypes))for(const item of snapshot.rows||[]){
      const id=inventoryItemId(item),quantity=normalizeInventoryQuantity(item?.quantity);
      if(id&&quantity!==null)state.inventory[id]=quantity;
    }
    renderStock();if(state.selectedId){state.analysis=currentAnalysis();renderSelected(getEvent(state.selectedId,"en"),getEvent(state.selectedId,"fr"),state.analysis);if(state.tab==="plan")renderPlan();}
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
function renderConnection(status){
  const box=$("connection");box.replaceChildren();
  if(status.status!=="connected"){
    box.append(el("strong","","Connexion requise"),el("p","row-detail",errorText({body:{reason:status.reason}})));
    const link=el("a","button","Connecter mon compte MSF");link.href="/admin/login/planner?returnTo=events-planner";box.append(link);return;
  }
  const required=["m3p.f.pr.act","m3p.f.pr.ros"],missing=required.filter(scope=>!status.scopes.includes(scope));
  const line=el("p","",missing.length?"Ton compte MSF ne donne pas accès aux données personnelles nécessaires.":"Compte MSF connecté.");
  box.append(line);
  if(missing.length){const link=el("a","button","Autoriser l’accès personnel requis");link.href="/admin/login/planner?returnTo=events-planner";box.append(link);}
  if(state.rosterResolved){
    if(Array.isArray(state.roster))box.append(el("p",state.rosterStale?"warning":"row-detail",`Roster personnel ${state.rosterStale?"conservé temporairement après une erreur de lecture":"récupéré"} ${state.rosterRetrievedAt?`le ${syncDate.format(new Date(state.rosterRetrievedAt))}`:""} · ${state.roster.length} personnages${state.rosterStale&&state.rosterAgeMs!==null?` · ancienneté ${Math.max(1,Math.floor(state.rosterAgeMs/60000))} min`:""}.`));
    else box.append(el("p","row-detail","Le roster personnel n’est pas disponible pour cette session. Vérifie l’autorisation roster personnelle ou réessaie plus tard."));
  }
  if(!status.scopes.includes("m3p.f.pr.inv"))box.append(el("p","row-detail","Ton compte MSF n’autorise pas l’inventaire; seules les quantités ajoutées sont disponibles."));
  if(state.characters.length===0)box.append(el("p","row-detail","Le catalogue de personnages est indisponible; certains objectifs ne peuvent pas encore être évalués."));
}
async function loadOverview({refreshRoster=false}={}){
  const requestId=++state.overviewRequestId;
  state.refreshing=true;
  if(!Array.isArray(state.roster))state.rosterResolved=false;
  // The explicit page refresh can refresh the in-memory roster cache. Tab
  // changes and event analysis reuse the current in-memory response.
  const rosterKey=new URLSearchParams({resource:"roster",lang:"fr"}).toString();
  const refreshKey=new URLSearchParams({resource:"roster",lang:"fr",refresh:"1"}).toString();
  if(refreshRoster){
    state.personalRequests.delete(rosterKey);state.personalRequests.delete(refreshKey);
    for(const itemType of ["CONSUMABLE","ISOITEM","SHARD"])
      state.personalRequests.delete(new URLSearchParams({resource:"inventory",itemType,lang:"fr"}).toString());
  }
  $("refresh").disabled=true;$("event-count").textContent="Chargement des événements personnels…";
  const session=await api({resource:"status"}).catch(error=>({status:"disconnected",reason:error?.body?.reason||error?.body?.error||"session-unavailable"}));
  if(requestId!==state.overviewRequestId)return;
  const namespace=typeof session.storageNamespace==="string"&&SESSION_NAMESPACE_RX.test(session.storageNamespace)?session.storageNamespace:null;
  if(session.status!=="connected"||!namespace||!Array.isArray(session.scopes)||!session.scopes.includes("m3p.f.pr.ros")){
    clearPersonalState();renderConnection(session);renderEvents();
    if(state.tab==="objectives")renderObjectives();if(state.tab==="plan")renderPlan();if(state.tab==="stock")renderStock();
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
  const [french,english,roster,consumables,isoitems,shards]=await Promise.all([
    personalApi({resource:"events",lang:"fr"}),personalApi({resource:"events",lang:"en"}),
    personalApi({resource:"roster",lang:"fr",...(refreshRoster?{refresh:"1"}:{})}),
    personalApi({resource:"inventory",itemType:"CONSUMABLE",lang:"fr"}),
    personalApi({resource:"inventory",itemType:"ISOITEM",lang:"fr"}),
    personalApi({resource:"inventory",itemType:"SHARD",lang:"fr"}),
    Promise.all([loadCatalog(),loadCalendar()])
  ]);
  if(requestId!==state.overviewRequestId||state.storageNamespace!==namespace)return;
  const hasRosterScope=session.scopes.includes("m3p.f.pr.ros");
  if(roster&&!roster.error&&Array.isArray(roster.data)){
    const normalized=normalizedSessionRoster(roster.data);
    const retrievedAt=Date.parse(roster.retrievedAt||"");
    if(normalized&&Number.isFinite(retrievedAt)&&retrievedAt<=Date.now()+60000){
      state.roster=roster.data;state.rosterRetrievedAt=new Date(retrievedAt).toISOString();state.rosterStale=false;state.rosterAgeMs=Math.max(0,Date.now()-retrievedAt);state.rosterResolved=true;
      saveSessionRosterSnapshot(namespace,normalized,state.rosterRetrievedAt);
    }else if(!Array.isArray(state.roster)){
      state.roster=null;state.rosterRetrievedAt=null;state.rosterStale=false;state.rosterAgeMs=null;state.rosterResolved=true;clearSessionRosterSnapshot();
    }else{
      const age=rosterAge();
      if(hasRosterScope&&age!==null&&age<=ROSTER_FALLBACK_MAX_AGE_MS){state.rosterStale=true;state.rosterAgeMs=age;state.rosterResolved=true;}
      else{state.roster=null;state.rosterRetrievedAt=null;state.rosterStale=false;state.rosterAgeMs=null;state.rosterResolved=true;clearSessionRosterSnapshot();}
    }
  }else{
    const rosterError=roster?.error||new Error("invalid-roster-response"),age=rosterAge();
    const mayKeep=hasRosterScope&&transientRosterFailure(rosterError)&&Array.isArray(state.roster)&&age!==null&&age<=ROSTER_FALLBACK_MAX_AGE_MS;
    if(mayKeep){state.rosterStale=true;state.rosterAgeMs=age;state.rosterResolved=true;}
    else{state.roster=null;state.rosterRetrievedAt=null;state.rosterStale=false;state.rosterAgeMs=null;state.rosterResolved=true;clearSessionRosterSnapshot();}
  }
  renderConnection(session);
  state.eligibility=personalEventEligibility(french);
  if(french.error){state.eventsFr=[];state.eventsEn=[];state.selectedId=null;state.analysis=null;state.observations=[];banner("Les événements ne sont pas disponibles pour le moment.","error");$("event-count").textContent="Événements indisponibles";$("events-list").replaceChildren(el("p","warning","Le compte est connecté, mais la liste des événements n’est pas disponible."));
    if(state.selectedId){state.analysis=currentAnalysis();if(state.tab==="objectives")renderObjectives();if(state.tab==="plan")renderPlan();if(state.tab==="stock")renderStock();}
    state.refreshing=false;$("refresh").disabled=false;return;}
  state.eventsFr=Array.isArray(french.data)?french.data:[];
  // The action classifier consumes the English API copy; French stays the source
  // for labels and event presentation.
  state.eventsEn=Array.isArray(english.data)?english.data:state.eventsFr;
  const invOk=[consumables,isoitems,shards].some(result=>!result.error);
  state.inventory=invOk?{}:null;state.inventoryReason=consumables.error||isoitems.error||shards.error||null;
  state.inventoryTypes={};
  if(state.inventory){installInventoryResult("CONSUMABLE",consumables);installInventoryResult("ISOITEM",isoitems);installInventoryResult("SHARD",shards);}
  buildObservations();renderEvents();
  if(state.initialEventId){
    const requestedId=state.initialEventId;state.initialEventId=null;
    const requested=activeEvents().find(event=>String(event.id)===requestedId&&!state.skipped.has(requestedId));
    if(requested)showSelected(requested.id);
    else{const notice=el("p","warning","Cet événement ne figure pas dans le calendrier LoSP actif ou est ignoré. Aucune fiche personnelle supplémentaire n’a été demandée.");notice.setAttribute("role","status");$("events-list").prepend(notice);}
  }else if(state.selectedId){
    state.analysis=currentAnalysis();
    if(state.tab==="events")showSelected(state.selectedId);
    else if(state.tab==="objectives")renderObjectives();
    else if(state.tab==="plan")renderPlan();
    else if(state.tab==="stock")renderStock();
  }
  if(state.eligibility?.status!=="complete")banner("Éligibilité personnelle indisponible. Les recommandations sont suspendues.","warning");
  if(state.calendarError)banner("Le catalogue de présentation LoSP est indisponible : les événements personnels non filtrés sont masqués.","warning");
  state.refreshing=false;$("refresh").disabled=false;
}

$("refresh").addEventListener("click",()=>loadOverview({refreshRoster:true}));
document.querySelectorAll(".planner-tabs [role=tab]").forEach(button=>button.addEventListener("click",()=>setTab(button.dataset.tab)));
document.querySelectorAll("[data-event-filter]").forEach(button=>button.addEventListener("click",()=>{state.eventFilter=button.dataset.eventFilter;renderEvents();}));
$("events-list").addEventListener("click",event=>{
  const button=event.target.closest("[data-action]");if(!button)return;
  const id=button.dataset.eventId;
  if(button.dataset.action==="select")showSelected(id);
  if(button.dataset.action==="skip"){state.skipped.add(id);saveLocal();if(state.selectedId===id){state.selectedId=null;returnToList();}renderEvents();}
});
$("skipped-list").addEventListener("click",event=>{const button=event.target.closest('[data-action="restore"]');if(button){state.skipped.delete(button.dataset.eventId);saveLocal();renderEvents();}});
$("selected-event").addEventListener("click",event=>{
  const button=event.target.closest("[data-action]");if(!button)return;const id=button.dataset.eventId;
  if(button.dataset.action==="back-list"){returnToList();return;}
  if(button.dataset.action==="open-plan"){setTab("plan");return;}
  if(button.dataset.action==="select-feeder"){showSelected(id);return;}
  if(button.dataset.action==="skip"){state.skipped.add(id);state.selectedId=null;saveLocal();returnToList();renderEvents();return;}
  if(button.dataset.action==="restore"){state.skipped.delete(id);saveLocal();renderEvents();}
});
$("refresh-ledger").addEventListener("click",refreshLedger);
$("refresh-inventory").addEventListener("click",refreshInventory);
$("plan-back").addEventListener("click",()=>setTab("events"));
$("plan-view").addEventListener("change",event=>{
  const select=event.target.closest(".recommendation-priority");if(!select)return;
  if(!["points","steps","efficiency","feasible"].includes(select.value))return;
  state.recommendationPriority=select.value;saveLocal();renderPlan();
});
$("stock-view").addEventListener("input",event=>{const input=event.target.closest("[data-stock-key]");if(input)state.drafts[input.dataset.stockKey]=input.value;});
document.addEventListener("change",event=>{
  const input=event.target.closest("[data-stock-item-id]");if(!input)return;
  const id=input.dataset.stockItemId,value=input.value.trim();
  if(!/^(?:0|[1-9]\d*)$/.test(value)||!Number.isSafeInteger(Number(value)))state.manualStock.delete(id);
  else state.manualStock.set(id,Number(value));
  manualInventoryRevision++;
  if(state.tab==="plan")renderPlan();
  else if(state.tab==="stock")renderStock();
  else if(state.selectedId)renderSelected(getEvent(state.selectedId,"en"),getEvent(state.selectedId,"fr"),currentAnalysis());
});
$("stock-view").addEventListener("click",event=>{
  const button=event.target.closest("[data-action]");if(!button)return;
  const key=button.dataset.resource;
  if(button.dataset.action==="save-stock")declareStock(key,state.drafts[key]||"");
  if(button.dataset.action==="confirm-stock")declareStock(key,String(estimateResource(state.stock[key].ledger).value),true);
});
loadLocal();loadOverview();
