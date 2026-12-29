import {optimizeDynamicStrategicPlanAsync} from "../../public/event-planner/lib/strategy-optimizer.js";
import {createEnginePreviewScenario} from "./strategy-lab.js";
import {summarizeStrategyProfile} from "../../public/event-planner/lib/strategy-profile.js";

const clock=()=>performance.now();

self.addEventListener("message",event=>{
  const message=event.data;
  if(!message||message.type!=="start"||!Number.isSafeInteger(message.runId))return;
  void run(message);
});

async function run(message){
  const runId=message.runId,startedAt=clock();
  const profile={
    schema:"maddoxx-engine-preview-v1",eventCount:message.eventCount,rosterRows:message.rosterRows,
    fixtureObjectives:Array.isArray(message.objectives)?message.objectives.length:0,workerMode:true,
    inputPreparationMs:0,workerSetupMs:0,dynamicDiscoverCalls:0,dynamicEventAnalysisMs:0,
    maxDynamicEventAnalysisMs:0,modelBuildMs:0,maxModelBuildMs:0,dynamicDiscoverMs:0,
    maxDynamicDiscoverMs:0,eventsReanalyzed:0,optionsReturned:0,optimizerMs:0,totalMs:0,
    firstResultMs:null,maxFrameGapMs:0,frameGapsOver100ms:0,transitions:0,statesExplored:0,
    truncated:false,cancelled:false,workerError:false,bestDepth:0,strategyCount:0
  };
  const publish=(type,summary,messageText)=>{
    self.postMessage({type,runId,profile:summarizeStrategyProfile(profile),summary,message:messageText});
  };
  const setSummary=result=>{
    profile.transitions=result?.nodes||0;
    profile.statesExplored=result?.statesExplored||0;
    profile.truncated=result?.truncated===true;
    profile.strategyCount=result?.strategies?.length||0;
    profile.bestDepth=Math.max(0,...(result?.strategies||[]).map(row=>row.steps?.length||0));
  };
  try{
    const setupStarted=clock();
    const scenario=createEnginePreviewScenario({
      objectives:Array.isArray(message.objectives)?message.objectives:[],
      eventCount:message.eventCount,rosterCount:message.rosterRows
    });
    profile.workerSetupMs=clock()-setupStarted;
    const model=scenario.initialModel;
    const input={
      events:(model.events||[]).map(event=>({...event,freePoints:0})),
      targets:scenario.targets,stock:model.stock,resourceMeta:model.resourceMeta,
      initialState:{roster:scenario.roster},now:scenario.now,
      priorityEventId:scenario.priorityEventId,criterion:"priority",
      maxStates:24,maxNodes:message.budget,maxDepth:32,maxAlternatives:5
    };
    const searchStarted=clock();
    const result=await optimizeDynamicStrategicPlanAsync({
      ...input,
      discoverOptions:scenario.createDynamicDiscover({profile,yieldBetweenEvents:true}),
      onProgress:progress=>{
        setSummary(progress);
        if(profile.firstResultMs===null&&profile.strategyCount)profile.firstResultMs=clock()-searchStarted;
        publish("progress",{
          transitions:profile.transitions,statesExplored:profile.statesExplored,
          bestDepth:profile.bestDepth,strategyCount:profile.strategyCount,truncated:profile.truncated
        });
      }
    });
    setSummary(result);
    profile.optimizerMs=clock()-searchStarted;
    profile.totalMs=clock()-startedAt;
    profile.recordedAt=Date.now();
    publish("complete",{
      transitions:profile.transitions,statesExplored:profile.statesExplored,
      bestDepth:profile.bestDepth,strategyCount:profile.strategyCount,truncated:profile.truncated
    });
  }catch(error){
    profile.workerError=true;
    profile.totalMs=clock()-startedAt;
    profile.recordedAt=Date.now();
    publish("error",null,String(error?.message||"worker-search-failed"));
  }
}
