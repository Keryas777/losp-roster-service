import {readFile} from "node:fs/promises";
import {performance} from "node:perf_hooks";
import {optimizeDynamicStrategicPlanAsync} from "../../public/event-planner/lib/strategy-optimizer.js";
import {discoverDynamicStrategyOptions} from "../../public/event-planner/lib/strategy-search-runtime.js";
import {createEnginePreviewScenario} from "./strategy-lab.js";

function virtualMap(resolve){
  return new Proxy(Object.create(null),{
    get(_target,key){return typeof key==="string"?resolve(key):undefined;},
    getOwnPropertyDescriptor(_target,key){
      return typeof key==="string"?{configurable:true,enumerable:true,value:resolve(key)}:undefined;
    }
  });
}
function runtimeSnapshotFor(scenario){
  const costs=virtualMap(key=>{
    const parts=String(key).split("|"),from=Number(parts[4]),to=Number(parts[5]);
    const kind=parts[1]||"upgrade";
    return {status:"known",costQuality:"exact",costs:[{itemId:"SYNTH-"+kind.toUpperCase()+"-"+String(to),
      quantity:Math.max(1,Math.ceil((to-from)/5))}],prerequisite:{status:"met"}};
  });
  return {
    sources:scenario.selectedRows.map(source=>({id:source.id,name:source.name,kind:"milestone",eventEn:source.eventEn,eventFr:source.eventFr})),
    targets:scenario.targets,now:scenario.now,priorityEventId:scenario.priorityEventId,
    roster:scenario.roster,characters:scenario.characters,traitCatalog:[],teamAliases:[],
    resourceCatalog:[],occurrences:[],stock:virtualMap(()=>({quantity:1_000_000,source:"synthetic"})),
    resourceByKey:virtualMap(key=>({itemId:"SYNTH-RESOURCE-"+String(key),label:String(key)})),
    resourceMeta:scenario.initialModel.resourceMeta||{},costs,strategicProfiles:[],strategicPolicy:null,
    budgets:{}
  };
}

const fixture=JSON.parse(await readFile(new URL("../../tests/event-planner/fixtures/objectives.json",import.meta.url),"utf8"));
const eventCount=Number(process.env.MADDOXX_DISCOVERY_EVENTS||4);
const rosterRows=Number(process.env.MADDOXX_DISCOVERY_ROSTER||24);
const budgets=(process.env.MADDOXX_DISCOVERY_BUDGETS||"1200,5000").split(",").map(Number).filter(Number.isSafeInteger);
const maxStateCaps=(process.env.MADDOXX_DISCOVERY_MAX_STATES||"24").split(",")
  .map(Number).filter(value=>Number.isSafeInteger(value)&&value>0);
const maxDepthCaps=(process.env.MADDOXX_DISCOVERY_DEPTHS||"32,48").split(",")
  .map(Number).filter(value=>Number.isSafeInteger(value)&&value>0);
const cacheSignatureCaps=[...new Set((process.env.MADDOXX_DISCOVERY_CACHE_SIGNATURES||"1,2,4").split(",")
  .map(Number).filter(value=>Number.isSafeInteger(value)&&value>0&&value<=16))];
const repeats=Math.max(1,Math.min(3,Number(process.env.MADDOXX_DISCOVERY_REPEATS)||1));
const scenario=createEnginePreviewScenario({objectives:fixture.objectives,eventCount,rosterCount:rosterRows,maxEventCount:8,maxRosterCount:72});
const searchEvents=scenario.selectedRows.map(source=>({
  ...source.analysis.event,currentPoints:source.analysis.event.points,tiers:source.analysis.tiers,freePoints:0
}));
const targets=Object.fromEntries(searchEvents.map(event=>[event.id,event.tiers.at(-1)?.tier??0]));
if(searchEvents.length!==scenario.count||searchEvents.some(event=>!Number.isSafeInteger(event.currentPoints)||!Array.isArray(event.tiers)))
  throw new Error("synthetic event analyses did not produce optimizer-compatible events");
const median=values=>{const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.floor(sorted.length/2)]||0;};
const round=value=>Number.isFinite(value)?Math.round(value*1000)/1000:null;
const results=[];
const baselineSignatures=new Map();
for(const maxStates of maxStateCaps){
 for(const maxDepth of maxDepthCaps){
  for(const cacheSignatureCap of [0,...cacheSignatureCaps]){
  const cacheAnalysis=cacheSignatureCap>0;
  for(const budget of budgets){
  const samples=[];
  let expectedStrategies=null;
  for(let repetition=0;repetition<repeats;repetition++){
    global.gc?.();
    const profile={dynamicDiscoverCalls:0,dynamicEventAnalysisMs:0,maxDynamicEventAnalysisMs:0,
      modelBuildMs:0,maxModelBuildMs:0,dynamicDiscoverMs:0,maxDynamicDiscoverMs:0,
      eventsReanalyzed:0,optionsReturned:0,analysisCacheHits:0,analysisCacheMisses:0,analysisCacheEvictions:0};
    const started=performance.now();
    const runtimeSnapshot=runtimeSnapshotFor(scenario);
    const result=await optimizeDynamicStrategicPlanAsync({
      events:searchEvents,targets,
      stock:scenario.initialModel.stock,resourceMeta:scenario.initialModel.resourceMeta,
      initialState:{roster:scenario.roster},now:scenario.now,priorityEventId:scenario.priorityEventId,
      maxStates,maxNodes:budget,maxDepth,maxAlternatives:5,criterion:"priority",
      discoverOptions:state=>discoverDynamicStrategyOptions(state,runtimeSnapshot,profile,()=>true,cacheAnalysis,cacheSignatureCap||4)
    });
    const elapsed=performance.now()-started;
    const strategies=(result.strategies||[]).map(row=>JSON.stringify({
      steps:row.steps,events:row.events,costs:row.costs,selected:row.selected
    }));
    const signature=JSON.stringify(strategies);
    const exactKey=maxStates+":"+maxDepth+":"+budget+":"+repetition;
    if(expectedStrategies===null)expectedStrategies=signature;
    else if(signature!==expectedStrategies)throw new Error("non-deterministic strategy output across matched repeats");
    if(cacheAnalysis){
      if(baselineSignatures.get(exactKey)!==signature)throw new Error("analysis cache changed exact strategy output");
    }else baselineSignatures.set(exactKey,signature);
    global.gc?.();
    const memory=process.memoryUsage();
    samples.push({
      elapsedMs:elapsed,nodes:result.nodes||0,statesExplored:result.statesExplored||0,
      bestDepth:Math.max(0,...(result.strategies||[]).map(row=>row.steps?.length||0)),
      bestTiersReached:result.strategies?.[0]?.tiersReached||0,
      bestTargetsReached:result.strategies?.[0]?.targetsReached||0,
      strategyCount:result.strategies?.length||0,truncated:result.truncated===true,
      searchComplete:result.searchComplete===true,
      dynamicDiscoverCalls:profile.dynamicDiscoverCalls,eventsReanalyzed:profile.eventsReanalyzed,
      optionsReturned:profile.optionsReturned,dynamicEventAnalysisMs:profile.dynamicEventAnalysisMs,
      maxDynamicEventAnalysisMs:profile.maxDynamicEventAnalysisMs,modelBuildMs:profile.modelBuildMs,
      maxModelBuildMs:profile.maxModelBuildMs,dynamicDiscoverMs:profile.dynamicDiscoverMs,
      maxDynamicDiscoverMs:profile.maxDynamicDiscoverMs,
      analysisCacheHits:profile.analysisCacheHits,analysisCacheMisses:profile.analysisCacheMisses,
      analysisCacheEvictions:profile.analysisCacheEvictions,
      heapUsedAfterGc:memory.heapUsed,arrayBuffersAfterGc:memory.arrayBuffers,rssAfterGc:memory.rss
    });
  }
  results.push({
    cacheAnalysis:cacheAnalysis?"on":"off",cacheSignatureCap:cacheAnalysis?cacheSignatureCap:0,maxStates,maxDepth,budget,repeats,
    medianElapsedMs:round(median(samples.map(row=>row.elapsedMs))),
    medianNodes:median(samples.map(row=>row.nodes)),medianStatesExplored:median(samples.map(row=>row.statesExplored)),
    medianBestDepth:median(samples.map(row=>row.bestDepth)),medianBestTiersReached:median(samples.map(row=>row.bestTiersReached)),
    medianBestTargetsReached:median(samples.map(row=>row.bestTargetsReached)),searchComplete:samples.every(row=>row.searchComplete),
    medianStrategyCount:median(samples.map(row=>row.strategyCount)),
    truncated:samples.some(row=>row.truncated),medianDiscoverCalls:median(samples.map(row=>row.dynamicDiscoverCalls)),
    medianEventsReanalyzed:median(samples.map(row=>row.eventsReanalyzed)),
    medianOptionsReturned:median(samples.map(row=>row.optionsReturned)),
    medianDynamicEventAnalysisMs:round(median(samples.map(row=>row.dynamicEventAnalysisMs))),
    maxDynamicEventAnalysisMs:round(Math.max(...samples.map(row=>row.maxDynamicEventAnalysisMs))),
    medianModelBuildMs:round(median(samples.map(row=>row.modelBuildMs))),
    maxModelBuildMs:round(Math.max(...samples.map(row=>row.maxModelBuildMs))),
    medianDynamicDiscoverMs:round(median(samples.map(row=>row.dynamicDiscoverMs))),
    maxDynamicDiscoverMs:round(Math.max(...samples.map(row=>row.maxDynamicDiscoverMs))),
    medianAnalysisCacheHits:median(samples.map(row=>row.analysisCacheHits)),
    medianAnalysisCacheMisses:median(samples.map(row=>row.analysisCacheMisses)),
    medianAnalysisCacheEvictions:median(samples.map(row=>row.analysisCacheEvictions)),
    medianHeapUsedAfterGc:median(samples.map(row=>row.heapUsedAfterGc)),
    medianArrayBuffersAfterGc:median(samples.map(row=>row.arrayBuffersAfterGc)),
    medianRssAfterGc:median(samples.map(row=>row.rssAfterGc))
  });
  }
  }
 }
}
console.log(JSON.stringify({
  schema:"maddoxx-dynamic-discover-benchmark-v5",runtime:process.version,
  input:{fixture:"tests/event-planner/fixtures/objectives.json",sourceObjectiveCount:scenario.sourceObjectiveCount,
    eventCount:scenario.count,rosterRows:scenario.size,maxStates:maxStateCaps,maxDepth:maxDepthCaps,cacheSignatureCaps,personalData:false,serviceCalls:0},
  results
},null,2));
