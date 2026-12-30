import test from "node:test";
import assert from "node:assert/strict";
import { startDynamicSearchWorker } from "../../public/event-planner/lib/strategy-search-client.js";

class FakeWorker{
  static instances=[];
  constructor(url,options){this.url=url;this.options=options;this.listeners=new Map();this.messages=[];this.terminated=false;FakeWorker.instances.push(this);}
  addEventListener(type,listener){
    const rows=this.listeners.get(type)||[];rows.push(listener);this.listeners.set(type,rows);
  }
  postMessage(message){this.messages.push(message);}
  terminate(){this.terminated=true;}
  emit(type,data){for(const listener of this.listeners.get(type)||[])listener({data,message:"fake-error"});}
}

test("Worker host bridge applies roster deltas and returns dynamic discoveries",async()=>{
  FakeWorker.instances.length=0;
  const initial=[{id:"one",gearTier:20},{id:"two",gearTier:20}];
  let discovered=null,completed=null;
  const input={events:[{id:"cascade"}],maxNodes:100};
  const run=startDynamicSearchWorker({input,baseRoster:initial,WorkerCtor:FakeWorker,
    discoverOptions:state=>{discovered=state;return [{id:"upgrade:two",kind:"upgrade"}];},
    onComplete:result=>{completed=result;}});
  const worker=FakeWorker.instances[0];
  assert.equal(worker.options.type,"module");
  assert.deepEqual(worker.messages[0],{type:"start",runId:run.runId,input});
  worker.emit("message",{type:"discover-request",runId:run.runId,requestId:7,
    state:{points:{cascade:1},receipts:{G21:1},rosterPatches:[[1,{id:"two",gearTier:21}]]}});
  await new Promise(resolve=>setTimeout(resolve,10));
  assert.deepEqual(discovered.points,{cascade:1});
  assert.deepEqual(discovered.receipts,{G21:1});
  assert.equal(discovered.roster[0],initial[0]);
  assert.deepEqual(discovered.roster[1],{id:"two",gearTier:21});
  assert.deepEqual(worker.messages[1],{type:"discover-response",runId:run.runId,requestId:7,
    options:[{id:"upgrade:two",kind:"upgrade"}]});
  const result={status:"available",strategies:[{rank:1}]};
  worker.emit("message",{type:"complete",runId:run.runId,result});
  assert.equal(worker.terminated,true);
  assert.equal(completed,result);
});

test("cancel terminates the Worker and ignores stale messages",()=>{
  FakeWorker.instances.length=0;
  let completed=false;
  const run=startDynamicSearchWorker({input:{},baseRoster:[],WorkerCtor:FakeWorker,
    discoverOptions:()=>[],onComplete:()=>{completed=true;}});
  const worker=FakeWorker.instances[0];
  run.cancel();
  worker.emit("message",{type:"complete",runId:run.runId,result:{}});
  assert.equal(worker.terminated,true);
  assert.equal(completed,false);
});


test("async discovery can yield and cancellation aborts pending bridge work",async()=>{
  FakeWorker.instances.length=0;
  let receivedSignal=null,finished=false;
  const run=startDynamicSearchWorker({input:{},baseRoster:[],WorkerCtor:FakeWorker,
    discoverOptions:async(_state,{signal})=>{
      receivedSignal=signal;
      await new Promise(resolve=>setTimeout(resolve,20));
      return [{id:"late"}];
    }});
  const worker=FakeWorker.instances[0];
  worker.emit("message",{type:"discover-request",runId:run.runId,requestId:11,state:{points:{},receipts:{},rosterPatches:[]}});
  await new Promise(resolve=>setTimeout(resolve,5));
  run.cancel();
  await new Promise(resolve=>setTimeout(resolve,30));
  finished=true;
  assert.equal(receivedSignal.aborted,true);
  assert.equal(worker.messages.some(message=>message.type==="discover-response"),false);
  assert.equal(finished,true);
});
