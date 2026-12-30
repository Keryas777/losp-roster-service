import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCommandCenter, buildMissionPlan, commandCenterFeeders, commandCenterPeriod, commandCenterPeriodLabel,
  commandCenterTiersFromDetail, splitCommandCenterRewards, isCommandCenterFeeder, isCommandCenterWrapper, summarizeFeederProgress
} from "../../public/event-planner/lib/command-center.js";

const NOW=1_800_000_000;
const wrapper={id:"wrapper",name:"Command Center",locationHints:["lohub_wrapper"],startTime:NOW-86400,endTime:NOW+8*86400};
const feeder=(id,extra={})=>({id,name:"<color=#fff>Command   Center</color>",locationHints:["lohub_feeder"],
  startTime:NOW-100,endTime:NOW+100,milestone:{scoring:{cappedScorings:[]}},...extra});

test("command-center series match the wrapper name, official hint, window and current dates",()=>{
  const rows=[feeder("current"),feeder("wrong-name",{name:"Other Event"}),feeder("wrong-hint",{locationHints:["other"]}),
    feeder("future",{startTime:NOW+1}),feeder("past",{endTime:NOW}),feeder("outside",{startTime:wrapper.startTime-3601,endTime:NOW+100})];
  assert.equal(isCommandCenterWrapper(wrapper),true);
  assert.equal(isCommandCenterFeeder(rows[0]),true);
  assert.deepEqual(commandCenterFeeders(wrapper,rows,NOW).map(row=>row.id),["current"]);
  assert.deepEqual(commandCenterFeeders({...wrapper,locationHints:[]},rows,NOW),[]);
});

test("feeder progress never treats missing or zero caps as completed lines",()=>{
  for(const event of [
    {milestone:{scoring:{cappedScorings:[]}}},
    {milestone:{scoring:{cappedScorings:[{cap:10}]}}},
    {milestone:{scoring:{cappedScorings:[{cap:0,soFar:0}]}}}
  ]){
    const summary=summarizeFeederProgress(event);
    assert.equal(summary.status,"unknown");
    assert.equal(summary.objectivePoints,null);
    assert.equal(summary.lineStatus,"unknown");
  }
});

test("partial counters cannot mark the whole feeder as completed",()=>{
  const summary=summarizeFeederProgress({milestone:{scoring:{cappedScorings:[{cap:10,soFar:10},{cap:10}]}}});
  assert.equal(summary.status,"partial");
  assert.equal(summary.lineStatus,"partial");
  assert.deepEqual({total:summary.total,known:summary.known,completed:summary.completed},{total:2,known:1,completed:1});
});

test("all capped line counters must be known to confirm their completion state",()=>{
  const open=summarizeFeederProgress({milestone:{scoring:{cappedScorings:[{cap:10,soFar:10},{cap:5,soFar:2}]}}});
  assert.equal(open.status,"open-lines");
  assert.deepEqual({total:open.total,known:open.known,completed:open.completed},{total:2,known:2,completed:1});
  const complete=summarizeFeederProgress({milestone:{scoring:{cappedScorings:[{cap:10,soFar:10},{cap:5,soFar:5}]}}});
  assert.equal(complete.status,"complete-lines");
  assert.deepEqual({total:complete.total,known:complete.known,completed:complete.completed},{total:2,known:2,completed:2});
});

test("objective progress and tier claims are shown without deriving or combining feeder totals",()=>{
  const event={milestone:{scoring:{cappedScorings:[{cap:10,soFar:4}]},brackets:[{objective:{
    progress:{points:125,completedTier:2,completionOffset:1,claimableTiers:[3]},
    tiers:{0:{goal:50},1:{goal:100},2:{goal:150},3:{goal:200}}
  }}]}};
  assert.deepEqual(summarizeFeederProgress(event),{
    status:"progress-known",objectivePoints:125,completedTier:3,claimableTiers:[4],nextTier:{tier:3,goal:150},
    lineStatus:"open-lines",total:1,known:1,completed:0
  });
});

test("objective score does not make unknown scoring rows appear complete",()=>{
  const summary=summarizeFeederProgress({milestone:{scoring:{cappedScorings:[{cap:5}]},brackets:[{objective:{progress:{points:20},tiers:{}}}]}});
  assert.equal(summary.status,"progress-known");
  assert.equal(summary.objectivePoints,20);
  assert.equal(summary.lineStatus,"unknown");
  assert.equal(summary.completed,0);
});

test("same-title command-center series remain distinct by identity and period",()=>{
  const daily=feeder("daily",{startTime:NOW-10,endTime:NOW+3600});
  const monthly=feeder("monthly",{startTime:wrapper.startTime,endTime:wrapper.endTime});
  const found=commandCenterFeeders(wrapper,[daily,monthly],NOW);
  assert.deepEqual(found.map(event=>event.id),["daily","monthly"]);
  assert.notEqual(commandCenterPeriod(found[0]),commandCenterPeriod(found[1]));
});

test("period labels follow duration but preserve unknown dates",()=>{
  assert.equal(commandCenterPeriod(feeder("daily",{startTime:NOW-1,endTime:NOW+86400})),"day");
  assert.equal(commandCenterPeriod(feeder("weekly",{startTime:NOW-1,endTime:NOW+7*86400})),"week");
  assert.equal(commandCenterPeriod(feeder("event",{startTime:NOW-1,endTime:NOW+20*86400})),"event");
  assert.equal(commandCenterPeriodLabel(feeder("unknown",{startTime:0,endTime:0})),"Période inconnue");
});

test("command-center tier details separate parent points from reward objects",()=>{
  const tiers=commandCenterTiersFromDetail({milestone:{brackets:[{objective:{tiers:{
    0:{goal:10,rewards:{allOf:[
      {item:{id:"EVTA_META_TEST",name:"Phase points"},quantity:7},
      {item:{id:"GOLD",name:"Gold",icon:"https://assets.marvelstrikeforce.com/imgs/gold.png"},quantity:500}
    ]}},
    1:{goal:20,rewards:{allOf:[]}}
  }}}]}});
  assert.equal(tiers["0"].goal,10);
  assert.deepEqual(tiers["0"].rewards.map(reward=>reward.id),["EVTA_META_TEST","GOLD"]);
  assert.deepEqual(tiers["1"].rewards,[]);
});

test("command-center tier metadata preserves guaranteed rewards beside selectable alternatives",()=>{
  const tier=commandCenterTiersFromDetail({milestone:{brackets:[{objective:{tiers:{
    0:{goal:10,rewards:{
      allOf:[{item:{id:"EVTA_META_TEST"},quantity:7},{item:{id:"GOLD"},quantity:500}],
      anyOf:[{item:{id:"JUBILEE_DIAMOND",characterId:"Jubilee",diamondLevel:2},quantity:1},
        {item:{id:"CULL_DIAMOND",characterId:"CullObsidian",diamondLevel:2},quantity:1}]
    }}
  }}}]}})["0"];
  assert.equal(tier.choice,true);
  assert.deepEqual(tier.rewards.map(row=>[row.id,row.quantity,row.choice]),[
    ["EVTA_META_TEST",7,false],["GOLD",500,false],["JUBILEE_DIAMOND",1,true],["CULL_DIAMOND",1,true]
  ]);
  assert.deepEqual(splitCommandCenterRewards(tier),{points:7,items:[tier.rewards[1]]});
});

test("command-center parent preserves its own score and refuses projections with unknown line progress",()=>{
  const parent={id:"wrapper",...wrapper,milestone:{brackets:[{objective:{
    progress:{points:150,completedTier:1,goalTier:3,claimableTiers:[]},
    tiers:{1:{goal:100},2:{goal:200},3:{goal:300}}
  }}]}};
  const daily=feeder("daily",{startTime:NOW-10,endTime:NOW+3600,milestone:{
    scoring:{cappedScorings:[{cap:10},{cap:20,soFar:10}]},
    brackets:[{objective:{progress:{points:900,completedTier:4,claimableTiers:[]},tiers:{}}}]
  }});
  const tiers={daily:{"0":{goal:1,rewards:[{id:"EVTA_META_DAILY",quantity:5}]},
    "1":{goal:2,rewards:[{id:"EVTA_META_DAILY",quantity:8}]}}};
  const result=buildCommandCenter(parent,[daily],tiers,NOW);
  assert.equal(result.rewards.points,150,"feeder score is not added to parent score");
  assert.equal(result.rewards.completedTier,1);
  assert.equal(result.rewards.pointsAvailable,null,"unknown line progress prevents a safe total");
  assert.equal(result.missions[0].done,0);
  assert.equal(result.missions[0].unknown,1);
  assert.equal(result.missions[0].lines[0].soFar,null);
  assert.equal(result.completed,false);
});

test("partial parent tier lists never become the reported total or a progress denominator",()=>{
  const parent={id:"wrapper",...wrapper,milestone:{brackets:[{objective:{
    progress:{points:109,completedTier:15,goalTier:20,claimableTiers:[]},
    tiers:{1:{goal:100},2:{goal:200}}
  }}]}};
  const result=buildCommandCenter(parent,[],{},NOW);
  assert.equal(result.rewards.completedTier,15);
  assert.equal(result.rewards.tierCount,null,"two returned tiers do not prove the event has only two tiers");
  assert.equal(result.completed,false,"a partial tier list cannot confirm the reward track is complete");
});

test("mission plan groups feasible actions, blocked unlocks, unknown progress, and phase-point rewards",()=>{
  const analysis={supported:true,
    actions:[
      {index:0,status:"doable",kind:"fight",mode:"war",subject:{type:"character"},character:{id:"Vision",name:"Vision"},label:"War avec Vision",remaining:4,requirements:{}},
      {index:1,status:"blocked",kind:"fight",mode:"war",subject:{type:"character"},character:{id:"Crossbones",name:"Crossbones"},label:"War avec Crossbones",remaining:2,requirements:{gearTier:16},reason:{code:"gearTier"}},
      {index:2,status:"unknown",kind:"fight",mode:"war",label:"Combat inconnu",progressState:"unknown",reason:{code:"progressUnavailable"}}
    ],
    groups:[
      {key:"Vision|war",status:"doable",kind:"fight",mode:"war",character:{id:"Vision",name:"Vision"},actions:[0],fightsLeft:2},
    ],
    unparsed:[{source:"capped",index:3,label:"Objectif non interprété",reason:"unknownForm"}]
  };
  const mission=feeder("mission",{milestone:{scoring:{cappedScorings:[
    {rewardTier:1,cap:4,soFar:0},{rewardTier:2,cap:2,soFar:0},
    {rewardTier:3,cap:1},{rewardTier:4,cap:1}
  ]}}});
  const plan=buildMissionPlan({analysis,feeder:mission,tiers:{
    "0":{rewards:[{id:"EVTA_META_PHASE",quantity:15},{id:"GOLD",name:"Or",quantity:500}]},
    "1":{rewards:[{id:"EVTA_META_PHASE",quantity:25}]},
    "2":{rewards:[{id:"EVTA_META_PHASE",quantity:50}]},
    "3":{rewards:[{id:"EVTA_META_PHASE",quantity:100}]}
  }});
  assert.equal(plan.verdict.status,"partial");
  assert.equal(plan.actions[0].points,15);
  assert.equal(plan.actions[0].rewards[0].id,"GOLD");
  assert.equal(plan.unlocks[0].points,25);
  assert.deepEqual(plan.unknown.map(item=>item.index),[3,2]);
  assert.equal(plan.verdict.unknown,2);
  assert.equal(plan.verdict.open,4);
});

import {buildCommandPlanningAnalysis} from "../../public/event-planner/lib/command-center.js";
import {buildStrategicOptimization} from "../../public/event-planner/lib/strategy-model.js";
test("phase rewards require completing a feeder line and never use personal points",()=>{
  const wrapper={id:"parent",name:"Poste",endTime:NOW+3600,milestone:{brackets:[{objective:{
    progress:{points:134,completedTier:18},tiers:{18:{goal:130},19:{goal:140}}}}]}};
  const feeder={id:"daily",startTime:NOW-10,endTime:NOW+3600,milestone:{scoring:{
    cappedScorings:[{cap:10,soFar:4,rewardTier:1}]}}};
  const action={index:0,kind:"fight",mode:"blitz",character:{id:"A",name:"A"},
    subject:{type:"character"},status:"doable",remaining:6,pointsPerAction:2,fightsLeft:3};
  const analysis=buildCommandPlanningAnalysis({wrapper,series:[{feeder,analysis:{supported:true,
    actions:[action],groups:[{key:"a",actions:[0]}]}}],tiersById:{
    daily:{0:{rewards:[{id:"EVTA_META_PARENT",quantity:6}]}},
    parent:{18:{goal:130,rewards:[]},19:{goal:140,rewards:[]}}},now:NOW});
  assert.equal(analysis.event.points,134);
  const result=buildStrategicOptimization({analyses:[analysis],targets:{parent:19},now:NOW});
  assert.equal(result.strategies[0].events[0].pointsAfter,140);
  assert.equal(result.strategies[0].selected[0].uses,3);
});

test("a shared reward tier is not attributed independently to each line",()=>{
  const wrapper={id:"parent",endTime:NOW+3600,milestone:{brackets:[{objective:{progress:{points:134}}}]}};
  const feeder={id:"daily",startTime:NOW-10,endTime:NOW+3600,milestone:{scoring:{
    cappedScorings:[{cap:10,soFar:4,rewardTier:1},{cap:10,soFar:2,rewardTier:1}]}}};
  const actions=[0,1].map(index=>({index,kind:"fight",status:"doable",remaining:6,pointsPerAction:2}));
  const analysis=buildCommandPlanningAnalysis({wrapper,series:[{feeder,analysis:{supported:true,actions,
    groups:[{key:"a",actions:[0,1]}]}}],tiersById:{daily:{0:{rewards:[{id:"EVTA_META_PARENT",quantity:6}]}}},now:NOW});
  assert.deepEqual(analysis.actions.map(action=>action.phasePoints),[null,null]);
});

test("uncapped sources retain their localized label without acquiring parent phase rewards",()=>{
  const feeder={id:"f",startTime:1,endTime:100,milestone:{scoring:{methods:[{description:"Earn tokens",points:2}]}}};
  const analysis={supported:true,actions:[],groups:[],unparsed:[{source:"uncapped",index:0,label:"Gagner des jetons"}],
    uncappedSources:[{index:0,label:"Gagner des jetons",points:2,kind:"earn"}]};
  const wrapper={id:"w",startTime:1,endTime:100,milestone:{brackets:[{objective:{progress:{points:0},tiers:{}}}]}};
  const result=buildCommandPlanningAnalysis({wrapper,series:[{feeder,analysis}],now:10});
  assert.equal(result.uncappedSources[0].label,"Gagner des jetons");
  assert.equal(result.unparsed[0].source,"uncapped");
  assert.equal(result.unparsed[0].phasePoints,undefined);
});
