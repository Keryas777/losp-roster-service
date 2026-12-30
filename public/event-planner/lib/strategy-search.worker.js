import { optimizeDynamicStrategicPlanAsync } from "./strategy-optimizer.js";
import { buildDynamicSearchModel, discoverDynamicStrategyOptions } from "./strategy-search-runtime.js";
import { summarizeStrategyProfile } from "./strategy-profile.js";

const pendingDiscoveries=new Map();
let activeRunId=null;
let nextRequestId=0;

self.addEventListener("message",event=>{
  const message=event.data;
  if(!message||typeof message!=="object")return;
  if(message.type==="discover-response"){
    if(message.runId!==activeRunId)return;
    const resolve=pendingDiscoveries.get(message.requestId);
    if(!resolve)return;
    pendingDiscoveries.delete(message.requestId);
    resolve(Array.isArray(message.options)?message.options:[]);
    return;
  }
  if(message.type==="start"&&Number.isSafeInteger(message.runId)&&message.input&&typeof message.input==="object")
    void runSearch(message.runId,message.input);
});

function publish(runId,type,result,profile){
  self.postMessage({type,runId,result:{...result,profile:summarizeStrategyProfile(profile)}});
}
async function runSearch(runId,input){
  activeRunId=runId;
  pendingDiscoveries.clear();
  if(input.searchSnapshot){
    const started=performance.now(),snapshot=input.searchSnapshot;
    const profile={schema:"maddoxx-strategy-profile-v1",workerMode:true,eventCount:(snapshot.sources||[]).length,
      rosterRows:Array.isArray(snapshot.roster)?snapshot.roster.length:0,dynamicDiscoverCalls:0,
      dynamicEventAnalysisMs:0,maxDynamicEventAnalysisMs:0,modelBuildMs:0,maxModelBuildMs:0,
      dynamicDiscoverMs:0,maxDynamicDiscoverMs:0,eventsReanalyzed:0,analysisCacheHits:0,analysisCacheMisses:0,optionsReturned:0,
      optimizerMs:0,firstResultMs:null,maxFrameGapMs:0,frameGapsOver100ms:0};
    try{
      const model=buildDynamicSearchModel(snapshot,profile);
      if(activeRunId!==runId)return;
      const optimizerStarted=performance.now();let firstResultSent=false;
      const result=await optimizeDynamicStrategicPlanAsync({
        events:(model.events||[]).map(event=>({...event,freePoints:0})),
        targets:snapshot.targets,stock:model.stock,resourceMeta:model.resourceMeta,
        initialState:{roster:snapshot.roster||[]},now:snapshot.now,
        priorityEventId:snapshot.priorityEventId,criterion:"priority",strategicPolicy:snapshot.strategicPolicy,
        maxStates:input.maxStates||24,maxNodes:input.maxNodes||10000,maxDepth:input.maxDepth||32,
        maxAlternatives:input.maxAlternatives||5,
        discoverOptions:state=>discoverDynamicStrategyOptions(state,snapshot,profile,()=>activeRunId===runId),
        onProgress:partial=>{
          if(activeRunId!==runId)return;
          if(!firstResultSent){firstResultSent=true;profile.firstResultMs=performance.now()-started;}
          publish(runId,"progress",{...partial,unknown:model.unknown},profile);
        }
      });
      if(activeRunId!==runId)return;
      profile.optimizerMs=performance.now()-optimizerStarted;
      profile.totalMs=performance.now()-started;profile.recordedAt=Date.now();
      publish(runId,"complete",{...result,unknown:model.unknown},profile);
    }catch(error){
      if(activeRunId===runId)self.postMessage({type:"error",runId,message:String(error?.message||"worker-search-failed")});
    }
    return;
  }
  try{
    const result=await optimizeDynamicStrategicPlanAsync({...input,
      discoverOptions:async(state,initial)=>{
        const requestId=++nextRequestId,rosterPatches=[];
        const base=Array.isArray(initial?.roster)?initial.roster:[];
        for(let index=0;index<state.roster.length;index++)
          if(state.roster[index]!==base[index])rosterPatches.push([index,state.roster[index]]);
        return await new Promise(resolve=>{
          pendingDiscoveries.set(requestId,resolve);
          self.postMessage({type:"discover-request",runId,requestId,
            state:{points:state.points,receipts:state.receipts,rosterPatches}});
        });
      },
      onProgress:result=>self.postMessage({type:"progress",runId,result})
    });
    if(activeRunId===runId)self.postMessage({type:"complete",runId,result});
  }catch(error){
    if(activeRunId===runId)self.postMessage({type:"error",runId,message:String(error?.message||"worker-search-failed")});
  }
}
