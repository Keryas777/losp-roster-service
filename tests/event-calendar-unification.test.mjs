import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {selectCalendar,readEventEligibility,personalEventEligibility,eventEligibilityStatus,
  installCalendarSnapshot} from "../public/event-planner/lib/calendar.js";
import {selectPublicEventEligibility} from "../src/game-events-reference.js";

const fixture=JSON.parse(readFileSync(new URL("./fixtures/event-calendar-20261219.json",import.meta.url)));
const now=Date.parse(fixture.comparisonAt), iso=new Date(now).toISOString();
const id=n=>n.toString(16).padStart(24,"0");
const art="https://assets.marvelstrikeforce.com/key_art/Test.webp";
const event=(n,extra={})=>({id:id(n),name:"Phase "+n,type:"milestone",startTime:now/1000-60,
  endTime:now/1000+3600,cardArt:art,popupArt:art,...extra});
const ref=(ids,extra={})=>({version:1,source:"scopely-player-events",scope:"player-events",
  status:"complete",observedAt:iso,catalogUpdatedAt:iso,eligibleEventIds:ids,...extra});
const context=ids=>readEventEligibility(ref(ids),{now,catalogUpdatedAt:iso});

test("19 December anonymized comparison reproduces 34 to 14 cards",()=>{
  const all=selectCalendar({catalog:fixture.events,eligibility:context(fixture.events.map(e=>e.id)),now});
  const filtered=selectCalendar({catalog:fixture.events,eligibility:context(fixture.eligibleEventIds),now});
  const counts=s=>Object.fromEntries(Object.entries(s.groups).map(([k,v])=>[k,v.length]));
  assert.deepEqual(counts(all),{phases:27,command:2,events:5});
  assert.deepEqual(counts(filtered),{phases:7,command:2,events:5});
  assert.equal(filtered.objectiveEvents.length,21);
  assert.ok(filtered.objectiveEvents.every(e=>fixture.eligibleEventIds.includes(e.id)));
});

test("different contexts select different events and never restore excluded objectives",()=>{
  const rows=[event(1),event(2),event(3,{locationHints:["lohub_wrapper"],name:"Command"}),
    event(4,{locationHints:["lohub_feeder"],name:"Command"})];
  const a=selectCalendar({catalog:rows,eligibility:context([id(1),id(3),id(4)]),now});
  const b=selectCalendar({catalog:rows,eligibility:context([id(2),id(4)]),now});
  assert.deepEqual(a.objectiveEvents.map(e=>e.id),[id(1),id(3),id(4)]);
  assert.deepEqual(b.objectiveEvents.map(e=>e.id),[id(2)]);
  assert.deepEqual(b.groups.command,[]);
});

test("future absence and events started after observation remain undetermined",()=>{
  const future=event(1,{startTime:now/1000+10,endTime:now/1000+100});
  const c=context([]);
  assert.equal(eventEligibilityStatus(future,c,now),"undetermined");
  assert.equal(eventEligibilityStatus(future,c,now+20000),"undetermined");
  const selection=selectCalendar({catalog:[future,event(2)],eligibility:c,now,mode:"upcoming"});
  assert.equal(selection.groups.phases[0].calendarEligibility,"undetermined");
  assert.equal(selection.objectiveEvents.length,0);
  assert.equal(selectCalendar({catalog:[future],eligibility:c,now:now+20000}).groups.phases.length,0);
  assert.equal(eventEligibilityStatus(event(2),c,now),"ineligible");
});

test("empty, missing, stale, invalid, duplicate and mismatched references are distinct",()=>{
  assert.equal(context([]).status,"complete");
  assert.equal(context([]).ids.size,0);
  for(const value of [null,ref([id(1),id(1)]),ref(["invalid"]),ref([], {status:"partial"}),
    ref([], {catalogUpdatedAt:"wrong"}),ref([], {observedAt:new Date(now-49*3600000).toISOString()})]){
    const result=readEventEligibility(value,{now,catalogUpdatedAt:iso});
    assert.equal(result.status,"unavailable");assert.equal(result.ids,null);
  }
  assert.equal(readEventEligibility(ref([id(2)]),{now,catalogUpdatedAt:iso,catalogIds:new Set([id(1)])}).status,"unavailable");
  assert.equal(eventEligibilityStatus(event(1),context([id(1)]),now+49*3600000),"unavailable");
  const installed=installCalendarSnapshot({events:[event(1)],updatedAt:iso,eventEligibility:ref([])},now);
  assert.equal(installed.eligibility.status,"complete");
});

test("personal cache requires a complete unique account response and expires",()=>{
  const response={status:"ok",resource:"events",retrievedAt:iso,data:[event(1)],
    upstream:{pages:1,total:1,totalVerified:true}};
  const a=personalEventEligibility(response,now);
  assert.equal(a.status,"complete");assert.ok(a.ids.has(id(1)));
  assert.equal(personalEventEligibility({...response,data:[]},now).status,"unavailable");
  assert.equal(personalEventEligibility({...response,data:[event(1),event(1)],upstream:{pages:1,total:2,totalVerified:true}},now).status,"unavailable");
  assert.equal(personalEventEligibility({...response,upstream:{pages:1,total:1,totalVerified:false}},now).status,"unavailable");
  assert.equal(personalEventEligibility(response,now+16*60000).status,"unavailable");
  assert.equal(personalEventEligibility({...response,data:[],upstream:{pages:1,total:0,totalVerified:true}},now).ids.size,0);
  assert.equal(personalEventEligibility(null,now).status,"unavailable");
});

test("historical exclusions and full-catalog family classification survive filtering",()=>{
  const rows=[event(1,{type:"battlePass"}),event(2,{name:"First S.T.R.I.K.E."}),
    event(3,{type:"episodic",episodic:{type:"permanentCampaign",ids:["x"]}}),
    event(4,{type:"pickYourPoison",cardArt:"https://assets.marvelstrikeforce.com/key_art/Scourge_Old.webp"}),
    event(5,{name:"Family"}),event(6,{name:"Family: I"}),event(7,{name:"Family: II"}),
    event(8,{name:"Long",type:"episodic",endTime:now/1000+36*86400,episodic:{type:"eventCampaign",ids:["x"]}})];
  const selected=selectCalendar({catalog:rows,eligibility:context([1,2,3,4,5,8].map(id)),now});
  assert.equal(Object.values(selected.groups).flat().length,0);
  assert.equal(selected.objectiveEvents.length,0);
});

test("deduplication never reintroduces an ineligible edition",()=>{
  const rows=[event(1,{type:"episodic",name:"Campaign",episodic:{type:"eventCampaign",ids:["x"]}}),
    event(2,{type:"episodic",name:"Campaign",startTime:now/1000-30,episodic:{type:"eventCampaign",ids:["x"]}})];
  const selection=selectCalendar({catalog:rows,eligibility:context([id(1)]),now});
  assert.deepEqual(selection.groups.events.map(e=>e.id),[id(1)]);
});

test("reference exports only public IDs and bounded metadata",()=>{
  const catalog={updatedAt:iso,events:[event(1),event(2)]};
  const result=selectPublicEventEligibility(catalog,[{id:id(2),progress:"private"},{id:id(1),token:"private"}],now);
  assert.deepEqual(Object.keys(result).sort(),["catalogUpdatedAt","eligibleEventIds","observedAt","scope","source","status","version"]);
  assert.deepEqual(result.eligibleEventIds,[id(1),id(2)]);
  assert.ok(!JSON.stringify(result).includes("private"));
  assert.deepEqual(selectPublicEventEligibility(catalog,[],now).eligibleEventIds,[]);
  assert.throws(()=>selectPublicEventEligibility(catalog,[event(3)],now),/mismatch/);
  assert.throws(()=>selectPublicEventEligibility(catalog,[event(1),event(1)],now),/mismatch/);
});
