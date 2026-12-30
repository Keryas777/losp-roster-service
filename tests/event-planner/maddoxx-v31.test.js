import test from "node:test";
import assert from "node:assert/strict";
import {classifyObjective} from "../../public/event-planner/lib/classify.js";
import {teamAliases,parseCombatDescription} from "../../public/event-planner/lib/combat-language.js";
import {analyzeMilestoneEvent} from "../../public/event-planner/lib/event-analysis.js";
import {summarizeSharedPlayableActions} from "../../public/event-planner/lib/strategy-model.js";
import {deadlineUrgent,durationLabel,remainingActionsLabel} from "../../public/event-planner/lib/deadlines.js";
import {parseBalanceInput,normalizePersonalBalances} from "../../public/event-planner/lib/personal-balances.js";
import {possibleUpgradeOption,personalCostSummary} from "../../public/event-planner/lib/personal-planning.js";

const daring=["Daredevil","Eclipse","JessicaJones","NightThrasher","Speedball"];
const shadow=["Executioner","HighEvolutionary","Malekith","Sylvie","Thanos"];
const characters=[...daring.map(id=>({id,traits:["Hero","DaringWarrior"]})),
  ...shadow.map(id=>({id,traits:["Villain","ShadowConclave"]})),
  {id:"Vision",nameFr:"Vision",nameEn:"Vision",traits:[]},
  {id:"HawkeyeRobot",nameFr:"Hawkeye (Robot)",nameEn:"Hawkeye (Robot)",traits:[]},
  {id:"OtherHero",traits:["Hero"]},{id:"OtherVillain",traits:["Villain"]}];
const aliases=teamAliases([{team:"Guerriers audacieux",characters:daring},{team:"Conclave de l'Ombre",characters:shadow}],
  characters,[{id:"DaringWarrior"},{id:"ShadowConclave"}]);
const roster=characters.map(c=>({id:c.id,gearTier:21,activeYellow:7}));
const event=(id,lines,{type="solo",end=2000000000,points=0}={})=>({id,type:"milestone",startTime:1,endTime:end,
  milestone:{type,scoring:{methods:[],cappedScorings:lines.map(([description,cap,soFar,rate])=>
    ({cap,soFar,methods:[{description,points:rate}]}))},
    brackets:[{objective:{progress:{points,completedTier:0},tiers:{1:{goal:15}}}}]}});
const analyze=e=>analyzeMilestoneEvent({eventEn:e,eventFr:e,characters,roster,teamAliases:aliases,now:1900000000});

test("official team aliases exclude broad shared traits and use complete membership",()=>{
  assert.equal(aliases[0].traitId,"DaringWarrior");
  assert.equal(aliases[1].traitId,"ShadowConclave");
  assert.equal(teamAliases([{team:"Incomplete",characters:daring.slice(1)}],characters,[{id:"DaringWarrior"}]).length,0);
});
test("historical Daring Warriors and Shadow Conclave retain distinct requirements",()=>{
  const a=analyze(event("d",[["Utiliser TOUS les Guerriers audacieux en attaque dans l'Épreuve cosmique",15,6,3]]));
  const b=analyze(event("s",[["Utiliser le Conclave de l’ombre en attaque ou en défense de guerre d'alliances",15,3,3]]));
  assert.equal(a.actions[0].subject.all,true);
  assert.equal(a.actions[0].subject.characters.length,5);
  assert.equal(a.actions[0].combatRole,"attack");
  assert.equal(a.actions[0].fightsLeft,3);
  assert.equal(b.actions[0].subject.all,false);
  assert.equal(b.actions[0].combatRole,"either");
  assert.equal(b.actions[0].mode,"war");
  assert.equal(b.actions[0].winRequired,false);
});
test("English offense, defense and explicit wins are distinguished",()=>{
  assert.equal(parseCombatDescription("Use all Daring Warriors in Cosmic Crucible on offense").combatRole,"attack");
  assert.equal(parseCombatDescription("Use Shadow Conclave in Alliance War on defense").combatRole,"defense");
  assert.equal(parseCombatDescription("Win battles with Shadow Conclave in Alliance War").winRequired,true);
  const all=classifyObjective("Play Alliance War with all Shadow Conclave on offense or defense");
  assert.equal(all.combatRole,"either");assert.equal(all.subject.type,"team");assert.equal(all.mode,"war");
  assert.equal(analyze(event("all",[["Play Alliance War with all Shadow Conclave on offense or defense",15,0,3]])).actions[0].subject.all,true);
});
test("combat availability limits gains and an unknown count never becomes free points",()=>{
  const e=event("d",[["Utiliser TOUS les Guerriers audacieux en attaque dans l'Épreuve cosmique",15,6,3]]);
  const unknown=analyze(e);
  assert.equal(unknown.actions[0].status,"unknown");
  assert.equal(unknown.actions[0].doablePoints,0);
  const limited=analyzeMilestoneEvent({eventEn:e,eventFr:e,characters,roster,teamAliases:aliases,
    now:1900000000,combatAvailability:{crucible:{attack:1}}});
  assert.equal(limited.actions[0].doablePoints,3);
  assert.equal(summarizeSharedPlayableActions([limited],1900000000)[0].uses,1);
});
test("individual characters keep separate counters when events require different characters",()=>{
  const a=analyze(event("a",[["Combattre avec Vision",10,2,2]]));
  const b=analyze(event("b",[["Combattre avec Hawkeye (Robot)",9,3,3]]));
  assert.equal(a.actions[0].character.id,"Vision");
  assert.equal(b.actions[0].character.id,"HawkeyeRobot");
  const groups=summarizeSharedPlayableActions([a,b],1900000000);
  const vision=groups.filter(group=>group.characters.some(person=>person.id==="Vision"));
  const hawkeye=groups.filter(group=>group.characters.some(person=>person.id==="HawkeyeRobot"));
  assert.ok(vision.length>0);
  assert.ok(hawkeye.length>0);
  assert.ok(groups.every(group=>group.characters.length<=1));
  assert.ok(vision.some(group=>group.events.some(e=>e.id==="a")));
  assert.ok(hawkeye.some(group=>group.events.some(e=>e.id==="b")));
  assert.ok(groups.every(group=>!(group.characters.some(person=>person.id==="Vision")&&
    group.characters.some(person=>person.id==="HawkeyeRobot"))));
});
test("unknown counters, expired events, completed objectives and alliance scores never generate actions",()=>{
  const a=analyze(event("a",[["Daily Login",10,10,1]]));
  const b=analyze(event("b",[["Combattre avec Vision",10,undefined,1]]));
  const c=analyze(event("c",[["Combattre avec Vision",10,0,1]],{type:"alliance",points:0}));
  assert.equal(c.event.points,null);
  assert.equal(c.event.currentTier,null);
  assert.equal(c.plan.status,"unavailable");
  assert.equal(c.actions[0].remaining,null);
  assert.deepEqual(summarizeSharedPlayableActions([a,b,c],1900000000),[]);
  assert.deepEqual(summarizeSharedPlayableActions([analyze(event("e",[["Combattre avec Vision",10,0,1]],{end:1800000000}))],1900000000),[]);
});
test("French archive forms, daily login, modes and requirements are interpreted",()=>{
  for(const s of ["Se connecter","Se connecter quotidiennement"])assert.equal(classifyObjective(s).kind,"login");
  assert.equal(classifyObjective("Combattre en guerre").mode,"war");
  assert.equal(classifyObjective("Jouez des combats de raid").mode,"raid");
  const a=classifyObjective("Combattre en choc avec Hawkeye (Robot) au palier d’équipement 21");
  assert.equal(a.mode,"blitz");assert.equal(a.requirements.gearTier,21);
  assert.equal(classifyObjective("Jouer un combat avec Vision à 7 étoiles jaunes").requirements.yellowStars,7);
  assert.equal(classifyObjective("Dépensez des noyaux d’énergie").resource,"CORE");
  const map=analyze(event("map",[["Terminer une carte d’arène dimensionnelle",3,0,1]]));
  assert.equal(map.actions[0].mode,"dimensionArena");assert.equal(map.actions[0].status,"unknown");
  const mapEvent=event("map",[["Terminer une carte d’arène dimensionnelle",3,0,1]]);
  const available=analyzeMilestoneEvent({eventEn:mapEvent,eventFr:mapEvent,characters,roster,teamAliases:aliases,
    now:1900000000,combatAvailability:{dimensionArena:{complete:2}}});
  assert.equal(available.actions[0].doablePoints,2);
});
test("daily, weekly and monthly milestones use their own counters and deadlines",()=>{
  const now=1900000000;
  const events=[1,7,30].map((days,i)=>analyze(event(["daily","weekly","monthly"][i],
    [["Combattre avec Vision",12,i*3,3]],{end:now+days*86400})));
  assert.deepEqual(events.map(a=>a.actions[0].remaining),[12,9,6]);
  const shared=summarizeSharedPlayableActions(events,now);
  assert.equal(shared.length,1);
  assert.deepEqual(shared[0].events.map(e=>e.endTime).sort((a,b)=>a-b),[1,7,30].map(days=>now+days*86400));
});
test("deadlines use exact seconds and French singular and plural",()=>{
  assert.equal(durationLabel(360),"6 min");
  assert.equal(durationLabel(86340),"23 h 59 min");
  assert.equal(durationLabel(86400),"1 j");
  assert.equal(deadlineUrgent(86400,0),false);
  assert.equal(deadlineUrgent(86400,0.01),true);
  assert.equal(deadlineUrgent(0,0),false);
  assert.equal(remainingActionsLabel(1),"1 combat restant");
  assert.equal(remainingActionsLabel(2),"2 combats restants");
  assert.equal(remainingActionsLabel(1,true),"1 connexion restante");
  assert.equal(remainingActionsLabel(5,true),"5 connexions restantes");
});
test("manual quantities distinguish unknown, zero and invalid input",()=>{
  assert.deepEqual(parseBalanceInput(""),{valid:true,quantity:null});
  assert.deepEqual(parseBalanceInput("0"),{valid:true,quantity:0});
  assert.deepEqual(parseBalanceInput("8 046 000"),{valid:true,quantity:8046000});
  for(const s of ["-1","1.5","1e9","9007199254740992"])assert.equal(parseBalanceInput(s).valid,false);
  assert.deepEqual(normalizePersonalBalances({SC:{quantity:0,updatedAt:"2026-12-23T00:00:00Z"},HC:{quantity:null}}),
    {SC:{quantity:0,updatedAt:"2026-12-23T00:00:00Z",source:"manual"}});
});
test("Yelena reference cost remains separate from planning and known balance",()=>{
  const lever={character:{id:"YelenaBelova"},kind:"gearTier",from:20,to:21};
  const cost={status:"known",costs:[{itemId:"SC",quantity:8046000}],prerequisite:{status:"met"}};
  const option=possibleUpgradeOption(lever,{target:{},cost,stockFor:()=>null});
  assert.ok(option);
  assert.equal(personalCostSummary({[option.id]:{costs:option.costs}},()=>({quantity:0})).resources[0].missing,8046000);
});

test("Dimensional Arena is a distinct recognized mode in combined mode conditions",()=>{
  const action=classifyObjective("Play Arena or Dimensional Arena with Vision");
  assert.equal(action.kind,"fight");
  assert.equal(action.mode,"multi");
  assert.deepEqual(action.modes,["arena","dimensionArena"]);
});
test("ISO-8 P4 level 3 maps to cumulative class level 18",()=>{
  for(const description of [
    "Play with Vision at ISO-8 P4 Level 3",
    "Jouer avec Vision à l'ISO-8 P4 niveau 3"
  ]){
    const parsed=classifyObjective(description);
    assert.equal(parsed.kind,"fight");
    assert.equal(parsed.requirements.isoTier,4);
    assert.equal(parsed.requirements.isoLevel,3);
  }
  const source=event("iso-p4-level-3",[["Jouer avec Vision à l'ISO-8 P4 niveau 3",10,0,1]]);
  const makeRoster=level=>characters.map(character=>({...character,gearTier:21,activeYellow:7,
    iso8:character.id==="Vision"?{active:"raider",raider:level}:{active:"",}}));
  const below=analyzeMilestoneEvent({eventEn:source,eventFr:source,characters,roster:makeRoster(17),
    teamAliases:aliases,now:1900000000,rosterKnown:true});
  const ready=analyzeMilestoneEvent({eventEn:source,eventFr:source,characters,roster:makeRoster(18),
    teamAliases:aliases,now:1900000000,rosterKnown:true});
  assert.equal(below.actions[0].reason.code,"iso");
  assert.equal(below.actions[0].reason.need,18);
  assert.equal(ready.actions[0].status,"doable");
});
test("English tier rewards survive a localized tier row with no reward structure",()=>{
  const en=event("tier-reward-fallback",[["Daily Login",1000000,0,1]],{points:343000});
  const fr=structuredClone(en);
  en.milestone.brackets[0].objective.tiers={
    "1":{goal:350000,rewards:{allOf:[{item:{id:"GOLD",name:"Gold"},quantity:4000000}]}},
    "2":{goal:375000,rewards:{allOf:[{item:{id:"GOLD",name:"Gold"},quantity:5000000}]}}
  };
  fr.milestone.brackets[0].objective.tiers={"1":{goal:350000},"2":{goal:375000}};
  const result=analyzeMilestoneEvent({eventEn:en,eventFr:fr,characters,roster,teamAliases:aliases,now:1900000000});
  assert.deepEqual(result.tiers.map(tier=>tier.rewards.map(reward=>reward.quantity)),[[4000000],[5000000]]);
  assert.ok(result.tiers.every(tier=>tier.rewardDataKnown));
});

