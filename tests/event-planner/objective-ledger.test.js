import test from "node:test";
import assert from "node:assert/strict";
import {projectedTierRows,projectedTierRewardSources,directRewardGroupsForActionMembers,mergeRewardItems,rewardsForCompletedObjectives,objectiveReward,investmentSequence} from "../../public/event-planner/lib/objective-ledger.js";

test("direct objective rows keep selectable alternatives separate from guaranteed phase points",()=>{
  const tier={rewards:[
    {id:"EVTA_META_PHASE",quantity:7,choice:false},
    {id:"GOLD",quantity:4000000,choice:false},
    {id:"JUBILEE_DIAMOND",characterId:"Jubilee",diamondLevel:2,quantity:1,choice:true}
  ]};
  const result=objectiveReward({"0":tier},{rewardTier:1});
  assert.equal(result.points,7);
  assert.deepEqual(result.items,tier.rewards.filter(row=>!row.id.startsWith("EVTA_META_")));
});

test("selectable tier rewards cannot fund a later investment step",()=>{
  const result=investmentSequence([{
    id:"claim-tier",costs:[],costQuality:"exact",rewardsConfirmed:true,
    rewards:[
      {id:"GOLD",quantity:4000000,key:"gold-tier-1"},
      {id:"JUBILEE_DIAMOND",quantity:1,key:"jubilee-choice",choice:true}
    ]
  }],{GOLD:0,JUBILEE_DIAMOND:0});
  assert.deepEqual(result.receipts,{GOLD:4000000});
  assert.deepEqual(result.projectedBalances,{GOLD:4000000,JUBILEE_DIAMOND:0});
});

test("selectable tier rewards stay visible but are not credited into projected inventory",()=>{
  const rows=[{id:"goal-1",completed:false,points:5,rewards:[
    {id:"GOLD",quantity:4000000,choice:false},
    {id:"JUBILEE_DIAMOND",characterId:"Jubilee",diamondLevel:2,quantity:1,choice:true},
    {id:"CULL_DIAMOND",characterId:"CullObsidian",diamondLevel:2,quantity:1,choice:true}
  ]}];
  const result=rewardsForCompletedObjectives(rows,new Set(["goal-1"]));
  assert.equal(result.points,5);
  assert.deepEqual(result.items,[{id:"GOLD",quantity:4000000,choice:false}]);
});

test("the free projection keeps every crossed tier when one tier's rewards are unavailable",()=>{
  const rows=[{name:"Tyrannie d’émeraude",analysis:{event:{id:"emerald",name:"Tyrannie d’émeraude",points:343000},tiers:[
    {tier:31,goal:350000,rewards:[{id:"GOLD",quantity:4000000}],rewardDataKnown:true},
    {tier:32,goal:375000,rewards:[],rewardDataKnown:false},
    {tier:33,goal:400000,rewards:[],rewardDataKnown:false}
  ]}}];
  const before={emerald:343000},after={emerald:385000};
  const tiers=projectedTierRows(rows,before,after);
  assert.deepEqual(tiers.map(row=>row.tier),[31,32]);
  assert.equal(tiers[1].rewardDataKnown,false);
  assert.deepEqual(projectedTierRewardSources(rows,before,after).map(row=>row.tier),[31]);
});

test("direct rewards keep their event attribution and deduplicate only within one event",()=>{
  const reward=(id,quantity)=>({id,quantity});
  const members=[
    {event:{id:"a",name:"Tyrannie d’émeraude"},available:3,action:{objectiveRewardId:"a1",remaining:10,pointsPerAction:5,directRewards:[reward("GOLD",100)]}},
    {event:{id:"a",name:"Tyrannie d’émeraude"},available:3,action:{objectiveRewardId:"a1",remaining:10,pointsPerAction:5,directRewards:[reward("GOLD",100)]}},
    {event:{id:"a",name:"Tyrannie d’émeraude"},available:3,action:{objectiveRewardId:"a2",remaining:5,pointsPerAction:5,directRewards:[reward("GOLD",25)]}},
    {event:{id:"b",name:"Événement secondaire"},available:3,action:{objectiveRewardId:"b1",remaining:5,pointsPerAction:5,directRewards:[reward("GOLD",70)]}},
    {event:{id:"b",name:"Événement secondaire"},available:3,action:{objectiveRewardId:"b2",remaining:30,pointsPerAction:5,directRewards:[reward("GOLD",900)]}}
  ];
  assert.deepEqual(directRewardGroupsForActionMembers(members,3),[
    {eventId:"a",eventName:"Tyrannie d’émeraude",items:[reward("GOLD",125)]},
    {eventId:"b",eventName:"Événement secondaire",items:[reward("GOLD",70)]}
  ]);
});


test("reward merging preserves character and promotion variants",()=>{
  assert.deepEqual(mergeRewardItems([
    {id:"CHARACTER_PROMOTION",characterId:"jubilee",diamondLevel:2,quantity:1},
    {id:"CHARACTER_PROMOTION",characterId:"cull",diamondLevel:2,quantity:1},
    {id:"CHARACTER_PROMOTION",characterId:"jubilee",diamondLevel:2,quantity:2},
    {id:"CHARACTER_PROMOTION",characterId:"jubilee",diamondLevel:3,quantity:1}
  ]),[
    {id:"CHARACTER_PROMOTION",characterId:"jubilee",diamondLevel:2,quantity:3},
    {id:"CHARACTER_PROMOTION",characterId:"cull",diamondLevel:2,quantity:1},
    {id:"CHARACTER_PROMOTION",characterId:"jubilee",diamondLevel:3,quantity:1}
  ]);
});
