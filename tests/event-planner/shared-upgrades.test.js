import test from "node:test";
import assert from "node:assert/strict";
import { assessUpgradeFeasibility, normalizeInventoryQuantity, resolveYellowStarShardCost, sharedUpgradeRecommendations } from "../../public/event-planner/lib/shared-upgrades.js";

const now=1_800_000_000;
const characters=[{id:"CaptainAmerica",nameEn:"Captain America",nameFr:"Captain America",portrait:null,traits:[]}];
const roster=[{id:"CaptainAmerica",activeYellow:7,activeRed:0,gearTier:20,level:90,iso8:{active:"raider",raider:10}}];
function event(id,name,threshold,points,extra={}){
  return {id,name,type:"milestone",startTime:now-3600,endTime:now+86400,...extra,
    milestone:{scoring:{methods:[{description:`Upgrade any character to Gear Tier ${threshold}`,points}],cappedScorings:[]},
      brackets:[{objective:{progress:{points:0,completedTier:0,claimableTiers:[]},tiers:{}}}]}};
}
const pair=en=>({en,fr:en});
function isoEvent(id,name){
  return {id,name,type:"milestone",startTime:now-3600,endTime:now+86400,
    milestone:{scoring:{methods:[{description:"Upgrade any character to T3 Level 1 Iso-8",points:25}],cappedScorings:[]},
      brackets:[{objective:{progress:{points:0,completedTier:0,claimableTiers:[]},tiers:{}}}]}};
}

test("yellow-star costs become exact only with the official character shard ID and an explicit inventory row",()=>{
  const partial={kind:"yellowStars",status:"known",costQuality:"partial",costs:[{itemId:"SC",quantity:1000}],
    shardRange:{minimum:0,maximum:135}};
  const absent=resolveYellowStarShardCost(partial,{shardItemId:"SHARD_HERO",inventory:{SC:5000}});
  assert.equal(absent.costQuality,"partial","missing personal shard rows remain unknown");
  const exact=resolveYellowStarShardCost(partial,{shardItemId:"SHARD_HERO",inventory:{SC:5000,SHARD_HERO:100}});
  assert.equal(exact.costQuality,"exact");assert.deepEqual(exact.shardRange,{minimum:35,maximum:35});
  assert.deepEqual(exact.costs,[{itemId:"SC",quantity:1000},{itemId:"SHARD_HERO",quantity:35}]);
  const stockFor=id=>({quantity:id==="SC"?1000:id==="SHARD_HERO"?35:null});
  assert.equal(assessUpgradeFeasibility({kind:"yellowStars",from:5,to:6,cost:exact,stockFor}),"available");
  assert.equal(assessUpgradeFeasibility({kind:"yellowStars",from:5,to:6,cost:exact,
    stockFor:id=>({quantity:id==="SC"?1000:0})}),"short","an explicitly known zero balance proves the exact shortfall");
  const heldEnough=resolveYellowStarShardCost(partial,{shardItemId:"SHARD_HERO",inventory:{SC:5000,SHARD_HERO:200}});
  assert.deepEqual(heldEnough.shardRange,{minimum:0,maximum:0});
  assert.deepEqual(heldEnough.costs,[{itemId:"SC",quantity:1000}]);
  assert.equal(resolveYellowStarShardCost(partial,{shardItemId:"SHARD_HERO",inventory:{SHARD_HERO:null}}).costQuality,"partial");
});

test("inventory quantities preserve explicit zero but reject absent, null, fractional, and negative values",()=>{
  assert.equal(normalizeInventoryQuantity(0),0);
  assert.equal(normalizeInventoryQuantity("0"),0);
  for(const value of [undefined,null,"",NaN,1.5,-1,"not-a-number"])
    assert.equal(normalizeInventoryQuantity(value),null,String(value));
});

test("shared upgrades combine the same personal action across active events without implying affordability",()=>{
  const result=sharedUpgradeRecommendations({
    events:[pair(event("event-21","First Event",21,50)),pair(event("event-22","Second Event",22,100))],
    roster,characters,now
  });
  assert.equal(result.length,1);
  assert.deepEqual({kind:result[0].kind,from:result[0].from,to:result[0].to,steps:result[0].steps,points:result[0].points,
    eventCount:result[0].eventCount,costStatus:result[0].costStatus},
  {kind:"gearTier",from:20,to:22,steps:2,points:150,eventCount:2,costStatus:"unknown"});
  assert.deepEqual(result[0].eventGains.map(item=>[item.name,item.points]),[["First Event",50],["Second Event",100]]);
});

test("shared upgrade projection ignores expired, future, and command-center wrapper events",()=>{
  const activeA=event("a","A",21,50),activeB=event("b","B",21,60);
  const expired=event("expired","Expired",21,500,{endTime:now});
  const future=event("future","Future",21,500,{startTime:now+1});
  const wrapper=event("wrapper","Wrapper",21,500,{locationHints:["lohub_wrapper"]});
  const result=sharedUpgradeRecommendations({events:[activeA,activeB,expired,future,wrapper].map(pair),roster,characters,now});
  assert.equal(result.length,1);
  assert.equal(result[0].points,110);
  assert.deepEqual(result[0].eventGains.map(item=>item.id),["a","b"]);
});

test("a single-event upgrade stays in the event plan and is not labeled as shared",()=>{
  assert.deepEqual(sharedUpgradeRecommendations({events:[pair(event("one","One",21,50))],roster,characters,now}),[]);
});

test("player priority changes shared recommendation ranking without changing projected gains",()=>{
  const events=[
    pair(event("event-21a","First Event A",21,50)),pair(event("event-21b","First Event B",21,50)),
    pair(event("event-22a","Second Event A",22,10)),pair(event("event-22b","Second Event B",22,10)),
  ];
  const points=sharedUpgradeRecommendations({events,roster,characters,now});
  const steps=sharedUpgradeRecommendations({events,roster,characters,now,priority:"steps"});
  const efficient=sharedUpgradeRecommendations({events,roster,characters,now,priority:"efficiency"});
  assert.deepEqual(points.map(item=>[item.to,item.points]),[[22,120],[21,100]]);
  assert.deepEqual(steps.map(item=>[item.to,item.points]),[[21,100],[22,120]]);
  assert.deepEqual(efficient.map(item=>[item.to,item.points]),[[21,100],[22,120]]);
  const feasible=sharedUpgradeRecommendations({events,roster,characters,now,priority:"feasible",
    costs:new Map([["CaptainAmerica|20|21",{status:"known",costQuality:"exact",prerequisite:{status:"met"},costs:[{itemId:"piece-a",quantity:3}]}],
      ["CaptainAmerica|20|22",{status:"known",costQuality:"verified-upper-bound",prerequisite:{status:"met"},costs:[{itemId:"piece-b",quantity:2}]}]]),
    stockFor:id=>id==="piece-a"?{quantity:3}:{quantity:1}});
  assert.deepEqual(feasible.map(item=>[item.to,item.feasibility]),[[21,"available"],[22,"unknown"]]);
});

test("gear affordability is exact only when the full recipe is covered; partial slot state stays unknown",()=>{
  const costs=new Map([
    ["CaptainAmerica|20|21",{status:"known",costQuality:"exact",prerequisite:{status:"met"},costs:[{itemId:"piece-a",quantity:3}]}],
    ["Rogue|18|19",{status:"known",costQuality:"exact",prerequisite:{status:"met"},costs:[{itemId:"piece-b",quantity:2}]}],
    ["BlackWidow|19|20",{status:"unknown",costs:[]}],
  ]);
  const stockFor=id=>id==="piece-a"?{quantity:4}:id==="piece-b"?{quantity:1}:null;
  assert.equal(assessUpgradeFeasibility({kind:"gearTier",characterId:"CaptainAmerica",from:20,to:21,costs,stockFor}),"available");
  assert.equal(assessUpgradeFeasibility({kind:"gearTier",characterId:"Rogue",from:18,to:19,costs,stockFor}),"short");
  assert.equal(assessUpgradeFeasibility({kind:"gearTier",characterId:"BlackWidow",from:19,to:20,costs,stockFor}),"unknown");
  assert.equal(assessUpgradeFeasibility({kind:"iso8",characterId:"CaptainAmerica",from:10,to:11,costs,stockFor}),"unknown");
  costs.set("CaptainAmerica|20|21",{status:"known",costs:[{itemId:"piece-a",quantity:NaN}]});
  assert.equal(assessUpgradeFeasibility({kind:"gearTier",characterId:"CaptainAmerica",from:20,to:21,costs,stockFor}),"unknown");
});

test("ISO-8 class-only costs never report the complete upgrade as feasible",()=>{
  const costs=new Map([
    ["CaptainAmerica|iso|raider|10|11",{status:"known",costScope:"combat-class-only",costs:[{itemId:"ISO8-TIER-0-CURRENCY",quantity:5000}]}]
  ]);
  const events=[isoEvent("iso-a","ISO A"),isoEvent("iso-b","ISO B")].map(pair);
  const recommendations=sharedUpgradeRecommendations({events,roster,characters,now,costs,
    isoClassFor:()=> "raider",stockFor:(id,kind)=>id==="ISO8-TIER-0-CURRENCY"&&kind==="iso"?{quantity:5000}:null});
  assert.equal(recommendations.length,1);
  assert.deepEqual({kind:recommendations[0].kind,from:recommendations[0].from,to:recommendations[0].to,
    feasibility:recommendations[0].feasibility,points:recommendations[0].points},
  {kind:"iso",from:10,to:11,feasibility:"unknown",points:50});
  assert.equal(assessUpgradeFeasibility({kind:"iso",characterId:"CaptainAmerica",isoClass:"raider",
    from:10,to:11,costs,stockFor:()=>null}),"unknown");
});

test("official cost families distinguish exact feasibility from covered bounds and missing prerequisites",()=>{
  const stockFor=(id)=>({quantity:id==="SC"?2_000:50});
  assert.equal(assessUpgradeFeasibility({kind:"ability",characterId:"CaptainAmerica",ability:"basic",from:1,to:3,
    cost:{status:"known",costQuality:"exact",prerequisite:{status:"met"},
      costs:[{itemId:"ABILITY_MATERIAL",quantity:20}]},stockFor}),"available");
  assert.equal(assessUpgradeFeasibility({kind:"ability",characterId:"CaptainAmerica",ability:"basic",from:1,to:3,
    cost:{status:"known",costQuality:"exact",prerequisite:{status:"unknown"},
      costs:[{itemId:"ABILITY_MATERIAL",quantity:20}]},stockFor}),"covered");
  assert.equal(assessUpgradeFeasibility({kind:"ability",characterId:"CaptainAmerica",ability:"basic",from:1,to:3,
    cost:{status:"known",costQuality:"exact",prerequisite:{status:"unmet"},
      costs:[{itemId:"ABILITY_MATERIAL",quantity:20}]},stockFor}),"blocked");
  assert.equal(assessUpgradeFeasibility({kind:"ability",characterId:"CaptainAmerica",ability:"basic",from:1,to:3,
    cost:{status:"known",costQuality:"exact",prerequisite:{status:"met"},
      costs:[{itemId:"ABILITY_MATERIAL",quantity:100}]},stockFor}),"short");
  assert.equal(assessUpgradeFeasibility({kind:"level",characterId:"CaptainAmerica",from:80,to:90,
    cost:{status:"known",costQuality:"verified-upper-bound",costs:[{itemId:"TRAINING_MODULE",quantity:10}]},
    stockFor:()=>({quantity:10})}),"covered","unknown XP remainder and player-level cap prevent a full feasibility claim");
  assert.equal(assessUpgradeFeasibility({kind:"level",characterId:"CaptainAmerica",from:80,to:90,
    cost:{status:"known",costQuality:"verified-upper-bound",costs:[{itemId:"TRAINING_MODULE",quantity:10}]},
    stockFor:()=>({quantity:2})}),"unknown","a shortfall against the upper bound does not prove insufficiency");
  assert.equal(assessUpgradeFeasibility({kind:"yellowStars",characterId:"CaptainAmerica",from:5,to:6,
    cost:{status:"known",costQuality:"partial",shardRange:{minimum:0,maximum:200},
      costs:[{itemId:"SC",quantity:1_000}]},stockFor:()=>({quantity:2_000})}),"covered");
  assert.equal(assessUpgradeFeasibility({kind:"yellowStars",characterId:"CaptainAmerica",from:5,to:6,
    cost:{status:"known",costQuality:"partial",shardRange:{minimum:0,maximum:200},
      costs:[{itemId:"SC",quantity:1_000}]},stockFor:()=>({quantity:0})}),"unknown",
    "an exact gold shortfall cannot resolve unknown character shards or future resource actions");
});

function abilityEvent(id,name,ability,threshold,points){
  return {id,name,type:"milestone",startTime:now-3600,endTime:now+86400,
    milestone:{scoring:{methods:[{description:`Upgrade any character's ${ability} ability to Level ${threshold}`,points}],cappedScorings:[]},
      brackets:[{objective:{progress:{points:0,completedTier:0,claimableTiers:[]},tiers:{}}}]}};
}

test("shared ability recommendations keep separate ability types and use their official costs",()=>{
  const enrichedRoster=[{...roster[0],basic:1,special:1}];
  const events=[
    pair(abilityEvent("basic-a","Basic A","basic",3,50)),
    pair(abilityEvent("basic-b","Basic B","basic",3,60)),
    pair(abilityEvent("special-a","Special A","special",3,100)),
  ];
  const recs=sharedUpgradeRecommendations({events,roster:enrichedRoster,characters,now,
    costFor:target=>target.ability==="basic"?{status:"known",costQuality:"exact",
      prerequisite:{status:"met"},costs:[{itemId:"BASIC_MAT",quantity:15}]}:null,
    stockFor:id=>id==="BASIC_MAT"?{quantity:15}:null});
  assert.equal(recs.length,1);
  assert.deepEqual({kind:recs[0].kind,ability:recs[0].ability,points:recs[0].points,
    eventCount:recs[0].eventCount,feasibility:recs[0].feasibility},
  {kind:"ability",ability:"basic",points:110,eventCount:2,feasibility:"available"});
});
