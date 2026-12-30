import test from "node:test";
import assert from "node:assert/strict";
import {buildStrategicOptimization,missingStrategicPrerequisiteLevers,summarizePlayableActions,summarizeSharedPlayableActions} from "../../public/event-planner/lib/strategy-model.js";
import {actionCountLabel} from "../../public/event-planner/lib/objective-ledger.js";

const now=1_800_000_000;
const tiers=[{tier:1,goal:10,rewards:[{name:"Palier test",quantity:1}]}];
const event=(id,{endTime=now+3600,points=0}={})=>({id,name:`Événement ${id}`,supported:true,
  event:{id,name:`Événement ${id}`,points,currentTier:0,progressState:"available",endTime},tiers,levers:[],actions:[],groups:[],uncappedResources:[]});
const character={id:"CaptainAmerica",name:"Captain America"};
const gearLever={kind:"gearTier",character,from:20,to:21,uncappedPoints:0,
  unlockedActions:[{index:0,points:10}]};
const blockedFight={index:0,kind:"fight",mode:"blitz",status:"blocked",pointsPerAction:10,remaining:10,fightsLeft:1,
  character,subject:{type:"character"},reason:{code:"gearTier"},requirements:{gearTier:21}};
const exactGearCost={status:"known",costQuality:"exact",costs:[{itemId:"MAT",quantity:1}],prerequisite:{status:"met"}};

test("the adapter charges one shared character upgrade and one matching fight across two events",()=>{
  const first=event("alpha"),second=event("beta");
  first.levers=[gearLever];second.levers=[gearLever];
  for(const row of [first,second]){row.actions=[blockedFight];row.groups=[{key:"CaptainAmerica|blitz",kind:"fight",mode:"blitz",character,actions:[0]}];}
  const result=buildStrategicOptimization({analyses:[first,second],targets:{alpha:1,beta:1},now,
    getCost:lever=>lever.kind==="gearTier"?exactGearCost:null,
    stockFor:id=>id==="MAT"?{quantity:1}:null});
  assert.equal(result.strategies[0].eventsWithTiers,2);
  assert.deepEqual(result.strategies[0].costs.map(item=>[item.resource,item.quantity]),[["MAT",1]]);
  const actionOptions=result.options.filter(option=>option.kind==="action");
  assert.equal(actionOptions.length,1,"the same qualifying fight is represented once");
  assert.equal(actionOptions[0].maxUses,1);
  assert.equal(result.strategies[0].selected.filter(item=>item.kind==="upgrade").length,1);
  assert.equal(result.strategies[0].selected.filter(item=>item.kind==="action").length,1);
});

test("the adapter can choose a combination from strategy candidates beyond the legacy top recommendation",()=>{
  const row=event("alpha");
  const lever=(id,points)=>({kind:"gearTier",character:{id,name:id},from:20,to:21,uncappedPoints:points,unlockedActions:[]});
  const smallA=lever("A",6),smallB=lever("B",4),large=lever("C",10);
  row.levers=[large];
  row.strategyLevers=[smallA,smallB,large];
  const result=buildStrategicOptimization({analyses:[row],targets:{alpha:1},now,
    getCost:lever=>({status:"known",costQuality:"exact",costs:[{itemId:"MAT",quantity:lever.character.id==="C"?4:1}]}),
    stockFor:()=>({quantity:10})});
  const selected=result.strategies[0].selected.map(choice=>choice.id);
  assert.deepEqual(selected,["A|gearTier||20|21","B|gearTier||20|21"]);
  assert.equal(result.strategies[0].events[0].targetReached,true);
  assert.equal(result.strategies[0].costs[0].quantity,2);
});

test("the global search compares distinct official XP module routes without merging resource types",()=>{
  const row=event("alpha");
  row.levers=[{kind:"level",character,from:90,to:91,uncappedPoints:10,unlockedActions:[]}];
  const cost={status:"known",costQuality:"verified-upper-bound",costs:[{itemId:"CONSUMABLE_XPLVL20",quantity:2}],
    prerequisite:{status:"met"},trainingStrategies:{status:"known",
      stockCovered:{costs:[{itemId:"CONSUMABLE_XPLVL40",quantity:3},{itemId:"SC",quantity:10}]},
      lowestGold:{costs:[{itemId:"CONSUMABLE_XPLVL80",quantity:1},{itemId:"SC",quantity:5}]},
      leastOverfill:{costs:[{itemId:"CONSUMABLE_XPLVL20",quantity:2}]}}};
  const stocks={CONSUMABLE_XPLVL20:2,CONSUMABLE_XPLVL40:3,CONSUMABLE_XPLVL80:1,SC:20};
  const result=buildStrategicOptimization({analyses:[row],targets:{alpha:1},now,getCost:()=>cost,
    stockFor:id=>Object.hasOwn(stocks,id)?{quantity:stocks[id]}:null,
    resourceMeta:{CONSUMABLE_XPLVL20:{category:"training"},CONSUMABLE_XPLVL40:{category:"training"},
      CONSUMABLE_XPLVL80:{category:"training"},SC:{category:"gold"}}});
  assert.equal(result.strategies.length,3,"all non-dominated official training routes remain available to compare");
  assert.ok(result.strategies.every(strategy=>strategy.events[0].targetReached));
  assert.ok(result.strategies.every(strategy=>strategy.selected[0].costQuality==="verified-upper-bound"));
  assert.equal(new Set(result.strategies.map(strategy=>JSON.stringify(strategy.costs.map(item=>[item.resource,item.quantity])))).size,3);
  assert.ok(result.options.some(option=>option.label.includes("route à l’or minimal")));
  assert.ok(result.options.some(option=>option.label.includes("surplus d’XP minimal")));
});

test("one gold expenditure advances every active event that scores the same resource spend",()=>{
  const first=event("alpha"),second=event("beta");
  const spend={index:0,kind:"spend",resource:"gold",status:"resource",pointsPerAction:10,remaining:10,remainingUnits:1};
  first.actions=[spend];second.actions=[spend];
  const result=buildStrategicOptimization({analyses:[first,second],targets:{alpha:1,beta:1},now,
    stockFor:id=>id==="SC"?{quantity:1}:null,
    resourceFor:key=>key==="gold"?{itemId:"SC",label:"Or"}:null});
  assert.equal(result.strategies[0].eventsWithTiers,2);
  assert.deepEqual(result.strategies[0].costs.map(item=>[item.resource,item.quantity]),[["SC",1]]);
  assert.equal(result.strategies[0].selected.filter(item=>item.id==="spend:SC").length,1);
});

test("a verified character-level prerequisite is surfaced, costed, and ordered before dependent gear",()=>{
  const row=event("alpha");
  row.levers=[{kind:"gearTier",character,from:20,to:21,uncappedPoints:10,unlockedActions:[]}];
  const gear={...exactGearCost,prerequisite:{status:"unmet",currentCharacterLevel:50,characterLevel:60}};
  const level={status:"known",costQuality:"exact",costs:[{itemId:"XP",quantity:2}],prerequisite:{status:"met"}};
  const getCost=lever=>lever.kind==="gearTier"?gear:lever.kind==="level"?level:null;
  const synthetic=missingStrategicPrerequisiteLevers([row],getCost);
  assert.equal(synthetic.length,1);
  const result=buildStrategicOptimization({analyses:[row],targets:{alpha:1},now,getCost,
    stockFor:id=>({quantity:id==="XP"?2:1})});
  const ids=result.strategies[0].selected.map(item=>item.id);
  assert.deepEqual(ids,["CaptainAmerica|level||50|60","CaptainAmerica|gearTier||20|21"]);
  assert.equal(result.strategies[0].events[0].targetReached,true);
  assert.deepEqual(result.strategies[0].costs.map(item=>[item.resource,item.quantity]),[["MAT",1],["XP",2]]);
});

test("a synthetic prerequisite includes lower level-score thresholds crossed on the way",()=>{
  const row=event("alpha");
  row.tiers=[{tier:1,goal:15,rewards:[]}];
  row.levers=[
    {kind:"level",character,from:50,to:55,uncappedPoints:5,unlockedActions:[]},
    {kind:"gearTier",character,from:20,to:21,uncappedPoints:10,unlockedActions:[]}
  ];
  const gear={...exactGearCost,prerequisite:{status:"unmet",currentCharacterLevel:50,characterLevel:60}};
  const getCost=lever=>lever.kind==="gearTier"?gear:{status:"known",costQuality:"exact",
    costs:[{itemId:"XP",quantity:lever.to===55?1:2}],prerequisite:{status:"met"}};
  const result=buildStrategicOptimization({analyses:[row],targets:{alpha:1},now,getCost,
    stockFor:id=>({quantity:id==="XP"?2:1})});
  const levelChoice=result.strategies[0].selected.find(item=>item.id.includes("|level|"));
  assert.equal(levelChoice.id,"CaptainAmerica|level||50|60");
  assert.equal(result.strategies[0].events[0].pointsGained,15);
  assert.equal(result.strategies[0].events[0].targetReached,true);
});

test("partial costs stay unknown and an uncovered official upper bound is not called impossible",()=>{
  const row=event("alpha");
  row.levers=[{kind:"gearTier",character,from:20,to:21,uncappedPoints:10,unlockedActions:[]}];
  const partial={status:"known",costQuality:"partial",costs:[{itemId:"MAT",quantity:1}]};
  const partialResult=buildStrategicOptimization({analyses:[row],targets:{alpha:1},now,getCost:()=>partial,
    stockFor:()=>({quantity:10})});
  assert.equal(partialResult.unknown.cost,1);
  assert.equal(partialResult.strategies.length,0);

  const upper={status:"known",costQuality:"verified-upper-bound",costs:[{itemId:"MAT",quantity:3}]};
  const upperResult=buildStrategicOptimization({analyses:[row],targets:{alpha:1},now,getCost:()=>upper,
    stockFor:()=>({quantity:2})});
  assert.equal(upperResult.unknown.upperBoundShortfall,1);
  assert.equal(upperResult.strategies.length,0);
});

test("expired events and their actions are excluded before combinations are searched",()=>{
  const row=event("expired",{endTime:now-1});
  row.levers=[{kind:"gearTier",character,from:20,to:21,uncappedPoints:10,unlockedActions:[]}];
  const result=buildStrategicOptimization({analyses:[row],targets:{expired:1},now,
    getCost:()=>exactGearCost,stockFor:()=>({quantity:1})});
  assert.equal(result.status,"unavailable");
  assert.equal(result.strategies.length,0);
});

test("cross-event combat reuse requires the identical named characters and requirements",()=>{
  const a=event("alpha"),b=event("beta"),c=event("gamma"),d=event("delta"),e=event("epsilon");
  const fight=(person,modes,requirements={})=>({index:0,kind:"fight",mode:modes.length>1?"multi":modes[0],modes,
    status:"doable",pointsPerAction:10,remaining:10,fightsLeft:1,character:person,
    subject:{type:person?"character":"any"},requirements});
  a.actions=[fight(character,["blitz","war"])];
  b.actions=[fight({...character},["blitz"])];
  c.actions=[fight({id:"B",name:"B"},["blitz"])];
  d.actions=[fight(null,["blitz"])];
  e.actions=[fight(character,["blitz"],{gearTier:21})];
  for(const row of [a,b,c,d,e])row.groups=[{key:row.id,actions:[0]}];
  const result=buildStrategicOptimization({
    analyses:[a,b,c,d,e],
    targets:{alpha:1,beta:1,gamma:1,delta:1,epsilon:1},
    now
  });
  const actions=result.options.filter(option=>option.kind==="action");
  assert.equal(actions.length,3);
  const captain=actions.find(option=>option.presentation.characters.some(person=>person.id==="CaptainAmerica")&&
    option.gainRows.some(row=>row.eventId==="alpha"));
  assert.equal(captain.presentation.mode,"blitz");
  assert.deepEqual(captain.presentation.characters.map(person=>person.id),["CaptainAmerica"]);
  assert.deepEqual(captain.presentation.events.sort(),["alpha","beta","epsilon"]);
  const generic=actions.find(option=>option.gainRows.some(row=>row.eventId==="delta"));
  assert.match(generic.label,/Personnage de votre choix/);
  assert.ok(actions.some(option=>option.presentation.characters.some(person=>person.id==="B")));
  assert.ok(actions.some(option=>option.presentation.characters.length===0));
  assert.ok(actions.some(option=>option.gainRows.some(row=>row.eventId==="epsilon")));
});

test("planning keeps specific game modes and real action units",()=>{
  const row=event("battleworld");
  row.actions=[{index:0,kind:"mode",mode:"battleworld",modes:["battleworld"],unit:"wave",status:"doable",
    pointsPerAction:1,remaining:1,fightsLeft:1,subject:{type:"any"},requirements:{}}];
  row.groups=[{key:"battleworld|wave",kind:"mode",mode:"battleworld",actions:[0]}];
  const summary=summarizePlayableActions({event:row.event,actions:row.actions})[0];
  assert.equal(summary.mode,"battleworld");
  assert.equal(summary.unit,"wave");
  assert.equal(actionCountLabel(summary.uses,summary.unit),"1 vague restante");
  const result=buildStrategicOptimization({analyses:[row],targets:{battleworld:1},now});
  const option=result.options.find(item=>item.kind==="action");
  assert.match(option.label,/Battleworld · Personnage de votre choix/);
  assert.equal(option.presentation.unit,"wave");
});

test("incompatible modes and unverified trait squads are kept separate",()=>{
  const a=event("alpha"),b=event("beta"),c=event("gamma");
  const base={index:0,kind:"fight",status:"doable",pointsPerAction:10,remaining:10,fightsLeft:1};
  a.actions=[{...base,mode:"blitz",character,subject:{type:"character"}}];
  b.actions=[{...base,mode:"war",character,subject:{type:"character"}}];
  c.actions=[{...base,mode:"blitz",subject:{type:"trait",traitId:"Hero",team:true}}];
  for(const row of [a,b,c])row.groups=[{key:row.id,actions:[0]}];
  const result=buildStrategicOptimization({analyses:[a,b,c],targets:{alpha:1,beta:1,gamma:1},now});
  assert.equal(result.options.filter(option=>option.kind==="action").length,3);
});

test("an unscoped character fight never inherits Battleworld rewards, while Battleworld objectives still share one wave",()=>{
  const a=event("tornado"),b=event("battleworld-one"),c=event("battleworld-two");
  const generic={kind:"fight",mode:"any",modes:["any"],unit:"combat",status:"doable",pointsPerAction:5,
    remaining:5,fightsLeft:1,character:{id:"Tornado",name:"Tornade (Puissante)"},
    subject:{type:"character"},requirements:{}};
  const wave={kind:"mode",mode:"battleworld",modes:["battleworld"],unit:"wave",status:"doable",
    pointsPerAction:1,remaining:1,fightsLeft:1,subject:{type:"any"},requirements:{}};
  a.actions=[{...generic,index:0}];b.actions=[{...wave,index:0}];c.actions=[{...wave,index:0}];
  for(const row of [a,b,c])row.groups=[{key:row.id,actions:[0]}];
  const result=buildStrategicOptimization({analyses:[a,b,c],targets:{tornado:1,"battleworld-one":1,"battleworld-two":1},now});
  const actions=result.options.filter(option=>option.kind==="action");
  assert.equal(actions.length,2);
  const tornadoAction=actions.find(option=>option.presentation.characters.some(person=>person.id==="Tornado"));
  const battleworldAction=actions.find(option=>option.presentation.mode==="battleworld");
  assert.deepEqual(tornadoAction.gainRows.map(row=>row.eventId),["tornado"]);
  assert.deepEqual(battleworldAction.gainRows.map(row=>row.eventId),["battleworld-one","battleworld-two"]);
});


test("model adapter invokes state-aware discovery after simulated tier claims",()=>{
  const analysis=event("dynamic",{points:0});
  analysis.event.claimableTiersKnown=true;
  analysis.tiers=[{tier:1,goal:1,rewards:[{id:"G21",quantity:1}]}];
  const roster=[{id:"A",gearTier:20}];
  const result=buildStrategicOptimization({analyses:[analysis],targets:{dynamic:1},now,
    stockFor:()=>null,resourceFor:()=>null,dynamicRoster:roster,dynamicLimits:{maxDepth:8},
    dynamicDiscover:state=>{
      if(!state.uses.has("start"))return [{id:"start",kind:"action",maxUses:1,gainRows:[
        {eventId:"dynamic",pointsPerUse:1,capPoints:1}],presentation:{mode:"Battleworld"}}];
      if((state.receipts.G21||0)-(state.spent.G21||0)>0&&state.roster[0].gearTier===20)
        return [{id:"g21:A",kind:"upgrade",maxUses:1,gains:{dynamic:1},costs:[{resource:"G21",quantity:1}],
          presentation:{kind:"gearTier",character:{id:"A"},from:20,to:21}}];
      return [];
    }});
  assert.equal(result.searchMode,"dynamic-bounded");
  assert.ok(result.strategies.some(strategy=>strategy.steps.some(step=>step.kind==="claim")&&
    strategy.steps.some(step=>step.kind==="upgrade")));
});


test("one confirmed action for the same character satisfies multiple minimum gear thresholds without merging another character",()=>{
  const makeAction=(index,characterId,gearTier,phasePoints)=>({
    index,kind:"fight",mode:"blitz",status:"doable",character:{id:characterId,name:characterId},
    subject:{type:"character"},requirements:{gearTier},remaining:1,pointsPerAction:1,
    phasePoints,fightsLeft:1
  });
  const analysis={event:{id:"emerald",name:"Tyrannie d’émeraude",endTime:now+3600},actions:[
    makeAction(0,"Vision",19,10),
    makeAction(1,"Vision",20,20),
    makeAction(2,"Crossbones",19,7)
  ]};
  const groups=summarizeSharedPlayableActions([analysis],now);
  assert.equal(groups.length,2);
  const vision=groups.find(group=>group.characters.some(person=>person.id==="Vision"));
  const crossbones=groups.find(group=>group.characters.some(person=>person.id==="Crossbones"));
  assert.equal(vision.uses,1);
  assert.equal(vision.rows.length,2);
  assert.equal(vision.events[0].points,30);
  assert.equal(crossbones.rows.length,1);
  assert.equal(crossbones.events[0].points,7);
});


test("the plan options reuse one confirmed same-character action across minimum gear thresholds",()=>{
  const row=event("emerald");
  row.actions=[
    {index:0,kind:"fight",mode:"blitz",status:"doable",pointsPerAction:10,remaining:10,fightsLeft:1,
      phasePoints:10,character,subject:{type:"character"},requirements:{gearTier:19}},
    {index:1,kind:"fight",mode:"blitz",status:"doable",pointsPerAction:20,remaining:20,fightsLeft:1,
      phasePoints:20,character,subject:{type:"character"},requirements:{gearTier:20}}
  ];
  row.groups=[{actions:[0,1]}];
  const result=buildStrategicOptimization({analyses:[row],targets:{emerald:1},now});
  const actions=result.options.filter(option=>option.kind==="action");
  assert.equal(actions.length,1);
  assert.deepEqual(actions[0].presentation.sourceKeys,["emerald:0","emerald:1"]);
});
