import { optimizeDynamicStrategicPlanAsync } from "./strategy-optimizer.js";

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

async function runSearch(runId,input){
  activeRunId=runId;
  pendingDiscoveries.clear();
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
