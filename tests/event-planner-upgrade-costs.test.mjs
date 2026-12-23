import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {GAME_ARCHIVE_ROOT} from "../src/game-catalog-archive.js";
import {plannerGamePathHash,readPlannerGearUpgradeCosts,readPlannerUpgradeCosts,eventPlannerUpgradeCostInternals} from "../src/event-planner-upgrade-costs.js";

const now=Date.parse("2026-12-07T22:00:00.000Z"),run="11111111-2222-4333-8444-555555555555";
const path="/game/v1/characters/Hero?abilityKits=none&costumes=none&gearTiers=full&pieceInfo=none&pieceDirectCost=none&pieceFlatCost=full";
const hash=value=>createHash("sha256").update(value).digest("hex");
function fixture(data,{path:sourcePath=path,storedAt=new Date(now-60_000).toISOString(),checkedAt=storedAt,
  observedSha256=null,objectRun=run,pointerRun=run,sourceRun=objectRun}={}){
  const values=new Map(),reads=[];
  const put=(key,value)=>{const text=typeof value==="string"?value:JSON.stringify(value);values.set(key,text);};
  const receiptKey=GAME_ARCHIVE_ROOT+"diff/runs/"+pointerRun+"/checks/00000001.json";
  const body=JSON.stringify({data}),digest=hash(body);
  const recordKey=GAME_ARCHIVE_ROOT+"diff/runs/"+objectRun+"/objects/"+digest+".json";
  const observed=observedSha256||digest;
  const receipt={version:2,path:sourcePath,status:"changed",checkedAt,storedAt,sha256:digest,observedSha256:observed,
    objectKey:recordKey,sourceRun};
  const pointer={...receipt,receiptKey,runId:pointerRun};
  put(GAME_ARCHIVE_ROOT+"diff/latest/"+hash(sourcePath)+".json",pointer);
  put(receiptKey,receipt);put(recordKey,body);
  const bucket={get:async key=>{reads.push(key);const text=values.get(key);return text===undefined?null:{size:new TextEncoder().encode(text).length,text:async()=>text};}};
  return {bucket,reads,values,pointerKey:GAME_ARCHIVE_ROOT+"diff/latest/"+hash(path)+".json",receiptKey,recordKey};
}
const gearData={gearTiers:{
  "1":{slots:Array.from({length:6},(_,i)=>i===0?{piece:{id:"BASE_A"}}:{piece:{id:"CRAFT_A",flatCost:[{item:{id:"MAT_A"},quantity:2},{item:{id:"MAT_B"},quantity:1}]}})},
  "2":{slots:Array.from({length:6},(_,i)=>i===0?{piece:{id:"BASE_A"}}:{piece:{id:"CRAFT_A",flatCost:[{item:{id:"MAT_A"},quantity:2},{item:{id:"MAT_B"},quantity:1}]}})}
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
  assert.equal(body.results[0].costQuality,"verified-upper-bound");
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

test("a differential pointer may verify an immutable object stored by an earlier source run",async()=>{
  const source=fixture(gearData,{objectRun:"aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",pointerRun:run});
  const response=await readPlannerGearUpgradeCosts(source.bucket,[{id:"Hero",from:1,to:2}],now);
  const row=(await response.json()).results[0];
  assert.equal(row.status,"known");
  assert.ok(source.reads.some(key=>key.includes("/runs/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee/objects/")));
  assert.ok(source.reads.some(key=>key.includes("/runs/"+run+"/checks/")));
});

test("an unchanged receipt accepts a reused object when source provenance and storage runs differ",async()=>{
  const objectRun="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",sourceRun="bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";
  const storedAt=new Date(now-45*86400000).toISOString(),checkedAt=new Date(now-60_000).toISOString();
  const source=fixture(gearData,{objectRun,pointerRun:run,sourceRun,storedAt,checkedAt});
  const pointer=JSON.parse(source.values.get(source.pointerKey)),receipt=JSON.parse(source.values.get(source.receiptKey));
  pointer.status="unchanged";receipt.status="unchanged";
  source.values.set(source.pointerKey,JSON.stringify(pointer));source.values.set(source.receiptKey,JSON.stringify(receipt));
  const response=await readPlannerGearUpgradeCosts(source.bucket,[{id:"Hero",from:1,to:2}],now);
  const row=(await response.json()).results[0];
  assert.equal(row.status,"known");
  assert.equal(row.storedAt,storedAt);
  assert.equal(row.checkedAt,checkedAt);
  assert.ok(source.reads.some(key=>key.includes("/runs/"+objectRun+"/objects/")));
});

test("an older immutable cost object is accepted after a recent unchanged source check",async()=>{
  const storedAt=new Date(now-45*86400000).toISOString(),checkedAt=new Date(now-60_000).toISOString();
  const source=fixture(gearData,{storedAt,checkedAt});
  const pointer=JSON.parse(source.values.get(source.pointerKey)),receipt=JSON.parse(source.values.get(source.receiptKey));
  pointer.status="unchanged";receipt.status="unchanged";
  source.values.set(source.pointerKey,JSON.stringify(pointer));source.values.set(source.receiptKey,JSON.stringify(receipt));
  const response=await readPlannerGearUpgradeCosts(source.bucket,[{id:"Hero",from:1,to:2}],now);
  const row=(await response.json()).results[0];
  assert.equal(row.status,"known");assert.equal(row.storedAt,storedAt);assert.equal(row.checkedAt,checkedAt);
});

test("official XP, yellow-star, ability, and ISO-matrix curves preserve units and uncertainty",async()=>{
  const official="/game/v1/upgradeData/";
  const cases=[
    ["characterLevelTotalXp",[null,0,20,50]],
    ["characterXpCosts",[
      {xpReward:50,cost:[{item:{id:"CONSUMABLE_XPLVL20"}},{item:{id:"SC"},quantity:315}]},
      {xpReward:200,cost:[{item:{id:"CONSUMABLE_XPLVL40"}},{item:{id:"SC"},quantity:1250}]},
      {xpReward:800,cost:[{item:{id:"CONSUMABLE_XPLVL60"}},{item:{id:"SC"},quantity:5000}]},
      {xpReward:1600,cost:[{item:{id:"CONSUMABLE_XPLVL80"}},{item:{id:"SC"},quantity:10000}]}
    ]],
    ["yellowStarTotalShards",{"1":15,"2":45,"3":100,"4":180,"5":310,"6":510,"7":810}],
    ["yellowStarTotalCosts",Object.fromEntries([100,1000,20000,100000,250000,500000,1000000].map((quantity,index)=>
      [String(index+1),[{item:{id:"SC"},quantity}]]))],
    ["abilityLevelRequirements",{basic:{"1":0,"2":15,"3":25},special:{"1":0,"2":18,"3":28},
      ultimate:{"1":0,"2":20,"3":30},passive:{"1":0,"2":34,"3":44}}],
    ["abilityUpgradeCosts",{basic:{"1":[],"2":[{item:{id:"T1"},quantity:15},{item:{id:"SC"},quantity:1000}],
      "3":[{item:{id:"T1"},quantity:20},{item:{id:"SC"},quantity:2000}]}}],
    ["iso8MatrixLevelRequirements",{"1":0,"2":75,"3":85,"4":95}],
    ["iso8MatrixUpgradeCosts",{"1":[],"2":[{item:{id:"ISO_T1"},quantity:500}],
      "3":[{item:{id:"ISO_T2"},quantity:500}],"4":[{item:{id:"ISO_T3"},quantity:500}]}]
  ];
  const fixtures=cases.map(([field,data],index)=>fixture(data,{path:official+field,
    objectRun:"aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    pointerRun:String(index+1).padStart(8,"0")+"-bbbb-4ccc-8ddd-eeeeeeeeeeee"}));
  fixtures.push(fixture({id:"Hero",starItems:[{item:{id:"SHARD_HERO"}}]},{path,
    objectRun:"aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    pointerRun:"99999999-bbbb-4ccc-8ddd-eeeeeeeeeeee"}));
  const values=new Map(fixtures.flatMap(item=>[...item.values.entries()]));
  const reads=[];
  const bucket={get:async key=>{reads.push(key);const text=values.get(key);return text===undefined?null:{
    size:new TextEncoder().encode(text).length,text:async()=>text};}};
  const targets=[
    {kind:"level",id:"Hero",from:1,to:3},
    {kind:"yellowStars",id:"Hero",from:2,to:4},
    {kind:"ability",id:"Hero",ability:"basic",from:1,to:3,characterLevel:90},
    {kind:"isoMatrix",id:"Hero",from:1,to:3,characterLevel:90}
  ];
  const response=await readPlannerUpgradeCosts(bucket,targets,now),body=await response.json();
  assert.equal(response.status,200);
  const [level,stars,ability,matrix]=body.results;
  assert.equal(level.status,"known");assert.equal(level.costQuality,"verified-upper-bound");
  assert.deepEqual(level.xpRange,{minimum:31,maximum:50});
  assert.deepEqual(level.costs,[{itemId:"CONSUMABLE_XPLVL20",quantity:1},{itemId:"SC",quantity:315}]);
  assert.equal(stars.status,"known");assert.equal(stars.costQuality,"partial");
  assert.deepEqual(stars.shardRange,{minimum:0,maximum:135});
  assert.deepEqual(stars.costs,[{itemId:"SC",quantity:99000}]);
  assert.equal(stars.yellowStarShardItemId,"SHARD_HERO");
  assert.equal(stars.shardItemStoredAt,new Date(now-60_000).toISOString());
  assert.equal(ability.status,"known");assert.equal(ability.prerequisite.status,"met");
  assert.deepEqual(ability.costs,[{itemId:"T1",quantity:35},{itemId:"SC",quantity:3000}]);
  assert.equal(matrix.status,"known");assert.equal(matrix.costScope,"iso-matrix-only");
  assert.deepEqual(matrix.costs,[{itemId:"ISO_T1",quantity:500},{itemId:"ISO_T2",quantity:500}]);
  assert.equal(matrix.prerequisite.characterLevel,85);
  assert.equal(reads.length,27);
});

test("production-shaped archived XP sources return known costs for levels 109→110 and 95→100 independently of stock",async()=>{
  const totalXp=Array(111).fill(0);
  Object.assign(totalXp,{95:2690090,96:2863690,100:3744490,109:6944490,110:7392490});
  const modules=[
    {xpReward:50,cost:[{item:{id:"CONSUMABLE_XPLVL20",name:"L1 Training Module"}},
      {item:{id:"SC",name:"Gold"},quantity:315}]},
    {xpReward:200,cost:[{item:{id:"CONSUMABLE_XPLVL40",name:"L2 Training Module"}},
      {item:{id:"SC",name:"Gold"},quantity:1250}]},
    {xpReward:800,cost:[{item:{id:"CONSUMABLE_XPLVL60",name:"L3 Training Module"}},
      {item:{id:"SC",name:"Gold"},quantity:5000}]},
    {xpReward:1600,cost:[{item:{id:"CONSUMABLE_XPLVL80",name:"L4 Training Module"}},
      {item:{id:"SC",name:"Gold"},quantity:10000}]}
  ];
  const curve=fixture(totalXp,{path:"/game/v1/upgradeData/characterLevelTotalXp",
    objectRun:"aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",pointerRun:"aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"});
  const costs=fixture(modules,{path:"/game/v1/upgradeData/characterXpCosts",
    objectRun:"aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",pointerRun:"bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee"});
  const values=new Map([...curve.values,...costs.values]);
  const bucket={get:async key=>{const text=values.get(key);return text===undefined?null:{size:new TextEncoder().encode(text).length,text:async()=>text};}};
  const response=await readPlannerUpgradeCosts(bucket,[
    {kind:"level",id:"RosterCharacterA",from:109,to:110},
    {kind:"level",id:"RosterCharacterB",from:95,to:100}
  ],now),body=await response.json();
  assert.equal(response.status,200);assert.deepEqual(body.results.map(row=>row.status),["known","known"]);
  assert.deepEqual(body.results.map(row=>row.xpRange),[
    {minimum:1,maximum:448000},{minimum:880801,maximum:1054400}
  ]);
  assert.deepEqual(body.results.map(row=>row.costs),[
    [{itemId:"CONSUMABLE_XPLVL20",quantity:8960},{itemId:"SC",quantity:2822400}],
    [{itemId:"CONSUMABLE_XPLVL20",quantity:21088},{itemId:"SC",quantity:6642720}]
  ]);
  assert.ok(body.results.every(row=>row.costQuality==="verified-upper-bound"&&row.status==="known"));
  assert.ok(body.results.every(row=>!Object.hasOwn(row,"stock")),"cost computation carries no stock assertion");
});

test("missing tier slots remain unknown instead of becoming a zero cost",()=>{
  const result=eventPlannerUpgradeCostInternals.gearTierCosts({gearTiers:{"1":{slots:[]}}},1,2);
  assert.deepEqual(result,{status:"unknown",reason:"tier-cost-unavailable"});
});

test("official ItemCost entries without quantity use the documented default of one",()=>{
  assert.deepEqual(eventPlannerUpgradeCostInternals.officialItemCosts([{item:{id:"DEFAULT_ONE"}}]),
    [{itemId:"DEFAULT_ONE",quantity:1}]);
});

test("G20 to G21 uses the six G20 pieces and does not require terminal G21 slots",async()=>{
  const tier21={gearTiers:{"20":{slots:Array.from({length:6},(_,i)=>({piece:{
    id:"GEAR_21_SLOT_"+i,flatCost:[{item:{id:"MAT_21"},...(i?{quantity:i+1}:{})}]
  }}))},"21":{stats:[1,2,3]}}};
  const source=fixture(tier21);
  const response=await readPlannerUpgradeCosts(source.bucket,[{id:"Hero",from:20,to:21}],now);
  const row=(await response.json()).results[0];
  assert.equal(response.status,200);assert.equal(row.status,"known");
  assert.equal(row.costQuality,"verified-upper-bound");
  assert.equal(row.costScope,"complete-tier-recipes");
  assert.deepEqual(row.costs,[{itemId:"MAT_21",quantity:21}]);

  const missing=eventPlannerUpgradeCostInternals.gearTierCosts(tier21,21,22);
  assert.deepEqual(missing,{status:"unknown",reason:"tier-cost-unavailable"});
});

test("verified equipped slots reduce only the current tier and make remaining recipes exact",()=>{
  const data={gearTiers:{"20":{slots:Array.from({length:6},(_,i)=>({level:75,piece:{
    id:"GEAR_SLOT_"+i,flatCost:[{item:{id:"MAT_"+i},quantity:i+1}]
  }}))},"21":{stats:[1]}}};
  const result=eventPlannerUpgradeCostInternals.gearTierCosts(data,20,21,
    [true,false,true,false,false,true],80);
  assert.equal(result.status,"known");assert.equal(result.costQuality,"exact");
  assert.equal(result.prerequisite.status,"met");assert.equal(result.prerequisite.characterLevel,75);
  assert.deepEqual(result.costs,[{itemId:"MAT_1",quantity:2},{itemId:"MAT_3",quantity:4},
    {itemId:"MAT_4",quantity:5}]);
  const tooLow=eventPlannerUpgradeCostInternals.gearTierCosts(data,20,21,
    [true,false,true,false,false,true],70);
  assert.equal(tooLow.prerequisite.status,"unmet");
  const unverified=eventPlannerUpgradeCostInternals.gearTierCosts({gearTiers:{
    "20":{slots:Array.from({length:6},(_,i)=>({piece:{id:"GEAR_"+i}}))}
  }},20,21,[true,false,false,false,false,false],90);
  assert.equal(unverified.status,"known");assert.equal(unverified.prerequisite.status,"unknown");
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
  const invalidSlots=await readPlannerUpgradeCosts(source.bucket,[{id:"Hero",from:1,to:2,gearSlots:[true]}],now);
  assert.equal(invalid.status,400);assert.equal(duplicate.status,400);assert.equal(invalidSlots.status,400);
  assert.equal(source.reads.length,0);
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

test("planner item references require matching verified archive IDs and never invent missing names",async()=>{
  const {readPlannerItemReferences}=await import("../src/event-planner-item-references.js");
  const source=fixture({id:"MAT_A",name:"Material A",icon:"https://assets.marvelstrikeforce.com/imgs/a.png"},
    {path:"/game/v1/items/MAT_A"});
  const response=await readPlannerItemReferences(source.bucket,["MAT_A","49"],now);
  const items=(await response.json()).items;
  assert.equal(items[0].name,"Material A");
  assert.equal(items[0].language,"source");
  assert.equal(items[1].status,"unknown");
  assert.equal((await readPlannerItemReferences(source.bucket,["../private"],now)).status,400);
  const mismatched=fixture({id:"OTHER",name:"Wrong"},{path:"/game/v1/items/49"});
  assert.equal((await (await readPlannerItemReferences(mismatched.bucket,["49"],now)).json()).items[0].status,"unknown");
});

test("a translated resource without an image can use its verified archived illustration",async()=>{
  const {readPlannerItemReferences}=await import("../src/event-planner-item-references.js");
  const source=fixture({id:"SC",name:"Gold",icon:"https://assets.marvelstrikeforce.com/imgs/gold.png"},
    {path:"/game/v1/items/SC"});
  const assets={fetch:async request=>{
    const name=new URL(request.url).pathname.split("/").at(-1);
    return Response.json(name==="progression-index.json"?{}:{SC:{id:"SC",names:{fr:"Or",en:"Gold"},image:null}});
  }};
  const result=await (await readPlannerItemReferences(source.bucket,["SC"],now,assets)).json();
  assert.equal(result.items[0].name,"Or");
  assert.equal(result.items[0].icon,"https://assets.marvelstrikeforce.com/imgs/gold.png");
});
