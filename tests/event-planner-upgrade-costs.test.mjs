import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {GAME_ARCHIVE_ROOT} from "../src/game-catalog-archive.js";
import {plannerGamePathHash,readPlannerGearUpgradeCosts,eventPlannerUpgradeCostInternals} from "../src/event-planner-upgrade-costs.js";

const now=Date.parse("2026-12-07T22:00:00.000Z"),run="11111111-2222-4333-8444-555555555555";
const path="/game/v1/characters/Hero?abilityKits=none&costumes=none&gearTiers=full&pieceInfo=none&pieceDirectCost=none&pieceFlatCost=full";
const hash=value=>createHash("sha256").update(value).digest("hex");
function fixture(data,{storedAt=new Date(now-60_000).toISOString(),checkedAt=storedAt,observedSha256=null}={}){
  const values=new Map(),reads=[];
  const put=(key,value)=>{const text=typeof value==="string"?value:JSON.stringify(value);values.set(key,text);};
  const objectKey=GAME_ARCHIVE_ROOT+`diff/runs/${run}/objects/`+hash(JSON.stringify({data}))+".json";
  const receiptKey=GAME_ARCHIVE_ROOT+`diff/runs/${run}/checks/00000001.json`;
  const body=JSON.stringify({data}),digest=hash(body);
  const recordKey=GAME_ARCHIVE_ROOT+`diff/runs/${run}/objects/${digest}.json`;
  const observed=observedSha256||digest;
  const receipt={version:2,path,status:"changed",checkedAt,storedAt,sha256:digest,observedSha256:observed,
    objectKey:recordKey,sourceRun:run};
  const pointer={...receipt,receiptKey,runId:run};
  put(GAME_ARCHIVE_ROOT+"diff/latest/"+hash(path)+".json",pointer);
  put(receiptKey,receipt);put(recordKey,body);
  const bucket={get:async key=>{reads.push(key);const text=values.get(key);return text===undefined?null:{size:new TextEncoder().encode(text).length,text:async()=>text};}};
  return {bucket,reads,values,pointerKey:GAME_ARCHIVE_ROOT+"diff/latest/"+hash(path)+".json",receiptKey,recordKey};
}
const gearData={gearTiers:{
  "2":{slots:Array.from({length:6},(_,i)=>i===0?{piece:{id:"BASE_A"}}:{piece:{id:"CRAFT_A",flatCost:[{item:{id:"MAT_A"},quantity:2},{item:{id:"MAT_B"},quantity:1}]}})},
  "3":{slots:Array.from({length:6},(_,i)=>i===0?{piece:{id:"BASE_A"}}:{piece:{id:"CRAFT_A",flatCost:[{item:{id:"MAT_A"},quantity:2},{item:{id:"MAT_B"},quantity:1}]}})}
}};

test("verified archived gear costs are flattened across all six slots and requested tiers",async()=>{
  const source=fixture(gearData);
  const response=await readPlannerGearUpgradeCosts(source.bucket,[{id:"Hero",from:1,to:3}],now);
  const body=await response.json();
  assert.equal(response.status,200);assert.equal(body.source,"verified-r2-game-archive");
  assert.equal(body.results[0].status,"known");
  assert.deepEqual(Object.fromEntries(body.results[0].costs.map(row=>[row.itemId,row.quantity])),
    {BASE_A:2,MAT_A:20,MAT_B:10});
  assert.equal(source.reads.length,3,"one pointer, receipt, and data object read per character");
});

test("unchanged archived data may have a different observed hash from the stored object",async()=>{
  const source=fixture(gearData,{observedSha256:"a".repeat(64)});
  const response=await readPlannerGearUpgradeCosts(source.bucket,[{id:"Hero",from:1,to:2}],now);
  assert.equal((await response.json()).results[0].status,"known");
});

test("missing tier slots remain unknown instead of becoming a zero cost",()=>{
  const result=eventPlannerUpgradeCostInternals.gearTierCosts({gearTiers:{"2":{slots:[]}}},1,2);
  assert.deepEqual(result,{status:"unknown",reason:"tier-cost-unavailable"});
});

test("stale archive evidence is refused",async()=>{
  const source=fixture(gearData,{storedAt:new Date(now-31*86400000).toISOString(),checkedAt:new Date(now-31*86400000).toISOString()});
  const response=await readPlannerGearUpgradeCosts(source.bucket,[{id:"Hero",from:1,to:2}],now);
  const body=await response.json();
  assert.equal(body.results[0].status,"unknown");assert.equal(body.results[0].reason,"unverified-pointer");
});

test("tampered game objects are refused even with an indexed pointer and receipt",async()=>{
  const source=fixture(gearData);
  const bodyObject=source.values.get(source.recordKey)+" ";
  source.values.set(source.recordKey,bodyObject);
  source.bucket.get=async key=>{const value=source.values.get(key);return value===undefined?null:{size:new TextEncoder().encode(value).length,text:async()=>value};};
  const response=await readPlannerGearUpgradeCosts(source.bucket,[{id:"Hero",from:1,to:2}],now);
  assert.equal((await response.json()).results[0].reason,"object-integrity");
});

test("invalid or duplicate targets are rejected before any R2 read",async()=>{
  const source=fixture(gearData);
  const invalid=await readPlannerGearUpgradeCosts(source.bucket,[{id:"../Hero",from:1,to:2}],now);
  const duplicate=await readPlannerGearUpgradeCosts(source.bucket,[{id:"Hero",from:1,to:2},{id:"Hero",from:1,to:2}],now);
  assert.equal(invalid.status,400);assert.equal(duplicate.status,400);assert.equal(source.reads.length,0);
});
