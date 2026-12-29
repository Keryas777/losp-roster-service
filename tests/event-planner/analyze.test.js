import test from "node:test";
import assert from "node:assert/strict";
import { analyzeMilestoneEvent, countDailyResetWindows } from "../../public/event-planner/lib/event-analysis.js";

const characters=[{id:"CaptainAmerica",nameEn:"Captain America",nameFr:"Captain America",portrait:"",traits:["Avenger"]}];
const roster=[{id:"CaptainAmerica",activeYellow:7,activeRed:0,gearTier:20,level:90,iso8:{active:"raider",raider:10}}];
const event=(progress,soFar)=>({id:"event-1",type:"milestone",startTime:1,endTime:2_000_000_000,
  milestone:{type:"solo",scoring:{methods:[],cappedScorings:[{cap:20,...(soFar===undefined?{}:{soFar}),methods:[{description:"Play Blitz with Captain America at 7 Yellow Stars",points:5}]}]},
    brackets:[{id:"default",objective:{...(progress===undefined?{}:{progress}),tiers:{1:{goal:20},2:{goal:40}}}}]}});

test("Maddoxx analysis uses confirmed progress, roster requirements, completed goals and tiers",()=>{
  const result=analyzeMilestoneEvent({eventEn:event({points:20,completedTier:1,claimableTiers:[2]},20),eventFr:event({points:20,completedTier:1,claimableTiers:[2]},20),roster,characters,now:1_900_000_000});
  assert.equal(result.supported,true);
  assert.equal(result.event.points,20);
  assert.equal(result.event.completedTierKnown,true);
  assert.equal(result.actions[0].status,"done");
  assert.equal(result.actions[0].remaining,0);
  assert.equal(result.plan.secure.tier,1);
});

test("English and French event details match objective and scoring rows by structured IDs",()=>{
  const en=event({points:0,completedTier:0,claimableTiers:[]},0);
  en.milestone.brackets=[{id:"default",objective:{id:"objective-main",progress:{points:0,completedTier:0,claimableTiers:[]},
    tiers:{1:{goal:10},2:{goal:20}}}}];
  en.milestone.scoring.cappedScorings=[{id:"login",cap:5,soFar:0,methods:[{description:"Daily Login",points:2}]},
    {id:"spend",cap:5,soFar:0,methods:[{description:"Spend Gold",points:1}]}];
  const fr=structuredClone(en);
  fr.milestone.brackets=[{id:"other",objective:{tiers:{1:{goal:999}}}},
    {id:"default",objective:{id:"objective-main",progress:{points:0,completedTier:0,claimableTiers:[]},tiers:{1:{goal:10,rewards:[]},2:{goal:20,rewards:[]}}}}];
  fr.milestone.scoring.cappedScorings=[{id:"spend",cap:5,methods:[{description:"Dépense"}]},
    {id:"login",cap:5,methods:[{description:"Connexion quotidienne"}]}];
  const result=analyzeMilestoneEvent({eventEn:en,eventFr:fr,roster,characters,now:1_900_000_000});
  assert.equal(result.actions.find(action=>action.labelEn==="Daily Login").label,"Connexion quotidienne");
  assert.deepEqual(result.tiers.map(tier=>tier.goal),[10,20]);
});

test("missing personal progress and capped counters remain unknown, never zero or completed",()=>{
  const result=analyzeMilestoneEvent({eventEn:event(undefined,undefined),eventFr:event(undefined,undefined),roster,characters,now:1_900_000_000});
  assert.equal(result.supported,true);
  assert.equal(result.event.points,null);
  assert.equal(result.event.currentTier,null);
  assert.equal(result.actions[0].status,"unknown");
  assert.equal(result.actions[0].remaining,null);
  assert.equal(result.groups[0].fightsLeft,null);
  assert.equal(result.plan.status,"unavailable");
});

test("Maddoxx fallback estimates a total only when all capped counters are available",()=>{
  const complete=analyzeMilestoneEvent({eventEn:event(undefined,20),eventFr:event(undefined,20),roster,characters,now:1_900_000_000});
  assert.equal(complete.event.progressState,"estimated");
  assert.equal(complete.event.points,20);
  assert.equal(complete.event.currentTier,null);
  assert.equal(complete.plan.display,"nextTierBlocked");
  const incomplete=event(undefined,20);
  incomplete.milestone.scoring.cappedScorings.push({cap:10,methods:[{description:"Daily Login",points:1}]});
  const partial=analyzeMilestoneEvent({eventEn:incomplete,eventFr:incomplete,roster,characters,now:1_900_000_000});
  assert.equal(partial.event.progressState,"partial");
  assert.equal(partial.event.reportedActionPoints,20);
  assert.equal(partial.event.points,null);
  assert.equal(partial.plan.status,"unavailable");
});

test("known total score does not turn a missing capped counter into zero",()=>{
  const result=analyzeMilestoneEvent({eventEn:event({points:10},undefined),eventFr:event({points:10},undefined),roster,characters,now:1_900_000_000});
  assert.equal(result.event.progressState,"available");
  assert.equal(result.actions[0].progressState,"unknown");
  assert.equal(result.actions[0].status,"unknown");
  assert.equal(result.actions[0].remaining,null);
  assert.notEqual(result.plan.status,"unavailable");
});

test("daily login projection conservatively limits uncertain boundaries across a daylight-saving change",()=>{
  const login=event({points:0,completedTier:0,claimableTiers:[]},0);
  const now=Date.parse("2026-03-28T22:30:00Z")/1000;
  login.endTime=Date.parse("2026-03-29T22:01:00Z")/1000;
  login.milestone.scoring.cappedScorings[0]={cap:20,soFar:0,methods:[{description:"Daily Login",points:5}]};
  const result=analyzeMilestoneEvent({eventEn:login,eventFr:login,roster,characters,now,timeZone:"Europe/Paris"});
  assert.equal(result.actions[0].doablePoints,5);
  assert.equal(result.actions[0].remainingActions,4);
  assert.equal(result.actions[0].loginResetWindows,1);
  assert.equal(result.loginResetTimeZone,"Europe/Paris");
  assert.equal(countDailyResetWindows(now,Date.parse("2026-03-28T23:00:00Z")/1000,"Europe/Paris"),0,
    "a reset at the exact event expiry is too late");
});

test("daily login projection excludes today and unknown time zones fail closed",()=>{
  const now=Date.parse("2026-12-07T22:30:00Z")/1000;
  const end=Date.parse("2026-12-07T23:30:00Z")/1000;
  assert.equal(countDailyResetWindows(now,end,"Europe/Paris"),1);
  assert.equal(countDailyResetWindows(now,end,"Not/A-Timezone"),null);
});

test("daily login reset windows show all remaining boundaries even when actions are capped lower",()=>{
  const login=event({points:0,completedTier:0,claimableTiers:[]},0);
  const now=Date.parse("2026-12-07T10:00:00Z")/1000;
  login.endTime=Date.parse("2026-12-12T12:00:00Z")/1000;
  login.milestone.scoring.cappedScorings[0]={cap:5,soFar:1,methods:[{description:"Daily Login",points:1}]};
  const result=analyzeMilestoneEvent({eventEn:login,eventFr:login,roster,characters,now,timeZone:"UTC"});
  assert.equal(result.actions[0].remainingActions,4);
  assert.equal(result.actions[0].loginResetWindows,5);
  assert.equal(result.actions[0].doablePoints,4);
});

test("a completed daily login stays completed when no reset window remains",()=>{
  const login=event({points:0,completedTier:0,claimableTiers:[]},0);
  const now=Date.parse("2026-12-07T10:00:00Z")/1000;
  login.endTime=Date.parse("2026-12-07T11:00:00Z")/1000;
  login.milestone.scoring.cappedScorings[0]={cap:5,soFar:5,methods:[{description:"Daily Login",points:1}]};
  const result=analyzeMilestoneEvent({eventEn:login,eventFr:login,roster,characters,now,timeZone:"UTC"});
  assert.equal(result.actions[0].loginResetWindows,0);
  assert.equal(result.actions[0].status,"done");
});

test("premium flag is preserved as information on parsed and unparsed capped objectives",()=>{
  const known=event({points:0,completedTier:0,claimableTiers:[]},0);
  known.milestone.scoring.cappedScorings[0].isPremium=true;
  const parsed=analyzeMilestoneEvent({eventEn:known,eventFr:known,roster,characters,now:1_900_000_000});
  assert.equal(parsed.actions[0].premium,true);
  assert.equal(parsed.actions[0].status,"doable");

  const unknown=event({points:0,completedTier:0,claimableTiers:[]},0);
  unknown.milestone.scoring.cappedScorings[0].isPremium=true;
  unknown.milestone.scoring.cappedScorings[0].methods=[{description:"Complete a new unknown task",points:1}];
  const skipped=analyzeMilestoneEvent({eventEn:unknown,eventFr:unknown,roster,characters,now:1_900_000_000});
  assert.equal(skipped.unparsed.find(item=>item.source==="capped").premium,true);
});

test("missing roster keeps character action feasibility unknown without blocking the rest of the analysis",()=>{
  const result=analyzeMilestoneEvent({eventEn:event({points:10,completedTier:0,claimableTiers:[]},5),eventFr:event({points:10,completedTier:0,claimableTiers:[]},5),roster:[],rosterKnown:false,characters,now:1_900_000_000});
  assert.equal(result.supported,true);
  assert.equal(result.actions[0].status,"unknown");
  assert.equal(result.actions[0].reason.code,"rosterUnavailable");
  assert.equal(result.event.progressState,"available");
});

test("a capped objective already at its reported ceiling stays confirmed without a roster",()=>{
  const completed=event({points:20,completedTier:1,claimableTiers:[]},20);
  const result=analyzeMilestoneEvent({eventEn:completed,eventFr:completed,roster:[],rosterKnown:false,characters,now:1_900_000_000});
  assert.equal(result.actions[0].progress,20);
  assert.equal(result.actions[0].cap,20);
  assert.equal(result.actions[0].status,"done");
  assert.equal(result.actions[0].reason,null,"a verified completed objective does not depend on future roster feasibility");
});

test("an unknown ISO class level does not become level zero or create an upgrade lever",()=>{
  const noActiveClass=[{...roster[0],iso8:{raider:10}}];
  const absentActiveLevel=[{...roster[0],iso8:{active:"raider"}}];
  const noAssignedClass=[{...roster[0],iso8:{active:"raider",raider:0}}];
  const eventWithIso=event({points:0,completedTier:0,claimableTiers:[]},0);
  eventWithIso.milestone.scoring.methods=[{description:"Upgrade any character to T4 Level 3 Iso-8",points:100}];
  for(const entries of [noActiveClass,absentActiveLevel]){
    const result=analyzeMilestoneEvent({eventEn:eventWithIso,eventFr:eventWithIso,roster:entries,characters,now:1_900_000_000});
    assert.equal(result.levers.some(lever=>lever.kind==="iso"),false);
  }
  const explicitZero=analyzeMilestoneEvent({eventEn:eventWithIso,eventFr:eventWithIso,roster:noAssignedClass,characters,now:1_900_000_000});
  assert.equal(explicitZero.levers.some(lever=>lever.kind==="iso"),true);
});

test("official ability objectives create costable levers only when the current ability rank is known",()=>{
  const abilityEvent=event({points:0,completedTier:0,claimableTiers:[]},0);
  abilityEvent.milestone.scoring.methods=[{description:"Upgrade any character's basic ability to Level 3",points:75}];
  const knownRoster=[{...roster[0],basic:1,level:90}];
  const result=analyzeMilestoneEvent({eventEn:abilityEvent,eventFr:abilityEvent,roster:knownRoster,
    characters,now:1_900_000_000});
  assert.deepEqual(result.levers.filter(lever=>lever.kind==="ability").map(lever=>({
    ability:lever.ability,from:lever.from,to:lever.to,gain:lever.gain
  })),[{ability:"basic",from:1,to:3,gain:75}]);
  const missingRank=analyzeMilestoneEvent({eventEn:abilityEvent,eventFr:abilityEvent,
    roster:[{...roster[0],level:90}],characters,now:1_900_000_000});
  assert.equal(missingRank.levers.some(lever=>lever.kind==="ability"),false);
});
test("optimization candidates include every eligible roster character while legacy recommendations stay capped",()=>{
  const upgrades=event({points:0,completedTier:0,claimableTiers:[]},0);
  upgrades.milestone.scoring.methods=[{description:"Upgrade any character to Gear Tier 21",points:10}];
  const entries=Array.from({length:6},(_,index)=>({id:`Character${index}`,nameEn:`Character ${index}`,nameFr:`Personnage ${index}`,traits:[]}));
  const rosterRows=entries.map((character,index)=>({id:character.id,gearTier:20-index%2,level:90,activeYellow:7}));
  const result=analyzeMilestoneEvent({eventEn:upgrades,eventFr:upgrades,roster:rosterRows,characters:entries,now:1_900_000_000});
  assert.equal(result.levers.filter(lever=>lever.kind==="gearTier").length,1,
    "the existing concise plan continues to show its best single recommendation");
  assert.equal(result.strategyLevers.filter(lever=>lever.kind==="gearTier").length,6,
    "the optimizer receives the alternative character upgrades needed to compare combinations");
  assert.ok(result.strategyLevers.some(lever=>lever.character.id==="Character0"&&lever.from===20));
  assert.ok(result.strategyLevers.some(lever=>lever.character.id==="Character1"&&lever.from===19));
});
test("a known star upgrade creates a costable lever only when it unlocks the named fight",()=>{
  const gated=event({points:0,completedTier:0,claimableTiers:[]},0);
  gated.milestone.scoring.cappedScorings=[
    {cap:5,soFar:0,methods:[{description:"Play Blitz with Captain America at 7 Yellow Stars",points:5}]},
    {cap:5,soFar:0,methods:[{description:"Play War with Captain America at 7 Yellow Stars and Gear Tier 21",points:7}]}
  ];
  const current=[{...roster[0],activeYellow:6,gearTier:20}];
  const result=analyzeMilestoneEvent({eventEn:gated,eventFr:gated,roster:current,characters,now:1_900_000_000});
  const starLever=result.levers.find(lever=>lever.kind==="yellowStars");
  assert.ok(starLever);
  assert.equal(starLever.character.id,"CaptainAmerica");
  assert.deepEqual([starLever.from,starLever.to,starLever.gain],[6,7,5]);
  assert.deepEqual(starLever.unlockedActions.map(item=>item.index),[0],
    "a star upgrade does not claim the second fight while its gear prerequisite is unmet");
});

test("the twelve observed French ISO P4 level 3 objectives resolve through full event analysis",()=>{
  const names=["Maestro","Blue Marvel","Tornade (Puissante)","Morph","Angel","Wolverine","Jubilé",
    "Surfer d’argent (Briseur)","Ronan l’Accusateur","Minn-Erva","Cull Obsidian","Ebony Maw"];
  const people=names.map((name,index)=>({id:"iso-"+index,nameEn:"ISO "+index,nameFr:name,traits:[]}));
  const current=people.map((person,index)=>({id:person.id,activeYellow:7,activeRed:0,gearTier:21,level:110,
    iso8:{active:"raider",raider:index===1?17:18}}));
  const isoEvent={id:"iso-event",type:"milestone",startTime:1,endTime:2_000_000_000,
    milestone:{type:"solo",scoring:{methods:[],cappedScorings:names.map((name,index)=>({id:"iso-goal-"+index,
      cap:1,soFar:0,methods:[{description:"Jouer avec "+name+" à l’ISO-8 P4 niveau 3",points:1}]}))},
      brackets:[{id:"default",objective:{progress:{points:0,completedTier:0,claimableTiers:[]},tiers:{1:{goal:12}}}}]}};
  const result=analyzeMilestoneEvent({eventEn:isoEvent,eventFr:isoEvent,characters:people,roster:current,
    now:1_900_000_000,timeZone:"UTC"});
  assert.equal(result.actions.length,12);
  assert.equal(result.unparsed.length,0);
  assert.ok(result.actions.every(action=>action.interpretationState==="recognized"));
  assert.equal(result.actions[0].character.id,"iso-0");
  assert.equal(result.actions[0].requirements.iso,18);
  assert.equal(result.actions[0].status,"doable");
  assert.equal(result.actions[1].reason.code,"iso");
  assert.equal(result.actions[1].reason.have,17);
  assert.equal(result.actions[1].reason.need,18);
});


test("an ISO-8 upgrade lever unlocks the character's P4 level 3 action in the simulated roster",()=>{
  const sample=event({points:0,completedTier:0,claimableTiers:[]},0);
  sample.milestone.scoring.methods=[{description:"Upgrade any character to T4 Level 3 Iso-8",points:50}];
  sample.milestone.scoring.cappedScorings=[{id:"iso-fight",cap:10,soFar:0,
    methods:[{description:"Jouer avec Captain America à l’ISO-8 P4 niveau 3",points:10}]}];
  const current=[{...roster[0],iso8:{active:"raider",raider:17}}];
  const result=analyzeMilestoneEvent({eventEn:sample,eventFr:sample,roster:current,characters,now:1_900_000_000});
  assert.equal(result.actions[0].status,"blocked");
  const iso=result.strategyLevers.find(lever=>lever.kind==="iso"&&lever.character.id==="CaptainAmerica"&&lever.to===18);
  assert.ok(iso,"the dynamic candidate should reach the shared cumulative P4 level 3 threshold");
  assert.deepEqual(iso.unlockedActions.map(item=>item.index),[0]);
  assert.equal(iso.unlockedCappedPoints,10);
});

test("an ISO-8 upgrade lever unlocks the character's P4 level 3 action in the simulated roster",()=>{
  const sample=event({points:0,completedTier:0,claimableTiers:[]},0);
  sample.milestone.scoring.methods=[{description:"Upgrade any character to T4 Level 3 Iso-8",points:50}];
  sample.milestone.scoring.cappedScorings=[{id:"iso-fight",cap:1,soFar:0,
    methods:[{description:"Jouer avec Captain America à l’ISO-8 P4 niveau 3",points:10}]}];
  const current=[{...roster[0],iso8:{active:"raider",raider:17}}];
  const result=analyzeMilestoneEvent({eventEn:sample,eventFr:sample,roster:current,characters,now:1_900_000_000});
  assert.equal(result.actions[0].status,"blocked");
  const iso=result.strategyLevers.find(lever=>lever.kind==="iso"&&lever.character.id==="CaptainAmerica"&&lever.to===18);
  assert.ok(iso,"the dynamic candidate should reach the shared cumulative P4 level 3 threshold");
  assert.deepEqual(iso.unlockedActions.map(item=>item.index),[0]);
  assert.equal(iso.unlockedCappedPoints,10);
});

test("Groel and Danger Room are recognized separately from unknown live availability",()=>{
  const methods=[
    {id:"groel",cap:10,soFar:0,methods:[{description:"Jouer au Compte à rebours de Groël",points:1}]},
    {id:"danger",cap:1,soFar:0,methods:[{description:"Terminer un passage dans la salle des dangers",points:10}]}
  ];
  const sample={id:"mode-event",type:"milestone",startTime:1,endTime:2_000_000_000,
    milestone:{type:"solo",scoring:{methods:[],cappedScorings:methods},
      brackets:[{id:"default",objective:{progress:{points:0,completedTier:0,claimableTiers:[]},tiers:{1:{goal:20}}}}]}};
  const unknown=analyzeMilestoneEvent({eventEn:sample,eventFr:sample,characters,roster,now:1_900_000_000});
  assert.deepEqual(unknown.actions.map(action=>action.mode),["countdownGroel","dangerRoom"]);
  assert.ok(unknown.actions.every(action=>action.interpretationState==="recognized"));
  assert.ok(unknown.actions.every(action=>action.status==="unknown"&&action.reason.code==="combatAvailabilityUnknown"));
  const available=analyzeMilestoneEvent({eventEn:sample,eventFr:sample,characters,roster,now:1_900_000_000,
    combatAvailability:{countdownGroel:{complete:10},dangerRoom:{complete:1}}});
  assert.deepEqual(available.actions.map(action=>action.status),["doable","doable"]);
  assert.deepEqual(available.actions.map(action=>action.doablePoints),[10,1]);
});
