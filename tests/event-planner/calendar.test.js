import test from "node:test";
import assert from "node:assert/strict";
import {installCalendarSnapshot,currentCalendarGroups,enrichCalendarEvents,mergeCalendarEvent} from "../../public/event-planner/lib/calendar.js";

const NOW=Date.parse("2026-11-24T12:00:00Z"),ART="https://assets.marvelstrikeforce.com/key_art/calendar.webp";
const context=events=>({status:"complete",observedAt:NOW,ids:new Set(events.map(e=>e.id))});
const base=(id,extra={})=>({id,name:id,type:"milestone",startTime:NOW/1000-3600,endTime:NOW/1000+86400,
  cardArt:ART,popupArt:ART,...extra});

test("planner calendar mirrors the LoSP catalog inclusion rules and current window",()=>{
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
    base("no-art",{cardArt:null,popupArt:null}),
    base("card-only",{popupArt:null}),
    {...base("bad-campaign"),type:"episodic",episodic:{type:"permanentCampaign",ids:["pve"]}},
    {...base("long-campaign"),type:"episodic",startTime:NOW/1000-86400,endTime:NOW/1000+36*86400,episodic:{type:"eventCampaign",ids:["long"]}},
    {...base("legacy-trial"),type:"pickYourPoison",cardArt:"https://assets.marvelstrikeforce.com/key_art/Scourge_Test.webp",pickYourPoison:{brackets:[{}]}},
    {...base("multi-trial"),type:"pickYourPoison",pickYourPoison:{brackets:[{},{}]}},
    {...base("unknown"),type:"tower"}
  ];
  const groups=currentCalendarGroups(events,context(events),NOW);
  assert.deepEqual(groups.phases.map(event=>event.id),["phase"]);
  assert.deepEqual(groups.command.map(event=>event.id),["wrapper"]);
  assert.deepEqual(groups.events.map(event=>event.id),["campaign","trial"]);
  assert.deepEqual(currentCalendarGroups(events,context(events),NOW,"upcoming").phases.map(event=>event.id),["future"]);
  assert.deepEqual(currentCalendarGroups(events,context(events),NOW,"past").phases.map(event=>event.id),["past"]);
  const all=currentCalendarGroups(events,context(events),NOW,"all").phases;
  assert.ok(all.some(event=>event.calendarStatus==="future"));
  assert.ok(all.some(event=>event.calendarStatus==="past"));
});

test("the public eligibility snapshot applies to phases and command events",()=>{
  const phase="a".repeat(24),allowed="b".repeat(24),excluded="c".repeat(24);
  const updatedAt=new Date(NOW).toISOString(),events=[base(phase),base(allowed,{locationHints:["lohub_wrapper"]}),base(excluded)];
  const installed=installCalendarSnapshot({events,updatedAt,eventEligibility:{version:1,source:"scopely-player-events",
    scope:"player-events",status:"complete",observedAt:updatedAt,catalogUpdatedAt:updatedAt,eligibleEventIds:[phase,allowed]}},NOW);
  const groups=currentCalendarGroups(installed.events,installed.eligibility,NOW);
  assert.deepEqual(groups.phases.map(event=>event.id),[phase]);
  assert.deepEqual(groups.command.map(event=>event.id),[allowed]);
});
test("four active ORBE ÉCHO personal records cannot bypass the LoSP catalog filter",()=>{
  const ids=["6aee31c0aba9eda13c26925b","6b1c5641a49acc825ca16b32","6940734c91b064b1e3c9361e","69388a4d00b316d59262ff47","692766cc24d677a53357b5f1"];
  const records=ids.map((id,index)=>base(id,{name:"ORBE ÉCHO",locationHints:["mercy_orb"],
    startTime:index===0?1793998800:index===1?1797022800:1764190800,
    endTime:index===0?1797022800:index===1?1800651600:1806526800}));
  const installed=installCalendarSnapshot({events:records,updatedAt:new Date(NOW).toISOString()});
  assert.equal(installed.events.length,5);
  const personal=enrichCalendarEvents(installed.events,records);
  assert.equal(personal.length,5);
  const groups=currentCalendarGroups(personal,null,Date.parse("2026-12-14T22:40:00+01:00"));
  assert.deepEqual(Object.values(groups).flat(),[]);
});

test("personal events enrich matching approved catalog rows but never add their own rows",()=>{
  const approved=base("approved"),excluded=base("excluded",{locationHints:["mercy_orb"]});
  const personal=[{...approved,name:"Nom personnel",milestone:{brackets:[{objective:{progress:{points:17}}}]}},excluded];
  const enriched=enrichCalendarEvents([approved],personal);
  assert.equal(enriched.length,1);
  assert.equal(enriched[0].name,"Nom personnel");
  assert.equal(enriched[0].milestone.brackets[0].objective.progress.points,17);
  assert.deepEqual(enriched.map(event=>event.id),["approved"]);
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

test("personal details cannot change official event identity, dates, or eligibility hints",()=>{
  const catalog=base("official",{name:"Nom catalogue",startTime:NOW/1000-60,endTime:NOW/1000+60,locationHints:[]});
  const personal={...catalog,name:"Nom personnel",type:"blitz",startTime:0,endTime:1,locationHints:["lohub_wrapper"],
    milestone:{brackets:[{objective:{progress:{points:7}}}]}};
  const merged=mergeCalendarEvent(catalog,personal);
  assert.deepEqual([merged.id,merged.name,merged.type,merged.startTime,merged.endTime,merged.locationHints],
    ["official","Nom personnel","milestone",NOW/1000-60,NOW/1000+60,[]]);
  assert.equal(merged.milestone.brackets[0].objective.progress.points,7);
  assert.equal(mergeCalendarEvent(catalog,{...personal,id:"forged"}),catalog);
});

test("known completed events sort after actionable events while missing claim state stays unknown",()=>{
  const open=base("open",{name:"A open",milestone:{brackets:[{objective:{progress:{points:5,goal:10,claimableTiers:[],claimableTiersPremium:[]}}}]}});
  const completed=base("done",{name:"B done",milestone:{brackets:[{objective:{progress:{points:10,goal:10,claimableTiers:[],claimableTiersPremium:[]}}}]}});
  const uncertain=base("uncertain",{name:"C uncertain",milestone:{brackets:[{objective:{progress:{points:10,goal:10}}}]}});
  const groups=currentCalendarGroups([completed,uncertain,open],context([completed,uncertain,open]),NOW);
  assert.deepEqual(groups.phases.map(event=>event.id),["open","uncertain","done"]);
  assert.equal(groups.phases[0].completed,false);
  assert.equal(groups.phases[1].completed,null);
  assert.equal(groups.phases[2].completed,true);
});
