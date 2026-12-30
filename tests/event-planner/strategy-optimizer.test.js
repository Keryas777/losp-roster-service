import test from "node:test";
import assert from "node:assert/strict";
import { optimizeStrategicPlan, optimizeDynamicStrategicPlan, optimizeDynamicStrategicPlanAsync } from "../../public/event-planner/lib/strategy-optimizer.js";
import { projectedTierRewardSources } from "../../public/event-planner/lib/objective-ledger.js";

const now=1_800_000_000;
const event=(id,tiers=[{tier:1,goal:10,rewards:[{name:`Reward ${id}`}]}])=>({id,name:id,
  currentPoints:0,currentTier:0,endTime:now+3600,tiers});

test("exhaustive search prefers two small costed upgrades over one expensive upgrade",()=>{
  const result=optimizeStrategicPlan({now,events:[event("one")],targets:{one:1},stock:{SC:20},resourceMeta:{SC:{name:"Or"}},
    options:[
      {id:"small-a",kind:"upgrade",maxUses:1,gains:{one:5},costs:[{resource:"SC",quantity:2}]},
      {id:"small-b",kind:"upgrade",maxUses:1,gains:{one:5},costs:[{resource:"SC",quantity:2}]},
      {id:"large",kind:"upgrade",maxUses:1,gains:{one:10},costs:[{resource:"SC",quantity:10}]}
    ]});
  assert.equal(result.searchMode,"exhaustive");
  assert.equal(result.searchComplete,true);
  assert.deepEqual(result.strategies[0].selected.map(({id,uses})=>({id,uses})),[{id:"small-a",uses:1},{id:"small-b",uses:1}]);
  assert.deepEqual(result.strategies[0].costs.map(item=>[item.resource,item.quantity]),[["SC",4]]);
  assert.equal(result.strategies[0].events[0].targetReached,true);
});

test("a shared upgrade is charged once while it advances two event score tracks",()=>{
  const result=optimizeStrategicPlan({now,events:[event("alpha"),event("beta")],targets:{alpha:1,beta:1},
    stock:{MATERIAL_A:5},resourceMeta:{MATERIAL_A:{name:"Matériel rare",rarity:"rare"}},
    options:[{id:"shared-character-upgrade",kind:"upgrade",maxUses:1,gains:{alpha:10,beta:10},
      costs:[{resource:"MATERIAL_A",quantity:5}]}]});
  assert.equal(result.strategies[0].eventsWithTiers,2);
  assert.deepEqual(result.strategies[0].costs.map(item=>[item.resource,item.quantity]),[["MATERIAL_A",5]]);
  assert.equal(result.strategies[0].selected.filter(item=>item.id==="shared-character-upgrade").length,1);
});

test("one known stock pool cannot be allocated to mutually incompatible upgrades twice",()=>{
  const result=optimizeStrategicPlan({now,events:[event("alpha"),event("beta")],targets:{alpha:1,beta:1},
    stock:{MAT:10},options:[
      {id:"upgrade-alpha",kind:"upgrade",maxUses:1,gains:{alpha:10},costs:[{resource:"MAT",quantity:6}]},
      {id:"upgrade-beta",kind:"upgrade",maxUses:1,gains:{beta:10},costs:[{resource:"MAT",quantity:6}]}
    ]});
  assert.ok(result.strategies.length>=1);
  for(const strategy of result.strategies){
    assert.ok(strategy.costs.find(item=>item.resource==="MAT").quantity<=10);
    assert.equal(strategy.eventsWithTiers,1);
  }
  assert.ok(result.strategies.every(strategy=>strategy.selected.length===1));
});

test("prerequisite upgrades are selected before an upgrade that depends on them",()=>{
  const result=optimizeStrategicPlan({now,events:[event("one")],targets:{one:1},stock:{SC:0,MAT:3},options:[
    {id:"gear-21",kind:"upgrade",maxUses:1,gains:{one:10},costs:[{resource:"MAT",quantity:3}],requiresAny:[["level-90"]]},
    {id:"level-90",kind:"upgrade",maxUses:1,gains:{},enables:["prerequisite"],costs:[]}
  ]});
  assert.equal(result.strategies[0].events[0].targetReached,true);
  assert.deepEqual(result.strategies[0].selected.map(({id,uses})=>({id,uses})),[{id:"level-90",uses:1},{id:"gear-21",uses:1}]);
});

test("unlocked combat points are counted only when the player also takes the action",()=>{
  const result=optimizeStrategicPlan({now,events:[event("one")],targets:{one:1},stock:{MAT:2},options:[
    {id:"unlock",kind:"upgrade",maxUses:1,gains:{},enables:["fight-line"],costs:[{resource:"MAT",quantity:2}]},
    {id:"fight",kind:"action",maxUses:1,gainRows:[{eventId:"one",pointsPerUse:10,capPoints:10,requiresAny:[["unlock"]]}]}
  ]});
  assert.equal(result.strategies[0].events[0].pointsGained,10);
  assert.deepEqual(result.strategies[0].selected.map(({id,uses})=>({id,uses})),[{id:"unlock",uses:1},{id:"fight",uses:1}],
    "the prerequisite upgrade is ordered before the newly available fight");
  const noFight=optimizeStrategicPlan({now,events:[event("one")],targets:{one:1},stock:{MAT:2},options:[
    {id:"unlock",kind:"upgrade",maxUses:1,gains:{},enables:["fight-line"],costs:[{resource:"MAT",quantity:2}]}
  ]});
  assert.equal(noFight.strategies.length,0);
});

test("unknown costs and absent stock remain unknown rather than becoming free",()=>{
  const costUnknown=optimizeStrategicPlan({now,events:[event("one")],targets:{one:1},options:[
    {id:"unknown-cost",available:false,reason:"unknown-cost"}
  ]});
  assert.equal(costUnknown.status,"no-feasible-options");
  assert.equal(costUnknown.skipped.unknownCost,1);
  const stockUnknown=optimizeStrategicPlan({now,events:[event("one")],targets:{one:1},options:[
    {id:"unknown-stock",kind:"upgrade",maxUses:1,gains:{one:10},costs:[{resource:"MAT",quantity:1}]}
  ]});
  assert.equal(stockUnknown.strategies.length,0);
  assert.equal(stockUnknown.skipped.unknownStock,1);
});

test("resource trade-offs preserve non-dominated alternatives and avoid spending past a chosen tier",()=>{
  const result=optimizeStrategicPlan({now,events:[event("one")],targets:{one:1},stock:{GOLD:10,RARE:3},
    resourceMeta:{GOLD:{category:"gold"},RARE:{rarity:"rare"}},criterion:"gold",options:[
      {id:"small-step",kind:"action",maxUses:2,gainRows:[{eventId:"one",pointsPerUse:5,capPoints:10}],
        costsPerUse:[{resource:"GOLD",quantity:1}]},
      {id:"rare-upgrade",kind:"upgrade",maxUses:1,gains:{one:10},costs:[{resource:"RARE",quantity:3}]}
    ]});
  assert.ok(result.strategies.some(strategy=>strategy.costs.some(item=>item.resource==="GOLD")));
  assert.ok(result.strategies.some(strategy=>strategy.costs.some(item=>item.resource==="RARE")));
  assert.ok(result.strategies.every(strategy=>strategy.events[0].pointsAfter<=10));
});

test("minimum-gold ranking still reaches the selected target before minimizing gold",()=>{
  const result=optimizeStrategicPlan({now,events:[event("one")],targets:{one:1},stock:{SC:1},criterion:"gold",options:[
    {id:"free-progress",kind:"action",maxUses:1,gains:{one:5}},
    {id:"target-for-gold",kind:"upgrade",maxUses:1,gains:{one:10},costs:[{resource:"SC",quantity:1}]}
  ]});
  assert.equal(result.strategies[0].events[0].targetReached,true);
  assert.deepEqual(result.strategies[0].costs.map(item=>[item.resource,item.quantity]),[["SC",1]]);
});

test("equal-cost alternatives avoid unnecessary points beyond the chosen target",()=>{
  const result=optimizeStrategicPlan({now,events:[event("one")],targets:{one:1},options:[
    {id:"exact-action",kind:"action",maxUses:1,gains:{one:10}},
    {id:"overshoot-action",kind:"action",maxUses:1,gains:{one:12}}
  ]});
  assert.deepEqual(result.strategies[0].selected.map(item=>item.id),["exact-action"]);
  assert.equal(result.strategies[0].events[0].pointsAfter,10);
});

test("event deadlines remove expired scoring opportunities",()=>{
  const result=optimizeStrategicPlan({now,events:[{...event("one"),endTime:now-1}],
    options:[{id:"late",kind:"action",maxUses:1,gains:{one:10}}]});
  assert.equal(result.status,"unavailable");
  assert.equal(result.strategies.length,0);
});

test("large scenario stays within deterministic search bounds",()=>{
  const events=Array.from({length:6},(_,index)=>event(`e${index}`));
  const options=Array.from({length:300},(_,index)=>({id:`upgrade-${String(index).padStart(3,"0")}`,
    kind:"upgrade",maxUses:1,gains:{[`e${index%6}`]:1+(index%5)},costs:[]}));
  const start=performance.now();
  const result=optimizeStrategicPlan({now,events,options,targets:Object.fromEntries(events.map(row=>[row.id,1])),
    maxStates:48,maxNodes:2500,exactCombinations:500});
  const elapsed=performance.now()-start;
  assert.equal(result.searchMode,"bounded");
  assert.ok(result.nodes<=2500);
  assert.ok(result.strategies.length<=5);
  assert.ok(elapsed<5000,`bounded 300-option scenario should finish quickly, got ${elapsed.toFixed(1)} ms`);
});

test("des seuils cumulatifs partagent une seule dépense de 500 unités",()=>{
  const result=optimizeStrategicPlan({now,events:[event("one",[{tier:1,goal:15,rewards:[]}])],
    targets:{one:1},stock:{TOKEN:500},options:[{id:"spend",kind:"spend",maxUses:500,
      costsPerUse:[{resource:"TOKEN",quantity:1}],gainRows:[60,240,500].map(requiredUses=>({
        eventId:"one",pointsPerUse:1,requiredUses,completionPoints:5,capPoints:5}))}]});
  assert.equal(result.strategies[0].events[0].targetReached,true);
  assert.deepEqual(result.strategies[0].costs.map(c=>[c.resource,c.quantity]),[["TOKEN",500]]);
});

test("a confirmed objective receipt can fund a later upgrade only after its action",()=>{
  const result=optimizeStrategicPlan({now,events:[event("one")],targets:{one:1},stock:{SC:5},options:[
    {id:"a-unlock",kind:"upgrade",maxUses:1,gains:{},enables:["fight"],costs:[{resource:"SC",quantity:5}]},
    {id:"fight",kind:"action",maxUses:1,gainRows:[{eventId:"one",pointsPerUse:1,capPoints:1,requiresAny:[["a-unlock"]]}],
      receiptRows:[{key:"objective:1",resource:"SC",quantity:5,requiredUses:1,requiresAny:[["a-unlock"]]}]},
    {id:"z-upgrade",kind:"upgrade",maxUses:1,gains:{one:9},costs:[{resource:"SC",quantity:5}]}
  ]});
  const best=result.strategies[0];
  assert.equal(best.events[0].targetReached,true);
  assert.deepEqual(best.selected.map(row=>row.id),["a-unlock","fight","z-upgrade"]);
  assert.deepEqual(best.costs.map(row=>[row.resource,row.quantity]),[["SC",10]]);
  assert.deepEqual(best.receipts,[{resource:"SC",quantity:5}]);
  assert.deepEqual(best.netCosts,[{resource:"SC",quantity:5}]);
});

test("future or duplicate receipts cannot fund an initial purchase",()=>{
  const result=optimizeStrategicPlan({now,events:[event("one")],stock:{SC:4},options:[
    {id:"a",kind:"upgrade",maxUses:1,gains:{one:10},costs:[{resource:"SC",quantity:5}],
      receiptRows:[{key:"same",resource:"SC",quantity:100,requiredUses:1}]}
  ]});
  assert.equal(result.strategies.length,0);
  const duplicate=optimizeStrategicPlan({now,events:[event("one")],stock:{SC:1},options:[
    {id:"a",kind:"action",maxUses:1,gains:{one:4},receiptRows:[{key:"same",resource:"SC",quantity:2,requiredUses:1}]},
    {id:"b",kind:"action",maxUses:1,gains:{one:6},receiptRows:[{key:"same",resource:"SC",quantity:2,requiredUses:1}]}
  ]});
  assert.equal(duplicate.strategies[0].receipts[0].quantity,2);
});

test("only newly crossed tiers yield receipts, after the triggering action",()=>{
  const result=optimizeStrategicPlan({now,events:[event("one",[
    {tier:1,goal:5,rewards:[{id:"SC",quantity:3}]},{tier:2,goal:10,rewards:[{id:"SC",quantity:4}]}
  ])],targets:{one:2},stock:{SC:0},options:[
    {id:"free",kind:"action",maxUses:1,gains:{one:5}},
    {id:"upgrade",kind:"upgrade",maxUses:1,gains:{one:5},costs:[{resource:"SC",quantity:3}]}
  ]});
  assert.equal(result.strategies[0].events[0].targetReached,true);
  assert.equal(result.strategies[0].receipts[0].quantity,7);
});

test("projected baseline points and premium or choice tiers cannot fund an upgrade",()=>{
  const tier={tier:1,goal:5,rewards:[{id:"SC",quantity:20}]};
  const result=optimizeStrategicPlan({now,events:[{...event("one",[tier,{tier:2,goal:10,rewards:[]}]),freePoints:5}],
    targets:{one:2},stock:{SC:0},options:[
      {id:"upgrade",kind:"upgrade",maxUses:1,gains:{one:5},costs:[{resource:"SC",quantity:1}]}
    ]});
  assert.ok(result.strategies.every(plan=>!plan.selected.some(row=>row.id==="upgrade")));
  const premium=optimizeStrategicPlan({now,events:[event("one",[
    {tier:1,goal:5,rewards:[{id:"SC",quantity:20,choice:true}]},{tier:2,goal:10,rewards:[]}
  ])],targets:{one:2},stock:{SC:0},options:[
    {id:"free",kind:"action",maxUses:1,gains:{one:5}},
    {id:"upgrade",kind:"upgrade",maxUses:1,gains:{one:5},costs:[{resource:"SC",quantity:1}]}
  ]});
  assert.ok(premium.strategies.every(plan=>!plan.selected.some(row=>row.id==="upgrade")));
});

test("a tier reward from one event can fund a later upgrade in another event",()=>{
  const cascadeEvents=[
    event("annihilus",[{tier:1,goal:10,rewards:[{id:"G21_MATERIAL",quantity:5}]}]),
    event("emerald")
  ];
  const result=optimizeStrategicPlan({now,events:cascadeEvents,targets:{annihilus:1,emerald:1},
    stock:{G21_MATERIAL:0},options:[
      {id:"level-110-upgrade",kind:"upgrade",maxUses:1,gains:{annihilus:0},costs:[],
        enables:["qualifying-battles"]},
      {id:"qualifying-battles",kind:"action",maxUses:1,
        gainRows:[{eventId:"annihilus",pointsPerUse:10,capPoints:10,requiresAny:[["level-110-upgrade"]]}]},
      {id:"gear-21-upgrade",kind:"upgrade",maxUses:1,gains:{emerald:10},
        costs:[{resource:"G21_MATERIAL",quantity:5}]}
    ]});
  const strategy=result.strategies[0];
  assert.ok(strategy,"the tier reward should be usable after the qualifying action");
  assert.deepEqual(strategy.selected.map(row=>row.id),
    ["level-110-upgrade","qualifying-battles","gear-21-upgrade"]);
  assert.deepEqual(strategy.receipts,[{resource:"G21_MATERIAL",quantity:5}]);
  assert.deepEqual(strategy.netCosts,[{resource:"G21_MATERIAL",quantity:0}]);
  assert.equal(strategy.events.find(row=>row.id==="annihilus").targetReached,true);
  assert.equal(strategy.events.find(row=>row.id==="emerald").targetReached,true);
});


test("cascade multi-étape entre trois événements réinvestit chaque palier après son action",()=>{
  const result=optimizeStrategicPlan({now,events:[
    event("annihilus",[{tier:1,goal:10,rewards:[{id:"G21_MATERIAL",quantity:5}]}]),
    event("battle-plan",[{tier:1,goal:10,rewards:[{id:"ISO_MATERIAL",quantity:2}]}]),
    event("emerald",[
      {tier:1,goal:10,rewards:[{id:"SC",quantity:4}]},
      {tier:2,goal:20,rewards:[]}
    ])
  ],targets:{annihilus:1,"battle-plan":1,emerald:2},
  stock:{SC:3,G21_MATERIAL:0,ISO_MATERIAL:0},options:[
    {id:"level-110",kind:"upgrade",maxUses:1,gains:{},costs:[{resource:"SC",quantity:3}],enables:["battleworld"]},
    {id:"battleworld",kind:"action",maxUses:1,
      gainRows:[{eventId:"annihilus",pointsPerUse:10,capPoints:10,requiresAny:[["level-110"]]}]},
    {id:"gear-21",kind:"upgrade",maxUses:1,gains:{},costs:[{resource:"G21_MATERIAL",quantity:5}],enables:["arena"]},
    {id:"arena",kind:"action",maxUses:1,
      gainRows:[{eventId:"battle-plan",pointsPerUse:10,capPoints:10,requiresAny:[["gear-21"]]}]},
    {id:"iso-p4",kind:"upgrade",maxUses:1,gains:{},costs:[{resource:"ISO_MATERIAL",quantity:2}],enables:["iso-objective"]},
    {id:"iso-objective",kind:"action",maxUses:1,
      gainRows:[{eventId:"emerald",pointsPerUse:10,capPoints:10,requiresAny:[["iso-p4"]]}]},
    {id:"next-upgrade",kind:"upgrade",maxUses:1,gains:{emerald:10},costs:[{resource:"SC",quantity:4}]}
  ]});
  const strategy=result.strategies[0];
  assert.ok(strategy,"each later upgrade is funded only by the earlier completed objective or tier");
  assert.deepEqual(strategy.selected.map(row=>row.id),
    ["level-110","battleworld","gear-21","arena","iso-p4","iso-objective","next-upgrade"]);
  assert.deepEqual(strategy.receipts,[
    {resource:"G21_MATERIAL",quantity:5},
    {resource:"ISO_MATERIAL",quantity:2},
    {resource:"SC",quantity:4}
  ]);
  assert.deepEqual(strategy.costs,[
    {resource:"G21_MATERIAL",quantity:5},
    {resource:"ISO_MATERIAL",quantity:2},
    {resource:"SC",quantity:7}
  ]);
  assert.deepEqual(strategy.netCosts,[
    {resource:"G21_MATERIAL",quantity:0},
    {resource:"ISO_MATERIAL",quantity:0},
    {resource:"SC",quantity:3}
  ]);
  assert.ok(strategy.events.every(row=>row.targetReached));
  assert.equal(strategy.events.find(row=>row.id==="emerald").tiersReached.length,2);

  const underfunded=optimizeStrategicPlan({now,events:[event("annihilus",[
    {tier:1,goal:10,rewards:[{id:"G21_MATERIAL",quantity:5}]}
  ])],targets:{annihilus:1},stock:{SC:2,G21_MATERIAL:0},options:[
    {id:"level-110",kind:"upgrade",maxUses:1,gains:{},costs:[{resource:"SC",quantity:3}],enables:["battleworld"]},
    {id:"battleworld",kind:"action",maxUses:1,
      gainRows:[{eventId:"annihilus",pointsPerUse:10,capPoints:10,requiresAny:[["level-110"]]}]}
  ]});
  assert.equal(underfunded.strategies.length,0,"a future tier reward cannot fund the first upgrade");
});

test("free-action tier previews show only newly crossed reward thresholds",()=>{
  const rows=[{analysis:{event:{id:"emerald",name:"Tyrannie d’émeraude"},tiers:[
    {tier:31,goal:350_000,rewards:[{id:"JUBILEE_DIAMOND",nameFr:"Jubilé · 2 losanges",quantity:1}]},
    {tier:32,goal:375_000,rewards:[{id:"SC",nameFr:"Or",quantity:5_000_000}]},
    {tier:33,goal:400_000,rewards:[{id:"Cull Obsidian",quantity:1}]}
  ]}}];
  const before={emerald:343_000};
  const twoBattles=projectedTierRewardSources(rows,before,{emerald:367_000});
  assert.deepEqual(twoBattles.map(source=>source.tier),[31]);
  assert.equal(twoBattles[0].eventName,"Tyrannie d’émeraude");
  assert.equal(twoBattles[0].goal,350_000);
  assert.equal(twoBattles[0].reward.nameFr,"Jubilé · 2 losanges");
  const freeMaximum=projectedTierRewardSources(rows,before,{emerald:385_000});
  assert.deepEqual(freeMaximum.map(source=>source.tier),[31,32]);
  assert.equal(freeMaximum.some(source=>source.tier===33),false);
  assert.deepEqual(projectedTierRewardSources(rows,before,{emerald:343_000}),[]);
});


test("dynamic planning discovers a second upgrade only after claiming the first tier reward",()=>{
  const roster=[{id:"one",gearTier:20},{id:"two",gearTier:20}];
  const result=optimizeDynamicStrategicPlan({now,events:[{...event("cascade",[
    {tier:1,goal:1,rewards:[{id:"G21",quantity:1}]},
    {tier:2,goal:2,rewards:[{id:"G21",quantity:1}]}
  ]),claimableTiersKnown:true}],targets:{cascade:2},stock:{G21:0},initialState:{roster},maxDepth:12,
  discoverOptions:state=>{
    const options=[];
    if(!state.uses.has("start"))options.push({id:"start",kind:"action",label:"Action gratuite",maxUses:1,
      gainRows:[{eventId:"cascade",pointsPerUse:1,capPoints:1}],presentation:{mode:"Battleworld"}});
    const character=state.roster.find(row=>row.gearTier===20);
    if(character&&(state.receipts.G21||0)-(state.spent.G21||0)>0)options.push({id:"g21:"+character.id,kind:"upgrade",
      label:"Passer "+character.id+" au G21",maxUses:1,gains:{cascade:1},costs:[{resource:"G21",quantity:1}],
      presentation:{kind:"gearTier",character:{id:character.id},from:20,to:21}});
    return options;
  }});
  const strategy=result.strategies.find(row=>row.steps.filter(step=>step.kind==="upgrade").length===2);
  assert.ok(strategy);
  assert.deepEqual(strategy.steps.map(step=>step.kind),["action","claim","upgrade","claim","upgrade"]);
  assert.equal(strategy.steps[0].label,"Action gratuite");
  assert.equal(result.newUpgradesDiscovered>=2,true);
  assert.equal(strategy.remainingInventory.G21,0);
});

test("a tier already claimable in the real snapshot is simulated as an explicit first step",()=>{
  const roster=[{id:"one",gearTier:20}];
  const result=optimizeDynamicStrategicPlan({now,events:[{...event("already-claimable",
    [{tier:1,goal:1,rewards:[{id:"G21",quantity:1}]},{tier:2,goal:2,rewards:[]}]),currentPoints:1,claimableTiers:[1],claimableTiersKnown:true}],
    targets:{"already-claimable":2},stock:{G21:0},initialState:{roster},maxDepth:6,
    discoverOptions:state=>(state.receipts.G21||0)-(state.spent.G21||0)>0&&state.roster[0].gearTier===20?
      [{id:"g21:one",kind:"upgrade",maxUses:1,costs:[{resource:"G21",quantity:1}],gains:{"already-claimable":1},
        presentation:{kind:"gearTier",character:{id:"one"},from:20,to:21}}]:[]});
  const strategy=result.strategies.find(row=>row.steps.some(step=>step.kind==="upgrade"));
  assert.ok(strategy);
  assert.deepEqual(strategy.steps.map(step=>step.kind),["claim","upgrade"]);
  assert.deepEqual(strategy.steps[0].rewards,[{resource:"G21",quantity:1}]);
  assert.equal(strategy.remainingInventory.G21,0);
});

test("alternate cost routes cannot apply one upgrade twice",()=>{
  const roster=[{id:"one",gearTier:20}];
  const result=optimizeDynamicStrategicPlan({now,events:[event("routes")],targets:{routes:1},stock:{MAT:2},
    initialState:{roster},discoverOptions:()=>[
      {id:"route-a",kind:"upgrade",maxUses:1,conflictKey:"one|gearTier||20",gains:{routes:1},
        costs:[{resource:"MAT",quantity:1}],presentation:{kind:"gearTier",character:{id:"one"},from:20,to:21}},
      {id:"route-b",kind:"upgrade",maxUses:1,conflictKey:"one|gearTier||20",gains:{routes:1},
        costs:[{resource:"MAT",quantity:1}],presentation:{kind:"gearTier",character:{id:"one"},from:20,to:21}}
    ]});
  assert.ok(result.strategies.every(strategy=>strategy.steps.filter(step=>step.kind==="upgrade").length<=1));
});

test("future daily logins cannot fund a reward before its event deadline",()=>{
  const result=optimizeDynamicStrategicPlan({now,events:[event("deadline",
    [{tier:1,goal:1,rewards:[{id:"G21",quantity:1}]}])],targets:{deadline:1},stock:{G21:0},
    discoverOptions:()=>[{id:"login",kind:"action",maxUses:1,timePerUseSeconds:86400,endTime:now+3600,
      gainRows:[{eventId:"deadline",pointsPerUse:1,capPoints:1}]}]});
  assert.equal(result.strategies.length,0);
});

test("unknown claim behavior never finances an upgrade",()=>{
  const result=optimizeDynamicStrategicPlan({now,events:[event("uncertain",[{tier:1,goal:1,rewards:[{id:"G21",quantity:1}]}])],
    targets:{uncertain:1},stock:{G21:0},initialState:{roster:[{id:"one",gearTier:20}]},
    discoverOptions:state=>!state.uses.has("start")?[{id:"start",kind:"action",maxUses:1,
      gainRows:[{eventId:"uncertain",pointsPerUse:1,capPoints:1}],presentation:{mode:"Battleworld"}}]:[]});
  assert.equal(result.strategies.some(strategy=>strategy.steps.some(step=>step.kind==="upgrade")),false);
  assert.ok(result.strategies[0].unknownRewards.some(row=>row.reason==="claim-mode-unknown"));
});

test("bounded dynamic discovery can execute a ten-upgrade reward cascade",()=>{
  const roster=Array.from({length:11},(_,index)=>({id:"character-"+String(index+1).padStart(2,"0"),gearTier:20}));
  const tiers=Array.from({length:10},(_,index)=>({tier:index+1,goal:index+1,rewards:[{id:"G21",quantity:1}]}));
  const result=optimizeDynamicStrategicPlan({now,events:[{...event("long-cascade",tiers),claimableTiersKnown:true}],
    targets:{"long-cascade":10},stock:{G21:0},initialState:{roster},maxDepth:32,maxNodes:5000,maxStates:64,
    discoverOptions:state=>{
      const options=[];
      if(!state.uses.has("open"))options.push({id:"open",kind:"action",label:"Action initiale",maxUses:1,
        gainRows:[{eventId:"long-cascade",pointsPerUse:1,capPoints:1}],presentation:{mode:"Battleworld"}});
      const character=state.roster.filter(row=>row.gearTier===20).sort((a,b)=>a.id.localeCompare(b.id))[0];
      if(character&&(state.receipts.G21||0)-(state.spent.G21||0)>0)options.push({id:"g21:"+character.id,kind:"upgrade",
        label:"Améliorer "+character.id,maxUses:1,gains:{"long-cascade":1},costs:[{resource:"G21",quantity:1}],
        presentation:{kind:"gearTier",character:{id:character.id},from:20,to:21}});
      return options;
    }});
  const strategy=result.strategies.find(row=>row.steps.filter(step=>step.kind==="upgrade").length>=10);
  assert.ok(strategy);
  assert.equal(strategy.steps.filter(step=>step.kind==="upgrade").length,10);
  assert.ok(result.newUpgradesDiscovered>=10);
  assert.equal(strategy.events.find(row=>row.id==="long-cascade").reachedTier,10);
  assert.equal(strategy.remainingInventory.G21,0);
});


test("dynamic sibling branches keep roster and reward state isolated",()=>{
  const roster=[{id:"one",gearTier:1},{id:"two",gearTier:1}],observed=new Map();
  const events=[
    {...event("branches-one",[{tier:1,goal:1,rewards:[{id:"R1",quantity:1}]}]),claimMode:"automatic",claimableTiersKnown:true},
    {...event("branches-two",[{tier:1,goal:1,rewards:[{id:"R2",quantity:1}]}]),claimMode:"automatic",claimableTiersKnown:true}
  ];
  const options=[
    {id:"upgrade-one",kind:"upgrade",maxUses:1,gains:{"branches-one":1},
      presentation:{kind:"gearTier",character:{id:"one"},from:1,to:2}},
    {id:"upgrade-two",kind:"upgrade",maxUses:1,gains:{"branches-two":1},
      presentation:{kind:"gearTier",character:{id:"two"},from:1,to:2}}
  ];
  const result=optimizeDynamicStrategicPlan({now,events,targets:{"branches-one":1,"branches-two":1},stock:{},
    initialState:{roster},maxStates:16,maxNodes:100,maxDepth:4,
    discoverOptions:state=>{
      if(state.selectedUpgrades.size===1){
        const id=[...state.selectedUpgrades][0];
        observed.set(id,{roster:state.roster.map(row=>row.gearTier),receipts:{...state.receipts},
          receiptKeys:[...state.receiptKeys].sort(),selected:[...state.selectedUpgrades].sort()});
      }
      return options.filter(option=>!state.selectedUpgrades.has(option.id));
    }});
  assert.equal(result.strategies.length>0,true);
  assert.deepEqual(observed.get("upgrade-one"),{roster:[2,1],receipts:{R1:1},
    receiptKeys:["tier:branches-one:1:0"],selected:["upgrade-one"]});
  assert.deepEqual(observed.get("upgrade-two"),{roster:[1,2],receipts:{R2:1},
    receiptKeys:["tier:branches-two:1:0"],selected:["upgrade-two"]});
  assert.deepEqual(roster.map(row=>row.gearTier),[1,1]);
});

test("dynamic re-investment crosses event boundaries and returns to the first event",()=>{
  const roster=[{id:"one",gearTier:20},{id:"two",gearTier:20}];
  const events=[
    {...event("first",[{tier:1,goal:1,rewards:[{id:"G21",quantity:1}]},{tier:2,goal:2,rewards:[{id:"G21",quantity:1}]}]),claimableTiersKnown:true},
    event("second",[{tier:1,goal:1,claimMode:"automatic",rewards:[{id:"G21",quantity:1}]}])
  ];
  const result=optimizeDynamicStrategicPlan({now,events,targets:{first:2,second:1},stock:{G21:0},initialState:{roster},
    discoverOptions:state=>{
      const options=[];
      if(!state.uses.has("start"))options.push({id:"start",kind:"action",maxUses:1,
        gainRows:[{eventId:"first",pointsPerUse:1,capPoints:1}],presentation:{mode:"Battleworld"}});
      const candidate=state.roster.find(row=>row.gearTier===20);
      if(candidate&&(state.receipts.G21||0)-(state.spent.G21||0)>0)options.push({id:"upgrade:"+candidate.id,kind:"upgrade",
        maxUses:1,gains:{[candidate.id==="one"?"second":"first"]:1},costs:[{resource:"G21",quantity:1}],
        presentation:{kind:"gearTier",character:{id:candidate.id},from:20,to:21}});
      return options;
    },maxDepth:12});
  const strategy=result.strategies.find(row=>row.steps.some(step=>step.id==="upgrade:one")&&row.steps.some(step=>step.id==="upgrade:two"));
  assert.ok(strategy);
  assert.deepEqual(strategy.events.filter(row=>row.pointsGained>0).map(row=>row.id).sort(),["first","second"]);
  assert.ok(strategy.steps.findIndex(step=>step.id==="upgrade:one")<strategy.steps.findIndex(step=>step.id==="upgrade:two"));
  assert.ok(strategy.steps.some(step=>step.kind==="claim"));
});


test("async dynamic search yields progressive snapshots and matches the synchronous oracle",async()=>{
  const roster=[{id:"one",gearTier:20},{id:"two",gearTier:20}];
  const events=[{...event("cascade",[
    {tier:1,goal:1,rewards:[{id:"G21",quantity:1}]},
    {tier:2,goal:2,rewards:[{id:"G21",quantity:1}]}
  ]),claimableTiersKnown:true}];
  const discover=state=>{
    const options=[];
    if(!state.uses.has("start"))options.push({id:"start",kind:"action",label:"Free action",maxUses:1,
      gainRows:[{eventId:"cascade",pointsPerUse:1,capPoints:1}],presentation:{mode:"Battleworld"}});
    const character=state.roster.find(row=>row.gearTier===20);
    if(character&&(state.receipts.G21||0)-(state.spent.G21||0)>0)options.push({id:"g21:"+character.id,kind:"upgrade",
      label:"Gear "+character.id,maxUses:1,gains:{cascade:1},costs:[{resource:"G21",quantity:1}],
      presentation:{kind:"gearTier",character:{id:character.id},from:20,to:21}});
    return options;
  };
  const input={now,events,targets:{cascade:2},stock:{G21:0},initialState:{roster},maxDepth:12,
    maxNodes:100,maxStates:16,maxAlternatives:5};
  const reference=optimizeDynamicStrategicPlan({...input,discoverOptions:discover});
  const progress=[];
  const candidate=await optimizeDynamicStrategicPlanAsync({...input,discoverOptions:async state=>discover(state),
    onProgress:snapshot=>progress.push(snapshot)});
  assert.deepEqual(candidate,reference);
  assert.ok(progress.length>0);
  assert.ok(progress.some(snapshot=>snapshot.strategies.some(strategy=>
    strategy.steps.some(step=>step.kind==="claim")||strategy.steps.some(step=>step.kind==="upgrade"))));
  assert.ok(progress.at(-1).nodes<=candidate.nodes);
});


test("dynamic action steps expose only rewards credited by that transition",()=>{
  const result=optimizeDynamicStrategicPlan({now,events:[{...event("direct",[
    {tier:1,goal:5,rewards:[]}
  ]),claimableTiersKnown:true}],targets:{direct:1},stock:{},
    discoverOptions:()=>[{id:"vision-action",kind:"action",label:"Combattre avec Vision",maxUses:1,
      gains:{direct:5},receiptRows:[{key:"direct:vision-g19",resource:"STRIKE",quantity:20,requiredUses:1,
        metadata:{name:"Jetons du S.T.R.I.K.E.",characterId:"Vision",type:"currency"}}],
      presentation:{mode:"war"}}]});
  const step=result.strategies[0].steps.find(row=>row.id==="vision-action");
  assert.deepEqual(step.rewards,[{resource:"STRIKE",quantity:20,name:"Jetons du S.T.R.I.K.E.",characterId:"Vision",type:"currency"}]);
});
