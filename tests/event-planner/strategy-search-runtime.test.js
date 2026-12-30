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

test("worker discovery reuses exact event analyses with roster and receipt scoped caches",async()=>{
  const base=snapshot(),now=base.now;
  const event={id:"dynamic-event",type:"milestone",startTime:now-60,endTime:now+3600,
    milestone:{type:"solo",scoring:{methods:[],cappedScorings:[{id:"login",cap:1,soFar:0,
      methods:[{description:"Daily Login",points:1}]}]},
      brackets:[{id:"default",objective:{progress:{points:0,completedTier:0,claimableTiers:[]},
        tiers:{1:{goal:1}}}}]}};
  base.targets={"dynamic-event":1};
  base.sources=[{id:"dynamic-event",kind:"milestone",name:"Dynamic event",eventEn:event,eventFr:event}];
  const profile={dynamicDiscoverCalls:0,dynamicEventAnalysisMs:0,maxDynamicEventAnalysisMs:0,
    modelBuildMs:0,maxModelBuildMs:0,dynamicDiscoverMs:0,maxDynamicDiscoverMs:0,
    eventsReanalyzed:0,analysisCacheHits:0,analysisCacheMisses:0,optionsReturned:0};
  const roster=[];
  const first=await discoverDynamicStrategyOptions({points:{},receipts:{},roster},base,profile,()=>true);
  const second=await discoverDynamicStrategyOptions({points:{},receipts:{},roster},base,profile,()=>true);
  assert.deepEqual(second,first);
  const withPoints=await discoverDynamicStrategyOptions({points:{"dynamic-event":1},receipts:{},roster},base,profile,()=>true);
  const freshProfile={dynamicDiscoverCalls:0,dynamicEventAnalysisMs:0,maxDynamicEventAnalysisMs:0,
    modelBuildMs:0,maxModelBuildMs:0,dynamicDiscoverMs:0,maxDynamicDiscoverMs:0,
    eventsReanalyzed:0,analysisCacheHits:0,analysisCacheMisses:0,optionsReturned:0};
  const fresh=await discoverDynamicStrategyOptions({points:{"dynamic-event":1},receipts:{},roster},
    structuredClone(base),freshProfile,()=>true);
  assert.deepEqual(withPoints,fresh,"Cached base analysis must still apply each state's simulated points");
  assert.equal(profile.eventsReanalyzed,1);
  assert.equal(profile.analysisCacheMisses,1);
  assert.equal(profile.analysisCacheHits,2);
  await discoverDynamicStrategyOptions({points:{},receipts:{},roster:[{id:"changed-roster"}]},base,profile,()=>true);
  assert.equal(profile.analysisCacheMisses,2,"A new immutable roster identity must be reanalysed");
  await discoverDynamicStrategyOptions({points:{},receipts:{SC:1},roster},base,profile,()=>true);
  assert.equal(profile.analysisCacheMisses,3,"Changed simulated receipts must invalidate stock-sensitive analysis");
  for(const quantity of [2,3,4])
    await discoverDynamicStrategyOptions({points:{},receipts:{SC:quantity},roster},base,profile,()=>true);
  await discoverDynamicStrategyOptions({points:{},receipts:{},roster},base,profile,()=>true);
  assert.equal(profile.analysisCacheMisses,7,"Receipt signatures are bounded to the four most recently used values");

  const capProfile={dynamicDiscoverCalls:0,dynamicEventAnalysisMs:0,maxDynamicEventAnalysisMs:0,
    modelBuildMs:0,maxModelBuildMs:0,dynamicDiscoverMs:0,maxDynamicDiscoverMs:0,
    eventsReanalyzed:0,analysisCacheHits:0,analysisCacheMisses:0,analysisCacheEvictions:0,optionsReturned:0};
  const capSnapshot=structuredClone(base),capRoster=[];
  for(const quantity of [1,2,1])
    await discoverDynamicStrategyOptions({points:{},receipts:{SC:quantity},roster:capRoster},capSnapshot,capProfile,()=>true,true,1);
  assert.equal(capProfile.analysisCacheEvictions,2,"A one-signature cache evicts the least recently used receipt signature");
  assert.equal(capProfile.analysisCacheMisses,3,"An evicted receipt signature is safely recomputed");
});
