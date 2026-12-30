let nextRunId=0;

export function startDynamicSearchWorker({input,baseRoster,discoverOptions,onProgress=()=>{},onComplete=()=>{},onError=()=>{},
  WorkerCtor=globalThis.Worker}={}){
  if(typeof WorkerCtor!=="function")throw new Error("module-workers-unavailable");
  if(typeof discoverOptions!=="function"&&!input?.searchSnapshot)throw new TypeError("dynamic-discovery-required");
  const runId=++nextRunId;
  const worker=new WorkerCtor(new URL("./strategy-search.worker.js",import.meta.url),{type:"module"});
  let active=true;
  const abortController=new AbortController();
  const finish=()=>{if(!active)return;active=false;abortController.abort();worker.terminate();};
  worker.addEventListener("message",event=>{
    const message=event.data;
    if(!active||!message||message.runId!==runId)return;
    if(message.type==="discover-request"){
      setTimeout(async()=>{
        if(!active)return;
        try{
          const roster=Array.isArray(baseRoster)?baseRoster.slice():[];
          for(const [index,row] of message.state?.rosterPatches||[])
            if(Number.isSafeInteger(index)&&index>=0&&index<roster.length)roster[index]=row;
          const state={points:message.state?.points||{},receipts:message.state?.receipts||{},roster};
          const options=await discoverOptions(state,{signal:abortController.signal})||[];
          if(!active||abortController.signal.aborted)return;
          worker.postMessage({type:"discover-response",runId,requestId:message.requestId,
            options:Array.isArray(options)?options:[]});
        }catch{
          if(active&&!abortController.signal.aborted)
            worker.postMessage({type:"discover-response",runId,requestId:message.requestId,options:[]});
        }
      },0);
      return;
    }
    if(message.type==="progress"){onProgress(message.result);return;}
    if(message.type==="complete"){finish();onComplete(message.result);return;}
    if(message.type==="error"){finish();onError(new Error(message.message||"worker-search-failed"));}
  });
  worker.addEventListener("error",event=>{
    if(!active)return;
    finish();
    onError(new Error(event.message||"worker-runtime-failed"));
  });
  worker.postMessage({type:"start",runId,input});
  return {runId,cancel:finish};
}
