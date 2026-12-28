import test from "node:test";
import assert from "node:assert/strict";
import {projectedTierRows,projectedTierRewardSources} from "../../public/event-planner/lib/objective-ledger.js";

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
