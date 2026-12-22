import test from "node:test";
import assert from "node:assert/strict";
import {writeFileSync} from "node:fs";
import {analyzeMilestoneEvent,withPersonalScoring} from "../../public/event-planner/lib/event-analysis.js";
import {summarizePlayableActions} from "../../public/event-planner/lib/strategy-model.js";
import {overviewTargetTier,overviewFreeWithoutCounter,overviewCategory,overviewCostRows,overviewFeasibility} from "../../public/event-planner/lib/overview-presentation.js";

const characters=[
  {id:"MoleMan",nameEn:"Mole Man",nameFr:"Homme-taupe",traits:[]},
  {id:"DoctorDoom",nameEn:"Doctor Doom",nameFr:"Docteur Fatalis",traits:[]}
];
const lines=(counts)=>["Mole Man","Doctor Doom"].map((name,i)=>({
  id:"fight-"+i,cap:10000,rewardTier:i+1,...(counts[i]===null?{}:{soFar:counts[i]}),
  methods:[{description:"Play Blitz with "+name+" at Gear Tier 21",points:1000}]
}));
function event(counts,points=1543500){
  return {id:"event",type:"milestone",startTime:1,endTime:2000000000,milestone:{
    type:"solo",scoring:{methods:[],cappedScorings:lines(counts)},
    brackets:[{id:"default",objective:{progress:{points,completedTier:64},tiers:{
      62:{goal:1100000,rewards:{allOf:[{item:{id:"old",type:"character"},quantity:1}]}},
      63:{goal:1300000},64:{goal:1500000},
      65:{goal:1600000,rewards:{allOf:[{item:{id:"new",type:"character"},quantity:1}]}}
    }}}]}};
}
const roster=gear=>characters.map(c=>({id:c.id,gearTier:gear,level:110,activeYellow:7}));
const analyze=(e,gear)=>analyzeMilestoneEvent({eventEn:e,eventFr:e,roster:roster(gear),characters,now:1900000000});
const gain=a=>summarizePlayableActions(a).reduce((sum,g)=>sum+g.points,0);

test("successive targets use the current score and keep reward metadata",()=>{
  for(const [score,tier] of [[1000000,62],[1200000,63],[1400000,64],[1543500,65]]){
    const a=analyze(event([0,0],score),21);
    assert.equal(overviewTargetTier(a,61).tier,tier);
    assert.equal(overviewTargetTier(a,62).tier,tier);
  }
  const a=analyze(event([0,0]),21);
  assert.equal(overviewTargetTier(a).rewards[0].id,"new");
  assert.equal(overviewTargetTier(analyze(event([0,0],1600000),21)),null);
  assert.equal(overviewTargetTier(analyze(event([null,null],null),21)),null);
});

test("gear, resources, fights and projection move through the full lifecycle",()=>{
  const stages=[
    [20,[0,0],1543500,["blocked","blocked"],0],
    [21,[0,0],1543500,["doable","doable"],20000],
    [21,[3000,2000],1548500,["doable","doable"],15000],
    [21,[10000,10000],1563500,["done","done"],0]
  ];
  const trace=[];
  for(const [gear,counts,score,statuses,remainingGain] of stages){
    const a=analyze(event(counts,score),gear);
    assert.deepEqual(a.actions.map(x=>x.status),statuses);
    assert.equal(gain(a),remainingGain);
    assert.equal(a.event.points+gain(a),gear===20?1543500:1563500);
    assert.equal(a.actions.some(x=>x.requirementDetails?.some(f=>f.status==="unmet")),gear===20);
    assert.equal(a.actions.filter(x=>x.status==="done").length,counts[0]===10000?2:0);
    trace.push({gear,counters:counts,score,remainingGain:gain(a),projected:score+gain(a),
      actions:a.actions.map(x=>({character:x.character?.id,status:x.status,eligibility:x.eligibilityState,
        remaining:x.remaining,category:overviewCategory(x)}))});
  }
  if(process.env.WAVE25_TRACE_PATH)writeFileSync(process.env.WAVE25_TRACE_PATH,JSON.stringify(trace,null,2));
});

test("equipment costs distinguish missing, sufficient and unknown stocks before upgrading",()=>{
  const cost={status:"known",costs:[{itemId:"GEAR_A",quantity:100},{itemId:"SC",quantity:50}]};
  const action=analyze(event([0,0]),20).actions[0];
  for(const [held,expected] of [[20,"resource"],[100,"doable"],[null,"unknown"]]){
    const rows=overviewCostRows(cost,{stockFor:id=>id==="SC"?{quantity:50}:held===null?null:{quantity:held}});
    const feasibility=overviewFeasibility(rows);
    assert.equal(feasibility,expected);
    assert.equal(overviewCategory(action,feasibility),expected==="unknown"?"upgrade":expected);
    assert.equal(rows.find(r=>r.id==="GEAR_A").missing,held===null?null:Math.max(0,100-held));
  }
});

test("personal list and detail match counters by identity and preserve unknowns",()=>{
  const detail=event([null,null]),list=event([0,3000]);
  list.milestone.scoring.cappedScorings.reverse();
  const hydrated=withPersonalScoring(detail,[list]);
  assert.deepEqual(hydrated.milestone.scoring.cappedScorings.map(x=>x.soFar),[0,3000]);
  assert.equal(gain(analyze(hydrated,21)),17000);
  assert.equal(withPersonalScoring(detail,[{...list,id:"other"}]).milestone.scoring.cappedScorings[0].soFar,undefined);
  const unknown=analyze(detail,21);
  assert.ok(unknown.actions.every(overviewFreeWithoutCounter));
  assert.equal(gain(unknown),0);
  assert.ok(unknown.actions.every(a=>a.remaining===null&&a.fightsLeft===null));
  const recent=event([10000,3000]),old=event([0,0]);
  assert.equal(withPersonalScoring(recent,[old]).milestone.scoring.cappedScorings[0].soFar,10000);
  assert.equal(withPersonalScoring(old,[recent],{preferSources:true}).milestone.scoring.cappedScorings[0].soFar,10000);
});

test("ambiguous counter signatures cannot assign progress to another action",()=>{
  const detail=event([null,null]),list=event([0,3000]);
  delete detail.milestone.scoring.cappedScorings[0].id;
  delete list.milestone.scoring.cappedScorings[0].id;
  list.milestone.scoring.cappedScorings.push({...list.milestone.scoring.cappedScorings[0]});
  assert.equal(withPersonalScoring(detail,[list]).milestone.scoring.cappedScorings[0].soFar,undefined);
});
