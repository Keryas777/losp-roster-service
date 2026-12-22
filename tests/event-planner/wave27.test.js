import test from "node:test";
import assert from "node:assert/strict";
import {overviewProgress,overviewTargetTier} from "../../public/event-planner/lib/overview-presentation.js";
import {summarizePlayableActions} from "../../public/event-planner/lib/strategy-model.js";
const analysis=(points,progressState="available")=>({event:{id:"event",points,progressState},
  tiers:[{tier:64,goal:1500000},{tier:65,goal:1600000},{tier:66,goal:1700000}]});
test("next threshold is independent of projection and planning selection",()=>{
  for(const [gain,segments,missing] of [[20000,[97.03125,1.25,1.71875],27500],[47500,[97.03125,2.96875,0],0],[52500,[97.03125,2.96875,0],0]]){
    const p=overviewProgress(analysis(1552500),gain);
    assert.equal(p.target.tier,65);assert.deepEqual(p.segments,segments);assert.equal(p.missing,missing);
    assert.equal(p.projected,1552500+gain);
  }
  assert.equal(overviewTargetTier(analysis(1552500),66).tier,66);
  assert.deepEqual(overviewProgress(analysis(1552500),0).segments,[97.03125,0,2.96875]);
  assert.equal(overviewProgress(analysis(null,"unknown"),0).projected,null);
  assert.equal(overviewProgress(analysis(1700000),0).target,null);
});
test("individual counters and shared combat gains remain distinct",()=>{
  const character=id=>({id,name:id});
  const fight=(index,id,progress)=>({index,kind:"fight",mode:"blitz",status:"doable",character:character(id),
    subject:{type:"character"},progress,cap:25000,remaining:25000-progress,pointsPerAction:5000,fightsLeft:(25000-progress)/5000});
  const actions=[fight(0,"MoleMan",0),fight(1,"DoctorDoom",5000),
    {index:2,kind:"login",status:"doable",remaining:7500,pointsPerAction:1500,remainingActions:5,loginResetWindows:5}];
  const a={...analysis(1552500),actions};
  const groups=summarizePlayableActions(a);
  assert.equal(groups.reduce((n,g)=>n+g.points,0),52500);
  assert.equal(groups.find(g=>!g.login).uses,5);
  assert.deepEqual(groups.flatMap(g=>g.rows).filter(a=>a.kind==="fight").map(a=>summarizePlayableActions({...a,actions:[a]})[0]?.points).length,2);
  assert.deepEqual(actions.slice(0,2).map(action=>summarizePlayableActions({...a,actions:[action]})[0].points),[25000,20000]);
});
