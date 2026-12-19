import test from "node:test";
import assert from "node:assert/strict";
import {selectCostCandidates} from "../../public/event-planner/lib/candidate-selection.js";
import {buildStrategicOptimization} from "../../public/event-planner/lib/strategy-model.js";
import {optimizeStrategicPlan} from "../../public/event-planner/lib/strategy-optimizer.js";
import {createSubjectResolver} from "../../public/event-planner/lib/subjects.js";
import {analyzeMilestoneEvent} from "../../public/event-planner/lib/event-analysis.js";

const now=1800000000;
const analysis=(id,points,tiers)=>({supported:true,event:{id,name:id,points,progressState:"available",endTime:now+864000},
  tiers:tiers.map(([tier,goal])=>({tier,goal,rewards:[]})),actions:[],groups:[],strategyLevers:[],uncappedResources:[]});

test("small target gaps rank affordable and near alternatives among 879 candidates",()=>{
  const row=analysis("decree",896000,[[60,900000],[61,1000000]]);
  row.strategyLevers=Array.from({length:879},(_,i)=>({kind:"level",character:{id:"C"+i},from:100,to:101,
    steps:1,uncappedPoints:i===878?10000:75000,unlockedActions:[]}));
  const selected=selectCostCandidates([{analysis:row}],{targets:{decree:60},limit:72,
    keyFor:l=>l.character.id,getCost:l=>l.character.id==="C878"?{status:"known",costs:[{itemId:"SC",quantity:2}]}:null,
    stockFor:()=>({quantity:10})});
  assert.equal(selected.total,879);
  assert.ok(selected.keys.includes("C878"));
  assert.equal(selected.keys.length,72);
  assert.deepEqual(selected,selectCostCandidates([{analysis:row}],{targets:{decree:60},limit:72,
    keyFor:l=>l.character.id,getCost:l=>l.character.id==="C878"?{status:"known",costs:[{itemId:"SC",quantity:2}]}:null,
    stockFor:()=>({quantity:10})}));
});

test("Décret de Fatalis: reaching 900000 prefers economical routes over a 75000-point upgrade",()=>{
  const result=optimizeStrategicPlan({now,events:[{id:"decree",currentPoints:882500,endTime:now+1000,
    tiers:[{tier:60,goal:900000},{tier:61,goal:1000000}]}],targets:{decree:60},
    stock:{SC:6000000,HC:20},options:[
      {id:"daily",kind:"action",maxUses:1,gains:{decree:13500}},
      {id:"gear",kind:"upgrade",maxUses:1,gains:{decree:75000},costs:[{resource:"SC",quantity:6000000}]},
      {id:"cores",kind:"spend",maxUses:20,gainRows:[{eventId:"decree",pointsPerUse:250,capPoints:5000}],
        costsPerUse:[{resource:"HC",quantity:1}]}]});
  assert.equal(result.strategies[0].events[0].targetReached,true);
  assert.ok(result.strategies[0].costs.every(c=>c.resource!=="SC"));
  assert.equal(result.strategies[0].costs.find(c=>c.resource==="HC").quantity,16);
});

test("unknown stock produces a separate conditional strategy; budgets constrain it",()=>{
  const row=analysis("event",0,[[1,10]]);
  row.strategyLevers=[{kind:"gearTier",character:{id:"A"},from:20,to:21,uncappedPoints:10,unlockedActions:[]}];
  const args={analyses:[row],targets:{event:1},now,getCost:()=>({status:"known",costQuality:"exact",
    costs:[{itemId:"MAT",quantity:5}],prerequisite:{status:"met"}}),stockFor:()=>null};
  const result=buildStrategicOptimization(args);
  assert.equal(result.strategies.length,0);
  assert.equal(result.conditionalStrategies[0].missingStocks[0].quantity,5);
  assert.equal(buildStrategicOptimization({...args,budgets:{MAT:4}}).conditionalStrategies.length,0);
  assert.equal(buildStrategicOptimization({...args,stockFor:()=>({quantity:0})}).conditionalStrategies.length,0);
});

test("an unknown core balance produces a conditional spending route, respecting the budget",()=>{
  const row=analysis("decree",896000,[[60,900000]]);
  row.uncappedResources=[{index:0,resource:"cores",pointsPerUnit:250}];
  const args={analyses:[row],targets:{decree:60},now,stockFor:()=>null,
    resourceFor:key=>key==="cores"?{itemId:"HC",label:"Noyaux"}:null};
  const result=buildStrategicOptimization(args);
  assert.equal(result.strategies.length,0);
  assert.equal(result.unknown.stock,1);
  assert.deepEqual(result.conditionalStrategies[0].missingStocks,[{resource:"HC",quantity:16}]);
  const limited=buildStrategicOptimization({...args,budgets:{HC:8}});
  assert.ok(limited.conditionalStrategies.every(s=>s.costs.every(c=>c.resource!=="HC"||c.quantity<=8)));
});

test("official trait names and multiple independently identified characters resolve generically",()=>{
  const resolve=createSubjectResolver({characters:[{id:"A",nameEn:"Alpha"},{id:"B",nameEn:"Beta"}],
    traits:[{id:"ExampleAcolyte",name:"EXAMPLE ACOLYTE"}]});
  assert.deepEqual(resolve({type:"named",name:"Example Acolyte"}),{type:"trait",traitId:"ExampleAcolyte",team:false});
  assert.deepEqual(resolve({type:"named",name:"Alpha and Beta"}),{type:"characters",ids:["A","B"]});
  assert.equal(resolve({type:"named",name:"Alpha and Unknown"}).type,"unknown");
});

test("a completed reliable counter remains done even when the objective is not recognized",()=>{
  const event={id:"e",endTime:now+86400,milestone:{scoring:{methods:[],cappedScorings:[
    {cap:25000,soFar:25000,methods:[{description:"Unrecognized scoring condition",points:5000}]}]},
    brackets:[{id:"default",objective:{progress:{points:25000},tiers:{1:{goal:25000}}}}]}};
  const result=analyzeMilestoneEvent({eventEn:event,eventFr:event,now});
  assert.equal(result.actions[0].status,"done");
  assert.equal(result.actions[0].remaining,0);
  assert.equal(result.unparsed.length,0);
});

test("conditional phase projections only include strategies using a counter with unknown progress",()=>{
  const row=analysis("command",137,[[19,140]]);
  const character={id:"A",name:"Alpha"};
  const fight={kind:"fight",mode:"blitz",modes:["blitz"],character,subject:{type:"character"},
    pointsPerAction:1,cap:5,phasePoints:3,reason:null};
  row.actions=[{...fight,index:0,status:"unknown",remaining:null}];
  row.groups=[{actions:[0]}];
  const result=buildStrategicOptimization({analyses:[row],targets:{command:19},now});
  assert.equal(result.strategies.length,0);
  assert.equal(result.unknownProgressStrategies[0].events[0].pointsAfter,140);
  assert.equal(result.unknownProgressOptions.find(o=>o.id===result.unknownProgressStrategies[0].selected[0].id).presentation.conditionalProgress,true);
  row.actions.push({...fight,index:1,status:"doable",remaining:5,fightsLeft:5});
  row.groups[0].actions.push(1);
  const known=buildStrategicOptimization({analyses:[row],targets:{command:19},now});
  assert.equal(known.unknownProgressStrategies.length,0);
});
