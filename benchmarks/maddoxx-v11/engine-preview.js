import {startDynamicSearchWorker} from "../../public/event-planner/lib/strategy-search-client.js";
import {createEnginePreviewScenario} from "./strategy-lab.js";
import {summarizeStrategyProfile} from "../../public/event-planner/lib/strategy-profile.js";

const $=id=>document.getElementById(id);
const runButton=$("run"),cancelButton=$("cancel"),status=$("status"),output=$("profile"),copyButton=$("copy");
let objectiveRows=[],activeRun=null,frameMonitor=null;
const clock=()=>performance.now();
function baseProfile(eventCount,rosterRows){
  return {schema:"maddoxx-engine-preview-v1",eventCount,rosterRows,fixtureObjectives:objectiveRows.length,
    workerMode:true,dynamicDiscoverCalls:0,dynamicEventAnalysisMs:0,maxDynamicEventAnalysisMs:0,
    modelBuildMs:0,maxModelBuildMs:0,dynamicDiscoverMs:0,maxDynamicDiscoverMs:0,
    eventsReanalyzed:0,optionsReturned:0,optimizerMs:0,firstResultMs:null,
    maxFrameGapMs:0,frameGapsOver100ms:0,transitions:0,statesExplored:0,bestDepth:0,strategyCount:0,
    truncated:false,cancelled:false,workerError:false};
}
function drawProfile(profile){output.value=JSON.stringify(summarizeStrategyProfile(profile),null,2);}
function startFrameMonitor(profile){
  let active=true,last=null,id=0;
  const tick=stamp=>{
    if(!active)return;
    if(last!==null){const gap=Math.max(0,stamp-last);profile.maxFrameGapMs=Math.max(profile.maxFrameGapMs,gap);if(gap>=100)profile.frameGapsOver100ms++;}
    last=stamp;id=requestAnimationFrame(tick);
  };
  id=requestAnimationFrame(tick);
  return ()=>{active=false;if(id)cancelAnimationFrame(id);};
}
function finish(profile,result,startedAt){
  if(frameMonitor){frameMonitor();frameMonitor=null;}
  profile.optimizerMs=clock()-startedAt;
  profile.totalMs=clock()-profile.startedAt;
  profile.recordedAt=Date.now();
  if(result){profile.transitions=result.nodes??0;profile.statesExplored=result.statesExplored??0;
    profile.truncated=result.truncated===true;profile.strategyCount=result.strategies?.length||0;
    profile.bestDepth=Math.max(0,...(result.strategies||[]).map(row=>row.steps?.length||0));}
  drawProfile(profile);runButton.disabled=false;cancelButton.disabled=true;activeRun=null;
}
async function run(){
  if(!objectiveRows.length)return;
  runButton.disabled=true;cancelButton.disabled=false;
  const eventCount=Number($("events").value),rosterRows=Number($("roster").value),budget=Number($("budget").value);
  const profile=baseProfile(eventCount,rosterRows);profile.startedAt=clock();profile.workerMode=true;
  frameMonitor=startFrameMonitor(profile);drawProfile(profile);status.textContent="Préparation de la charge métier synthétique…";
  try{
    const scenario=createEnginePreviewScenario({objectives:objectiveRows,eventCount,rosterCount:rosterRows});
    const model=scenario.initialModel;
    const input={events:(model.events||[]).map(event=>({...event,freePoints:0})),targets:scenario.targets,stock:model.stock,
      resourceMeta:model.resourceMeta,initialState:{roster:scenario.roster},now:scenario.now,
      priorityEventId:scenario.priorityEventId,criterion:"priority",maxStates:24,maxNodes:budget,maxDepth:32,maxAlternatives:5};
    const startedAt=clock();
    const discoverOptions=scenario.createDynamicDiscover({profile,yieldBetweenEvents:true});
    activeRun=startDynamicSearchWorker({input,baseRoster:scenario.roster,discoverOptions,
      onProgress:result=>{
        profile.transitions=result.nodes??0;profile.statesExplored=result.statesExplored??0;
        profile.bestDepth=Math.max(0,...(result.strategies||[]).map(row=>row.steps?.length||0));
        if(profile.firstResultMs===null&&result.strategies?.length)profile.firstResultMs=clock()-startedAt;
        drawProfile(profile);status.textContent="Recherche active · "+(result.nodes||0)+" transitions · profondeur "+profile.bestDepth+".";
      },
      onComplete:result=>{
        finish(profile,result,startedAt);
        status.textContent=(result.truncated?"Recherche terminée avec limite atteinte":"Recherche terminée")+" · "+(result.nodes||0)+" transitions · profondeur "+profile.bestDepth+".";
      },
      onError:error=>{profile.workerError=true;finish(profile,null,startedAt);status.textContent="Erreur Worker · "+String(error?.message||"échec du calcul");}
    });
    drawProfile(profile);status.textContent="Recherche récursive en arrière-plan…";
  }catch(error){
    profile.workerError=true;finish(profile,null,clock());status.textContent="Préparation impossible · "+String(error?.message||"erreur");
  }
}
runButton.addEventListener("click",()=>void run());
cancelButton.addEventListener("click",()=>{
  if(!activeRun)return;activeRun.cancel();activeRun=null;cancelButton.disabled=true;runButton.disabled=false;
  status.textContent="Recherche annulée · mesures conservées.";const data=JSON.parse(output.value||"{}");data.cancelled=true;
  if(frameMonitor){frameMonitor();frameMonitor=null;}data.recordedAt=Date.now();drawProfile(data);
});
copyButton.addEventListener("click",async()=>{
  try{await navigator.clipboard.writeText(output.value);status.textContent="Profil copié.";copyButton.disabled=false;}
  catch{output.focus();output.select();status.textContent="Profil sélectionné · utilise le menu Copier d’iOS.";}
});
try{
  const response=await fetch("../../tests/event-planner/fixtures/objectives.json",{cache:"no-store"});
  if(!response.ok)throw new Error("fixture-download-failed");
  const data=await response.json();objectiveRows=Array.isArray(data.objectives)?data.objectives:[];
  if(!objectiveRows.length)throw new Error("fixture-empty");
  $("run").disabled=false;$("copy").disabled=false;
  status.textContent=objectiveRows.length+" descriptions publiques chargées · aucune donnée de compte.";
}catch(error){status.textContent="Charge synthétique indisponible · "+String(error?.message||"échec du chargement");}
