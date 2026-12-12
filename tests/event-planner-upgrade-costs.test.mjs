import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {GAME_ARCHIVE_ROOT} from "../src/game-catalog-archive.js";
import {plannerGamePathHash,readPlannerGearUpgradeCosts,readPlannerUpgradeCosts,eventPlannerUpgradeCostInternals} from "../src/event-planner-upgrade-costs.js";

const now=Date.parse("2026-12-07T22:00:00.000Z"),run="11111111-2222-4333-8444-555555555555";
const path="/game/v1/characters/Hero?abilityKits=none&costumes=none&gearTiers=full&pieceInfo=none&pieceDirectCost=none&pieceFlatCost=full";
const hash=value=>createHash("sha256").update(value).digest("hex");
function fixture(data,{path:sourcePath=path,storedAt=new Date(now-60_000).toISOString(),checkedAt=storedAt,observedSha256=null}={}){
  const values=new Map(),reads=[];
  const put=(key,value)=>{const text=typeof value==="string"?value:JSON.stringify(value);values.set(key,text);};
  const receiptKey=GAME_ARCHIVE_ROOT+`diff/runs/${run}/checks/00000001.json`;
  const body=JSON.stringify({data}),digest=hash(body);
  const recordKey=GAME_ARCHIVE_ROOT+`diff/runs/${run}/objects/${digest}.json`;
  const observed=observedSha256||digest;
  const receipt={version:2,path:sourcePath,status:"changed",checkedAt,storedAt,sha256:digest,observedSha256:observed,
    objectKey:recordKey,sourceRun:run};
  const pointer={...receipt,receiptKey,runId:run};
  put(GAME_ARCHIVE_ROOT+"diff/latest/"+hash(sourcePath)+".json",pointer);
  put(receiptKey,receipt);put(recordKey,body);
  const bucket={get:async key=>{reads.push(key);const text=values.get(key);return text===undefined?null:{size:new TextEncoder().encode(text).length,text:async()=>text};}};
  return {bucket,reads,values,pointerKey:GAME_ARCHIVE_ROOT+"diff/latest/"+hash(path)+".json",receiptKey,recordKey};
}
const gearData={gearTiers:{
  "2":{slots:Array.from({length:6},(_,i)=>i===0?{piece:{id:"BASE_A"}}:{piece:{id:"CRAFT_A",flatCost:[{item:{id:"MAT_A"},quantity:2},{item:{id:"MAT_B"},quantity:1}]}})},
  "3":{slots:Array.from({length:6},(_,i)=>i===0?{piece:{id:"BASE_A"}}:{piece:{id:"CRAFT_A",flatCost:[{item:{id:"MAT_A"},quantity:2},{item:{id:"MAT_B"},quantity:1}]}})}
}};
const isoPath="/game/v1/upgradeData/iso8AbilityUpgradeCosts";
const isoData={raider:{
  "1":[],
  "2":[{item:{id:"ISO8-TIER-0-CURRENCY"},quantity:5000}],
  "3":[{item:{id:"ISO8-TIER-0-CURRENCY"},quantity:15000},
    {item:{id:"ISO8-TIER-1-A-CURRENCY"},quantity:500}]
}};

test("verified archived gear costs are flattened across all six slots and requested tiers",async()=>{
  const source=fixture(gearData);
  const response=await readPlannerGearUpgradeCosts(source.bucket,[{id:"Hero",from:1,to:3}],now);
  const body=await response.json();
  assert.equal(response.status,200);assert.equal(body.source,"verified-r2-game-archive");
  assert.equal(body.results[0].status,"known");
  assert.equal(body.results[0].costScope,"complete-tier-recipes");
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

test("gear recipes above the old tier-20 gate are calculated only when all six slots are archived",async()=>{
  const tier21={gearTiers:{"21":{slots:Array.from({length:6},(_,i)=>({piece:{
    id:"GEAR_21_SLOT_"+i,flatCost:[{item:{id:"MAT_21"},quantity:i+1}]
  }}))}}};
  const source=fixture(tier21);
  const response=await readPlannerUpgradeCosts(source.bucket,[{id:"Hero",from:20,to:21}],now);
  const row=(await response.json()).results[0];
  assert.equal(response.status,200);assert.equal(row.status,"known");
  assert.equal(row.costScope,"complete-tier-recipes");
  assert.deepEqual(row.costs,[{itemId:"MAT_21",quantity:21}]);

  const missing=eventPlannerUpgradeCostInternals.gearTierCosts(tier21,21,22);
  assert.deepEqual(missing,{status:"unknown",reason:"tier-cost-unavailable"});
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

test("ISO-8 class costs sum every archived rank and preserve item identifiers for the catalog",async()=>{
  const source=fixture(isoData,{path:isoPath});
  const response=await readPlannerUpgradeCosts(source.bucket,[{kind:"iso",id:"Hero",classId:"raider",from:1,to:3}],now);
  const body=await response.json(),row=body.results[0];
  assert.equal(response.status,200);assert.equal(body.source,"verified-r2-game-archive");
  assert.equal(row.status,"known");
  assert.equal(row.costScope,"combat-class-only");
  assert.deepEqual(row.costs,[{itemId:"ISO8-TIER-0-CURRENCY",quantity:20000},
    {itemId:"ISO8-TIER-1-A-CURRENCY",quantity:500}]);
  assert.equal(source.reads.length,3);
});

test("the explicitly empty ISO-8 rank-one recipe is known free and does not become an unknown cost",async()=>{
  const source=fixture(isoData,{path:isoPath});
  const response=await readPlannerUpgradeCosts(source.bucket,[{kind:"iso",id:"Hero",classId:"raider",from:0,to:1}],now);
  const row=(await response.json()).results[0];
  assert.equal(row.status,"known");assert.equal(row.costScope,"combat-class-only");assert.deepEqual(row.costs,[]);
});

test("missing ISO-8 levels and unsupported class identifiers remain unknown or rejected",async()=>{
  const source=fixture({raider:{"2":[{item:{id:"ION"},quantity:1}]}},{path:isoPath});
  const missing=await readPlannerUpgradeCosts(source.bucket,[{kind:"iso",id:"Hero",classId:"raider",from:2,to:3}],now);
  const badClass=await readPlannerUpgradeCosts(source.bucket,[{kind:"iso",id:"Hero",classId:"unknown",from:1,to:2}],now);
  assert.equal((await missing.json()).results[0].status,"unknown");
  assert.equal(badClass.status,400);
});
