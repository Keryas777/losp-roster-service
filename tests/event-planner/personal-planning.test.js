import test from "node:test";
import assert from "node:assert/strict";
import {upgradeIdentity,normalizePersonalChoices,selectPersonalUpgrade,confirmedUpgrade,
  reconcilePersonalChoices,personalCostSummary,possibleUpgradeOption,personalProjectedScores,
  rewardSearchRows,groupRewardSearchRows} from "../../public/event-planner/lib/personal-planning.js";
import {summarizeSharedPlayableActions} from "../../public/event-planner/lib/strategy-model.js";
const lever={kind:"gearTier",character:{id:"YelenaBelova"},from:20,to:21};
const cost={status:"known",costQuality:"exact",prerequisite:{status:"met"},
  costs:[{itemId:"SC",quantity:8046000},{itemId:"GEAR_TEST",quantity:12}]};
const stock=id=>id==="GEAR_TEST"?{quantity:12}:null;
test("possible upgrade with unknown gold remains unplanned and retains its real cost",()=>{
  const option=possibleUpgradeOption(lever,{target:{kind:"gearTier"},cost,stockFor:stock});
  assert.equal(option.costs[0].quantity,8046000);
  const choices=normalizePersonalChoices(null);
  assert.deepEqual(choices.upgrades,{});
  assert.equal(personalCostSummary(choices.upgrades,stock).resources.length,0);
  assert.equal(selectPersonalUpgrade(choices,option),true);
  assert.equal(personalCostSummary(choices.upgrades,stock).resources[0].held,null);
  assert.equal(possibleUpgradeOption(lever,{target:{},cost,stockFor:()=>({quantity:0})}),null);
});
test("selection is account-local, deduplicated and confirmed only by roster",()=>{
  const a=normalizePersonalChoices(null),b=normalizePersonalChoices(null);
  const option=possibleUpgradeOption(lever,{target:{},cost,stockFor:stock});
  assert.equal(selectPersonalUpgrade(a,option),true);
  assert.equal(selectPersonalUpgrade(a,option),true);
  assert.equal(Object.keys(a.upgrades).length,1);
  assert.equal(Object.keys(b.upgrades).length,0);
  const saved=normalizePersonalChoices(JSON.parse(JSON.stringify(a)));
  assert.deepEqual(saved,a);
  assert.equal(reconcilePersonalChoices(saved,[{id:"YelenaBelova",gearTier:20}]),false);
  assert.equal(reconcilePersonalChoices(saved,null),false);
  assert.equal(reconcilePersonalChoices(saved,[{id:"YelenaBelova",gearTier:21}]),true);
  assert.deepEqual(saved.upgrades,{});
});
test("different targets for the same upgrade cannot spend the same resources twice",()=>{
  const choices=normalizePersonalChoices(null),option=possibleUpgradeOption(lever,{target:{},cost,stockFor:stock});
  assert.ok(selectPersonalUpgrade(choices,option));
  assert.equal(selectPersonalUpgrade(choices,{...option,presentation:{...lever,to:22}}),false);
  assert.equal(confirmedUpgrade({characterId:"X",kind:"iso",isoClass:"raider",to:10},[{id:"X",iso8:{raider:9}}]),false);
});
test("shared material totals and unknown balances remain distinct",()=>{
  const choices=normalizePersonalChoices(null);
  for(const id of ["A","B"])selectPersonalUpgrade(choices,{kind:"upgrade",presentation:{...lever,character:{id}},
    costs:[{resource:"SC",quantity:80},{resource:"GEAR_TEST",quantity:8}]});
  const summary=personalCostSummary(choices.upgrades,id=>id==="SC"?{quantity:100}:null);
  assert.deepEqual(summary.resources,[{resource:"SC",quantity:160,held:100,missing:60},
    {resource:"GEAR_TEST",quantity:16,held:null,missing:null}]);
});
const fight=(index,id,remaining)=>({index,kind:"fight",mode:"blitz",status:"doable",
  character:{id},subject:{type:"character"},remaining,pointsPerAction:5,fightsLeft:remaining/5});
const analysis=(id,actions,endTime=100)=>({event:{id,name:id,points:10,endTime},actions});
test("distinct named free fights stay separate while login groups and expired actions are excluded",()=>{
  const groups=summarizeSharedPlayableActions([
    analysis("A",[fight(0,"X",10),{index:1,kind:"login",status:"doable",remaining:10,pointsPerAction:5,remainingActions:2,loginResetWindows:2}]),
    analysis("B",[fight(0,"Y",15),{...fight(1,"Z",10),status:"done"}]),
    analysis("old",[fight(0,"Z",10)],20)
  ],30);
  const fights=groups.filter(g=>!g.login);
  assert.equal(groups.length,3);
  assert.equal(groups.find(g=>g.login).uses,2);
  assert.deepEqual(fights.map(g=>g.uses),[2,3]);
  assert.deepEqual(fights.map(g=>g.events.map(e=>e.id)),[["A"],["B"]]);
  assert.ok(groups.every(g=>g.events.every(e=>e.id!=="old")));
});
test("projections separate actual score and selected upgrades and deduplicate unlocks",()=>{
  const l={...lever,uncappedPoints:20,unlockedActions:[{index:1,points:15}]};
  const key=upgradeIdentity(l).key;
  const rows=[{analysis:{...analysis("A",[]),strategyLevers:[l,l]}}];
  assert.deepEqual(personalProjectedScores(rows,[],{},upgradeIdentity),{A:10});
  assert.deepEqual(personalProjectedScores(rows,[{events:[{id:"A",points:5}]}],{[key]:{}},upgradeIdentity),{A:50});
  assert.equal(rows[0].analysis.event.points,10);
});
test("reward search handles accents, claims, projections, expiry and unknown progress",()=>{
  const rewards=[{id:"SC",name:"Or",quantity:50}];
  const a={event:{id:"A",name:"Événement",points:10,endTime:100,claimableTiers:[1]},
    tiers:[{tier:1,goal:10,rewards},{tier:2,goal:20,rewards},{tier:3,goal:30,rewards}]};
  const rows=rewardSearchRows([a],{query:"evenement",now:50,projected:{A:25}});
  assert.deepEqual(rows.map(r=>r.status),["claimable","projected","available"]);
  assert.equal(rewardSearchRows([a],{query:"SC",now:101}).length,0);
  assert.equal(rewardSearchRows([{...a,event:{...a.event,points:null,claimableTiers:null}}],{now:50})[0].status,"unknown");
});


test("claimable selectable rewards are not added to guaranteed resource totals",()=>{
  const rows=[
    {eventId:"a",source:"tier",tier:2,status:"claimable",reward:{id:"CHAR_A",characterId:"A",type:"diamondPromotion",diamondLevel:2,quantity:1,choice:true}},
    {eventId:"a",source:"tier",tier:2,status:"claimable",reward:{id:"CHAR_B",characterId:"B",type:"diamondPromotion",diamondLevel:2,quantity:1,choice:true}},
    {eventId:"a",source:"tier",tier:2,status:"claimable",reward:{id:"SC",quantity:4000000,choice:false}}
  ];
  const groups=groupRewardSearchRows(rows,{filter:"all"});
  const choices=groups.filter(group=>group.reward.type==="diamondPromotion");
  assert.equal(choices.length,2);
  assert.ok(choices.every(group=>group.claimableQuantity===0&&group.claimableChoiceSources===1));
  assert.equal(groups.find(group=>group.reward.id==="SC").claimableQuantity,4000000);
});
