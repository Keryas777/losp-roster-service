import test from "node:test";
import assert from "node:assert/strict";
import {
  commandCenterFeeders, commandCenterPeriod, commandCenterPeriodLabel,
  isCommandCenterFeeder, isCommandCenterWrapper, summarizeFeederProgress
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
