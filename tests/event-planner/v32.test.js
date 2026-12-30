import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {classifyObjective,catalogResourceForLabel} from "../../public/event-planner/lib/classify.js";
import {parseCombatDescription} from "../../public/event-planner/lib/combat-language.js";
import {analyzeMilestoneEvent} from "../../public/event-planner/lib/event-analysis.js";
import {buildCommandPlanningAnalysis,commandCenterTiersFromDetail,hasAllObjectiveRewards} from "../../public/event-planner/lib/command-center.js";
import {rewardSearchRows,groupRewardSearchRows} from "../../public/event-planner/lib/personal-planning.js";
import {objectiveDeadline,objectivePeriod,futureOccurrences,objectiveRewardRows,mergeRewardItems,
  rewardsForCompletedObjectives,investmentSequence,frenchCount,observedRecurrence,upgradeRewardPreview,projectedTierRewards}
  from "../../public/event-planner/lib/objective-ledger.js";
const archive=JSON.parse(readFileSync(new URL("./fixtures/command-archive-v32.json",import.meta.url)));
const inc=archive.events.find(e=>e.id==="6b298fcdef2f52abeb9614f6");
const briseur=archive.events.find(e=>e.id==="6b298fccef2f52abeb9614e8");
const daily=archive.events.find(e=>e.id==="6b298fcdef2f52abeb9614f5");
const NOW=1800000000;
const wrapper={id:"parent",name:"Parent",startTime:NOW-10,endTime:NOW+10000,
  milestone:{brackets:[{objective:{progress:{points:10},tiers:{0:{goal:12,rewards:{allOf:[]}}}}}]}};
const sample=(lines,tiers={})=>({id:"feeder",name:"Parent",startTime:NOW-10,endTime:NOW+1000,
  locationHints:["lohub_feeder"],milestone:{type:"solo",scoring:{cappedScorings:lines},
    brackets:[{objective:{progress:{points:0,claimedTiers:[],claimableTiers:[]},tiers}}]}});
const row=(description,cap,tier=1,soFar=0,points=1)=>({cap,soFar,rewardTier:tier,methods:[{description,points}]});
const analyze=e=>analyzeMilestoneEvent({eventEn:e,eventFr:e,characters:[],roster:[],rosterKnown:false,now:NOW});
const tier=(...entries)=>({goal:1,rewards:{allOf:entries.map(([id,quantity])=>({item:{id},quantity}))}});
test("les trois seuils de jetons et les cartes restent présents dans l’archive",()=>{
  const a=analyzeMilestoneEvent({eventEn:inc,eventFr:inc,characters:[],rosterKnown:false,now:inc.startTime+1});
  assert.equal(a.actions.length+a.unparsed.length,7);
  assert.deepEqual(a.actions.filter(r=>r.kind==="spend").map(r=>r.cap),[60,240,500]);
  assert.ok(a.actions.filter(r=>r.kind==="spend").every(r=>r.status!=="doable"&&r.resource===null));
  assert.deepEqual(a.actions.filter(r=>r.unit==="card").map(r=>r.cap),[1,2]);
  assert.ok(a.actions.filter(r=>r.unit==="card").every(r=>r.status==="unknown"));
});
test("les vagues et le compte à rebours gardent leurs intitulés et ne deviennent pas des combats gratuits",()=>{
  const a=analyzeMilestoneEvent({eventEn:briseur,eventFr:briseur,characters:[],rosterKnown:false,now:briseur.startTime+1});
  const battleworld=a.actions.find(r=>r.unit==="wave");
  assert.equal(battleworld.mode,"battleworld");
  assert.equal(battleworld.interpretationState,"recognized");
  assert.equal(battleworld.status,"unknown");
  assert.equal(battleworld.reason.code,"combatAvailabilityUnknown");
  const groel=a.actions.find(r=>r.mode==="countdownGroel");
  assert.equal(groel.kind,"mode");
  assert.equal(groel.unit,"activity");
  assert.equal(groel.interpretationState,"recognized");
  assert.equal(groel.status,"unknown");
  assert.equal(groel.reason.code,"combatAvailabilityUnknown");
  assert.equal(a.unparsed.filter(r=>r.reason==="unknownName").length,6);
});
test("un combat quotidien donne le point une seule fois après trois combats",()=>{
  const e=sample([row("Combattre dans l’arène dimensionnelle",3,1)],{0:tier(["EVTA_META_PARENT",1],["HC",10])});
  const a=analyze(e);
  const plan=buildCommandPlanningAnalysis({wrapper,series:[{feeder:e,analysis:a}],
    tiersById:{feeder:commandCenterTiersFromDetail(e)},now:NOW});
  assert.equal(plan.actions[0].phasePoints,1);
  assert.equal(plan.actions[0].remaining,3);
  assert.equal(plan.objectiveRewards[0].points,1);
  assert.equal(rewardsForCompletedObjectives(plan.objectiveRewards,new Set(["feeder:0"])).points,1);
});
test("récompenses de ligne et de palier restent séparées, avec les quantités officielles",()=>{
  const e=sample([row("Combattre avec Ultron",1,1)],{0:tier(["EVTA_META_PARENT",1],["SC",250000],["HC",20])});
  const tiers=commandCenterTiersFromDetail(e);
  assert.equal(hasAllObjectiveRewards(e),true);
  const r=objectiveRewardRows(e,tiers,wrapper)[0];
  assert.equal(r.points,1);assert.deepEqual(r.rewards.map(x=>[x.id,x.quantity]),[["SC",250000],["HC",20]]);
  const rows=rewardSearchRows([{event:{id:"parent",name:"Parent",endTime:NOW+1000,points:10},
    objectiveRewards:[r],tiers:[{tier:1,goal:12,rewards:[{id:"SC",quantity:15}]}]}],{query:"SC",now:NOW});
  assert.deepEqual(rows.map(x=>x.source),["objective","tier"]);
});
test("une liste partielle ou un identifiant manquant ne devient pas une récompense inventée",()=>{
  const e=sample([row("A",1,1),row("B",1,2)],{0:tier(["HC",10])});
  assert.equal(hasAllObjectiveRewards(e),false);
  assert.equal(objectiveRewardRows(e,commandCenterTiersFromDetail(e),wrapper)[1].rewards,null);
  const unknown=sample([row("A",1)],{0:{rewards:{allOf:[{quantity:1}]}}});
  assert.equal(objectiveRewardRows(unknown,commandCenterTiersFromDetail(unknown),wrapper)[0].unknownRewardCount,1);
});
test("un palier partagé ne crédite pas deux fois le même gain",()=>{
  const e=sample([row("A",1,1),row("B",1,1)],{0:tier(["EVTA_META_PARENT",5],["SC",10])});
  const rows=objectiveRewardRows(e,commandCenterTiersFromDetail(e),wrapper);
  assert.ok(rows.every(r=>r.sharedTier&&r.points===null&&r.rewards===null));
});
test("les gains d’un objectif réalisé ou répété sont comptés une seule fois",()=>{
  const r=[{id:"a",points:5,rewards:[{id:"SC",quantity:10}]},
    {id:"b",points:5,rewards:[{id:"SC",quantity:20}],completed:true}];
  const result=rewardsForCompletedObjectives([...r,r[0]],new Set(["a","b"]));
  assert.equal(result.points,5);assert.equal(result.items[0].quantity,10);
  assert.equal(mergeRewardItems([{id:"SC",quantity:3},{id:"HC",quantity:3}]).length,2);
});
test("échéance effective et seuil exact de 24 heures",()=>{
  assert.equal(objectiveDeadline({endTime:NOW+1000},{period:{resetAt:NOW+10},conditionEndTime:NOW+20}),NOW+10);
  assert.equal(objectiveDeadline({endTime:NOW+1000},{endTime:NOW-1}),NOW-1);
  assert.equal(objectivePeriod({endTime:NOW+1000},{period:{type:"weekly"}}).kind,"week");
  assert.equal(objectivePeriod({endTime:NOW+1000},{}).kind,"unknown");
});
test("la récurrence ne se déduit pas d’un titre et s’arrête avant la fin",()=>{
  const p={recurrence:{intervalSeconds:86400,nextResetAt:NOW+14*3600,stable:false}};
  assert.deepEqual(futureOccurrences(p,NOW,NOW+12*86400+14*3600+1),{count:13,certainty:"conditional"});
  assert.deepEqual(futureOccurrences(p,NOW,NOW+100),{count:null,certainty:"unknown"});
  assert.equal(futureOccurrences({},NOW,NOW+1000).count,null);
  const e=sample([row("Daily Login",1)]);e.startTime=NOW;e.endTime=NOW+86400;
  const previous={...e,id:"old",startTime:NOW-86400,endTime:NOW};
  assert.equal(observedRecurrence(e,[previous],{endTime:NOW+4*86400}).stable,false);
  assert.equal(observedRecurrence(e,[{...previous,name:"Other"}],wrapper),null);
});
test("unités et conditions ne transforment pas les cartes en combats",()=>{
  assert.equal(parseCombatDescription("Terminer une carte d’arène dimensionnelle").unit,"card");
  assert.equal(parseCombatDescription("Éliminer des vagues sur Battleworld").unit,"wave");
  assert.equal(classifyObjective("Dépenser des jetons d’arène dimensionnelle").kind,"spend");
  assert.equal(frenchCount(1,"carte","restante"),"1 carte restante");
  assert.equal(frenchCount(2,"carte","restante"),"2 cartes restantes");
  assert.equal(frenchCount(1,"pt","gratuit"),"1 pt gratuit");
});
test("une dépense utilise une identité officielle unique, jamais une ressource ressemblante",()=>{
  const catalog=[{id:"tokens",names:{fr:"Jetons d’arène dimensionnelle"}},
    {id:"energy",names:{fr:"Énergie d’arène dimensionnelle"}}];
  assert.equal(catalogResourceForLabel("des jetons d'arène dimensionnelle",catalog).id,"tokens");
  assert.equal(catalogResourceForLabel("des jetons de raid",catalog),null);
  const ambiguous=[...catalog,{id:"other",names:{fr:"Jetons d’arène dimensionnelle"}}];
  assert.equal(catalogResourceForLabel("des jetons d'arène dimensionnelle",ambiguous),null);
  const e=sample([row("Dépenser des jetons d’arène dimensionnelle",500)]);
  const result=analyzeMilestoneEvent({eventEn:e,eventFr:e,resourceCatalog:catalog,now:NOW});
  assert.equal(result.actions[0].resource,"tokens");assert.equal(result.actions[0].status,"resource");
});
test("les paliers déjà accessibles gratuitement ne sont pas attribués à l’investissement",()=>{
  const rows=[{analysis:{event:{id:"e"},tiers:[
    {tier:1,goal:10,rewards:[{id:"SC",quantity:100}]},
    {tier:2,goal:20,rewards:[{id:"SC",quantity:200}]}]}}];
  assert.deepEqual(projectedTierRewards(rows,{e:10},{e:20}).map(r=>[r.id,r.quantity]),[["SC",200]]);
});
test("financement initial, ressources distinctes, ordre et reçus confirmés",()=>{
  const balances={SC:8000000,HC:0};
  const steps=[{id:"one",costs:[{resource:"SC",quantity:8000000}],rewardsConfirmed:true,
    rewards:[{key:"one:gold",id:"SC",quantity:3000000}]},
    {id:"two",costs:[{resource:"SC",quantity:3000000}]},
    {id:"three",costs:[{resource:"HC",quantity:1}]}];
  const result=investmentSequence(steps,balances);
  assert.deepEqual(result.steps.map(s=>s.status),["funded","funded","insufficient"]);
  assert.deepEqual(balances,{SC:8000000,HC:0});assert.equal(result.net.SC,8000000);
  assert.equal(investmentSequence([steps[0]],{SC:5000000}).steps[0].status,"insufficient");
  assert.equal(investmentSequence([steps[0]],{}).steps[0].status,"unknown");
  assert.equal(investmentSequence([{...steps[0],rewardsConfirmed:false},steps[1]],balances).steps[1].status,"insufficient");
});
test("un déblocage conserve l’action requise et ne planifie aucune amélioration",()=>{
  const a={actions:[{status:"blocked",character:{id:"Hawkeye"},objectiveRewardId:"f:1",phasePoints:1,
    requirementDetails:[{code:"gearTier",status:"unmet",need:21}],directRewards:[{id:"SC",quantity:100}]}]};
  assert.equal(upgradeRewardPreview(a,{}).length,0);
  const selected={x:{characterId:"Hawkeye",kind:"gearTier",to:21}};
  assert.equal(upgradeRewardPreview(a,selected)[0].requiresAction,true);
  assert.equal(selected.x.to,21);
});
test("les données archivées de récompenses quotidiennes ne deviennent pas des récompenses de palier",()=>{
  const t=commandCenterTiersFromDetail(daily);
  const rows=objectiveRewardRows(daily,t,wrapper);
  assert.equal(rows.length,1);assert.equal(rows[0].points,1);
  assert.ok(rows[0].rewards.some(r=>r.id==="HC"&&r.quantity===10));
});
test("les choix de récompenses et les coûts incertains ne deviennent pas des gains garantis",()=>{
  const e=sample([row("A",1)],{0:{rewards:{anyOf:[{item:{id:"SC"},quantity:10},{item:{id:"HC"},quantity:1}]}}});
  const tiers=commandCenterTiersFromDetail(e);
  assert.equal(tiers[0].choice,true);
  const rewardRow=objectiveRewardRows(e,tiers,wrapper)[0];
  assert.deepEqual(rewardRow.rewards.map(reward=>[reward.id,reward.quantity,reward.choice]),[["SC",10,true],["HC",1,true]]);
  assert.deepEqual(rewardsForCompletedObjectives([rewardRow],new Set([rewardRow.id])).items,[]);
  assert.equal(investmentSequence([{id:"a",costQuality:"estimate",costs:[{resource:"SC",quantity:1}]}],{SC:10}).steps[0].status,"unknown");
});
test("la recherche exclut les événements futurs et expirés",()=>{
  const analyses=[NOW-1,NOW+10].map((end,i)=>({event:{id:String(i),name:"Test",startTime:i?NOW+1:NOW-10,endTime:end},
    tiers:[{tier:1,goal:1,rewards:[{id:"SC",quantity:1}]}]}));
  assert.equal(rewardSearchRows(analyses,{now:NOW}).length,0);
});

test("les formulations ISO-8 P4 niveau 3 sont reconnues sans dépendre du personnage",()=>{
  const names=["Maestro","Blue Marvel","Tornade (Puissante)","Morph","Angel","Wolverine","Jubilé",
    "Surfer d’argent (Briseur)","Ronan l’Accusateur","Minn-Erva","Cull Obsidian","Ebony Maw"];
  for(const name of names){
    const parsed=parseCombatDescription(`Jouer avec ${name} à l’ISO-8 P4 niveau 3`);
    assert.equal(parsed?.kind,"fight",name);
    assert.equal(parsed.requirements.isoTier,4,name);
    assert.equal(parsed.requirements.isoLevel,3,name);
  }
  const english=parseCombatDescription("Play with Angel at ISO-8 P4 level 3");
  assert.equal(english?.requirements.isoTier,4);
  assert.equal(english?.requirements.isoLevel,3);
});
test("P4 niveau 3 utilise le rang ISO cumulatif existant 18",()=>{
  const e=sample([row("Jouer avec Angel à l’ISO-8 P4 niveau 3",1)]);
  const characters=[{id:"Angel",name:"Angel"}];
  const make=iso=>analyzeMilestoneEvent({eventEn:e,eventFr:e,characters,
    roster:[{id:"Angel",iso8:{active:"raider",raider:iso}}],rosterKnown:true,now:NOW});
  const blocked=make(17).actions[0],ready=make(18).actions[0];
  assert.equal(blocked.requirements.iso,18);
  assert.equal(blocked.reason.code,"iso");
  assert.equal(blocked.status,"blocked");
  assert.equal(ready.status,"doable");
});
test("le regroupement des récompenses conserve l’identité technique et filtre seulement les gains confirmés",()=>{
  const rows=[
    {eventId:"a",source:"tier",tier:1,status:"claimable",reward:{id:"CHAR_JUBILE",characterId:"Jubilee",diamonds:2,quantity:1,nameFr:"Jubilé"}},
    {eventId:"b",source:"tier",tier:2,status:"available",reward:{id:"CHAR_JUBILE",characterId:"Jubilee",diamonds:2,quantity:1,nameFr:"Jubilé"}},
    {eventId:"c",source:"tier",tier:3,status:"earned",reward:{id:"CHAR_JUBILE",characterId:"Jubilee",diamonds:3,quantity:1,nameFr:"Jubilé"}}
  ];
  const remaining=groupRewardSearchRows(rows);
  assert.equal(remaining.length,1);
  assert.equal(remaining.find(group=>group.reward.diamonds===2).sources.length,2);
  assert.equal(remaining.find(group=>group.reward.diamonds===2).claimableQuantity,1);
  assert.equal(groupRewardSearchRows(rows,{filter:"all"}).length,2);
});
