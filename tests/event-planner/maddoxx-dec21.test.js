import test from "node:test";
import assert from "node:assert/strict";
import {requirementFacts,analyzeMilestoneEvent} from "../../public/event-planner/lib/event-analysis.js";
import {buildStrategicOptimization} from "../../public/event-planner/lib/strategy-model.js";
import {optimizeStrategicPlan} from "../../public/event-planner/lib/strategy-optimizer.js";
import {gearResourceRoutes} from "../../public/event-planner/lib/gear-resources.js";
import {eventPlannerUpgradeCostInternals} from "../../src/event-planner-upgrade-costs.js";

const now=1800000000;
const character={id:"Bastion",nameFr:"Bastion",nameEn:"Bastion",traits:["Mutant"]};
test("character facts remain known independently of counters and unknown values",()=>{
  assert.deepEqual(requirementFacts({activeYellow:3,gearTier:19,activeRed:0},
    {yellowStars:7,gearTier:21,redStars:2,level:100}),[
    {code:"yellowStars",have:3,need:7,missing:4,status:"unmet"},
    {code:"redStars",have:0,need:2,missing:2,status:"unmet"},
    {code:"gearTier",have:19,need:21,missing:2,status:"unmet"},
    {code:"level",have:null,need:100,missing:null,status:"unknown"}]);
  assert.equal(requirementFacts({activeYellow:7},{yellowStars:7},false)[0].status,"unknown");
});
test("named objective exposes roster facts even with unknown progress and preserves saturated completion",()=>{
  const make=soFar=>({id:"fatalis",type:"milestone",startTime:now-10,endTime:now+86400,
    milestone:{type:"solo",scoring:{methods:[],cappedScorings:[{cap:20,...(soFar===undefined?{}:{soFar}),
      methods:[{description:"Play Blitz with Bastion at 7 Yellow Stars",points:5}]}]},
      brackets:[{id:"default",objective:{progress:{points:0,completedTier:0},tiers:{1:{goal:10}}}}]}});
  const analyze=n=>analyzeMilestoneEvent({eventEn:make(n),eventFr:make(n),characters:[character],
    roster:[{id:"Bastion",activeYellow:3,gearTier:19}],now});
  const unknown=analyze(undefined).actions[0];
  assert.equal(unknown.requirementDetails[0].have,3);
  assert.equal(unknown.requirementDetails[0].missing,4);
  assert.equal(analyze(20).actions[0].status,"done");
});
test("Fatalis reference keeps free actions and reaches 62 with 675 conditional power cores",()=>{
  const event={id:"fatalis",supported:true,event:{id:"fatalis",name:"Décret de Fatalis",
    points:1077500,currentTier:61,progressState:"available",endTime:now+86400*7},
    tiers:[{tier:62,goal:1100000},{tier:63,goal:1150000}],levers:[],groups:[],
    actions:[{index:0,kind:"login",status:"doable",remaining:9000,pointsPerAction:1500,
      remainingActions:6,loginResetWindows:6}],uncappedResources:[{index:1,resource:"CORE",pointsPerUnit:20}]};
  const result=buildStrategicOptimization({analyses:[event],targets:{fatalis:62},now,
    resourceFor:key=>key==="CORE"?{itemId:"HC",label:"noyaux de puissance"}:null});
  const plan=result.conditionalStrategies.find(s=>s.events[0].targetReached);
  assert.ok(plan);
  assert.equal(plan.events[0].freePoints,9000);
  assert.equal(plan.events[0].pointsAfter,1100000);
  assert.equal(plan.costs.find(c=>c.resource==="HC").quantity,675);
  const upgrade=optimizeStrategicPlan({now,events:[{id:"fatalis",currentPoints:1077500,
    freePoints:9000,endTime:now+86400,tiers:event.tiers}],targets:{fatalis:62},
    stock:{MAT:10},options:[{id:"gear",kind:"upgrade",maxUses:1,gains:{fatalis:75000},costs:[{resource:"MAT",quantity:10}]}]});
  assert.equal(upgrade.strategies[0].events[0].pointsAfter,1161500);
  assert.equal(upgrade.strategies[0].events[0].reachedTier,63);
});
test("additional actual tiers survive comparison with a cheaper single-tier upgrade",()=>{
  const result=optimizeStrategicPlan({now,events:[{id:"e",currentPoints:0,endTime:now+100,
    tiers:[{tier:1,goal:10},{tier:2,goal:20}]}],targets:{e:1},stock:{MAT:10},
    options:[{id:"small",kind:"upgrade",maxUses:1,gains:{e:10},costs:[{resource:"MAT",quantity:1}]},
      {id:"large",kind:"upgrade",maxUses:1,gains:{e:20},costs:[{resource:"MAT",quantity:10}]}]});
  assert.equal(result.strategies[0].events[0].reachedTier,2);
  assert.ok(result.strategies.some(s=>s.events[0].reachedTier===1));
});
test("gear recipes deduct installed pieces once and consume finished inventory before flattened components",()=>{
  const slots=Array.from({length:6},(_,i)=>({level:90,piece:{id:"PIECE_"+i,
    flatCost:[{item:{id:"MAT"},quantity:100},{item:{id:"RARE"},quantity:2}]}}));
  const raw=eventPlannerUpgradeCostInternals.gearTierCosts({gearTiers:{19:{slots},20:{slots}}},19,21,
    [true,false,false,false,false,false],90);
  assert.equal(raw.gearPieces.length,11);
  const cost=gearResourceRoutes(raw,id=>id==="PIECE_1"?{quantity:1}:null);
  assert.equal(cost.costs.find(c=>c.itemId==="PIECE_1").quantity,1);
  assert.equal(cost.costs.find(c=>c.itemId==="MAT").quantity,1000);
  assert.equal(cost.costs.find(c=>c.itemId==="RARE").quantity,20);
  assert.equal(raw.costs.find(c=>c.itemId==="MAT").quantity,1100);
});
test("shared stock cannot be spent twice across upgrades",()=>{
  const result=optimizeStrategicPlan({now,events:[{id:"e",currentPoints:0,endTime:now+100,tiers:[{tier:1,goal:20}]}],
    targets:{e:1},stock:{MAT:1},options:["A","B"].map(id=>({id,kind:"upgrade",maxUses:1,gains:{e:10},
      costs:[{resource:"MAT",quantity:1}]}))});
  assert.equal(result.strategies[0].events[0].targetReached,false);
  assert.equal(result.strategies[0].costs[0].quantity,1);
});
test("verified intermediate stock replaces its raw recipe without double counting",()=>{
  const cost={status:"known",costs:[{itemId:"RAW",quantity:12}],gearPieces:[
    {itemId:"GEAR",flatCost:[{itemId:"RAW",quantity:12}]}]};
  const refs={GEAR:{directCost:[{id:"PART",quantity:2}]},
    PART:{directCost:[{id:"RAW",quantity:6}],flatCost:[{id:"RAW",quantity:6}]}};
  const result=gearResourceRoutes(cost,id=>id==="PART"?{quantity:1}:null,id=>refs[id]);
  assert.deepEqual(result.costs,[{itemId:"PART",quantity:1},{itemId:"RAW",quantity:6}]);
  assert.deepEqual(result.gearStrategies.flat.costs,cost.costs);
  const cyclic={GEAR:{directCost:[{id:"PART",quantity:1}]},PART:{directCost:[{id:"GEAR",quantity:1}]}};
  assert.deepEqual(gearResourceRoutes(cost,()=>null,id=>cyclic[id]).costs,cost.costs);
});
test("unknown stock alternatives reaching the same tier prefer the smaller surplus",()=>{
  const result=optimizeStrategicPlan({now,events:[{id:"fatalis",currentPoints:1077500,freePoints:9000,
    endTime:now+100,tiers:[{tier:62,goal:1100000},{tier:63,goal:1200000}]}],targets:{fatalis:62},
    stock:{HC:1000,MAT:100},resourceMeta:{HC:{stockUnconfirmed:true},MAT:{stockUnconfirmed:true}},
    strategicPolicy:{economicCoefficient:5},
    options:[{id:"cores",kind:"spend",maxUses:1000,costsPerUse:[{resource:"HC",quantity:1}],
      gainRows:[{eventId:"fatalis",pointsPerUse:20,capPoints:20000}]},
      {id:"gear",kind:"upgrade",maxUses:1,gains:{fatalis:75000},costs:[{resource:"MAT",quantity:100}],
        presentation:{kind:"gearTier",character:{id:"Bastion"}},strategic:{score:100}}]});
  assert.equal(result.strategies[0].costs[0].resource,"HC");
  assert.equal(result.strategies[0].events[0].pointsAfter,1100000);
});
