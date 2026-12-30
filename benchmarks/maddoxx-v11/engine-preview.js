import {summarizeStrategyProfile} from "../../public/event-planner/lib/strategy-profile.js";

const $=id=>document.getElementById(id);
const runButton=$("run"),cancelButton=$("cancel"),status=$("status"),output=$("profile"),copyButton=$("copy");
let objectiveRows=[],activeRun=null,frameMonitor=null,nextRunId=0;
const clock=()=>performance.now();

function baseProfile(eventCount,rosterRows){
  return {
    schema:"maddoxx-engine-preview-v1",eventCount,rosterRows,fixtureObjectives:objectiveRows.length,
    workerMode:true,inputPreparationMs:0,workerSetupMs:0,dynamicDiscoverCalls:0,
    dynamicEventAnalysisMs:0,maxDynamicEventAnalysisMs:0,modelBuildMs:0,maxModelBuildMs:0,
    dynamicDiscoverMs:0,maxDynamicDiscoverMs:0,eventsReanalyzed:0,optionsReturned:0,
    optimizerMs:0,totalMs:0,firstResultMs:null,maxFrameGapMs:0,frameGapsOver100ms:0,
    transitions:0,statesExplored:0,truncated:false,cancelled:false,workerError:false,
    bestDepth:0,strategyCount:0
  };
}
function drawProfile(profile){output.value=JSON.stringify(summarizeStrategyProfile(profile),null,2);}
function startFrameMonitor(profile){
  let active=true,last=null,id=0;
  const tick=stamp=>{
    if(!active)return;
    if(last!==null){
      const gap=Math.max(0,stamp-last);
      profile.maxFrameGapMs=Math.max(profile.maxFrameGapMs,gap);
      if(gap>=100)profile.frameGapsOver100ms++;
    }
    last=stamp;id=requestAnimationFrame(tick);
  };
  id=requestAnimationFrame(tick);
  return ()=>{active=false;if(id)cancelAnimationFrame(id);};
}
function finish(profile,summary,startedAt){
  if(frameMonitor){frameMonitor();frameMonitor=null;}
  if(summary){
    profile.transitions=summary.transitions||0;
    profile.statesExplored=summary.statesExplored||0;
    profile.bestDepth=summary.bestDepth||0;
    profile.strategyCount=summary.strategyCount||0;
    profile.truncated=summary.truncated===true;
  }
  profile.totalMs=clock()-startedAt;
  profile.recordedAt=Date.now();
  drawProfile(profile);runButton.disabled=false;cancelButton.disabled=true;activeRun=null;
}
function applyWorkerProfile(profile,snapshot){
  if(!snapshot||typeof snapshot!=="object")return;
  for(const [key,value] of Object.entries(snapshot))
    if(key!=="maxFrameGapMs"&&key!=="frameGapsOver100ms")profile[key]=value;
}
async function run(){
  if(!objectiveRows.length)return;
  runButton.disabled=true;cancelButton.disabled=false;
  const eventCount=Number($("events").value),rosterRows=Number($("roster").value),budget=Number($("budget").value);
  const profile=baseProfile(eventCount,rosterRows),startedAt=clock(),runId=++nextRunId;
  frameMonitor=startFrameMonitor(profile);drawProfile(profile);
  status.textContent="Démarrage du Worker de calcul complet…";
  try{
    const worker=new Worker(new URL("./engine-preview.worker.js",import.meta.url),{type:"module"});
    activeRun={worker,runId,profile,startedAt};
    worker.addEventListener("message",event=>{
      const message=event.data;
      if(!activeRun||activeRun.runId!==runId||message?.runId!==runId)return;
      applyWorkerProfile(profile,message.profile);
      drawProfile(profile);
      if(message.type==="progress"){
        const summary=message.summary||{};
        status.textContent="Recherche Worker active · "+(summary.transitions||0)+
          " transitions · profondeur "+(summary.bestDepth||0)+".";
      }else if(message.type==="complete"){
        worker.terminate();
        finish(profile,message.summary,startedAt);
        status.textContent=(message.summary?.truncated?"Recherche terminée avec limite atteinte":"Recherche terminée")+
          " · "+(message.summary?.transitions||0)+" transitions · profondeur "+
          (message.summary?.bestDepth||0)+".";
      }else if(message.type==="error"){
        worker.terminate();
        profile.workerError=true;
        finish(profile,null,startedAt);
        status.textContent="Erreur Worker · "+String(message.message||"échec du calcul");
      }
    });
    worker.addEventListener("error",event=>{
      if(!activeRun||activeRun.runId!==runId)return;
      worker.terminate();profile.workerError=true;finish(profile,null,startedAt);
      status.textContent="Erreur Worker · "+String(event.message||"échec du module de calcul");
    });
    const postingAt=clock();
    worker.postMessage({type:"start",runId,eventCount,rosterRows,budget,objectives:objectiveRows});
    profile.inputPreparationMs=clock()-postingAt;
    status.textContent="Recherche récursive et découverte métier dans le Worker…";
  }catch(error){
    profile.workerError=true;finish(profile,null,startedAt);
    status.textContent="Démarrage impossible · "+String(error?.message||"erreur Worker");
  }
}
runButton.addEventListener("click",()=>void run());
cancelButton.addEventListener("click",()=>{
  if(!activeRun)return;
  const current=activeRun;
  current.worker.terminate();activeRun=null;
  current.profile.cancelled=true;
  finish(current.profile,null,current.startedAt);
  status.textContent="Recherche annulée · mesures conservées.";
});
copyButton.addEventListener("click",async()=>{
  try{await navigator.clipboard.writeText(output.value);status.textContent="Profil copié.";}
  catch{output.focus();output.select();status.textContent="Profil sélectionné · utilise le menu Copier d’iOS.";}
});
try{
  const response=await fetch("../../tests/event-planner/fixtures/objectives.json",{cache:"no-store"});
  if(!response.ok)throw new Error("fixture-download-failed");
  const data=await response.json();objectiveRows=Array.isArray(data.objectives)?data.objectives:[];
  if(!objectiveRows.length)throw new Error("fixture-empty");
  runButton.disabled=false;copyButton.disabled=false;
  status.textContent=objectiveRows.length+" descriptions publiques chargées · aucun compte MSF.";
}catch(error){
  status.textContent="Charge synthétique indisponible · "+String(error?.message||"échec du chargement");
}
