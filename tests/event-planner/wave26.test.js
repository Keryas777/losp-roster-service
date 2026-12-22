import test from "node:test";
import assert from "node:assert/strict";
import {writeFileSync} from "node:fs";
import {withUnstartedPersonalCounters,plannerPersonalProgressResponse} from "../../src/event-planner-personal-progress.js";
import {handleEventPlannerCache} from "../../src/event-planner-cache.js";
import {analyzeMilestoneEvent,withPersonalScoring} from "../../public/event-planner/lib/event-analysis.js";
import {summarizePlayableActions,buildStrategicOptimization} from "../../public/event-planner/lib/strategy-model.js";

const now=1900000000;
const characters=[{id:"DoctorDoom",nameEn:"Doctor Doom",nameFr:"Docteur Fatalis",traits:[]},
  {id:"MoleMan",nameEn:"Mole Man",nameFr:"Homme-taupe",traits:[]}];
// The scoring shapes and rates match the approved Scopely archive. Scores and
// roster state are a reproducible simulation of the physical test.
function event(counters=[undefined,undefined],score=1552500){
  return {id:"a".repeat(24),type:"milestone",startTime:now-86400,endTime:now+7*86400,
    milestone:{type:"solo",scoring:{methods:[],cappedScorings:[
      {cap:24000,soFar:16500,methods:[{description:"Daily Login",points:1500}]},
      ...["Doctor Doom","Mole Man"].map((name,i)=>({cap:25000,
        ...(counters[i]===undefined?{}:{soFar:counters[i]}),
        methods:[{description:"Play Blitz with "+name+" at Gear Tier 21",points:5000}]}))
    ]},brackets:[{id:"default",objective:{progress:{points:score,completedTier:64,claimableTiers:[]},
      tiers:{64:{goal:1500000},65:{goal:1600000},66:{goal:1700000}}}}]}};
}
const roster=gear=>characters.map(c=>({id:c.id,gearTier:gear,activeYellow:7,level:110}));
const analyze=(e,gear)=>analyzeMilestoneEvent({eventEn:e,eventFr:e,characters,roster:roster(gear),now,timeZone:"UTC"});
const projected=a=>a.event.points+summarizePlayableActions(a).reduce((sum,g)=>sum+g.points,0);
const response=(data,extra={})=>({status:"ok",resource:"events",upstream:{totalVerified:true,total:1},data:[data],...extra});

test("only complete personal solo scores infer an omitted counter",()=>{
  const original=event([0,null]);
  const rows=withUnstartedPersonalCounters(original).milestone.scoring.cappedScorings;
  assert.equal(rows[1].soFar,0);assert.equal(rows[1].progressInferred,undefined);
  assert.equal(rows[2].soFar,null);
  for(const invalid of [-1,0.5,"0",NaN,Infinity]){
    assert.equal(withUnstartedPersonalCounters(event([invalid])).milestone.scoring.cappedScorings[1].soFar,invalid);
    assert.equal(analyze(withUnstartedPersonalCounters(event([invalid])),21).actions[1].progressState,"unknown");
  }
  for(const alter of [
    e=>e.milestone.type="alliance",e=>e.milestone.isGlobal=true,
    e=>delete e.milestone.brackets[0].objective.progress,
    e=>e.milestone.brackets[0].objective.progress.points=-1
  ]){
    const e=event();alter(e);
    assert.equal(withUnstartedPersonalCounters(e).milestone.scoring.cappedScorings[1].soFar,undefined);
  }
  for(const alter of [r=>r.cap=0,r=>r.methods=[],r=>r.methods[0].points=0,r=>r.methods[0].description=""]){
    const e=event();alter(e.milestone.scoring.cappedScorings[1]);
    assert.equal(withUnstartedPersonalCounters(e).milestone.scoring.cappedScorings[1].soFar,undefined);
  }
  const raw=event();
  assert.equal(plannerPersonalProgressResponse(response(raw,{upstream:{totalVerified:false,total:1}})).data[0],raw);
  assert.equal(plannerPersonalProgressResponse(response(raw,{cache:{stale:true}})).data[0],raw);
  assert.equal(plannerPersonalProgressResponse({status:"ok",resource:"detail",eventId:"wrong",data:raw}).data,raw);
  assert.equal(plannerPersonalProgressResponse({status:"ok",resource:"detail",eventId:raw.id,data:raw}).data,raw);
  assert.equal(plannerPersonalProgressResponse({status:"error",resource:"detail",eventId:raw.id,data:raw}).data,raw);
  const normalized=plannerPersonalProgressResponse(response(raw)).data[0];
  assert.equal(normalized.milestone.scoring.cappedScorings[1].soFar,0);
  assert.equal(Object.hasOwn(raw.milestone.scoring.cappedScorings[1],"soFar"),false,"raw data is preserved");
});

test("authenticated cache returns inferred counters without changing stored upstream responses",async()=>{
  const storage=new Map(),instance={ctx:{storage:{get:async k=>storage.get(k),put:async(k,v)=>storage.set(k,v)}}};
  const raw=event(),calls=[];
  const fetcher=async url=>{
    calls.push(String(url));
    return Response.json({data:[raw],meta:{page:1,perPage:100,perTotal:1}});
  };
  const request=()=>new Request("https://internal/planner",{method:"POST",
    body:JSON.stringify({token:"test-only",resource:"events",lang:"en",refresh:false,requestedAt:1000})});
  for(let i=0;i<2;i++){
    const result=await (await handleEventPlannerCache.call(instance,request(),fetcher)).json();
    assert.equal(result.data[0].milestone.scoring.cappedScorings[1].soFar,0);
  }
  assert.equal(calls.length,1);
  assert.equal(Object.hasOwn(storage.get("planner:events:en:full-v2").response.data[0].milestone.scoring.cappedScorings[1],"soFar"),false);
});

test("G20 to G21, first fight, partial and completion update projections without double counting",()=>{
  const stages=[
    {gear:20,c:[undefined,undefined],score:1543500,status:["blocked","blocked"],gain:7500,projected:1551000},
    {gear:21,c:[undefined,undefined],score:1543500,status:["doable","doable"],gain:57500,projected:1601000},
    {gear:21,c:[5000,undefined],score:1552500,status:["doable","doable"],gain:52500,projected:1605000},
    {gear:21,c:[15000,5000],score:1567500,status:["doable","doable"],gain:37500,projected:1605000},
    {gear:21,c:[25000,25000],score:1597500,status:["done","done"],gain:7500,projected:1605000},
    {gear:21,c:[25000,25000],score:1605000,status:["done","done"],gain:0,projected:1605000,login:24000}
  ];
  const trace=[];
  for(const stage of stages){
    let raw=event(stage.c,stage.score);
    if(stage.login)raw.milestone.scoring.cappedScorings[0].soFar=stage.login;
    const fresh=plannerPersonalProgressResponse(response(raw)).data[0];
    const hydrated=withPersonalScoring(fresh,[fresh],{preferSources:true});
    const a=analyze(hydrated,stage.gear);
    assert.deepEqual(a.actions.slice(1).map(x=>x.status),stage.status);
    assert.equal(a.event.doablePoints,stage.gain);
    assert.equal(projected(a),stage.projected);
    assert.equal(a.event.reachableTier,stage.projected>=1600000?65:64);
    assert.ok(a.actions.every(x=>x.status!=="done"||x.doablePoints===0));
    trace.push({gear:stage.gear,counters:stage.c.map(x=>x??"absent"),score:stage.score,
      status:a.actions.slice(1).map(x=>x.status),remaining:a.actions.slice(1).map(x=>x.remaining),
      freePoints:stage.gain,projected:stage.projected,tier:a.event.reachableTier});
    if(stage.score===1552500){
      assert.deepEqual(a.actions.slice(1).map(x=>x.fightsLeft),[4,5]);
      const plan=buildStrategicOptimization({analyses:[a],targets:{[raw.id]:65},now});
      assert.ok(plan.strategies?.some(s=>s.events.some(e=>e.targetReached)&&s.costs.length===0),
        "a freely reachable target must not require a purchase");
    }
  }
  if(process.env.WAVE26_TRACE_PATH)writeFileSync(process.env.WAVE26_TRACE_PATH,JSON.stringify(trace,null,2));
});

test("duplicate scoring rows and simultaneous objectives do not duplicate the same counter",()=>{
  const e=event([5000,undefined]),rows=e.milestone.scoring.cappedScorings;
  rows.push(structuredClone(rows[1]));
  rows.push({cap:10000,methods:[{description:"Play Blitz with Doctor Doom at 7 Yellow Stars",points:2000}]});
  const a=analyze(withUnstartedPersonalCounters(e),21);
  assert.equal(a.actions.length,4);
  assert.equal(projected(a),1552500+7500+20000+25000+10000);
});

test("a newer personal counter replaces an inferred zero on reopening",()=>{
  const old=withUnstartedPersonalCounters(event()),fresh=withUnstartedPersonalCounters(event([5000,undefined],1552500));
  const result=withPersonalScoring(old,[fresh],{preferSources:true});
  const row=result.milestone.scoring.cappedScorings[1];
  assert.equal(row.soFar,5000);assert.equal(row.progressInferred,undefined);
  assert.equal(analyze(result,21).actions[1].remaining,20000);
});

test("a detail without counters cannot erase numeric progress from the personal list",()=>{
  const detail=event(),list=plannerPersonalProgressResponse(response(event([5000,10000]))).data[0];
  const rawDetail=plannerPersonalProgressResponse({status:"ok",resource:"detail",eventId:detail.id,data:detail}).data;
  const result=withPersonalScoring(rawDetail,[list]);
  assert.deepEqual(result.milestone.scoring.cappedScorings.slice(1).map(x=>x.soFar),[5000,10000]);
});

test("a forced personal refresh follows an older request and stores only the newer snapshot",async()=>{
  const storage=new Map(),instance={ctx:{storage:{get:async k=>storage.get(k),put:async(k,v)=>storage.set(k,v)}}};
  let release,started,calls=0;
  const gate=new Promise(resolve=>{release=resolve;}),ready=new Promise(resolve=>{started=resolve;});
  const provider=async()=>{
    const version=++calls;
    if(version===1){started();await gate;}
    return Response.json({data:[event(version===1?[undefined,undefined]:[5000,undefined])],
      meta:{page:1,perPage:100,perTotal:1,asOf:String(version)}});
  };
  const request=refresh=>new Request("https://internal/planner",{method:"POST",
    body:JSON.stringify({token:"test-only",resource:"events",lang:"en",refresh,requestedAt:1000})});
  const first=handleEventPlannerCache.call(instance,request(false),provider);
  await ready;
  const second=handleEventPlannerCache.call(instance,request(true),provider);
  const third=handleEventPlannerCache.call(instance,request(true),provider);
  release();
  const results=await Promise.all([first,second,third].map(async p=>(await p).json()));
  assert.deepEqual(results.map(r=>r.data[0].milestone.scoring.cappedScorings[1].soFar),[0,5000,5000]);
  assert.equal(calls,2);
  assert.equal(storage.get("planner:events:en:full-v2").response.data[0].milestone.scoring.cappedScorings[1].soFar,5000);
});
