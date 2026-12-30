import test from "node:test";
import assert from "node:assert/strict";
import { buildDynamicSearchModel, discoverDynamicStrategyOptions } from "../../public/event-planner/lib/strategy-search-runtime.js";

function snapshot(){
  const now=1_900_000_000;
  return {
    analyses:[{
      supported:true,
      event:{id:"event-1",name:"Synthetic event",progressState:"available",points:0,endTime:now+3600,currentTier:0,
        claimableTiers:[],claimableTiersKnown:false,claimMode:null},
      tiers:[{tier:1,goal:100}],actions:[],strategyLevers:[],uncappedResources:[]
    }],
    targets:{"event-1":1},now,priorityEventId:"event-1",budgets:{},
    resourceMeta:{},resourceByKey:{},stock:{},costs:{},strategicProfiles:[],strategicPolicy:{},
    roster:[],characters:[],traitCatalog:[],teamAliases:[],resourceCatalog:[],occurrences:[],
    sources:[]
  };
}

test("worker-owned discovery builds the initial model from a serializable snapshot",()=>{
  const profile={modelBuildMs:0,maxModelBuildMs:0};
  const model=buildDynamicSearchModel(snapshot(),profile);
  assert.equal(model.status,"available");
  assert.equal(model.events[0].id,"event-1");
  assert.ok(profile.modelBuildMs>=0);
});

test("worker-owned discovery resolves an empty source set without a main-thread callback",async()=>{
  const profile={dynamicDiscoverCalls:0,dynamicEventAnalysisMs:0,maxDynamicEventAnalysisMs:0,
    modelBuildMs:0,maxModelBuildMs:0,dynamicDiscoverMs:0,maxDynamicDiscoverMs:0,eventsReanalyzed:0,optionsReturned:0};
  const options=await discoverDynamicStrategyOptions({points:{},receipts:{},roster:[]},snapshot(),profile,()=>true);
  assert.deepEqual(options,[]);
  assert.equal(profile.dynamicDiscoverCalls,1);
});
