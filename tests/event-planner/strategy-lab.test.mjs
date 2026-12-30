import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createEnginePreviewScenario} from "../../benchmarks/maddoxx-v11/strategy-lab.js";
import {optimizeDynamicStrategicPlanAsync} from "../../public/event-planner/lib/strategy-optimizer.js";
import {summarizeStrategyProfile} from "../../public/event-planner/lib/strategy-profile.js";

const fixture=JSON.parse(await readFile(new URL("./fixtures/objectives.json",import.meta.url),"utf8"));
const now=1_800_000_000;

test("synthetic business fixture enters the real recursive planner and keeps profiles aggregate",async()=>{
  const scenario=createEnginePreviewScenario({objectives:fixture.objectives,eventCount:2,rosterCount:6,now});
  assert.equal(scenario.sourceObjectiveCount,fixture.objectives.length);
  assert.equal(scenario.selectedRows.length,2);
  assert.ok(scenario.selectedRows.every(row=>row.analysis.supported));
  assert.ok(scenario.selectedRows.some(row=>row.analysis.strategyLevers.length>0));
  const profile={dynamicDiscoverCalls:0,dynamicEventAnalysisMs:0,maxDynamicEventAnalysisMs:0,
    modelBuildMs:0,maxModelBuildMs:0,dynamicDiscoverMs:0,maxDynamicDiscoverMs:0,
    eventsReanalyzed:0,optionsReturned:0};
  const result=await optimizeDynamicStrategicPlanAsync({
    events:scenario.initialModel.events.map(event=>({...event,freePoints:0})),targets:scenario.targets,
    stock:scenario.initialModel.stock,resourceMeta:scenario.initialModel.resourceMeta,
    initialState:{roster:scenario.roster},now,priorityEventId:scenario.priorityEventId,
    maxStates:8,maxNodes:80,maxDepth:6,maxAlternatives:3,
    discoverOptions:scenario.createDynamicDiscover({profile,yieldBetweenEvents:false})
  });
  assert.ok(result.nodes>0);
  assert.ok(profile.dynamicDiscoverCalls>0);
  assert.ok(profile.eventsReanalyzed>0);
  assert.ok(profile.maxDynamicEventAnalysisMs>=0);
  assert.ok(result.statesExplored>1);
  const safe=summarizeStrategyProfile({...profile,eventCount:2,rosterRows:6,
    privateEventId:"must-not-export",privateCharacter:"must-not-export"});
  assert.equal(safe.eventCount,2);
  assert.equal("privateEventId" in safe,false);
  assert.equal("privateCharacter" in safe,false);
});

test("preview limits are clamped to mobile-friendly fixture sizes",()=>{
  const scenario=createEnginePreviewScenario({objectives:fixture.objectives,eventCount:99,rosterCount:999,now});
  assert.equal(scenario.count,6);
  assert.equal(scenario.size,48);
});
test("benchmark-only limits admit a larger cascade fixture",()=>{
  const scenario=createEnginePreviewScenario({objectives:fixture.objectives,eventCount:8,rosterCount:72,
    maxEventCount:8,maxRosterCount:72,now});
  assert.equal(scenario.count,8);
  assert.equal(scenario.size,72);
});
