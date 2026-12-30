import { analyzeMilestoneEvent } from "./event-analysis.js";
import { buildCommandPlanningAnalysis } from "./command-center.js";
import { buildStrategicOptimization } from "./strategy-model.js";
import { strategicRelevance } from "./strategic-relevance.js";

const dynamicAnalysisCaches=new WeakMap();
const DEFAULT_DYNAMIC_RECEIPT_SIGNATURES=4;
function dynamicReceiptSignature(receipts){
  return JSON.stringify(Object.entries(receipts&&typeof receipts==="object"?receipts:{})
    .filter(([id,value])=>typeof id==="string"&&Number.isSafeInteger(value)&&value!==0)
    .sort(([a],[b])=>a.localeCompare(b)));
}
function dynamicAnalysisCacheFor(snapshot,roster,receipts,maxReceiptSignatures=DEFAULT_DYNAMIC_RECEIPT_SIGNATURES,profile=null){
  let byRoster=dynamicAnalysisCaches.get(snapshot);
  if(!byRoster){byRoster=new WeakMap();dynamicAnalysisCaches.set(snapshot,byRoster);}
  let byReceipt=byRoster.get(roster);
  if(!byReceipt){byReceipt=new Map();byRoster.set(roster,byReceipt);}
  const signature=dynamicReceiptSignature(receipts);
  let entries=byReceipt.get(signature);
  if(entries)byReceipt.delete(signature);
  else entries=new WeakMap();
  byReceipt.set(signature,entries);
  const limit=Number.isSafeInteger(maxReceiptSignatures)
    ?Math.max(1,Math.min(16,maxReceiptSignatures)):DEFAULT_DYNAMIC_RECEIPT_SIGNATURES;
  while(byReceipt.size>limit){
    byReceipt.delete(byReceipt.keys().next().value);
    if(profile)profile.analysisCacheEvictions=(profile.analysisCacheEvictions||0)+1;
  }
  return entries;
}
function cachedDynamicAnalysis(cache,key,profile,compute){
  if(cache?.has(key)){
    if(profile)profile.analysisCacheHits=(profile.analysisCacheHits||0)+1;
    return cache.get(key);
  }
  const analysis=compute();
  cache?.set(key,analysis);
  if(profile){
    profile.analysisCacheMisses=(profile.analysisCacheMisses||0)+1;
    profile.eventsReanalyzed=(profile.eventsReanalyzed||0)+1;
  }
  return analysis;
}
function activeIsoClass(id,roster){
  const entry=(Array.isArray(roster)?roster:[]).find(row=>String(row?.id)===String(id));
  const value=entry?.iso8?.active;
  return ["striker","fortifier","healer","skirmisher","raider"].includes(value)?value:null;
}
function targetForLever(lever,roster){
  const id=lever?.character?.id,from=lever?.from,to=lever?.to;
  if(typeof id!=="string"||!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<0||to<=from)return null;
  if(lever.kind==="gearTier"){
    const entry=(Array.isArray(roster)?roster:[]).find(row=>String(row?.id)===String(id));
    const gearSlots=Array.isArray(entry?.gearSlots)&&entry.gearSlots.length===6&&
      entry.gearSlots.every(value=>typeof value==="boolean")?entry.gearSlots:undefined;
    return {kind:"gearTier",id,from,to,...(gearSlots?{gearSlots}:{})};
  }
  if(lever.kind==="level"&&from>=1)return {kind:"level",id,from,to};
  if(lever.kind==="yellowStars"&&from>=1)return {kind:"yellowStars",id,from,to};
  if(lever.kind==="ability"&&["basic","special","ultimate","passive"].includes(lever.ability)&&from>=1)
    return {kind:"ability",id,ability:lever.ability,from,to};
  if(lever.kind==="iso"){
    const classId=activeIsoClass(id,roster);
    return classId?{kind:"iso",id,classId,from,to}:null;
  }
  return null;
}
function costKey(target){
  return [target?.id,target?.kind||"gearTier",target?.classId||"",target?.ability||"",
    target?.from,target?.to,Array.isArray(target?.gearSlots)?target.gearSlots.map(value=>value?"1":"0").join(""):""].join("|");
}
function profileMap(rows){
  const map=new Map();
  for(const row of Array.isArray(rows)?rows:[]){
    if(Array.isArray(row)&&typeof row[0]==="string"&&row[0])map.set(row[0],row[1]);
  }
  return map;
}
function strategicLookup(profiles,character){
  const key=typeof character==="string"?character:typeof character?.id==="string"?character.id:"";
  return profiles.get(key);
}
function baseStock(snapshot,resource){
  return snapshot?.stock&&Object.hasOwn(snapshot.stock,resource)?snapshot.stock[resource]:null;
}
function dynamicStock(snapshot,simulated,resource){
  const base=baseStock(snapshot,resource);
  const rewarded=Number.isSafeInteger(simulated?.receipts?.[resource])?simulated.receipts[resource]:0;
  if(base&&Number.isSafeInteger(base.quantity))return {...base,quantity:base.quantity+rewarded};
  return rewarded>0?{quantity:rewarded,source:"récompense simulée"}:base;
}
function prepareServices(snapshot,roster,simulated=null){
  const profiles=profileMap(snapshot.strategicProfiles);
  return {
    getCost:lever=>{
      const target=targetForLever(lever,roster);
      return target&&snapshot.costs?.[costKey(target)]||null;
    },
    stockFor:resource=>simulated?dynamicStock(snapshot,simulated,resource):baseStock(snapshot,resource),
    resourceFor:key=>snapshot.resourceByKey&&Object.hasOwn(snapshot.resourceByKey,key)?snapshot.resourceByKey[key]:null,
    strategicFor:character=>strategicRelevance(strategicLookup(profiles,character),snapshot.strategicPolicy,
      new Date(snapshot.now*1000))
  };
}
export function buildDynamicSearchModel(snapshot,profile=null){
  const started=performance.now();
  const services=prepareServices(snapshot,snapshot.roster);
  const model=buildStrategicOptimization({
    analyses:snapshot.analyses,targets:snapshot.targets,now:snapshot.now,
    getCost:services.getCost,stockFor:services.stockFor,resourceFor:services.resourceFor,
    resourceMeta:snapshot.resourceMeta||{},criterion:"priority",priorityEventId:snapshot.priorityEventId,
    budgets:snapshot.budgets||{},strategicFor:services.strategicFor,
    strategicPolicy:snapshot.strategicPolicy,discoverOnly:true
  });
  if(profile){
    const elapsed=performance.now()-started;
    profile.modelBuildMs=(profile.modelBuildMs||0)+elapsed;
    profile.maxModelBuildMs=Math.max(profile.maxModelBuildMs||0,elapsed);
  }
  return model;
}
export async function discoverDynamicStrategyOptions(simulated,snapshot,profile=null,shouldContinue=()=>true,useAnalysisCache=true,
  maxReceiptSignatures=DEFAULT_DYNAMIC_RECEIPT_SIGNATURES){
  const started=performance.now();
  const simulatedAnalyses=[];
  const services=prepareServices(snapshot,simulated.roster,simulated);
  const analysisCache=useAnalysisCache
    ?dynamicAnalysisCacheFor(snapshot,simulated.roster,simulated.receipts,maxReceiptSignatures,profile):null;
  for(const source of snapshot.sources||[]){
    await new Promise(resolve=>setTimeout(resolve,0));
    if(!shouldContinue())return [];
    const eventId=String(source.id);
    if(source.kind==="command"){
      const series=[];
      for(const row of source.feeders||[]){
        await new Promise(resolve=>setTimeout(resolve,0));
        if(!shouldContinue())return [];
        const feederAnalysis=cachedDynamicAnalysis(analysisCache,row,profile,()=>{
          const feederStarted=performance.now();
          const analysis=analyzeMilestoneEvent({eventEn:row.feeder,eventFr:row.eventFr,roster:simulated.roster,
            rosterKnown:Array.isArray(simulated.roster),characters:snapshot.characters,traitCatalog:snapshot.traitCatalog,
            teamAliases:snapshot.teamAliases,resourceCatalog:snapshot.resourceCatalog,stock:services.stockFor});
          if(profile){
            const elapsed=performance.now()-feederStarted;
            profile.dynamicEventAnalysisMs=(profile.dynamicEventAnalysisMs||0)+elapsed;
            profile.maxDynamicEventAnalysisMs=Math.max(profile.maxDynamicEventAnalysisMs||0,elapsed);
          }
          return analysis;
        });
        if(feederAnalysis?.supported)series.push({feeder:row.feeder,analysis:feederAnalysis});
      }
      const planned=buildCommandPlanningAnalysis({wrapper:source.wrapper,series,tiersById:source.tiersById||{},
        occurrences:snapshot.occurrences||[],now:snapshot.now});
      if(planned.analysis?.supported)simulatedAnalyses.push({...planned.analysis,event:{...planned.analysis.event,
        points:planned.analysis.event.points+(simulated.points?.[eventId]||0),name:source.name}});
    }else{
      const eventEn=source.eventEn,eventFr=source.eventFr;
      if(eventEn?.milestone){
        const next=cachedDynamicAnalysis(analysisCache,source,profile,()=>{
          const eventStarted=performance.now();
          const analysis=analyzeMilestoneEvent({eventEn,eventFr,roster:simulated.roster,
            rosterKnown:Array.isArray(simulated.roster),characters:snapshot.characters,traitCatalog:snapshot.traitCatalog,
            teamAliases:snapshot.teamAliases,now:snapshot.now,stock:services.stockFor});
          if(profile){
            const elapsed=performance.now()-eventStarted;
            profile.dynamicEventAnalysisMs=(profile.dynamicEventAnalysisMs||0)+elapsed;
            profile.maxDynamicEventAnalysisMs=Math.max(profile.maxDynamicEventAnalysisMs||0,elapsed);
          }
          return analysis;
        });
        if(next?.supported)simulatedAnalyses.push({...next,event:{...next.event,
          points:next.event.points+(simulated.points?.[eventId]||0),name:source.name}});
      }
    }
  }
  if(!shouldContinue())return [];
  const modelStarted=performance.now();
  const model=buildStrategicOptimization({
    analyses:simulatedAnalyses,targets:snapshot.targets,now:snapshot.now,
    getCost:services.getCost,stockFor:services.stockFor,resourceFor:services.resourceFor,
    resourceMeta:snapshot.resourceMeta||{},criterion:"priority",priorityEventId:snapshot.priorityEventId,
    budgets:snapshot.budgets||{},strategicFor:services.strategicFor,
    strategicPolicy:snapshot.strategicPolicy,discoverOnly:true
  });
  const elapsedModel=performance.now()-modelStarted;
  if(profile){
    profile.modelBuildMs=(profile.modelBuildMs||0)+elapsedModel;
    profile.maxModelBuildMs=Math.max(profile.maxModelBuildMs||0,elapsedModel);
    const elapsed=performance.now()-started;
    profile.dynamicDiscoverMs=(profile.dynamicDiscoverMs||0)+elapsed;
    profile.maxDynamicDiscoverMs=Math.max(profile.maxDynamicDiscoverMs||0,elapsed);
    profile.dynamicDiscoverCalls=(profile.dynamicDiscoverCalls||0)+1;
    profile.optionsReturned=(profile.optionsReturned||0)+(model.options||[]).length;
  }
  return (model.options||[]).map(option=>{
    if(option.kind==="action"&&Array.isArray(option.presentation?.sourceKeys)&&option.presentation.sourceKeys.length)
      return {...option,transitionKey:"action:"+option.presentation.sourceKeys.join("&")};
    return option;
  });
}
