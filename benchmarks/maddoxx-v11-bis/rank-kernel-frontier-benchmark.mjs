import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";

const wasmPath=process.argv[2];
const outputPath=process.argv[3]||"artifacts/maddoxx-v11-bis/rank-frontier-sweep.json";
if(!wasmPath)throw new Error("Usage: node rank-kernel-frontier-benchmark.mjs <module.wasm> [output.json]");

function makeFixture(stateCount,eventCount=12,tiersPerEvent=24){
  const current=new Float64Array(eventCount),targets=new Float64Array(eventCount),offsets=new Float64Array(eventCount+1),tierGoals=[];
  for(let event=0;event<eventCount;event++){
    targets[event]=(tiersPerEvent-1)*10;
    for(let tier=1;tier<=tiersPerEvent;tier++)tierGoals.push(tier*10);
    offsets[event+1]=tierGoals.length;
  }
  const statePoints=new Float64Array(stateCount*eventCount),pending=new Float64Array(stateCount);
  const economics=new Float64Array(stateCount),spent=new Float64Array(stateCount),depth=new Float64Array(stateCount);
  for(let state=0;state<stateCount;state++){
    pending[state]=state%4;economics[state]=(state%97)/13;spent[state]=(state*11)%1000;depth[state]=state%32;
    for(let event=0;event<eventCount;event++)statePoints[state*eventCount+event]=(state*17+event*7)%260;
  }
  const input=new Float64Array(current.length+targets.length+offsets.length+tierGoals.length+statePoints.length+
    pending.length+economics.length+spent.length+depth.length);
  let cursor=0;
  input.set(current,cursor);cursor+=current.length;input.set(targets,cursor);cursor+=targets.length;
  input.set(offsets,cursor);cursor+=offsets.length;input.set(tierGoals,cursor);cursor+=tierGoals.length;
  input.set(statePoints,cursor);cursor+=statePoints.length;input.set(pending,cursor);cursor+=pending.length;
  input.set(economics,cursor);cursor+=economics.length;input.set(spent,cursor);cursor+=spent.length;input.set(depth,cursor);
  return {stateCount,eventCount,tierCount:tierGoals.length,priorityEvent:3,criterion:0,input};
}
function jsRank(fixture){
  const {stateCount,eventCount,tierCount,priorityEvent,criterion,input}=fixture;
  let c=0;
  const current=input.subarray(c,c+eventCount);c+=eventCount;
  const targets=input.subarray(c,c+eventCount);c+=eventCount;
  const offsets=input.subarray(c,c+eventCount+1);c+=eventCount+1;
  const goals=input.subarray(c,c+tierCount);c+=tierCount;
  const points=input.subarray(c,c+stateCount*eventCount);c+=stateCount*eventCount;
  const pending=input.subarray(c,c+stateCount);c+=stateCount;
  const economics=input.subarray(c,c+stateCount);c+=stateCount;
  const spent=input.subarray(c,c+stateCount);c+=stateCount;
  const depth=input.subarray(c,c+stateCount),output=new Float64Array(stateCount*9);
  for(let state=0;state<stateCount;state++){
    let tiers=0,targetsReached=0,eventsWithTiers=0,priorityTiers=0,priorityTarget=0;
    for(let event=0;event<eventCount;event++){
      const score=current[event]+points[state*eventCount+event];let reached=0;
      for(let tier=offsets[event];tier<offsets[event+1];tier++)if(goals[tier]<=score)reached++;
      tiers+=reached;if(reached)eventsWithTiers++;
      const reachedTarget=targets[event]>=0&&score>=targets[event];
      if(reachedTarget)targetsReached++;
      if(event===priorityEvent){priorityTiers=reached;priorityTarget=reachedTarget?1:0;}
    }
    const base=criterion===0?[priorityTarget,priorityTiers,targetsReached]:
      criterion===1?[eventsWithTiers,tiers,targetsReached]:[tiers,targetsReached,eventsWithTiers];
    const at=state*9;
    output[at]=base[0];output[at+1]=base[1];output[at+2]=base[2];
    output[at+3]=criterion===0?tiers:0;output[at+4]=criterion===0?eventsWithTiers:0;output[at+5]=-pending[state];
    output[at+6]=economics[state];output[at+7]=-spent[state];output[at+8]=-depth[state];
  }
  return output;
}
const bytes=await readFile(wasmPath),initStarted=performance.now();
const {instance}=await WebAssembly.instantiate(bytes),wasmInitializationMs=performance.now()-initStarted;
const {memory,maddoxx_rank_batch:rank}=instance.exports;
if(!(memory instanceof WebAssembly.Memory)||typeof rank!=="function")throw new Error("unexpected WASM exports");
function wasmRank(fixture,includeCopy=true){
  const inputPointer=8,outputPointer=Math.ceil((inputPointer+fixture.input.byteLength)/8)*8;
  const totalBytes=outputPointer+fixture.stateCount*9*8;
  while(memory.buffer.byteLength<totalBytes)memory.grow(Math.ceil((totalBytes-memory.buffer.byteLength)/65536));
  if(includeCopy)new Float64Array(memory.buffer,inputPointer,fixture.input.length).set(fixture.input);
  const count=rank(inputPointer,outputPointer,fixture.stateCount,fixture.eventCount,fixture.tierCount,fixture.priorityEvent,fixture.criterion);
  assert.equal(count,fixture.stateCount);
  return new Float64Array(memory.buffer,outputPointer,fixture.stateCount*9);
}
function percentile(values,fraction){const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.max(0,Math.ceil(sorted.length*fraction)-1)];}
const summary=values=>({medianMs:percentile(values,0.5),p95Ms:percentile(values,0.95),maxMs:Math.max(...values),samplesMs:values});
const results=[];
for(const stateCount of [24,64,256,1024,4000]){
  const fixture=makeFixture(stateCount),expected=jsRank(fixture),actual=wasmRank(fixture,true);
  assert.deepEqual(Array.from(actual),Array.from(expected),"exact objective vector mismatch at frontier "+stateCount);
  const jsRuns=[],wasmComputeRuns=[],wasmTransferRuns=[];
  for(let i=0;i<3;i++){jsRank(fixture);wasmRank(fixture,true);}
  for(let i=0;i<15;i++){
    let t=performance.now();jsRank(fixture);jsRuns.push(performance.now()-t);
    t=performance.now();wasmRank(fixture,false);wasmComputeRuns.push(performance.now()-t);
    t=performance.now();wasmRank(fixture,true);wasmTransferRuns.push(performance.now()-t);
  }
  results.push({frontierStates:stateCount,events:fixture.eventCount,tiers:fixture.tierCount,
    exactRankVectors:true,js:summary(jsRuns),wasmComputeOnly:summary(wasmComputeRuns),
    wasmIncludingTypedArrayTransfer:summary(wasmTransferRuns),inputBytes:fixture.input.byteLength,
    wasmMemoryBytes:memory.buffer.byteLength});
}
const report={schema:"maddoxx-rust-wasm-frontier-sweep-v1",
  qualification:"synthetic rank microkernel; exact outputs; no recursive search or dynamic discovery",
  runtime:process.version,wasmBytes:bytes.byteLength,wasmInitializationMs,results,personalDataUsed:false};
await mkdir(outputPath.slice(0,Math.max(0,outputPath.lastIndexOf("/")))||".",{recursive:true});
await writeFile(outputPath,JSON.stringify(report,null,2)+"\n");
process.stdout.write(JSON.stringify(report)+"\n");
