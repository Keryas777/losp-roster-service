import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { actionCountLabel, actionMembersForCharacter, directRewardsForActionMembers, tierRewardEntries, rewardChoiceLabel } from "../../public/event-planner/lib/objective-ledger.js";
import { classifyObjective } from "../../public/event-planner/lib/classify.js";
import { analyzeMilestoneEvent } from "../../public/event-planner/lib/event-analysis.js";
import { createSubjectResolver } from "../../public/event-planner/lib/subjects.js";
import { normalizeTierRewards, mapObjectiveDirectRewards } from "../../public/event-planner/lib/event-analysis.js";
import { parseCombatDescription } from "../../public/event-planner/lib/combat-language.js";
import { optimizeDynamicStrategicPlan } from "../../public/event-planner/lib/strategy-optimizer.js";

const action=(character,id,rewards,remaining=1,pointsPerAction=1)=>({
  character:{id:character},kind:"fight",objectiveRewardId:id,remaining,pointsPerAction,directRewards:rewards
});

test("reward normalization carries official character and promotion attributes into every view",()=>{
  const rewards=normalizeTierRewards({rewards:{allOf:[{item:{id:"CHARACTER_PROMOTION",characterId:"Jocasta",
    type:"diamondPromotion",diamondLevel:2,icon:"official-jocasta"},quantity:1}]}});
  assert.deepEqual(rewards,[{id:"CHARACTER_PROMOTION",name:"",characterId:"Jocasta",quantity:1,
    icon:"official-jocasta",premium:false,choice:false,type:"diamondPromotion",diamondLevel:2}]);
});


test("tier rewards preserve required and choice sources with per-list English fallback",()=>{
  const english={rewards:{
    allOf:[{item:{id:"EN_GOLD",name:"Gold",icon:"gold-en"},quantity:200}],
    anyOf:[{item:{id:"JOC_CHARACTER",name:"Jocasta",characterId:"Jocasta",icon:"jocasta-official"},quantity:45}]
  }};
  const french={rewards:{
    allOf:[{item:{id:"FR_GOLD",name:"Or",icon:"gold-fr"},quantity:200}],
    anyOf:[]
  }};
  const rewards=normalizeTierRewards(french,english);
  assert.deepEqual(rewards.map(({id,name,characterId,quantity,icon,choice})=>({id,name,characterId,quantity,icon,choice})),[
    {id:"FR_GOLD",name:"Or",characterId:null,quantity:200,icon:"gold-fr",choice:false},
    {id:"JOC_CHARACTER",name:"Jocasta",characterId:"Jocasta",quantity:45,icon:"jocasta-official",choice:true}
  ]);
});

test("Vision and Crossbones keep their direct rewards on their own action cards",()=>{
  const members=[
    {action:action("Vision","vision-g19",[{id:"STRIKE",quantity:20},{id:"GOLD",quantity:250000}]),available:1},
    {action:action("Crossbones","crossbones-g19",[{id:"STRIKE",quantity:30},{id:"GOLD",quantity:250000}]),available:1}
  ];
  const vision=actionMembersForCharacter(members,"Vision");
  const crossbones=actionMembersForCharacter(members,"Crossbones");
  assert.deepEqual(directRewardsForActionMembers(vision,1),[
    {id:"STRIKE",quantity:20},{id:"GOLD",quantity:250000}
  ]);
  assert.deepEqual(directRewardsForActionMembers(crossbones,1),[
    {id:"STRIKE",quantity:30},{id:"GOLD",quantity:250000}
  ]);
});

test("a personal card does not count an objective beyond its own available attempts",()=>{
  const members=[
    {action:action("Vision","vision-two-fights",[{id:"GOLD",quantity:100}],2,1),available:1},
    {action:action("Crossbones","crossbones-one-fight",[{id:"GOLD",quantity:50}],1,1),available:4}
  ];
  assert.deepEqual(directRewardsForActionMembers(actionMembersForCharacter(members,"Vision"),4),[]);
  assert.deepEqual(directRewardsForActionMembers(actionMembersForCharacter(members,"Crossbones"),4),[
    {id:"GOLD",quantity:50}
  ]);
});

test("the same source objective is credited once per card",()=>{
  const member={action:action("Vision","vision-g19",[{id:"GOLD",quantity:250000}]),available:1};
  assert.deepEqual(directRewardsForActionMembers([member,member],2),[
    {id:"GOLD",quantity:250000}
  ]);
});

test("character portraits and portrait-free cards share the same reserved column",async()=>{
  const css=await readFile(new URL("../../public/event-planner/styles.css",import.meta.url),"utf8");
  assert.match(css,/\.planner-mini-portrait\{[^}]*object-fit:contain/);
  assert.match(css,/\.cc-plan-action-head\{display:grid;grid-template-columns:40px minmax\(0,1fr\) auto/);
  assert.match(css,/\.planner-compact-row\{display:grid;grid-template-columns:40px minmax\(0,1fr\)/);
  assert.match(css,/\.shared-upgrade-recommendation\{display:grid;grid-template-columns:40px minmax\(0,1fr\)/);
  assert.match(css,/\.planner-mini-portrait\{width:40px;height:40px;flex:0 0 40px/);
  assert.match(css,/\.planner-compact-list\{gap:10px\}/);
  assert.match(css,/\.planner-compact-row\{padding:11px;border:1px solid rgba\(255,255,255,\.2\);border-radius:11px;background:rgba\(255,255,255,\.055\)\}/);
  assert.match(css,/\.personal-action\{display:grid;grid-template-columns:40px minmax\(0,1fr\);align-items:start;gap:8px 10px\}/);
  assert.match(css,/\.personal-action > \.planner-compact-copy:only-child,\.personal-action:not\(:has\(> img,> \.team-portraits\)\) > \.planner-compact-copy\{grid-column:2\}/);
});

test("remaining action counts use the action's unit and French agreement",()=>{
  assert.equal(actionCountLabel(1,"wave"),"1 vague restante");
  assert.equal(actionCountLabel(2,"card"),"2 cartes restantes");
  assert.equal(actionCountLabel(1,"activity"),"1 partie restante");
  assert.equal(actionCountLabel(2,"combat"),"2 combats restants");
  assert.match(actionCountLabel(2500,"combat"),/^2[\u00a0\u202f ]500 combats restants$/);
  assert.equal(actionCountLabel(1,"unmapped"),"1 action restante");
});

test("portrait-free planner cards retain the same text column and portrait images fit inside their slot",async()=>{
  const css=await readFile(new URL("../../public/event-planner/styles.css",import.meta.url),"utf8");
  assert.match(css,/\.cc-plan-action-head:not\(:has\(>\.character-portrait\)\)::before/);
  assert.match(css,/\.shared-upgrade-recommendation \.action-row__copy\{grid-column:2\}/);
  assert.match(css,/\.objective-group-summary:not\(:has\(>\.objective-group-portrait\)\)::before/);
  assert.match(css,/\.objective-group-portrait\{[^}]*object-fit:contain/);
  assert.match(css,/\.action-row\{display:grid;grid-template-columns:42px minmax\(0,1fr\)/);
  assert.match(css,/\.action-row__portrait-slot\{[^}]*overflow:visible/);
  assert.match(css,/\.action-row__portrait-slot>\.character-portrait\{[^}]*object-fit:contain/);
  assert.match(css,/\.planner-detail-content \.action-row__portrait-slot,#plan-view \.action-row__portrait-slot\{width:42px;height:42px;flex-basis:42px\}/);
  assert.doesNotMatch(css,/\.command-center-missions \.action-row\{flex-direction:column/);
});


test("archived MSF mode descriptions retain distinct action units",async()=>{
  const archive=JSON.parse(await readFile(new URL("./fixtures/command-archive-v32.json",import.meta.url),"utf8"));
  const methods=archive.events.flatMap(event=>event.milestone?.scoring?.cappedScorings||[])
    .flatMap(row=>row.methods||[]).map(method=>method.description);
  const find=text=>methods.find(value=>value.toLocaleLowerCase("fr-FR")===text.toLocaleLowerCase("fr-FR"));
  const waves=find("Éliminer des vagues sur Battleworld");
  const groel=find("Jouer au Compte à rebours de Groël");
  const dimensionFight=find("Combattre dans l'arène dimensionnelle");
  const dimensionDefense=find("Défendre dans l'arène dimensionnelle");
  const dimensionCard=find("Terminer une carte d’arène dimensionnelle");
  assert.ok(waves);assert.ok(groel);assert.ok(dimensionFight);assert.ok(dimensionDefense);assert.ok(dimensionCard);
  assert.equal(classifyObjective(waves).unit,"wave");
  assert.equal(classifyObjective(groel).unit,"activity");
  assert.equal(classifyObjective(dimensionFight).unit,"combat");
  assert.equal(classifyObjective(dimensionDefense).unit,"defense");
  assert.equal(classifyObjective(dimensionCard).unit,"card");
});

test("observed French ISO-8 P4 level 3 descriptions resolve with the generic rule",()=>{
  const names=["Maestro","Blue Marvel","Tornade (Puissante)","Morph","Angel","Wolverine","Jubilé",
    "Surfer d’argent (Briseur)","Ronan l’Accusateur","Minn-Erva","Cull Obsidian","Ebony Maw"];
  const characters=names.map((name,index)=>({id:"iso-character-"+index,nameFr:name,nameEn:"ISO Character "+index}));
  const resolveSubject=createSubjectResolver({characters});
  for(const [index,name] of names.entries()){
    const parsed=classifyObjective("Jouer avec "+name+" à l’ISO-8 P4 niveau 3");
    assert.equal(parsed.kind,"fight",name);
    assert.deepEqual(parsed.requirements,{isoTier:4,isoLevel:3},name);
    assert.deepEqual(resolveSubject(parsed.subject),{type:"character",id:"iso-character-"+index},name);
  }
});


test("event detail reward rows keep guaranteed rewards and every selectable alternative",()=>{
  const rows=tierRewardEntries({
    allOf:[{item:{id:"SC"},quantity:4_000_000}],
    anyOf:[{item:{id:"CHAR_JUBILEE"},quantity:1},{item:{id:"CHAR_CULL"},quantity:1}]
  });
  assert.deepEqual(rows.map(row=>[row.item.id,row.quantity,row.choice]),[
    ["SC",4_000_000,false],["CHAR_JUBILEE",1,true],["CHAR_CULL",1,true]
  ]);
});


test("selectable reward sources keep their choice label",()=>{
  assert.equal(rewardChoiceLabel({id:"CHAR_JUBILEE",choice:true}),"Au choix");
  assert.equal(rewardChoiceLabel({id:"SC",choice:false}),"");
});

test("archived Tyrannie d’émeraude ISO P4 level 3 methods resolve through official characters",()=>{
  const characters=[
    {id:"Maestro",nameFr:"Maestro",nameEn:"Maestro"},
    {id:"BlueMarvel",nameFr:"Blue Marvel",nameEn:"Blue Marvel"},
    {id:"StormMighty",nameFr:"Tornade (Puissante)",nameEn:"Storm (Mighty)"},
    {id:"Morph",nameFr:"Morph",nameEn:"Morph"},
    {id:"Angel",nameFr:"Angel",nameEn:"Angel"},
    {id:"Wolverine",nameFr:"Wolverine",nameEn:"Wolverine"},
    {id:"Jubilee",nameFr:"Jubilé",nameEn:"Jubilee"},
    {id:"SilverSurferBreaker",nameFr:"Surfer d’argent (Briseur)",nameEn:"Silver Surfer (Breaker)"},
    {id:"Ronan",nameFr:"Ronan l’Accusateur",nameEn:"Ronan the Accuser"},
    {id:"Minerva",nameFr:"Minn-Erva",nameEn:"Minerva"},
    {id:"CullObsidian",nameFr:"Cull Obsidian",nameEn:"Cull Obsidian"},
    {id:"EbonyMaw",nameFr:"Ebony Maw",nameEn:"Ebony Maw"}
  ];
  const descriptions=[
    "Jouer avec Maestro à l’iso-8 P4 niveau 3",
    "Jouer avec Blue Marvel à l’iso-8 P4 niveau 3",
    "Jouer avec Tornade (Puissante) à l’iso-8 P4 niveau 3",
    "Jouer avec Morph à l’iso-8 P4 niveau 3",
    "Jouer avec Angel à l’iso-8 P4 niveau 3",
    "Jouer avec Wolverine à l’iso-8 P4 niveau 3",
    "Jouer avec Jubilé à l’iso-8 P4 niveau 3",
    "Jouer avec le Surfer d’argent (Briseur) à l’iso-8 P4 niveau 3",
    "Jouer avec Ronan l’Accusateur à l’iso-8 P4 niveau 3",
    "Jouer avec Minn-Erva à l’iso-8 P4 niveau 3",
    "Jouer avec Cull Obsidian à l’iso-8 P4 niveau 3",
    "Jouer avec Ebony Maw à l’iso-8 P4 niveau 3"
  ];
  const event={id:"emerald-iso-archive",type:"milestone",startTime:1798405200,endTime:1799355600,
    milestone:{type:"solo",scoring:{methods:[],cappedScorings:descriptions.map(description=>({
      cap:1,soFar:0,methods:[{description,points:1}]
    }))},brackets:[{id:"default",objective:{progress:{points:0,completedTier:0,claimableTiers:[]},
      tiers:{1:{goal:12,rewards:[]}}}}]}};
  const roster=characters.map((character,index)=>({id:character.id,
    iso8:{active:"striker",striker:index===0?18:17}}));
  const result=analyzeMilestoneEvent({eventEn:event,eventFr:event,characters,roster,now:1798500000,timeZone:"UTC"});
  assert.equal(result.supported,true);
  assert.equal(result.actions.length,12);
  assert.equal(result.unparsed.filter(row=>row.source==="capped").length,0);
  assert.deepEqual(result.actions.map(action=>action.character?.id),characters.map(character=>character.id));
  assert.ok(result.actions.every(action=>action.requirements.iso===18&&action.requirements.isoTier===4&&action.requirements.isoLevel===3));
  assert.equal(result.actions[0].status,"doable");
  assert.equal(result.actions[0].requirementDetails[0].status,"met");
  assert.ok(result.actions.slice(1).every(action=>action.status==="blocked"&&action.reason?.code==="iso"));
});


test("composite unlock-and-use objectives retain the separate unlock prerequisite",()=>{
  const annihilus=parseCombatDescription("Terminer la Dimension Noire IX pour débloquer Annihilus et l’utiliser au combat");
  const magik=parseCombatDescription("Terminer Première Briseuse : Magik pour débloquer Magik (Briseuse) et l’utiliser au combat");
  assert.equal(annihilus.kind,"fight");
  assert.equal(annihilus.subject.name,"annihilus");
  assert.deepEqual(annihilus.unlockPrerequisite,{activity:"dimension noire ix",characterName:"annihilus"});
  assert.equal(magik.kind,"fight");
  assert.equal(magik.subject.name,"magik (briseuse)");
  assert.match(magik.unlockPrerequisite.activity,/premiere briseuse/);
});

test("direct rewards map to their unique objective and are never copied across characters",()=>{
  const scores=[
    {id:"vision-g19",rewardTier:1},
    {id:"crossbones-g19",rewardTier:2}
  ];
  const objective={tiers:{
    "0":{rewards:{allOf:[
      {item:{id:"STRIKE",name:"Jetons du S.T.R.I.K.E.",type:"currency"},quantity:20},
      {item:{id:"GOLD",name:"Or"},quantity:250000}
    ]}},
    "1":{rewards:{allOf:[
      {item:{id:"STRIKE",name:"Jetons du S.T.R.I.K.E.",type:"currency"},quantity:30},
      {item:{id:"GOLD",name:"Or"},quantity:250000}
    ]}}
  }};
  const vision=mapObjectiveDirectRewards(scores[0],0,objective,objective,"briseur",scores);
  const crossbones=mapObjectiveDirectRewards(scores[1],1,objective,objective,"briseur",scores);
  assert.deepEqual(vision.directRewards.map(row=>[row.id,row.quantity]),[["STRIKE",20],["GOLD",250000]]);
  assert.deepEqual(crossbones.directRewards.map(row=>[row.id,row.quantity]),[["STRIKE",30],["GOLD",250000]]);
  assert.notDeepEqual(vision.directRewards,crossbones.directRewards);
  const ambiguous=mapObjectiveDirectRewards({id:"shared",rewardTier:1},2,objective,objective,"briseur",
    [...scores,{id:"second-owner",rewardTier:1}]);
  assert.deepEqual(ambiguous.directRewards,[]);
  assert.equal(ambiguous.directRewardDataKnown,false);
});

test("dynamic action steps expose only rewards credited by that transition",()=>{
  const now=1_800_000_000;
  const result=optimizeDynamicStrategicPlan({now,events:[{id:"direct",name:"direct",currentPoints:0,currentTier:0,
    endTime:now+3600,tiers:[{tier:1,goal:5,rewards:[]}],claimableTiersKnown:true}],targets:{direct:1},stock:{},
    discoverOptions:()=>[{id:"vision-action",kind:"action",label:"Combattre avec Vision",maxUses:1,
      gains:{direct:5},receiptRows:[{key:"direct:vision-g19",resource:"STRIKE",quantity:20,requiredUses:1}],
      presentation:{mode:"war"}}]});
  const step=result.strategies[0].steps.find(row=>row.id==="vision-action");
  assert.deepEqual(step.rewards,[{resource:"STRIKE",quantity:20}]);
});
