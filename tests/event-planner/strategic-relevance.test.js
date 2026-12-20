import test from "node:test";
import assert from "node:assert/strict";
import policy from "../../public/event-planner/data/strategic-policy.json" with {type:"json"};
import {buildStrategicProfiles,strategicAgeMonths,strategicRelevance,resourcePressure,strategicEconomicScore}
  from "../../public/event-planner/lib/strategic-relevance.js";
import {optimizeStrategicPlan} from "../../public/event-planner/lib/strategy-optimizer.js";

const now=new Date("2026-12-20T00:00:00Z");
const profile=(month,...modes)=>({date:{month,kind:"release"},modes:modes.map(mode=>({mode}))});
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<0.02,actual+" vs "+expected);

test("linear age, month precision, day precision and unknown dates",()=>{
  near(strategicRelevance(profile("2026-10","raid"),policy,now).score,83.333);
  near(strategicRelevance(profile("2026-10","war"),policy,now).score,75);
  near(strategicRelevance(profile("2026-10","battleworld"),policy,now).score,66.667);
  near(strategicRelevance(profile("2026-06","raid"),policy,now).score,50);
  near(strategicRelevance(profile("2026-03","raid"),policy,now).score,25);
  assert.equal(strategicRelevance(profile("2025-12","raid"),policy,now).score,0);
  assert.equal(strategicRelevance(profile("2026-12","crucible"),policy,now).score,70);
  const weekly=strategicRelevance({date:{month:"2026-12",date:"2026-12-13"},modes:[{mode:"crucible"}]},policy,now);
  assert.ok(weekly.score>68.4&&weekly.score<68.8);
  assert.equal(strategicAgeMonths({month:"2027-01"},now),null);
  assert.equal(strategicRelevance(profile(null,"raid"),policy,now).score,null);
});

test("observed kit changes do not become confirmed rework dates",()=>{
  const history={years:{2026:{individualReworks:[{characterId:"A",month:"2026-11",
    observedAt:"2026-11-07",confidence:"automated_observation"}]}}};
  const teams={items:[{active:true,mode:"Raids",team_name:"Team",fixed_characters:["A"]}]};
  const p=buildStrategicProfiles(history,teams,policy).get("A");
  const result=strategicRelevance(p,policy,now);
  assert.equal(result.score,null);
  assert.equal(result.observed,true);
});

test("current teams override history, reworks override releases, flexible members are not assigned",()=>{
  const history={years:{2026:{individualReleases:[{characterId:"A",month:"2026-01"},{characterId:"B",month:"2026-11"}],
    individualReworks:[{characterId:"A",month:"2026-10"}],teamEvents:[]}}};
  const teams={items:[{active:true,mode:"Épreuve cosmique",team_name:"Current",core_characters:["A"]},
    {active:true,mode:"Raids",team_name:"Other",fixed_characters:["B"],flex_items:[{name:"C"}]},
    {active:false,mode:"Raids",fixed_characters:["A"]}]};
  const p=buildStrategicProfiles(history,teams,policy,{characters:{A:["Raid"],C:["Guerre"]}});
  assert.equal(p.get("A").date.kind,"rework");
  assert.deepEqual(p.get("A").modes.map(m=>m.mode),["crucible"]);
  near(strategicRelevance(p.get("A"),policy,now).score,58.333);
  assert.equal(p.get("C").date,null);
  assert.equal(strategicRelevance(p.get("C"),policy,now).score,null);
  assert.equal(strategicRelevance(p.get("B"),policy,now).mode,"raid");
});

test("official replacement removes only the named team in its mode",()=>{
  const history={years:{2026:{individualReleases:[{characterId:"A",month:"2026-11"}],
    modeReplacements:[{evidence:"official",sourceIds:["official"],mode:"Raids",teamName:"Old",characterIds:["A"]},
      {evidence:"unverified",sourceIds:["x"],mode:"Guerre",teamName:"War",characterIds:["A"]}]}}};
  const teams={items:[{active:true,mode:"Raids",team_name:"Old",fixed_characters:["A"]},
    {active:true,mode:"Guerre",team_name:"War",fixed_characters:["A"]}]};
  const p=buildStrategicProfiles(history,teams,policy).get("A");
  assert.deepEqual(p.modes.map(m=>m.mode),["war"]);
});

test("a raid rotation only removes the bonus in its documented scope",()=>{
  const history={years:{2026:{individualReleases:[{characterId:"A",month:"2026-11"}]}}};
  const teams={items:[{active:true,mode:"Raids",team_name:"Insidious Six",fixed_characters:["A"]},
    {active:true,mode:"Guerre",team_name:"War",fixed_characters:["A"]}]};
  const replacements={modeReplacements:[{evidence:"official",mode:"Raids",teamName:"Insidious Six",
    scopeId:"trepidation-raid-high",effectiveDate:"2026-12-14",sourceIds:["official"]}]};
  const p=buildStrategicProfiles(history,teams,policy,null,replacements).get("A");
  assert.equal(strategicRelevance(p,policy,now).mode,"raid");
  assert.equal(strategicRelevance(p,policy,now,{raid:"trepidation-raid-high"}).mode,"war");
  assert.equal(strategicRelevance(p,policy,new Date("2026-12-10T00:00:00Z"),{raid:"trepidation-raid-high"}).mode,"raid");
});

test("resource pressure retains unknowns, free actions and independent resource pools",()=>{
  assert.equal(resourcePressure([{resource:"gold",quantity:20},{resource:"mat",quantity:2}],{gold:100,mat:4}),0.5);
  assert.equal(resourcePressure([{resource:"gold",quantity:1}],{}),null);
  assert.equal(resourcePressure([],{}),0);
  assert.equal(strategicEconomicScore(100,0,1),null);
  near(strategicEconomicScore(80,0.25,1),90);
});

const event={id:"e",name:"Event",currentPoints:0,currentTier:0,endTime:2000,tiers:[{tier:1,goal:10}]};
function run(rows,extra={}){
  return optimizeStrategicPlan({now:1000,events:[event],targets:{e:1},stock:{gold:10000000},
    resourceMeta:{gold:{}},strategicPolicy:policy,criterion:"efficiency",
    options:rows.map(([id,score,cost])=>({id,kind:"upgrade",maxUses:1,gains:{e:10},
      presentation:{character:{id}},strategic:{score},costs:[{resource:"gold",quantity:cost}]})),...extra});
}
test("reference case 1 favors a recent raid",()=>{
  assert.equal(run([["raid",83.33,2000000],["crucible",68.54,1300000],["old",0,1000000]]).strategies[0].selected[0].id,"raid");
});
test("reference case 2 favors war",()=>{
  assert.equal(run([["raid",83.33,10000000],["war",81,3000000],["crucible",68.54,1000000]]).strategies[0].selected[0].id,"war");
});
test("reference case 3 follows the formula, which gives Crucible a 0.21 point lead",()=>{
  const r=run([["raid",83.33,10000000],["war",75,5000000],["battleworld",73.33,2000000],["crucible",68.54,1000000]]);
  assert.equal(r.strategies[0].selected[0].id,"crucible");
  const battle=r.strategies.find(s=>s.selected[0].id==="battleworld");
  near(r.strategies[0].arbitration.finalScore-battle.arbitration.finalScore,0.21);
});
test("free actions, impossible stocks and unnecessary upgrades cannot be overridden by strategy",()=>{
  const r=run([["free",0,0],["expensive",100,9000000],["impossible",100,11000000]]);
  assert.equal(r.strategies[0].selected[0].id,"free");
  assert.ok(r.strategies.every(s=>!s.selected.some(c=>c.id==="impossible")&&s.selected.length===1));
});
test("shared upgrades cost once and do not multiply strategic scores",()=>{
  const r=run([],{events:[event,{...event,id:"f"}],targets:{e:1,f:1},options:[
    {id:"shared",kind:"upgrade",maxUses:1,gains:{e:10,f:10},presentation:{character:{id:"A"}},
      strategic:{score:80},costs:[{resource:"gold",quantity:100}]},
    {id:"extra",kind:"upgrade",maxUses:1,gains:{e:10},presentation:{character:{id:"B"}},
      strategic:{score:100},costs:[{resource:"gold",quantity:100}]}]});
  assert.deepEqual(r.strategies[0].selected.map(x=>x.id),["shared"]);
  assert.equal(r.strategies[0].arbitration.strategicScore,80);
  assert.equal(r.strategies[0].costs[0].quantity,100);
});
