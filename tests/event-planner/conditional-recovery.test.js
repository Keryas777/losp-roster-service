import test from "node:test";
import assert from "node:assert/strict";
import {selectCostCandidates} from "../../public/event-planner/lib/candidate-selection.js";
import {buildStrategicOptimization} from "../../public/event-planner/lib/strategy-model.js";
import policy from "../../public/event-planner/data/strategic-policy.json" with {type:"json"};

const now=1_900_000_000;
const lever=(id,kind,points)=>({kind,character:{id,name:id},from:kind==="level"?99:20,
  to:kind==="level"?100:21,steps:1,uncappedPoints:points,unlockedActions:[]});
function fatalis(){
  return {supported:true,event:{id:"doom",name:"Décret de Fatalis",points:1077500,
    currentTier:61,progressState:"available",endTime:now+8*86400},
    tiers:[{tier:62,goal:1100000,rewards:[]}],
    actions:[{index:0,kind:"login",status:"doable",pointsPerAction:1500,remaining:10500,
      remainingActions:7,loginResetWindows:7,fightsLeft:7}],
    groups:[{actions:[0]}],uncappedResources:[{index:1,resource:"CORE",pointsPerUnit:20}],
    strategyLevers:Array.from({length:875},(_,i)=>lever("C"+String(i).padStart(3,"0"),
      i%2?"level":"gearTier",i%2?10000:75000))};
}
const getCost=l=>({status:"known",costQuality:"exact",prerequisite:{status:"met"},
  costs:[{itemId:l.kind==="level"?"XP":"MAT",quantity:l.character.id==="C873"?2:100}]});
const resourceFor=id=>id==="CORE"?{itemId:"HC",label:"Noyaux de puissance"}:null;
const stockFor=id=>id==="HC"?{quantity:600}:null;
const run=row=>buildStrategicOptimization({analyses:[row],targets:{doom:62},now,getCost,stockFor,resourceFor,
  strategicPolicy:policy,strategicFor:id=>({score:id==="C873"?80:0})});

test("all 875 candidates are priced before deterministic reduction, including a late economical candidate",()=>{
  const row=fatalis();let calls=0;
  const args={targets:{doom:62},freeGains:{doom:10500},keyFor:l=>l.character.id,
    getCost:l=>{calls++;return getCost(l);},stockFor:()=>({quantity:1000}),
    strategicFor:id=>({score:id==="C873"?80:0}),limit:72};
  const selected=selectCostCandidates([{analysis:row}],args);
  assert.equal(calls,875);
  assert.equal(selected.evaluated,875);
  assert.ok(selected.keys.includes("C873"));
  row.strategyLevers.reverse();calls=0;
  assert.deepEqual(selectCostCandidates([{analysis:row}],args).keys,selected.keys);
  assert.equal(calls,875);
});

test("solo reaches 62 with daily logins and 600 cores, even with hundreds of unknown upgrade stocks",()=>{
  const row=fatalis();
  // The actual UI reduces upgrades only after pricing. Use that same shortlist.
  const selected=selectCostCandidates([{analysis:row}],{targets:{doom:62},freeGains:{doom:10500},
    keyFor:l=>l.character.id,getCost,stockFor:()=>null,limit:72});
  row.strategyLevers=row.strategyLevers.filter(l=>selected.keys.includes(l.character.id));
  const result=run(row),plan=result.strategies[0];
  assert.ok(plan?.events[0].targetReached);
  assert.equal(plan.events[0].pointsAfter,1100000);
  assert.ok(plan.selected.some(c=>c.id==="spend:HC"&&c.uses===600));
  assert.ok(plan.selected.every(c=>c.kind!=="upgrade"));
});

test("unknown stock exposes a target-reaching conditional plan in solo and shares upgrades globally",()=>{
  const a=fatalis(),b={...fatalis(),event:{...fatalis().event,id:"other",name:"Autre"},
    tiers:[{tier:62,goal:1100000,rewards:[]}]};
  for(const row of [a,b]){
    row.uncappedResources=[];
    row.strategyLevers=[lever("Recent","level",10000)];
    row.tiers=[{tier:62,goal:1098000,rewards:[]}];
  }
  const args={analyses:[a,b],targets:{doom:62,other:62},now,getCost,stockFor:()=>null,
    strategicPolicy:policy,strategicFor:()=>({score:75})};
  const result=buildStrategicOptimization(args);
  assert.equal(result.strategies[0].events[0].targetReached,false);
  const plan=result.conditionalStrategies.find(s=>s.events.every(e=>e.targetReached));
  assert.ok(plan);
  assert.equal(plan.selected.filter(c=>c.kind==="upgrade").length,1);
  assert.deepEqual(plan.missingStocks,[{resource:"XP",quantity:100}]);
  assert.equal(buildStrategicOptimization({...args,budgets:{XP:99}}).conditionalStrategies.length,0);
});

test("late standalone spend and upgrade survive a tiny combination budget",()=>{
  const result=run(fatalis());
  assert.ok(result.strategies[0].events[0].targetReached);
  assert.ok(result.strategies[0].selected.some(c=>c.id==="spend:HC"));
});

test("unknown stock cannot create a fictitious economic bonus",()=>{
  const row=fatalis();row.uncappedResources=[];row.actions=[];row.groups=[];row.tiers[0].goal=1089500;
  row.strategyLevers=[lever("Recent","level",12000)];
  const result=run(row),plan=result.conditionalStrategies[0];
  assert.ok(plan?.events[0].targetReached);
  assert.equal(plan.arbitration.pressure,null);
  assert.equal(plan.arbitration.finalScore,null);
  assert.deepEqual(plan.missingStocks,[{resource:"XP",quantity:100}]);
});

test("all four saved preferences and the default retain a target-reaching plan",()=>{
  for(const criterion of ["strategic","points","steps","efficiency","feasible"]){
    const row=fatalis();row.strategyLevers=[];
    const result=buildStrategicOptimization({analyses:[row],targets:{doom:62},now,stockFor,resourceFor,
      strategicPolicy:policy,criterion});
    assert.ok(result.strategies[0]?.events[0].targetReached,criterion);
    assert.ok(result.strategies[0].selected.some(c=>c.id==="spend:HC"),criterion);
  }
});
