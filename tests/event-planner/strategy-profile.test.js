import test from "node:test";
import assert from "node:assert/strict";
import {summarizeStrategyProfile} from "../../public/event-planner/lib/strategy-profile.js";

test("strategy profile keeps only aggregate timing and count fields",()=>{
  const snapshot=summarizeStrategyProfile({
    schema:"maddoxx-strategy-profile-v1",eventCount:6,rosterRows:240,workerMode:true,
    dynamicDiscoverCalls:19,dynamicEventAnalysisMs:44.5,maxDynamicEventAnalysisMs:8.2,
    modelBuildMs:20,maxModelBuildMs:7,dynamicDiscoverMs:66,maxDynamicDiscoverMs:13,
    eventsReanalyzed:114,optionsReturned:400,firstResultMs:120,maxFrameGapMs:82,
    frameGapsOver100ms:0,transitions:1200,statesExplored:1030,bestDepth:14,strategyCount:3,truncated:true,
    eventId:"private-event",characterNames:["private-name"],roster:[{id:"private-id"}],
    InfinityValue:Infinity
  });
  assert.equal(snapshot.eventCount,6);
  assert.equal(snapshot.maxDynamicEventAnalysisMs,8.2);
  assert.equal(snapshot.maxFrameGapMs,82);
  assert.equal(snapshot.bestDepth,14);
  assert.equal(snapshot.strategyCount,3);
  assert.equal("eventId" in snapshot,false);
  assert.equal("characterNames" in snapshot,false);
  assert.equal("roster" in snapshot,false);
  assert.equal("InfinityValue" in snapshot,false);
});
