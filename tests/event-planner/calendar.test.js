import test from "node:test";
import assert from "node:assert/strict";
import {installCalendarSnapshot,currentCalendarGroups,mergeCalendarEvent} from "../../public/event-planner/lib/calendar.js";

const NOW=Date.parse("2026-11-24T12:00:00Z"),ART="https://assets.marvelstrikeforce.com/key_art/calendar.webp";
const base=(id,extra={})=>({id,name:id,type:"milestone",startTime:NOW/1000-3600,endTime:NOW/1000+86400,
  cardArt:ART,popupArt:ART,...extra});

test("calendar follows Maddoxx event families, hides dedicated pages and applies the current window",()=>{
  const events=[
    base("phase"),
    {...base("poursuite"),type:"bonus",name:"Poursuite : Objectifs personnels"},
    {...base("phase-text"),type:"info",name:"Événement spécial",details:"Phases quotidiennes"},
    base("wrapper",{locationHints:["lohub_wrapper"]}),
    {...base("campaign"),type:"episodic",episodic:{type:"eventCampaign",ids:["campaign-id"]}},
    {...base("trial"),type:"pickYourPoison",pickYourPoison:{brackets:[{}]}},
    {...base("web-phase"),locationHints:["web_exclusive"]},
    {...base("blitz"),type:"blitz"},
    {...base("info"),type:"info"},
    {...base("tower"),type:"tower"},
    {...base("pass"),type:"battlePass",name:"Chapter Pass"},
    {...base("pass-daily"),name:"Chapter Pass: Daily Objectives",locationHints:["lohub_feeder"]},
    {...base("past"),endTime:NOW/1000-1},
    {...base("future"),startTime:NOW/1000+1},
    base("feeder",{locationHints:["lohub_feeder"]}),
    base("no-art",{cardArt:null,popupArt:null})
  ];
  const groups=currentCalendarGroups(events,null,NOW);
  assert.deepEqual(groups.phases.map(event=>event.id),["phase-text","no-art","phase","poursuite"]);
  assert.deepEqual(groups.command.map(event=>event.id),["feeder","wrapper"]);
  assert.deepEqual(groups.web.map(event=>event.id),["web-phase"]);
  assert.deepEqual(groups.events.map(event=>event.id),["blitz","campaign","info","tower","trial"]);
  assert.deepEqual(currentCalendarGroups(events,null,NOW,"upcoming").phases.map(event=>event.id),["future"]);
  assert.deepEqual(currentCalendarGroups(events,null,NOW,"past").phases.map(event=>event.id),["past"]);
  const all=currentCalendarGroups(events,null,NOW,"all").phases;
  assert.ok(all.some(event=>event.calendarStatus==="future"));
  assert.ok(all.some(event=>event.calendarStatus==="past"));
});

test("the public eligibility snapshot is applied only to command events",()=>{
  const updatedAt=new Date(NOW).toISOString(),events=[base("phase"),base("allowed",{locationHints:["lohub_wrapper"]}),base("not-allowed",{locationHints:["lohub_wrapper"]})];
  const installed=installCalendarSnapshot({events,updatedAt,objectiveEligibility:{source:"scopely-player-level110-reference",bracket:"85_and_up",
    observedAt:updatedAt,eligibleEventIds:["phase","allowed"]}});
  const groups=currentCalendarGroups(installed.events,installed.eligibleEventIds,NOW);
  assert.deepEqual(groups.phases.map(event=>event.id),["phase"]);
  assert.deepEqual(groups.command.map(event=>event.id),["allowed"]);
});

test("personal details enrich a curated card while public artwork and placement remain authoritative",()=>{
  const catalog=base("planner-id",{name:"Public name",locationHints:["lohub_wrapper"],cardArt:ART,
    episodic:{type:"eventCampaign",ids:["public-campaign"]}});
  const personal={...base("planner-id",{name:"Private localized name",locationHints:["lohub_feeder"],cardArt:"https://invalid.test/cover.webp",
    episodic:{type:"personal-campaign",ids:["private-campaign"],rewards:{daily:{description:"Bonus reçu"}}}}),
    milestone:{brackets:[{objective:{progress:{points:125}}}]}};
  const merged=mergeCalendarEvent(catalog,personal);
  assert.equal(merged.name,"Private localized name");
  assert.equal(merged.cardArt,ART);
  assert.deepEqual(merged.locationHints,["lohub_wrapper"]);
  assert.equal(merged.episodic.type,"eventCampaign");
  assert.deepEqual(merged.episodic.ids,["public-campaign"]);
  assert.equal(merged.episodic.rewards.daily.description,"Bonus reçu");
  assert.equal(merged.milestone.brackets[0].objective.progress.points,125);
});

test("known completed events sort after actionable events while missing claim state stays unknown",()=>{
  const open=base("open",{name:"A open",milestone:{brackets:[{objective:{progress:{points:5,goal:10,claimableTiers:[],claimableTiersPremium:[]}}}]}});
  const completed=base("done",{name:"B done",milestone:{brackets:[{objective:{progress:{points:10,goal:10,claimableTiers:[],claimableTiersPremium:[]}}}]}});
  const uncertain=base("uncertain",{name:"C uncertain",milestone:{brackets:[{objective:{progress:{points:10,goal:10}}}]}});
  const groups=currentCalendarGroups([completed,uncertain,open],null,NOW);
  assert.deepEqual(groups.phases.map(event=>event.id),["open","uncertain","done"]);
  assert.equal(groups.phases[0].completed,false);
  assert.equal(groups.phases[1].completed,null);
  assert.equal(groups.phases[2].completed,true);
});
