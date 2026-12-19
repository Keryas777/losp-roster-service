import test from "node:test";
import assert from "node:assert/strict";
import { analyzeMilestoneEvent } from "../../public/event-planner/lib/event-analysis.js";
import { summarizePlayableActions, buildStrategicOptimization } from "../../public/event-planner/lib/strategy-model.js";
import { buildCommandPlanningAnalysis } from "../../public/event-planner/lib/command-center.js";
import { selectCostCandidates } from "../../public/event-planner/lib/candidate-selection.js";

const names=["Doctor Doom","Franklin Richards","Thor","Captain America","Sentry","Magneto","Yelena Belova","Kang the Conqueror"];
const characters=names.map((nameEn,i)=>({id:"char"+i,nameEn,nameFr:nameEn,traits:[]}));
const roster=characters.map(c=>({id:c.id,activeYellow:7,gearTier:20,level:100}));
const row=(description,cap,soFar,points=1000,extra={})=>({cap,...(soFar===undefined?{}:{soFar}),
  methods:[{description,points}],...extra});
const event=(lines,methods=[],id="test")=>({id,type:"milestone",startTime:1,endTime:2_000_000_000,
  milestone:{type:"solo",scoring:{cappedScorings:lines,methods},brackets:[{id:"default",objective:{
    progress:{points:901000,completedTier:60,claimableTiers:[]},tiers:{60:{goal:900000},61:{goal:1000000}}}}]}});
const analyze=(e,extra={})=>analyzeMilestoneEvent({eventEn:e,eventFr:e,characters,roster,now:1_900_000_000,timeZone:"UTC",...extra});

test("eight saturated Fatalis reference counters remain completed with missing roster and unknown names",()=>{
  const lines=names.map((name,i)=>row(`Play Blitz with ${name} at 7 Yellow Stars`,i===0||i===7?25000:15000,i===0||i===7?25000:15000));
  const result=analyze(event(lines),{characters:[],roster:[],rosterKnown:false});
  assert.equal(result.actions.length,8);
  assert.ok(result.actions.every(a=>a.status==="done"&&a.remainingActions===0&&a.doablePoints===0&&a.completionState==="completed"));
  assert.equal(result.actions.slice(0,7).reduce((sum,a)=>sum+a.progress,0),115000);
  assert.equal(summarizePlayableActions(result).length,0);
  assert.equal(result.strategyLevers.length,0);
});

test("saturation precedes interpretation, eligibility, cost and reset checks",()=>{
  const result=analyze(event([
    row("Play Blitz with Unknown Person at 7 Yellow Stars",10,12),
    row("Upgrade any character Level to 110",10,10),
    row("Spend an unknown resource",10,10),
    row("Daily Login",10,10),
    row("Play Blitz with Thor at 7 Yellow Stars",10,4),
    row("Play Blitz with Thor at 7 Yellow Stars",10,undefined)
  ]),{roster:[],rosterKnown:false});
  assert.deepEqual(result.actions.map(a=>a.status),["done","done","done","done","unknown","unknown"]);
  assert.equal(result.actions[0].remaining,0);
  assert.equal(result.actions[4].remaining,6);
  assert.equal(result.actions[5].remaining,null);
  assert.equal(result.actions[5].progressState,"unknown");
});

test("uncapped sources never become completed from a counter",()=>{
  const result=analyze(event([], [{description:"Upgrade any character Level to 110",points:50000}]));
  assert.equal(result.actions.length,0);
  assert.ok(result.strategyLevers.some(l=>l.kind==="level"&&l.to===110&&l.uncappedPoints===50000));
});

test("same character completed and unknown rows do not share a misleading representative or erase independent upgrades",()=>{
  const result=analyze(event([
    row("Play Blitz with Thor at 7 Yellow Stars",10,10,5,{id:"shared"}),
    row("Play Blitz with Thor at 7 Yellow Stars",10,undefined,5,{id:"shared"}),
    row("Play Blitz with Thor at Gear Tier 21",10,0,5)
  ],[{description:"Upgrade any character to Gear Tier 21",points:75000}]));
  assert.equal(result.actions.length,3);
  const group=result.groups.find(g=>g.character?.id==="char2");
  assert.notEqual(group.representativeIndex,0);
  assert.equal(group.completedCount,1);
  assert.ok(result.strategyLevers.some(l=>l.character.id==="char2"&&l.kind==="gearTier"));
  assert.ok(!summarizePlayableActions(result).flatMap(g=>g.rows).some(a=>a.index===0));
});

test("completed command series cannot project future phase rewards and a live series remains independent",()=>{
  const feeder=event([row("Daily Login",10,10,1,{rewardTier:1}),row("Play Blitz with Thor",10,0,1,{rewardTier:2})],[],"daily");
  feeder.locationHints=["lohub_feeder"];
  const analysis=analyze(feeder);
  const wrapper={id:"parent",endTime:2_000_000_000,milestone:{brackets:[{objective:{progress:{points:137},tiers:{19:{goal:140}}}}]}};
  const command=buildCommandPlanningAnalysis({wrapper,series:[{feeder,analysis}],tiersById:{daily:{
    0:{rewards:{allOf:[{item:{id:"EVTA_META_A"},quantity:1}]}},
    1:{rewards:{allOf:[{item:{id:"EVTA_META_B"},quantity:2}]}}
  }},now:1_900_000_000});
  assert.equal(command.actions[0].status,"done");
  assert.equal(command.actions[0].doablePoints,0);
  assert.ok(summarizePlayableActions(command).flatMap(g=>g.rows).every(a=>a.status!=="done"));
});

test("completed objectives never contribute to a shared global plan",()=>{
  const a=analyze(event([row("Play Blitz with Thor",10,10,1)],[],"a"));
  const b=analyze(event([row("Play Blitz with Thor",10,0,1)],[],"b"));
  const result=buildStrategicOptimization({analyses:[a,b],targets:{a:61,b:61},now:1_900_000_000});
  for(const plan of result.strategies||[])for(const event of plan.events)if(event.id==="a")assert.equal(event.pointsGained,0);
});

test("candidate discovery uses the target after free gains and includes all upgrade types",()=>{
  const levers=["gearTier","level","iso"].flatMap((kind,k)=>Array.from({length:100},(_,i)=>({
    kind,character:{id:`${kind}${i}`},from:1,to:2,steps:1,uncappedPoints:[75000,10000,50000][k]+i
  })));
  const result=selectCostCandidates([{analysis:{event:{id:"a",points:901000},tiers:[{tier:61,goal:1000000}],strategyLevers:levers}}],
    {targets:{a:61},freeGains:{a:12000},keyFor:l=>l.character.id,limit:12});
  assert.equal(result.keys.length,12);
  for(const kind of ["gearTier","level","iso"])assert.ok(result.keys.some(key=>key.startsWith(kind)));
});

test("unknown roster attributes stay unknown instead of becoming zero or blocked",()=>{
  const result=analyze(event([row("Play Blitz with Thor at 7 Yellow Stars",10,0,1)]),
    {roster:[{id:"char2",level:100}]});
  assert.equal(result.actions[0].status,"unknown");
  assert.equal(result.actions[0].reason.code,"statUnavailable");
});

test("Fatalis reference target combines upgrades and cores without crediting unrelated combat points",()=>{
  const now=1_900_000_000;
  const e=event([row("Daily Login",24000,12000,1500)],[
    {description:"Upgrade any character to Gear Tier 21",points:75000},
    {description:"Upgrade any character Level to 100",points:10000},
    {description:"Spend Power Cores",points:20}
  ]);
  e.endTime=now+8*86400;
  const chars=[{id:"A",nameEn:"Alpha",traits:[]},{id:"B",nameEn:"Beta",traits:[]}];
  const r=[{id:"A",level:110,gearTier:20},{id:"B",level:99,gearTier:21}];
  const analysis=analyzeMilestoneEvent({eventEn:e,eventFr:e,characters:chars,roster:r,now,timeZone:"UTC"});
  const result=buildStrategicOptimization({analyses:[analysis],targets:{test:61},now,
    getCost:l=>({status:"known",costQuality:"exact",prerequisite:{status:"met"},
      costs:l.kind==="gearTier"?[{itemId:"SC",quantity:6000000},{itemId:"MAT",quantity:13}]:
        [{itemId:"SC",quantity:1575000}]}),
    stockFor:id=>({quantity:({SC:10000000,MAT:13,HC:100})[id]??0}),
    resourceFor:key=>key==="CORE"?{itemId:"HC",label:"Noyaux"}:null});
  const plan=result.strategies[0];
  assert.ok(plan);
  assert.equal(plan.events[0].targetReached,true);
  assert.equal(plan.events[0].pointsAfter,1000000);
  assert.equal(plan.costs.find(c=>c.resource==="HC").quantity,100);
  assert.equal(plan.costs.find(c=>c.resource==="MAT").quantity,13);
});

test("prerequisite level thresholds are cumulative and never counted twice",()=>{
  const e=event([],[
    {description:"Upgrade any character Level to 100",points:10000},
    {description:"Upgrade any character Level to 105",points:20000},
    {description:"Upgrade any character to Gear Tier 21",points:75000}
  ]);
  const analysis=analyzeMilestoneEvent({eventEn:e,eventFr:e,characters:[{id:"A",nameEn:"Alpha",traits:[]}],
    roster:[{id:"A",level:99,gearTier:20}],now:1_900_000_000});
  const result=buildStrategicOptimization({analyses:[analysis],targets:{test:61},now:1_900_000_000,
    getCost:l=>({status:"known",costQuality:"exact",costs:[],prerequisite:l.kind==="gearTier"?
      {status:"unmet",currentCharacterLevel:99,characterLevel:108}:{status:"met"}}),
    stockFor:()=>({quantity:100})});
  const prerequisite=result.options.find(option=>option.id.includes("|level||99|108"));
  assert.equal(prerequisite.gains.test,30000);
});

test("partial ISO class costs can be explored only as a conditional plan",()=>{
  const e=event([], [{description:"Upgrade any character to T4 Level 3 Iso-8",points:75000}]);
  const analysis=analyzeMilestoneEvent({eventEn:e,eventFr:e,characters:[{id:"A",nameEn:"Alpha",traits:[]}],
    roster:[{id:"A",iso8:{active:"raider",raider:10}}],now:1_900_000_000});
  const args={analyses:[analysis],targets:{test:61},now:1_900_000_000,
    getCost:()=>({status:"known",costScope:"combat-class-only",costs:[{itemId:"ION",quantity:10}]}),
    stockFor:()=>({quantity:100})};
  const result=buildStrategicOptimization(args);
  assert.equal(result.strategies.length,0);
  assert.equal(result.partialCostStrategies.length,1);
  assert.equal(result.partialCostStrategies[0].incompleteCosts[0].kind,"iso");
  assert.equal(buildStrategicOptimization({...args,budgets:{ION:5}}).partialCostStrategies.length,0);
});

test("unresolved traits remain distinct from unidentified characters",()=>{
  const result=analyze(event([row("Play Blitz with Acolyte of Doom characters",10,0)]));
  assert.equal(result.unparsed[0].reason,"unknownTrait");
});
