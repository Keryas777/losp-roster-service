import assert from "node:assert/strict";
import {createServer} from "node:http";
import {mkdir,readFile} from "node:fs/promises";
import {join,resolve} from "node:path";
import {createRequire} from "node:module";
import {plannerPersonalProgressResponse} from "../src/event-planner-personal-progress.js";

const require=createRequire(import.meta.url);
const {chromium,webkit}=require("playwright");
const browserName=process.env.BROWSER||"webkit";
const browserType=browserName==="chromium"?chromium:webkit;
const root=process.env.PLANNER_TEST_ROOT||resolve(new URL("../public/event-planner/",import.meta.url).pathname);
const now=Math.floor(Date.now()/1000);
const art="https://assets.marvelstrikeforce.com/key_art/PlannerTest.webp";
const enEvent={id:"a74451b429bea59562612925",name:"Planner Test",type:"milestone",startTime:now-3600,endTime:now+86400,
  details:"<color=#ffffff>Primary event details</color>",popupDetails:"Additional popup details",apiClaimable:true,locationHints:[],
  milestone:{type:"solo",scoring:{methods:[{description:"Upgrade any character to Gear Tier 21",points:50},{description:"Gather cosmic seals",points:13}],cappedScorings:[
    {cap:5,soFar:5,isPremium:true,methods:[{description:"Play Blitz with Captain America at 7 Yellow Stars",points:5}]},
    {cap:5,soFar:1,methods:[{description:"Daily Login",points:1}]},
    {cap:5,methods:[{description:"Play Blitz with Captain America at 8 Yellow Stars",points:1}]},
    {cap:100,soFar:0,methods:[{description:"Spend Gold",points:1}]},
    {cap:5,soFar:0,methods:[{description:"Play Blitz with Absorbing Man at 7 Yellow Stars",points:2}]}
  ]},brackets:[{id:"default",objective:{progress:{points:10,goal:20,completedTier:1,goalTier:2,rank:128,claimableTiers:[]},tiers:{
    1:{goal:10,rewards:{allOf:[]}},2:{goal:20,rewards:{allOf:[]}}
  }}}]}};
const frDescriptions=["Jouer au Blitz avec Captain America à 7 étoiles jaunes","Connexion quotidienne",
  "Jouer au Blitz avec Captain America à 8 étoiles jaunes","Dépenser de l’or",
  "Play Blitz with Absorbing Man at 7 Yellow Stars"];
const frEvent={...enEvent,name:"Événement de test",details:"<color=#ffffff>Détails principaux</color>",popupDetails:"Détails contextuels",milestone:{...enEvent.milestone,scoring:{...enEvent.milestone.scoring,
  methods:[{description:"Améliorer n’importe quel personnage jusqu’au palier d’équipement 21",points:50},{description:"Gather cosmic seals",points:13}],
  cappedScorings:enEvent.milestone.scoring.cappedScorings.map((row,index)=>({...row,
    methods:row.methods.map(method=>({...method,description:frDescriptions[index]}))}))}}};
const xpEventFr={...frEvent,name:"Événement XP isolé",milestone:{...frEvent.milestone,scoring:{
  methods:[{description:"Améliorer n’importe quel personnage au niveau 91",points:15}],cappedScorings:[]}}};
const xpEventEn={...enEvent,milestone:{...enEvent.milestone,scoring:{
  methods:[{description:"Upgrade any character Level to 91",points:15}],cappedScorings:[]}}};
const optimizerEvent=(id,name,localized=false)=>({
  id,name,type:"milestone",startTime:now-600,endTime:now+86400,cardArt:art,popupArt:art,
  details:"Événement de qualification de l’optimiseur",
  milestone:{
    type:"solo",
    scoring:{methods:[{description:localized
      ?"Améliorer n’importe quel personnage jusqu’au palier d’équipement 21"
      :"Upgrade any character to Gear Tier 21",points:10}],cappedScorings:[]},
    brackets:[{id:"default",objective:{
      progress:{points:0,goal:10,completedTier:0,goalTier:1,claimableTiers:[]},
      tiers:{
        1:{goal:10,rewards:{allOf:[{item:{id:`OPTIMIZER_REWARD_${id}`,name:`Récompense ${name}`},quantity:1}]}},
        2:{goal:20,rewards:{allOf:[{item:{id:`OPTIMIZER_REWARD_2_${id}`,name:`Récompense supérieure ${name}`},quantity:1}]}}
      }
    }}]
  }
});
const optimizerEventsEn=[optimizerEvent("56d469103521ff2a7352869c","Optimizer Alpha"),optimizerEvent("f041bf288551f20966bce151","Optimizer Beta")];
const optimizerEventsFr=[optimizerEvent("56d469103521ff2a7352869c","Événement Alpha",true),optimizerEvent("f041bf288551f20966bce151","Événement Bêta",true)];
const commandWrapper={id:"88e0be38efa67c8eee0e642a",name:"Poste de commandement de test",type:"milestone",locationHints:["lohub_wrapper"],
  startTime:now-3600,endTime:now+86400,
  milestone:{type:"solo",scoring:{methods:[],cappedScorings:[]},brackets:[{id:"default",objective:{
    progress:{points:100,completedTier:1,goalTier:2,claimableTiers:[]},tiers:{1:{goal:100},2:{goal:200}}
  }}]}};
const commandFeeder={id:"dc18525de31afbbcfe817764",name:"Poste de commandement de test",type:"milestone",locationHints:["lohub_feeder"],
  startTime:now-1800,endTime:now+43200,milestone:{type:"solo",scoring:{methods:[],cappedScorings:[
    {cap:10,soFar:2,rewardTier:1,methods:[{description:"Play Blitz with Captain America at 7 Yellow Stars",points:1}]},
    {cap:10,rewardTier:2,methods:[{description:"Daily Login",points:1}]}
  ]},brackets:[{id:"default",objective:{progress:{points:10,completedTier:1,claimableTiers:[]},tiers:{}}}]}};
const commandWrapperDetail={...commandWrapper,milestone:{...commandWrapper.milestone,brackets:[{id:"default",objective:{
  progress:{points:100,completedTier:1,goalTier:2,claimableTiers:[]},tiers:{
    1:{goal:100,rewards:{allOf:[{item:{id:"EVTA_META_PARENT",name:"Points de phase"},quantity:100},{item:{id:"GOLD",name:"Or"},quantity:1000}]}},
    2:{goal:200,rewards:{allOf:[]}}
  }
}}]}};
const commandFeederFr={
  ...commandFeeder,
  milestone:{
    ...commandFeeder.milestone,
    scoring:{...commandFeeder.milestone.scoring,cappedScorings:[
      {cap:10,soFar:2,rewardTier:1,methods:[{description:"Jouer au Blitz avec Captain America à 7 étoiles jaunes",points:1}]},
      {cap:10,rewardTier:2,methods:[{description:"Connexion quotidienne",points:1}]}
    ]},
    brackets:[{id:"default",objective:{
      progress:{points:10,completedTier:1,claimableTiers:[]},
      tiers:{
        0:{goal:1,rewards:{allOf:[{item:{id:"EVTA_META_DAILY",name:"Points de phase"},quantity:5},{item:{id:"GOLD",name:"Or"},quantity:500}]}},
        1:{goal:2,rewards:{allOf:[{item:{id:"EVTA_META_DAILY",name:"Points de phase"},quantity:10}]}}
      }
    }}]
  }
};

const calendarEvent={...enEvent,name:"Événement de test",cardArt:art,popupArt:art};
const campaign={id:"e932c0e0883c982a3d676908",name:"Campagne de test",type:"episodic",startTime:now-1200,endTime:now+2*86400,
  cardArt:art,popupArt:art,episodic:{type:"eventCampaign",ids:["campaign-id"]}};
const campaignDetail={...campaign,details:"Une mission événementielle à suivre.",episodic:{...campaign.episodic,
  rewards:{daily:{description:"Bonus de campagne accessible",quantity:25}}}};
const blitz={id:"af1f446d9d50a8e84ab21487",name:"Blitz de test",type:"blitz",startTime:now-1200,endTime:now+2*86400,
  blitz:{
    scoring:{description:"Règles de classement du Blitz",methods:[{description:"Obtenir des points de Blitz",points:1}],cappedScorings:[
      {cap:10,rewardTier:1,methods:[{description:"Jouer au Blitz avec Captain America",points:1}]}
    ]},
    brackets:[{id:"default",objective:{tiers:{1:{goal:10,rewards:{allOf:[
      {item:{id:"BLITZ_TEST_REWARD",name:"Récompense du Blitz"},quantity:1},
      {item:{id:"BLITZ_TEST_TRAINING"},quantity:2},
      {item:{id:"BLITZ_TEST_UNKNOWN"},quantity:1}
    ]}}}}}]
  }};
const tower={id:"ac28cd3e56f0645c55d9873f",name:"Tour de test",type:"tower",startTime:now-1200,endTime:now+2*86400,tower:{floors:[]}};
const towerDetail={...tower,details:"Étages et récompenses de la tour.",tower:{floors:[{level:1,gearTier:21,reward:"Récompense du premier étage"}]}};
const unknownMilestone={id:"4dfae357c24f3f7e1c96c540",name:"Jalon à vérifier",type:"milestone",startTime:now-1200,endTime:now+2*86400,cardArt:art,popupArt:art,
  milestone:{brackets:[{id:"default",objective:{progress:{},unpublishedValue:"Valeur d’objectif non publiée"}}]}};
const unknownMilestoneDetail={...unknownMilestone,details:"Description détaillée du jalon à vérifier."};
const sharedPeer={id:"1b6642ea07754a02395f0b71",name:"Événement partenaire",type:"milestone",startTime:now-900,endTime:now+2*86400,
  cardArt:art,popupArt:art,milestone:enEvent.milestone};
const trial={id:"c774a0957c68ad8a1f92b4aa",name:"Épreuve de test",type:"pickYourPoison",startTime:now-1200,endTime:now+3*86400,
  cardArt:art,popupArt:art,pickYourPoison:{brackets:[{}]}};
const hiddenEvents=[
  {...calendarEvent,id:"931826e2faa6b87c1ee21973",name:"Jalon passé",startTime:now-90000,endTime:now-1000},
  {...calendarEvent,id:"246a83b26c71f5fd11630550",name:"Jalon futur",startTime:now+1000,endTime:now+90000},
  {...calendarEvent,id:"7605987f81a5e2200e0ba37c",name:"Passe de combat",type:"battlePass"},
  {...calendarEvent,id:"bbaf6198685a3253165eb211",name:"First S.T.R.I.K.E."},
  {...calendarEvent,id:"0b3e34b39cdbe49792662ba9",name:"Jalon secondaire",locationHints:["lohub_feeder"]}
];
const snapshot={events:[calendarEvent,commandWrapper,commandFeeder,campaign,blitz,tower,unknownMilestone,trial,sharedPeer,...hiddenEvents],updatedAt:new Date().toISOString(),pages:1,locale:"fr",localizationStatus:"verified"};
const privateById=new Map([[enEvent.id,enEvent],[commandWrapper.id,commandWrapper],[commandFeeder.id,commandFeeder],[campaign.id,campaign],[blitz.id,blitz],[tower.id,tower],[unknownMilestone.id,unknownMilestone],[trial.id,trial],[sharedPeer.id,sharedPeer],...hiddenEvents.map(item=>[item.id,item])]);
const detailsById=new Map([[commandWrapper.id,commandWrapperDetail],[commandFeeder.id,commandFeederFr],[campaign.id,campaignDetail],[tower.id,towerDetail],[unknownMilestone.id,unknownMilestoneDetail]]);
// Scénarios synthétiques inspirés des validations iPhone. Aucune donnée de compte.
const namedQualificationCharacters=[
  ["DoctorDoom","Doctor Doom","Docteur Fatalis",7],["FranklinRichards","Franklin Richards","Franklin Richards",7],
  ["Thor","Thor","Thor",7],["CaptainAmerica","Captain America","Captain America",7],
  ["Sentry","Sentry","Sentry",7],["Magneto","Magneto","Magnéto",7],
  ["YelenaBelova","Yelena Belova","Yelena Belova",7],["Kang","Kang the Conqueror","Kang le Conquérant",7],
  ["Punisher","Punisher","Punisher",7],["RedGoblin","Red Goblin","Bouffon rouge",7],
  ["Bastion","Bastion","Bastion",7],["Jocasta","Jocasta","Jocaste",7],["UlyssesKlaue","Ulysses Klaue","Ulysses Klaue",7]
];
const qualificationCharacters=[...namedQualificationCharacters,...Array.from({length:394-namedQualificationCharacters.length},(_,i)=>
  [`FixtureCharacter${i}`,`Fixture Character ${i}`,`Personnage ${i}`,7])];
const qualificationRoster=()=>qualificationCharacters.map(([id,,,stars],i)=>({id,activeYellow:stars,activeRed:0,
  gearTier:id==="Punisher"?20:19,level:id==="Punisher"?106:id==="RedGoblin"?109:id==="Bastion"?99:99,
  iso8:{active:"raider",raider:i%3===0?12:10}}));
const qLine=(description,cap,soFar,points=1000,rewardTier=1)=>({cap,...(soFar===null?{}:{soFar}),
  rewardTier,methods:[{description,points}]});
const qEvent=(id,name,lines,points,goals,hints=[],rewards={})=>({
  id,name,type:"milestone",startTime:now-86400,endTime:now+10*86400,cardArt:art,popupArt:art,locationHints:hints,
  details:"Description de qualification",milestone:{type:"solo",scoring:{methods:[],cappedScorings:lines},
    brackets:[{id:"default",objective:{progress:{points,completedTier:18,claimableTiers:[]},
      tiers:Object.fromEntries(goals.map(([tier,goal])=>[tier,{goal,rewards:{allOf:rewards[tier]||[]}}]))}}]}});
const decree=qEvent("da7b20077d49459c8f4eb522","Décret de Fatalis",[
  ...namedQualificationCharacters.slice(0,8).map(([id,name],i)=>{
    const cap=i===0||i===7?25000:15000;return qLine(`Play Blitz with ${name} at 7 Yellow Stars`,cap,cap);
  }),
  qLine("Daily Login",24000,12000,1500),
  qLine("Play Blitz with Punisher at Gear Tier 21",75000,0),
  qLine("Play Blitz with Bastion at 7 Yellow Stars",10000,null),
  qLine("Play Blitz with Acolyte of Doom characters",10000,null)
],901000,Array.from({length:75},(_,i)=>[i+1,i<60?(i+1)*15000:1000000+(i-60)*100000]),[],
  Object.fromEntries(Array.from({length:75},(_,i)=>[i+1,[{item:{id:"SC",name:"Or",icon:art},quantity:1000}]])));
decree.milestone.brackets[0].objective.progress.completedTier=60;
decree.milestone.scoring.methods=[
  {description:"Upgrade any character Level to 100",points:10000},
  {description:"Upgrade any character Level to 110",points:50000},
  {description:"Upgrade any character to Gear Tier 19",points:5000},
  {description:"Upgrade any character to Gear Tier 21",points:75000},
  {description:"Upgrade any character to T4 Level 3 Iso-8",points:75000},
  {description:"Spend Power Cores",points:20},
  {description:"Upgrade any character's basic ability to Level 7",points:1000}
];
// Anonymized replay of the December 20 deficit. Stocks intentionally remain
// unknown so the rendered plan must be explicitly conditional.
const regressionEvent=qEvent("da7b20077d49459c8f4eb522","Décret de Fatalis",[
  qLine("Daily Login",24000,13500,1500)
],1077500,[[61,1000000],[62,1100000]]);
regressionEvent.milestone.brackets[0].objective.progress.completedTier=61;
regressionEvent.milestone.scoring.methods=[
  {description:"Upgrade any character Level to 100",points:10000},
  {description:"Upgrade any character Level to 110",points:50000},
  {description:"Upgrade any character to Gear Tier 21",points:75000},
  {description:"Spend Power Cores",points:20}
];
const qualParent=qEvent("87773c285b456c4373cda11b","Briseur de volontés",[],137,[[18,130],[19,140]],["lohub_wrapper"]);
qualParent.startTime=now-4*86400;qualParent.endTime=now+20*86400;
const qualDay=qEvent("e752ed2844b4c8e6a36ee2f7","Briseur de volontés",[
  qLine("Play Blitz with Ulysses Klaue",10,null,1,1),
  qLine("Play Blitz with Jocasta",10,null,1,2),
  qLine("Play Blitz with Acolyte of Doom characters",10,null,1,3)
],0,[],["lohub_feeder"],{});
qualDay.startTime=now-3600;qualDay.endTime=now+3600;
const qualWeek=qEvent("618ed7345e053682ebbc6b6c","Briseur de volontés",[
  qLine("Play Blitz with Bastion",10,4,1,1),qLine("Play Blitz with Yelena Belova",10,10,1,2),
  qLine("Play Blitz with Jocasta at Gear Tier 20",10,null,1,3)
],12,[],["lohub_feeder"]);
qualWeek.startTime=now-2*86400;qualWeek.endTime=now+5*86400;
const qualPermanent=qEvent("def76cc192010ac47f49c682","Briseur de volontés",[
  qLine("Play Blitz with M.O.D.O.K.",1,1,1,1)
],10,[],["lohub_feeder"]);
qualPermanent.startTime=now-86400;qualPermanent.endTime=now+19*86400;
for(const feeder of [qualDay,qualWeek,qualPermanent])for(const tier of [0,1,2])
  feeder.milestone.brackets[0].objective.tiers[tier]={goal:tier+1,rewards:{allOf:[
    {item:{id:"EVTA_META_PARENT",name:"Points de phase"},quantity:feeder===qualDay?1:10},
    {item:{id:"GOLD",name:"Or"},quantity:100}]}};
const qualNoUpgrade=qEvent("c9d5e575619404d1fad499a3","Actions sans amélioration",[
  qLine("Play Blitz with Bastion",100,0,10),qLine("Daily Login",100,0,10)
],0,[[1,10],[2,50],[3,100]]);
// Representative phase-two replay. Character state and inventories are fictional.
const phase2Event=qEvent("da7b20077d49459c8f4eb522","Décret de Fatalis",[
  qLine("Play Blitz with Bastion at 7 Yellow Stars",10000,null),
  qLine("Play Blitz with Mole Man at 7 Yellow Stars",10000,null),
  qLine("Play Blitz with M.O.D.O.K. at 7 Yellow Stars",10000,null),
  qLine("Play Blitz with Bastion at Gear Tier 21",75000,0),
  qLine("Play Blitz with Doctor Doom at 7 Yellow Stars",10000,10000),
  qLine("Daily Login",24000,13500,1500)
],1077500,[[61,1000000],[62,1100000]]);
phase2Event.details="Phase Décret de Fatalis\nProgressez dans cet événement en : - Vous connectant chaque jour. - Dépensant des noyaux d’énergie. - Améliorant Homme-taupe et l’iso-8.\nRécompenses : obtenez des récompenses.\nClassement : consultez votre rang.";
phase2Event.milestone.brackets[0].objective.progress.completedTier=61;
phase2Event.milestone.scoring.methods=[
  {description:"Spend Power Cores",points:20},{description:"Upgrade any character Level to 100",points:10000},
  {description:"Upgrade any character to Gear Tier 21",points:75000},{description:"Upgrade any character to T4 Level 3 Iso-8",points:75000}
];
// A reproducible personal progression replay. No real account data is used.
let wave25Step=null;
let wave26Step=null;
const wave25Event=(lang="en",detail=false)=>{
  const e=structuredClone(lang==="fr"?phase2Event:phase2EventEn);
  const counts=wave25Step===0||wave25Step===1?[0,0]:wave25Step===2?[3000,2000]:[10000,10000];
  const lines=["Mole Man","Doctor Doom"].map((name,i)=>({
    id:"fight-"+i,rewardTier:i+1,cap:10000,...(!detail?{soFar:counts[i]}:{}),
    methods:[{description:"Play Blitz with "+name+" at Gear Tier 21",points:1000}]}));
  lines.push({id:"gear",rewardTier:3,cap:75000,...(!detail?{soFar:0}:{}),
    methods:[{description:"Play Blitz with Bastion at Gear Tier 21",points:1000}]});
  e.milestone.scoring.cappedScorings=lines;
  e.milestone.brackets[0].objective.progress={points:1543500+counts[0]+counts[1],completedTier:64,claimableTiers:[]};
  e.milestone.brackets[0].objective.tiers=Object.fromEntries([[62,1100000],[63,1300000],[64,1500000],[65,1600000]].map(([tier,goal])=>
    [tier,{goal,rewards:{allOf:[{item:{id:"CHAR_"+tier,type:"character",name:"Personnage "+tier},quantity:1}]}}]));
  return e;
};
const wave26Event=lang=>{
  const fr=lang==="fr",step=wave26Step;
  const counts=step===0||step===1?[null,null]:step===2?[5000,null]:step===3?[15000,5000]:[25000,25000];
  const names=fr?["Docteur Fatalis","l’Homme-taupe"]:["Doctor Doom","Mole Man"];
  const lines=names.map((name,i)=>qLine(fr?`Combattre en choc avec ${name} au palier d’équipement 21`:
    `Play Blitz with ${name} at Gear Tier 21`,25000,counts[i],5000,i+1));
  lines.push(qLine(fr?"Se connecter quotidiennement":"Daily Login",24000,16500,1500,3));
  const score=[1543500,1543500,1552500,1567500,1597500][step];
  const e=qEvent("da7b20077d49459c8f4eb522",fr?"Décret de Fatalis":"Doom’s Decree",lines,score,
    [[64,1500000],[65,1600000],[66,1700000]]);
  e.milestone.brackets[0].objective.progress.completedTier=64;
  return e;
};
const wave25Gear=Array.from({length:14},(_,i)=>({itemId:"GEAR_TEST_"+i,quantity:100+i}));
const phase2Art="https://assets.marvelstrikeforce.com/key_art/Leaderboard_AcolytesofDoom_EventCard_6b16176065bceee724ac1e42df59734e5763.jpg";
phase2Event.cardArt=phase2Art;phase2Event.popupArt=phase2Art;
const phase2EventEn={...phase2Event,name:"Doom’s Decree",subName:"Doom Alliance",details:"Official English description"};
phase2Event.subName="Alliance de Fatalis";
const phase2GearImages={
  GEAR_BLUE_MUTANT_DAMAGE_MAT:"https://assets.marvelstrikeforce.com/imgs/ICON_GEAR_BLUE_MUTANT_DAMAGE_MAT_1e4b62ee.png",
  GEAR_ORANGE_SKILL_MAT_B3:"https://assets.marvelstrikeforce.com/imgs/ICON_GEAR_ORANGE_SKILL_MAT_B3_2eb0b6b8.png",
  GEAR_ORANGE_TECH_MAT_C9:"https://assets.marvelstrikeforce.com/imgs/ICON_GEAR_ORANGE_TECH_MAT_C9_1f3e90f2.png",
  GEAR_ORANGE_EQUIPMENT2:"https://assets.marvelstrikeforce.com/imgs/ICON_GEAR_ORANGE_EQUIPMENT2_b3e0f880.png"
};
const phase2Portraits={
  Bastion:"https://assets.marvelstrikeforce.com/imgs/Portrait_Bastion_f262e922.png",
  MoleMan:"https://assets.marvelstrikeforce.com/imgs/Portrait_MoleMan_37793ae0.png",
  MODOK:"https://assets.marvelstrikeforce.com/imgs/Portrait_MODOK_811d54be.png"
};
const phase2Roster=()=>[
  {id:"Bastion",activeYellow:3,gearTier:19,level:100},
  {id:"MoleMan",activeYellow:2,gearTier:19,level:100},
  {id:"MODOK",activeYellow:2,gearTier:19,level:100},
  {id:"DoctorDoom",activeYellow:7,gearTier:21,level:110}
];
let phase2Enabled=false;
const qualificationEvents=[decree,qualParent,qualDay,qualWeek,qualPermanent,qualNoUpgrade];
let qualificationEnabled=false;
let incompleteEligibility=false;
const apiCalls=[];
const upgradeCostCalls=[];
let externalResourceCatalogRequests=0;
const captureScreenshots=process.env.CAPTURE_SCREENSHOTS==="1";
if(captureScreenshots)await mkdir(resolve("artifacts","planner-tabs"),{recursive:true});
let failEvents=false;
let failRoster=false;
let failUpgradeCostCount=0;
const productionRoster=()=>[
  {id:"CaptainAmerica",activeYellow:7,activeRed:0,gearTier:20,level:90,iso8:{active:"raider",raider:10}},
  {id:"AbsorbingMan",activeYellow:6,activeRed:0,gearTier:19,level:90},
  ...Array.from({length:391},(_,index)=>({id:`FixtureCharacter${String(index+1).padStart(3,"0")}`,level:1,gearTier:1}))
];
let currentNamespace="a".repeat(64),currentConnected=true;
let regressionEnabled=false,regressionUpgrade=false;
let xpFixtureEnabled=false;
let optimizerFixtureEnabled=false;
let holdOptimizerCostResponse=false,releaseOptimizerCostResponse=null;
const server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,"http://localhost").pathname;
  if(pathname==="/__test/wave26"){
    const value=new URL(req.url,"http://localhost").searchParams.get("step");
    wave26Step=value==="off"?null:Number(value);res.writeHead(204);res.end();return;
  }
  if(pathname==="/__test/wave25"){
    const value=new URL(req.url,"http://localhost").searchParams.get("step");
    wave25Step=value==="off"?null:Number(value);res.writeHead(204);res.end();return;
  }
  if(pathname==="/__test/events-failure"){failEvents=new URL(req.url,"http://localhost").searchParams.get("enabled")!=="false";res.writeHead(204);res.end();return;}
  if(pathname==="/__test/incomplete"){incompleteEligibility=new URL(req.url,"http://localhost").searchParams.get("enabled")!=="false";res.writeHead(204);res.end();return;}
  if(pathname==="/__test/phase2"){phase2Enabled=new URL(req.url,"http://localhost").searchParams.get("enabled")!=="false";res.writeHead(204);res.end();return;}
  if(pathname==="/__test/qualification"){qualificationEnabled=new URL(req.url,"http://localhost").searchParams.get("enabled")!=="false";res.writeHead(204);res.end();return;}
  if(pathname==="/__test/profile"){const params=new URL(req.url,"http://localhost").searchParams;currentNamespace=params.get("namespace")||currentNamespace;currentConnected=params.get("connected")!=="false";res.writeHead(204);res.end();return;}
  if(pathname==="/__test/roster"){const params=new URL(req.url,"http://localhost").searchParams;failRoster=params.get("missing")==="true";res.writeHead(204);res.end();return;}
  if(pathname==="/__test/regression"){const params=new URL(req.url,"http://localhost").searchParams;
    regressionEnabled=params.get("enabled")==="true";regressionUpgrade=params.get("variant")==="upgrade";res.writeHead(204);res.end();return;}
  if(pathname==="/__test/optimizer"){const params=new URL(req.url,"http://localhost").searchParams;optimizerFixtureEnabled=params.get("enabled")==="true";holdOptimizerCostResponse=params.get("holdCosts")==="true";res.writeHead(204);res.end();return;}
  if(pathname==="/__test/release-optimizer-costs"){holdOptimizerCostResponse=false;releaseOptimizerCostResponse?.();releaseOptimizerCostResponse=null;res.writeHead(204);res.end();return;}
  if(pathname==="/__test/upgrade-costs"){failUpgradeCostCount=Number(new URL(req.url,"http://localhost").searchParams.get("failCount"))||0;res.writeHead(204);res.end();return;}
  if(pathname.startsWith("/admin/api/event-planner")){
    const params=new URL(req.url,"http://localhost").searchParams,resource=params.get("resource");
    if(resource==="upgrade-costs")upgradeCostCalls.push({targets:params.get("targets")});
    else apiCalls.push({resource,lang:params.get("lang"),itemType:params.get("itemType"),eventId:params.get("eventId"),refresh:params.get("refresh")});
    let body;
    if(resource==="status")body=currentConnected?{status:"connected",storageNamespace:currentNamespace,scopes:["m3p.f.pr.act","m3p.f.pr.ros","m3p.f.pr.inv"]}:{status:"disconnected",reason:"session-revoked"};
    else if(resource==="character-names"&&phase2Enabled)body={status:"ok",characters:[
      {id:"Bastion",nameFr:"Bastion",nameEn:"Bastion",yellowStarShardItemId:"SHARD_BASTION"},
      {id:"MoleMan",nameFr:"Homme-taupe",nameEn:"Mole Man",yellowStarShardItemId:"SHARD_MOLE_MAN"},
      {id:"MODOK",nameFr:"M.O.D.O.K.",nameEn:"M.O.D.O.K.",yellowStarShardItemId:"SHARD_MODOK"},
      {id:"DoctorDoom",nameFr:"Docteur Fatalis",nameEn:"Doctor Doom",yellowStarShardItemId:"SHARD_DOOM"}]};
    else if(resource==="item-references"&&phase2Enabled)body={status:"ok",items:JSON.parse(params.get("ids")||"[]").map(id=>({
      id,status:"known",name:id==="SC"?"Or":id==="HC"?"Noyaux d’énergie":id.startsWith("SHARD_")?"Éclats":id,
      icon:phase2GearImages[id]||(id.startsWith("GEAR_TEST_")?Object.values(phase2GearImages)[Number(id.slice(10))%4]:null)|| (id.startsWith("SHARD_")?({SHARD_BASTION:phase2Portraits.Bastion,
        SHARD_MOLE_MAN:phase2Portraits.MoleMan,SHARD_MODOK:phase2Portraits.MODOK}[id]||null):null)|| (id==="SC"?"https://assets.marvelstrikeforce.com/imgs/ICON_SC_d7dd0bbc.png":
        id==="HC"?"https://assets.marvelstrikeforce.com/imgs/ICON_HC_7c59da37.png":art)
    }))};
    else if(resource==="character-names")body={status:"ok",source:"verified-r2-game-archive",total:2,characters:[
      {id:"CaptainAmerica",nameEn:"Captain America"},{id:"AbsorbingMan",nameEn:"Absorbing Man",yellowStarShardItemId:"SHARD_ABSORBING_MAN"}]};
    else if(!currentConnected){res.writeHead(403,{"Content-Type":"application/json"});res.end(JSON.stringify({error:"disconnected"}));return;}
    else if(resource==="events"&&failEvents){res.writeHead(502,{"Content-Type":"application/json"});res.end(JSON.stringify({error:"provider-error",upstreamStatus:502,diagnostic:{endpoint:"/player/v1/events",httpStatus:502,providerCode:"event-list-unavailable",error:"provider-error",lang:params.get("lang"),page:1}}));return;}
    else if(resource==="events")body=wave26Step!==null?{status:"ok",data:[wave26Event(params.get("lang"))]}:wave25Step!==null?{status:"ok",data:[wave25Event(params.get("lang"))]}:phase2Enabled?{status:"ok",data:[params.get("lang")==="fr"?phase2Event:phase2EventEn]}:regressionEnabled?{status:"ok",data:[regressionEvent]}:qualificationEnabled?{status:"ok",data:qualificationEvents}:optimizerFixtureEnabled?{status:"ok",data:params.get("lang")==="fr"?optimizerEventsFr:optimizerEventsEn}:
      {status:"ok",data:[...privateById.values()].map(item=>
        xpFixtureEnabled&&item.id===enEvent.id?(params.get("lang")==="fr"?xpEventFr:xpEventEn):
          item.id===enEvent.id&&params.get("lang")==="fr"?frEvent:
            item.id===commandFeeder.id&&params.get("lang")==="fr"?commandFeederFr:item)};
    else if(resource==="roster"&&failRoster){res.writeHead(503,{"Content-Type":"application/json"});res.end(JSON.stringify({error:"provider-error",diagnostic:{error:"temporary-roster-read-failed"}}));return;}
    else if(resource==="roster")body={status:"ok",retrievedAt:new Date().toISOString(),data:wave26Step!==null?[
      {id:"MoleMan",activeYellow:7,gearTier:wave26Step===0?20:21,level:110},
      {id:"DoctorDoom",activeYellow:7,gearTier:wave26Step===0?20:21,level:110}
    ]:wave25Step!==null?[
      {id:"MoleMan",activeYellow:7,gearTier:wave25Step===0?20:21,level:110},
      {id:"DoctorDoom",activeYellow:7,gearTier:wave25Step===0?20:21,level:110},
      {id:"Bastion",activeYellow:7,gearTier:20,level:110}
    ]:phase2Enabled?phase2Roster():regressionEnabled?qualificationRoster():qualificationEnabled?qualificationRoster():optimizerFixtureEnabled?
      [{id:"CaptainAmerica",activeYellow:7,activeRed:0,gearTier:20,level:90,iso8:{active:"raider",raider:10}}]:productionRoster()};
    else if(resource==="upgrade-costs"&&failUpgradeCostCount>0){failUpgradeCostCount--;res.writeHead(503,{"Content-Type":"application/json"});res.end(JSON.stringify({error:"provider-error",diagnostic:{error:"temporary-cost-read-failed"}}));return;}
    else if(resource==="upgrade-costs"&&wave25Step!==null)body={status:"ok",results:JSON.parse(params.get("targets")||"[]").map(target=>({
      ...target,status:"known",costQuality:"exact",costScope:"complete-tier-recipes",
      costs:[{itemId:"SC",quantity:15000},...wave25Gear],prerequisite:{status:"met"}
    }))};
    else if(resource==="upgrade-costs"&&phase2Enabled)body={status:"ok",results:JSON.parse(params.get("targets")||"[]").map(target=>{
      const threshold=[0,15,45,100,180,310,510,810],gold=[0,100,1000,20000,100000,250000,500000,1000000];
      const shardIds={Bastion:"SHARD_BASTION",MoleMan:"SHARD_MOLE_MAN",MODOK:"SHARD_MODOK",DoctorDoom:"SHARD_DOOM"};
      return {...target,status:"known",costQuality:"exact",costScope:"complete-tier-recipes",
        ...(target.kind==="yellowStars"?{yellowStarShardItemId:shardIds[target.id],
          shardRange:{minimum:0,maximum:threshold[target.to]-threshold[target.from]},
          costs:[{itemId:"SC",quantity:gold[target.to]-gold[target.from]}]}:
          {costs:[{itemId:"SC",quantity:15000},{itemId:"GEAR_BLUE_MUTANT_DAMAGE_MAT",quantity:13},
            {itemId:"GEAR_ORANGE_SKILL_MAT_B3",quantity:8},{itemId:"GEAR_ORANGE_TECH_MAT_C9",quantity:2},{itemId:"GEAR_ORANGE_EQUIPMENT2",quantity:3}]}),
        prerequisite:{status:"met"}};
    })};
    else if(resource==="upgrade-costs"&&regressionEnabled)body={status:"ok",results:JSON.parse(params.get("targets")||"[]").map(target=>({
      ...target,status:"known",costQuality:"exact",costScope:"complete-tier-recipes",
      costs:regressionUpgrade&&target.id==="Bastion"&&target.kind==="gearTier"
        ?[{itemId:"SC",quantity:1000},{itemId:"MAT_UPGRADE_UNKNOWN",quantity:1}]:[{itemId:"SC",quantity:20000000}],
      prerequisite:{status:"met"}
    }))};
    else if(resource==="upgrade-costs"&&qualificationEnabled)body={status:"ok",results:JSON.parse(params.get("targets")||"[]").map(target=>({
      ...target,status:"known",costQuality:"verified-upper-bound",
      costScope:target.kind==="iso"?"complete-iso-upgrade":"complete-tier-recipes",
      costs:target.kind==="level"?[{itemId:"SC",quantity:target.to===100?1575000:2800000},{itemId:"CONSUMABLE_XPLVL80",quantity:target.to===100?158:280}]:
        target.kind==="iso"?[{itemId:"ISO8-TIER-0-CURRENCY",quantity:10}]:
        [{itemId:"SC",quantity:6000000},{itemId:"MAT_UPGRADE_TEST",quantity:13}],
      prerequisite:target.kind==="gearTier"&&target.to===21?{status:"unmet",currentCharacterLevel:qualificationRoster().find(r=>r.id===target.id)?.level,characterLevel:110}:{status:"met"}
    }))};
    else if(resource==="upgrade-costs")body={status:"ok",source:"verified-r2-game-archive",retrievedAt:new Date().toISOString(),results:JSON.parse(params.get("targets")||"[]").map(target=>optimizerFixtureEnabled&&target.kind==="gearTier"?{...target,status:"known",costQuality:"exact",costScope:"complete-tier-recipes",costs:[{itemId:"MAT_UPGRADE_TEST",quantity:1}],prerequisite:{status:"met"},storedAt:new Date().toISOString()}:target.kind==="level"?{...target,status:"known",costQuality:"verified-upper-bound",costScope:"level-xp-and-training-modules",xpRange:{minimum:1771,maximum:1800},xpRoute:{moduleId:"CONSUMABLE_XPLVL20",moduleCount:36,xpGranted:1800,goldPerModule:315},costs:[{itemId:"CONSUMABLE_XPLVL20",quantity:36},{itemId:"SC",quantity:11340}],alternatives:[{xpPerModule:50,moduleId:"CONSUMABLE_XPLVL20",goldPerModule:315},{xpPerModule:200,moduleId:"CONSUMABLE_XPLVL40",goldPerModule:1250},{xpPerModule:800,moduleId:"CONSUMABLE_XPLVL60",goldPerModule:5000},{xpPerModule:1600,moduleId:"CONSUMABLE_XPLVL80",goldPerModule:10000}],storedAt:new Date().toISOString()}:{...target,status:"known",costQuality:target.kind==="gearTier"?"verified-upper-bound":target.kind==="yellowStars"?"partial":"exact",costScope:target.kind==="iso"?"combat-class-only":"complete-tier-recipes",costs:target.kind==="yellowStars"?[{itemId:"SC",quantity:1000}]:[{itemId:"MAT_UPGRADE_TEST",quantity:3},{itemId:"MAT_UPGRADE_UNKNOWN",quantity:1}],...(target.kind==="yellowStars"?{shardRange:{minimum:0,maximum:100}}:{}),storedAt:new Date().toISOString()})};
    else if(resource==="inventory"&&wave25Step!==null)body={status:"ok",retrievedAt:new Date().toISOString(),
      data:params.get("itemType")==="GEAR"?wave25Gear.map((g,i)=>({item:g.itemId,quantity:i%2?0:200})):[]};
    else if(resource==="inventory"&&phase2Enabled)body={status:"ok",retrievedAt:new Date().toISOString(),
      data:params.get("itemType")==="SHARD"?[{item:"SHARD_BASTION",quantity:24},{item:"SHARD_MOLE_MAN",quantity:30},{item:"SHARD_MODOK",quantity:5}]:
      params.get("itemType")==="GEAR"?[{item:"GEAR_BLUE_MUTANT_DAMAGE_MAT",quantity:20},{item:"GEAR_ORANGE_SKILL_MAT_B3",quantity:1}]:[]};
    else if(resource==="inventory"&&regressionEnabled)body={status:"ok",retrievedAt:new Date().toISOString(),
      data:params.get("itemType")==="CONSUMABLE"?[{item:"SC",quantity:10000000},...(regressionUpgrade?[{item:"HC",quantity:0}]:[])]:[]};
    else if(resource==="inventory"&&qualificationEnabled&&params.get("itemType")==="CONSUMABLE")body={status:"ok",retrievedAt:new Date().toISOString(),data:[
      {item:"SC",quantity:100000000},{item:"HC",quantity:100},{item:"CONSUMABLE_XPLVL80",quantity:5000},{item:"MAT_UPGRADE_TEST",quantity:1000}]};
    else if(resource==="inventory")body={status:"ok",retrievedAt:new Date().toISOString(),upstream:{asOf:"inventory-test"},data:params.get("itemType")==="SHARD"?[{item:"SHARD_ABSORBING_MAN",quantity:25}]:params.get("itemType")==="ISOITEM"?[{item:"ISO8-TIER-0-CURRENCY",quantity:0},{item:"ISO8-TIER-1-A-CURRENCY",quantity:125},{item:"ISOITEM_ORANGE_BLASTER_HEALTH_16",quantity:16},{item:"ISOITEM_ORANGE_BLASTER_DAMAGE_16",quantity:26},{item:"ISOITEM_ORANGE_BLASTER_ARMOR_16",quantity:17},{item:"ISOITEM_ORANGE_BLASTER_FOCUS_16",quantity:42},{item:"ISOITEM_ORANGE_BLASTER_RESIST_16",quantity:16}]:[{item:"SC",quantity:0},{item:"CONSUMABLE_XPLVL80",quantity:24},{item:"MAT_UPGRADE_TEST",quantity:2},{item:"UNMAPPED_ITEM",name:"English Technical Name",icon:art}]};
    else if(resource==="detail"){await new Promise(resolve=>setTimeout(resolve,180));const id=params.get("eventId"),item=detailsById.get(id)||privateById.get(id)||enEvent;body={status:"ok",data:
      wave26Step!==null?wave26Event(params.get("lang")):wave25Step!==null?wave25Event(params.get("lang"),true):phase2Enabled?params.get("lang")==="fr"?phase2Event:phase2EventEn:regressionEnabled?regressionEvent:qualificationEnabled?qualificationEvents.find(event=>event.id===id)||item:optimizerFixtureEnabled?(params.get("lang")==="fr"?optimizerEventsFr:optimizerEventsEn).find(event=>event.id===id)||item:
        xpFixtureEnabled&&id===enEvent.id?(params.get("lang")==="fr"?xpEventFr:xpEventEn):item.id===enEvent.id&&params.get("lang")==="fr"?frEvent:item};}
    else {res.writeHead(400);res.end("{}");return;}
    if(resource==="events"&&body.status==="ok"){body.resource="events";body.retrievedAt=new Date().toISOString();body.upstream={pages:1,total:body.data.length,totalVerified:!incompleteEligibility};}
    if(wave26Step!==null&&["events","detail"].includes(resource)){
      body={...body,resource,eventId:resource==="detail"?params.get("eventId"):undefined,
        retrievedAt:new Date().toISOString()};
      if(!process.env.WAVE26_BASELINE)body=plannerPersonalProgressResponse(body);
    }
    if(resource==="upgrade-costs"&&holdOptimizerCostResponse)
      await new Promise(resolve=>{releaseOptimizerCostResponse=resolve;});
    res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(JSON.stringify(body));return;
  }
  let path=pathname;
  const mount="/admin/events-planner/";
  if(path==="/admin/events-planner")path=mount+"index.html";
  if(path.startsWith(mount))path=path.slice(mount.length);
  const file=resolve(join(root,path));
  if(!file.startsWith(root+"/")){res.writeHead(404);res.end();return;}
  try{
    const bytes=await readFile(file),extension=file.split(".").at(-1);
    const type=extension==="html"?"text/html; charset=utf-8":extension==="css"?"text/css; charset=utf-8":extension==="json"?"application/json; charset=utf-8":"text/javascript; charset=utf-8";
    res.writeHead(200,{"Content-Type":type,"Cache-Control":"no-store"});res.end(bytes);
  }catch{res.writeHead(404);res.end("not found");}
});

const launchOptions={headless:true};
if(browserName==="chromium"&&process.env.CHROMIUM_EXECUTABLE)launchOptions.executablePath=process.env.CHROMIUM_EXECUTABLE;
const browser=await browserType.launch(launchOptions);
try{
  await new Promise(resolveListen=>server.listen(0,"127.0.0.1",resolveListen));
  const address=server.address(),context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const page=await context.newPage(),runtimeErrors=[],consoleErrors=[],upgradeResponses=[];
  page.on("response",response=>{if(response.url().includes("resource=upgrade-costs"))upgradeResponses.push({status:response.status(),url:response.url()});});
  page.setDefaultTimeout(8000);
  let navigating=false;
  // WebKit reports canceled same-origin fetches as access-control errors when
  // a document is replaced. Only disregard those during an actual navigation.
  const navigate=async url=>{
    await page.waitForLoadState("networkidle");navigating=true;
    try{return await page.goto(url,{waitUntil:"domcontentloaded",timeout:60000});}finally{navigating=false;}
  };
  const reloadPage=async()=>{
    await page.waitForLoadState("networkidle");navigating=true;
    try{return await page.reload({waitUntil:"domcontentloaded",timeout:60000});}finally{navigating=false;}
  };
  page.on("pageerror",error=>{
    if(browserName==="webkit"&&navigating&&error.message.includes("127.0.0.1:")&&
      error.message.includes("due to access control checks."))return;
    runtimeErrors.push(error.message);console.error("PAGE ERROR",error.message.slice(0,200));
  });
  page.on("console",message=>{if(message.type()==="error")consoleErrors.push(message.text());});
  const resourceCatalog=JSON.parse(await readFile(join(root,"data","msf-resource-catalog.json"),"utf8"));
  resourceCatalog.items.push(
    {id:"MAT_UPGRADE_TEST",names:{fr:"Composant d’équipement"},group:"gear",priority:false,sortOrder:100},
    {id:"MAT_UPGRADE_UNKNOWN",names:{fr:"Composant inconnu"},group:"gear",priority:false,sortOrder:101},
    {id:"BLITZ_TEST_TRAINING",names:{fr:"Module d’entraînement de test"},group:"training",priority:false,sortOrder:102}
  );
  await page.route("**/admin/events-planner/data/msf-resource-catalog.json",route=>
    route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(resourceCatalog)}));
  await page.route("https://keryas777.github.io/msf/data/**",route=>{
    const url=route.request().url();let body;
    if(url.endsWith("msf-characters.json"))body=[
      {id:"CaptainAmerica",nameKey:"CaptainAmerica",nameEn:null,nameFr:"Nom français de test",portraitUrl:art,player_Character:true},
      {id:"AbsorbingMan",nameKey:"Homme-absorbant",nameEn:null,nameFr:null,portraitUrl:art,player_Character:true},
      ...qualificationCharacters.map(([id,nameEn,nameFr])=>({id,nameEn,nameFr,portraitUrl:phase2Enabled&&phase2Portraits[id]||art,player_Character:true})),
      ...(phase2Enabled?[{id:"MoleMan",nameEn:"Mole Man",nameFr:"Homme-taupe",portraitUrl:phase2Portraits.MoleMan,player_Character:true},
        {id:"MODOK",nameEn:"M.O.D.O.K.",nameFr:"M.O.D.O.K.",portraitUrl:phase2Portraits.MODOK,player_Character:true}]:[])
    ];
    else if(url.endsWith("dd-character-traits.json"))body={characters:{CaptainAmerica:["Avenger"]}};
    else if(regressionEnabled&&url.endsWith("msf-release-history.json"))body={years:{current:{individualReleases:[
      {characterId:"Bastion",month:new Date().toISOString().slice(0,7)}]}}};
    else if(regressionEnabled&&url.endsWith("team-recommendations.json"))body={items:[
      {active:true,mode:"Raid",team_name:"Qualification",fixed_characters:["Bastion"]}]};
    else if(url.endsWith("evenements-snapshot.json"))body=phase2Enabled?{...snapshot,locale:"en",localizationStatus:"awaiting-daily-french-collection",events:[phase2EventEn]}:regressionEnabled?{...snapshot,events:[regressionEvent]}:optimizerFixtureEnabled?{...snapshot,events:optimizerEventsFr,pages:1}:qualificationEnabled?{...snapshot,events:qualificationEvents}:snapshot;
    else if(url.endsWith("msf-resource-catalog.json")){externalResourceCatalogRequests++;body={items:[
      {id:"SC",names:{fr:"Or"},group:"gold",priority:true,sortOrder:1,categoryLabelFr:"Monnaie"},
      {id:"HC",names:{fr:"Noyaux d’énergie"},group:"cores",priority:true,sortOrder:2,categoryLabelFr:"Monnaie"},
      {id:"CONSUMABLE_XPLVL80",names:{fr:"Module d’entraînement N4"},group:"training",priority:true,sortOrder:3,icon:"https://assets.marvelstrikeforce.com/imgs/ICON_CONSUMABLE_XPLVL80_4ae2e7af.png",categoryLabelFr:"Progression"},
      {id:"ISO8-TIER-0-CURRENCY",names:{fr:"Ions P1"},group:"iso8Ions",priority:true,sortOrder:4,categoryLabelFr:"Ions ISO-8"},
      {id:"ISO8-TIER-1-A-CURRENCY",names:{fr:"Ions P2 niveau 1"},group:"iso8Ions",priority:true,sortOrder:5,categoryLabelFr:"Ions ISO-8"}
    ]};}
    else body={characters:{}};
    return route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(body),headers:{"Access-Control-Allow-Origin":"*"}});
  });
  if(process.env.LOSP_STYLES_ROOT){
    for(const file of ["style.css","evenements.css"])await page.route(`https://keryas777.github.io/msf/${file}*`,
      async route=>route.fulfill({status:200,contentType:"text/css",body:await readFile(join(process.env.LOSP_STYLES_ROOT,file))}));
  }else if(process.env.LIVE_LOSP_STYLES!=="1"){
    await page.route("https://keryas777.github.io/msf/style.css*",route=>route.fulfill({status:200,contentType:"text/css",body:":root{--text:#eee;--muted:#aaa;--muted2:#888;--border:#444;--panel:#181818;--panel2:#222;--shadow:none;--toggle-on-bg:#292929}"}));
    await page.route("https://keryas777.github.io/msf/evenements.css*",route=>route.fulfill({status:200,contentType:"text/css",body:".ev-page{display:flex;flex-direction:column;width:100%;max-width:800px}.ev-overview{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}.ev-stat{display:flex;flex-direction:column}.ev-card{display:flex}.ev-cover{position:relative;flex:0 0 100px;min-height:135px}.ev-card-copy{flex:1;min-width:0}.ev-card h3{overflow-wrap:anywhere}.ev-section{display:flex;flex-direction:column}"}));
  }
  await page.route("https://keryas777.github.io/msf/HeaderObjectifs.webp",route=>route.fulfill({status:200,contentType:"image/gif",body:Buffer.from("R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=","base64")}));
  const imagesRoot=process.env.MADDOXX_IMAGES_ROOT;
  if(imagesRoot)await page.route("https://keryas777.github.io/msf/Background.webp",async route=>
    route.fulfill({status:200,contentType:"image/webp",body:await readFile(join(imagesRoot,"Background.webp"))}));
  await page.route("https://assets.marvelstrikeforce.com/**",async route=>{
    const url=route.request().url();
    const files=new Map([[phase2Art,"decree.jpg"],[phase2Portraits.Bastion,"Bastion.png"],
      [phase2Portraits.MoleMan,"MoleMan.png"],[phase2Portraits.MODOK,"MODOK.png"],
      ["https://assets.marvelstrikeforce.com/imgs/ICON_SC_d7dd0bbc.png","gold.png"],
      ["https://assets.marvelstrikeforce.com/imgs/ICON_HC_7c59da37.png","cores.png"]]);
    for(const [id,icon] of Object.entries(phase2GearImages))files.set(icon,id+".png");
    if(imagesRoot&&files.has(url))return route.fulfill({status:200,contentType:url.endsWith(".jpg")?"image/jpeg":"image/png",
      body:await readFile(join(imagesRoot,files.get(url)))});
    return route.fulfill({status:200,contentType:"image/gif",body:Buffer.from("R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=","base64")});
  });
  const base=`http://127.0.0.1:${address.port}/admin/events-planner`;
  const measurements=[];
  async function measure(name,selector="#selected-event"){
    for(const viewport of [{width:320,height:700},{width:360,height:800},{width:390,height:844},{width:430,height:932}]){
      await page.setViewportSize(viewport);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())));
      const m=await page.evaluate(selector=>{
        const root=document.querySelector(selector),nav=document.querySelector(".planner-tabs");
        const visible=element=>{
          for(let parent=element.parentElement;parent;parent=parent.parentElement)
            if(parent.tagName==="DETAILS"&&!parent.open&&element!==parent.querySelector(":scope > summary"))return false;
          return element.getBoundingClientRect().height>0;
        };
        const first=root.querySelector("[data-action=open-solo],.planner-compact-row,.planner-summary");
        const controls=[...root.querySelectorAll("button,summary")].filter(visible);
        return {width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,
          pageHeight:Math.max(document.documentElement.scrollHeight,document.body.scrollHeight),
          usefulHeight:Math.floor(innerHeight-nav.getBoundingClientRect().height),
          contentHeight:Math.ceil(root.getBoundingClientRect().height),
          navigationHeight:Math.ceil(nav.getBoundingClientRect().height),
          firstAction:first?Math.round(first.getBoundingClientRect().top+scrollY):null,
          touchMinimum:controls.length?Math.min(...controls.map(el=>Math.round(el.getBoundingClientRect().height))):null};
      },selector);
      measurements.push({name,...m,screens:Math.ceil((m.pageHeight-m.navigationHeight)/m.usefulHeight)});
      assert.ok(m.documentWidth<=m.width+1,`${name} overflow at ${m.width}: ${m.documentWidth}`);
      assert.ok(m.pageHeight<=2*m.usefulHeight+m.navigationHeight,`${name} exceeds two full screens: ${JSON.stringify(m)}`);
      if(m.firstAction!==null)assert.ok(m.firstAction>=0&&m.firstAction<m.height,`${name} actions are not visible in first screen: ${JSON.stringify(m)}`);
      if(m.touchMinimum!==null)assert.ok(m.touchMinimum>=40,`${name} small touch target: ${JSON.stringify(m)}`);
    }
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(()=>scrollTo({top:0,behavior:"instant"}));
    if(captureScreenshots){
      await page.screenshot({path:resolve("artifacts","planner-tabs",`${browserName}-${name}.png`),fullPage:true});
      await page.screenshot({path:resolve("artifacts","planner-tabs",`${browserName}-${name}-premier-ecran.png`),fullPage:false});
    }
  }
  await page.waitForLoadState("networkidle");
  const runWave25=async()=>{
    await navigate(base);
    await page.evaluate(async()=>{await fetch("/__test/phase2?enabled=true");await fetch("/__test/wave25?step=0");});
    await navigate(base);
    const shot=async(name,locator=null)=>{
      if(!captureScreenshots)return;
      const path=resolve("artifacts","planner-tabs",`${browserName}-wave25-${process.env.WAVE25_BASELINE?"avant":"apres"}-${name}.png`);
      if(locator)await locator.screenshot({path});else await page.screenshot({path});
    };
    await page.locator('#events-list [data-action="select"]').first().click();
    await page.locator('#selected-event[data-costs-ready="true"]').waitFor();
    await shot("fiche");
    const open=async label=>{
      const d=page.locator("#selected-event details").filter({has:page.locator(":scope > summary").filter({hasText:label})}).first();
      await d.locator(":scope > summary").click();await d.evaluate(el=>el.buildContent?.());return d;
    };
    let section=page.locator("#selected-event details").filter({has:page.locator(":scope > summary").filter({hasText:"Objectifs nécessitant un investissement"})}).first();
    if(!await section.count())section=page.locator("#selected-event details").filter({has:page.locator(":scope > summary").filter({hasText:"Personnages à améliorer"})}).first();
    await section.locator(":scope > summary").click();await section.evaluate(el=>el.buildContent?.());
    const row=page.locator(".planner-compact-row").filter({hasText:"Bastion"}).first();
    await row.locator("details > summary").click();
    const grid=page.locator(".overview-resource-grid").first();await grid.waitFor();
    assert.equal(await grid.locator(".overview-resource-cell").count(),14);
    for(const width of [320,375,390,430]){
      await page.setViewportSize({width,height:844});
      const m=await grid.evaluate(el=>({width:innerWidth,scroll:document.documentElement.scrollWidth,
        columns:getComputedStyle(el).gridTemplateColumns.split(" ").length,height:Math.round(el.getBoundingClientRect().height),
        images:[...el.querySelectorAll("img")].map(i=>getComputedStyle(i).objectFit),
        indicators:[...el.querySelectorAll(".overview-resource-indicator")].map(i=>Math.round(i.getBoundingClientRect().right-i.parentElement.querySelector("img").getBoundingClientRect().left))}));
      measurements.push({name:"wave25-grid",...m});
      assert.equal(m.columns,4);assert.ok(m.scroll<=width+1);assert.ok(m.images.every(x=>x==="contain"));
      if(!process.env.WAVE25_BASELINE)assert.ok(m.indicators.every(x=>x<=0));
      if(width===390)await shot("grille",grid);
    }
    if(!process.env.WAVE25_BASELINE){
      assert.match(await page.locator(".planner-target-rewards").innerText(),/65/);
      const resume=async step=>{
        const start=apiCalls.length;
        const refreshed=page.waitForResponse(response=>response.url().includes("resource=detail")&&response.url().includes("refresh=1"));
        await page.evaluate(async step=>{
          await fetch("/__test/wave25?step="+step);
          Object.defineProperty(document,"visibilityState",{configurable:true,value:"hidden"});
          document.dispatchEvent(new Event("visibilitychange"));
          Object.defineProperty(document,"visibilityState",{configurable:true,value:"visible"});
          document.dispatchEvent(new Event("visibilitychange"));
        },step);
        await refreshed;
        await page.locator('#selected-event[data-costs-ready="true"]').waitFor();
        await page.waitForLoadState("networkidle");
        assert.ok(apiCalls.slice(start).some(c=>c.resource==="detail"&&c.refresh==="1"));
        assert.ok(apiCalls.slice(start).some(c=>c.resource==="inventory"&&c.refresh==="1"));
      };
      await resume(1);
      assert.match(await page.locator(".planner-priority").innerText(),/Homme-taupe|Docteur Fatalis/);
      await shot("actions-apres-amelioration");
      await resume(2);
      assert.match(await page.locator(".planner-summary").innerText(),/1[\s\u202f\u00a0]548[\s\u202f\u00a0]500/);
      await resume(3);
      await open("Objectifs terminés");
      await shot("objectifs-termines");
      const skip=page.locator('#selected-event [data-action="skip"]');
      await skip.click();
      const restore=page.locator('#selected-event [data-action="restore"]');
      await restore.waitFor();assert.equal(await restore.innerText(),"Réintégrer");
      await restore.click();await skip.waitFor();
      await page.getByRole("tab",{name:"Événements"}).click();
      const reopened=apiCalls.length;
      await page.locator('#events-list [data-action="select"]').first().click();
      await page.locator('#selected-event[data-costs-ready="true"]').waitFor();
      assert.ok(apiCalls.slice(reopened).some(c=>c.resource==="roster"&&c.refresh==="1"));
      assert.ok(apiCalls.slice(reopened).some(c=>c.resource==="detail"&&c.refresh==="1"));
    }
    await page.evaluate(async()=>{await fetch("/__test/wave25?step=off");await fetch("/__test/phase2?enabled=false");});
  };
  const runWave26=async()=>{
    await navigate(base);
    await page.evaluate(async()=>{await fetch("/__test/phase2?enabled=true");await fetch("/__test/wave26?step=0");});
    await navigate(base);
    await page.locator('#events-list [data-action="select"]').first().click();
    await page.locator("#selected-event .planner-summary").waitFor();
    const projection=async expected=>{
      await page.waitForFunction(expected=>{
        const scores=[...document.querySelectorAll("#selected-event .planner-summary .planner-score")];
        return scores.length===2&&Number(scores[1].textContent.replace(/\D/g,""))===expected;
      },expected);
    };
    const resume=async step=>{
      const refreshed=page.waitForResponse(r=>r.url().includes("resource=detail")&&r.url().includes("refresh=1"));
      await page.evaluate(async step=>{
        await fetch("/__test/wave26?step="+step);
        Object.defineProperty(document,"visibilityState",{configurable:true,value:"hidden"});
        document.dispatchEvent(new Event("visibilitychange"));
        Object.defineProperty(document,"visibilityState",{configurable:true,value:"visible"});
        document.dispatchEvent(new Event("visibilitychange"));
      },step);
      await refreshed;await page.waitForLoadState("networkidle");
    };
    if(process.env.WAVE26_BASELINE){
      await resume(1);await projection(1551000);
      if(captureScreenshots){
        await page.setViewportSize({width:390,height:844});
        await page.screenshot({path:resolve("artifacts","planner-tabs",`${browserName}-wave26-avant.png`)});
      }
      return;
    }
    for(const [step,expected] of [[0,1551000],[1,1601000],[2,1605000],[3,1605000],[4,1605000]]){
      if(step)await resume(step);
      await projection(expected);
      for(const width of [320,375,390,430]){
        await page.setViewportSize({width,height:844});
        const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,
          summary:document.querySelector("#selected-event .planner-summary").getBoundingClientRect().height}));
        assert.ok(layout.scroll<=width+1,JSON.stringify(layout));
        measurements.push({name:"wave26-step-"+step,...layout});
      }
      if(captureScreenshots&&[1,2,4].includes(step)){
        await page.setViewportSize({width:390,height:844});
        await page.screenshot({path:resolve("artifacts","planner-tabs",`${browserName}-wave26-step-${step}.png`)});
      }
    }
    await page.getByRole("tab",{name:"Événements"}).click();
    await page.locator('#events-list [data-action="select"]').first().click();
    await projection(1605000);
    assert.match(await page.locator("#selected-event .planner-summary").innerText(),/Prochain palier : 65/);
    await page.evaluate(async()=>{await fetch("/__test/wave26?step=off");await fetch("/__test/phase2?enabled=false");});
  };
  const runWave27=async()=>{
    await navigate(base);
    await page.evaluate(async()=>{await fetch("/__test/phase2?enabled=true");await fetch("/__test/wave26?step=2");});
    await navigate(base);
    await page.locator('#events-list [data-action="select"]').first().click();
    await page.locator("#selected-event .planner-summary").waitFor();
    assert.equal(await page.getByRole("tab").count(),4);
    assert.equal(await page.getByRole("button",{name:"Objectifs",exact:true}).count(),0);
    const text=await page.locator("#selected-event").innerText();
    assert.match(text,/Homme.taupe/);assert.match(text,/Docteur Fatalis/);
    assert.match(text,/5 combats restants/);assert.match(text,/4 combats restants/);
    assert.match(text,/5 combats au total/);
    const before=apiCalls.length;
    const desc=page.locator("#selected-event details").filter({has:page.locator(":scope > summary").filter({hasText:"Description"})}).first();
    for(let i=0;i<5;i++){await desc.locator("summary").click();await page.evaluate(()=>scrollBy(0,200));}
    await page.waitForTimeout(200);assert.equal(apiCalls.length,before,"scroll and details do not collect");
    let release;const gate=new Promise(resolve=>release=resolve);
    await page.route("**/admin/api/event-planner?**",async route=>{
      if(route.request().url().includes("resource=events"))await gate;
      await route.continue();
    });
    const resume=()=>page.evaluate(()=>{
      Object.defineProperty(document,"visibilityState",{configurable:true,value:"hidden"});
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document,"visibilityState",{configurable:true,value:"visible"});
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await resume();await page.waitForTimeout(100);
    assert.equal(await page.locator("#selected-event .planner-summary").isVisible(),true);
    assert.equal(await page.locator("#selected-event .loading-state").count(),0);
    await resume();release();
    await page.waitForFunction(()=>!document.getElementById("refresh").disabled);
    await page.unroute("**/admin/api/event-planner?**");
    measurements.push({name:"wave27-resume",requests:apiCalls.length-before});
    for(const width of [320,375,390,430]){
      await page.setViewportSize({width,height:844});
      const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
      assert.ok(layout.scroll<=width+1);measurements.push({name:"wave27",...layout});
      if(captureScreenshots&&width===390)await page.screenshot({path:resolve("artifacts","planner-tabs",browserName+"-wave27-apres.png")});
    }
    await page.evaluate(async()=>{await fetch("/__test/wave26?step=off");await fetch("/__test/phase2?enabled=false");});
  };
  const compareWave27=async()=>{
    await navigate(base);
    await page.evaluate(async()=>{await fetch("/__test/phase2?enabled=true");await fetch("/__test/wave26?step=2");});
    await navigate(base);
    await page.locator('#events-list [data-action="select"]').first().click();
    await page.locator("#selected-event .planner-summary").waitFor();
    await page.waitForLoadState("networkidle");
    await page.setViewportSize({width:390,height:844});
    const label=process.env.WAVE27_BASELINE?"avant":"apres";
    if(captureScreenshots)await page.screenshot({path:resolve("artifacts","planner-tabs",browserName+"-wave27-"+label+".png")});
    const start=apiCalls.length;
    let release;const gate=new Promise(resolve=>release=resolve);
    await page.route("**/admin/api/event-planner?**",async route=>{
      const url=new URL(route.request().url());
      if(url.searchParams.get("resource")==="detail"&&url.searchParams.get("refresh")==="1")await gate;
      await route.continue();
    });
    const requested=page.waitForRequest(r=>r.url().includes("resource=detail")&&r.url().includes("refresh=1"));
    await page.evaluate(()=>{
      Object.defineProperty(document,"visibilityState",{configurable:true,value:"hidden"});document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document,"visibilityState",{configurable:true,value:"visible"});document.dispatchEvent(new Event("visibilitychange"));
    });
    await requested;
    const visible=await page.locator("#selected-event .planner-summary").isVisible();
    assert.equal(visible,!process.env.WAVE27_BASELINE);
    if(captureScreenshots)await page.screenshot({path:resolve("artifacts","planner-tabs",browserName+"-wave27-"+label+"-actualisation.png")});
    release();
    await page.waitForFunction(()=>!document.getElementById("refresh").disabled);
    await page.waitForLoadState("networkidle");
    measurements.push({name:"wave27-comparison-"+label,requests:apiCalls.length-start,summaryVisibleDuringRefresh:visible});
    console.log("WAVE27_COMPARISON",JSON.stringify(measurements.at(-1)));
  };
  if(process.env.WAVE27_COMPARE){await compareWave27();}else if(process.env.WAVE27_ONLY){await runWave27();}else if(process.env.WAVE26_ONLY){await runWave26();}else if(process.env.WAVE25_ONLY){await runWave25();}else{
  await navigate(base);
  await page.locator(".planner-event-card").first().waitFor();
  assert.equal(externalResourceCatalogRequests,0);
  assert.equal(await page.locator('.planner-event-card[data-event-id="dc18525de31afbbcfe817764"]').count(),0);
  assert.equal(await page.locator('.planner-event-card[data-event-id="88e0be38efa67c8eee0e642a"]').count(),1);
  assert.ok(apiCalls.some(call=>call.resource==="roster"&&call.lang==="fr"));
  assert.ok(apiCalls.some(call=>call.resource==="inventory"&&call.itemType==="CONSUMABLE"));
  assert.ok(apiCalls.some(call=>call.resource==="inventory"&&call.itemType==="SHARD"));
  await page.waitForLoadState("networkidle");
  await page.locator('button[data-action="select"][data-event-id="a74451b429bea59562612925"]').click();
  await page.locator("#selected-event .planner-summary").waitFor();
  assert.equal(await page.locator("#selected-event .strategic-optimizer").count(),0);
  await measure("classique");
  for(const width of [320,360,390,430]){
    await page.setViewportSize({width,height:844});
    const layout=await page.locator("#selected-event .planner-detail-actions").evaluate(bar=>{
      const buttons=[...bar.querySelectorAll("button")];
      return {sizes:buttons.map(b=>[b.getBoundingClientRect().width,b.getBoundingClientRect().height]),
        clipped:buttons.some(b=>b.scrollWidth>b.clientWidth+1),scroll:document.documentElement.scrollWidth,
        progress:document.querySelector("#selected-event .progress-track")?.getBoundingClientRect().height};
    });
    assert.equal(layout.sizes.length,2);
    assert.ok(layout.sizes.every(([w,h])=>Math.abs(w-layout.sizes[0][0])<1&&Math.abs(h-layout.sizes[0][1])<1));
    assert.equal(layout.clipped,false);assert.ok(layout.scroll<=width+1);
    if(layout.progress)assert.ok(layout.progress>=10);
  }
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.locator('a').filter({hasText:"Révoquer l’autorisation"}).count(),0);
  await page.getByRole("button",{name:"Planifier"}).click();
  await page.locator("#solo-view .strategic-optimizer").waitFor();
  assert.equal(await page.locator("#solo-view .strategy-criterion").count(),1);
  await page.locator("#solo-view").getByText("Vérification des coûts disponibles…",{exact:true}).waitFor({state:"hidden",timeout:120000});
  await page.waitForLoadState("networkidle");
  await measure("plan-solo","#solo-view");
  await page.getByRole("tab",{name:"Événements"}).click();
  await page.locator("#event-list-view").waitFor({state:"visible"});
  await page.locator('button[data-action="select"][data-event-id="a74451b429bea59562612925"]').click();
  await page.locator('#selected-event[data-costs-ready="true"]').waitFor();
  const finished=page.locator("#selected-event details").filter({has:page.locator("summary").filter({hasText:"Objectifs terminés"})});
  assert.ok(await finished.count()>0);
  assert.equal(await finished.evaluate(el=>el.open),false);
  assert.equal(await page.locator("#selected-event").getByText(/MAT_UPGRADE_/).count(),0);
  const description=page.locator("#selected-event .planner-more").filter({has:page.locator("summary").filter({hasText:"Description"})});
  await description.locator("summary").click();assert.equal(await description.evaluate(el=>el.open),true);
  await description.locator("summary").click();assert.equal(await description.evaluate(el=>el.open),false);
  await page.waitForLoadState("networkidle");
  const readsBeforeTabs=apiCalls.length;
  assert.equal(await page.getByRole("tab",{name:"Objectifs"}).count(),0);
  await page.getByRole("tab",{name:"Mon inventaire"}).click();
  await page.locator("#inventory-priority").waitFor({state:"visible"});
  assert.equal(await page.locator(".stock-section--manual").evaluate(el=>el.open),false);
  await page.locator(".stock-section--manual > summary").click();
  assert.equal(await page.locator(".stock-section--manual").evaluate(el=>el.open),true);
  await page.getByRole("tab",{name:"Événements"}).click();
  assert.equal(apiCalls.length,readsBeforeTabs,"changing tabs does not repeat personal reads");
  await page.evaluate(async()=>fetch("/__test/qualification"));
  await page.getByRole("button",{name:"Actualiser"}).click();
  await page.waitForFunction(()=>!document.getElementById("refresh").disabled);
  await page.locator('button[data-action="select"][data-event-id="da7b20077d49459c8f4eb522"]').click();
  await page.locator("#selected-event h2").filter({hasText:"Décret de Fatalis"}).waitFor();
  await measure("decret-fatalis");
  await page.getByRole("button",{name:"Planifier"}).click();
  await page.locator("#solo-view .planner-summary").waitFor();
  await page.locator("#solo-view").getByText("Vérification des coûts disponibles…",{exact:true}).waitFor({state:"hidden",timeout:60000});
  await measure("decret-plan-solo","#solo-view");
  await page.getByRole("tab",{name:"Événements"}).click();
  await page.locator('button[data-action="select"][data-event-id="da7b20077d49459c8f4eb522"]').click();
  await page.locator("#selected-event h2").filter({hasText:"Décret de Fatalis"}).waitFor();
  assert.ok(await page.locator("#selected-event").getByText(/901.?000/).count()>0);
  const unknown=page.locator("#selected-event .planner-more").filter({has:page.locator("summary").filter({hasText:"À vérifier"})});
  await unknown.locator("summary").click();await unknown.locator("p,li").first().waitFor();
  await page.getByRole("tab",{name:"Événements"}).click();
  await page.locator('button[data-action="select"][data-event-id="87773c285b456c4373cda11b"]').click();
  await page.locator("#selected-event h2").filter({hasText:"Briseur de volontés"}).waitFor();
  await measure("briseur-volontes");
  await page.locator("#selected-event").getByText(/137/).first().waitFor();
  assert.equal(await page.getByRole("button",{name:"Objectifs",exact:true}).count(),0);
  await page.locator("#selected-event").getByText(/Cette semaine/).first().waitFor();
  await page.getByRole("tab",{name:"Événements"}).click();
  await page.locator('button[data-action="select"][data-event-id="87773c285b456c4373cda11b"]').click();
  await page.locator("#selected-event h2").filter({hasText:"Briseur de volontés"}).waitFor();
  assert.equal(await page.locator("#selected-event").getByText(/lohub_|EVTA_META_/).count(),0);
  await page.getByRole("tab",{name:"Événements"}).click();
  await page.locator('button[data-action="select"][data-event-id="c9d5e575619404d1fad499a3"]').click();
  await page.locator("#selected-event h2").filter({hasText:"Actions sans amélioration"}).waitFor();
  await measure("sans-amelioration");
  await page.getByRole("tab",{name:"Plan global"}).click();
  const panel=page.locator("#plan-view .strategic-optimizer");
  await panel.waitFor();
  await panel.getByText("Résultat du plan",{exact:true}).first().waitFor();
  await panel.getByText("Actions à réaliser",{exact:true}).first().waitFor();
  await panel.getByText("Vérification des coûts disponibles…",{exact:true}).waitFor({state:"hidden",timeout:60000});
  await panel.getByText("Événements et paliers",{exact:true}).click();
  const target=panel.locator("select[aria-label='Palier cible · Actions sans amélioration']");
  await target.selectOption("off");assert.equal(await target.inputValue(),"off");
  await target.selectOption("3");assert.equal(await target.inputValue(),"3");
  assert.equal(await panel.locator(".strategy-criterion").count(),1);
  await panel.getByText("Limites de ressources",{exact:true}).click();
  await panel.locator(".strategy-budget").fill("1000");
  assert.equal(await panel.locator(".strategy-budget").inputValue(),"1000");
  await panel.getByRole("button",{name:"Appliquer"}).click();
  const budgetDetails=panel.locator("details").filter({hasText:"Limites de ressources"}).first();
  if(!await budgetDetails.evaluate(node=>node.open))await budgetDetails.locator("summary").click();
  const budgetRow=panel.getByText(/maximum/).first();
  await budgetRow.waitFor({state:"visible"});
  assert.match((await budgetRow.textContent()).replace(/[^0-9]/g,""),/^1000$/);
  await panel.locator(".strategy-criterion").selectOption("steps");
  assert.equal(await panel.locator(".strategy-criterion").inputValue(),"steps");
  for(const width of [320,360,390,430]){
    await page.setViewportSize({width,height:844});
    const dimensions=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
    assert.ok(dimensions.scroll<=dimensions.width+1,`global overflow ${width}`);
  }
  await page.evaluate(()=>{for(const detail of document.querySelectorAll("#plan-view details[open]"))detail.open=false;scrollTo(0,0);});
  await measure("plan-global","#plan-view");
  await page.setViewportSize({width:390,height:844});
  if(captureScreenshots){
    await page.screenshot({path:resolve("artifacts","planner-tabs",`${browserName}-plan-global.png`),fullPage:true});
    const {writeFile}=await import("node:fs/promises");
    await writeFile(resolve("artifacts","planner-tabs",process.env.WAVE25_ONLY?`${browserName}-wave25-${process.env.WAVE25_BASELINE?"avant":"apres"}-mesures.json`:`${browserName}-mesures.json`),JSON.stringify(measurements,null,2));
  }
  await page.getByRole("tab",{name:"Événements"}).click();
  await page.locator('#events-list button[data-action="skip"][data-event-id="c9d5e575619404d1fad499a3"]').click();
  await navigate(base);
  await page.locator(".skipped-wrap summary").click();
  await page.locator('#skipped-list button[data-action="select"][data-event-id="c9d5e575619404d1fad499a3"]').click();
  await page.locator("#selected-event h2").filter({hasText:"Actions sans amélioration"}).waitFor();
  assert.equal(await page.getByRole("button",{name:"Planifier"}).isDisabled(),true);
  await page.locator('#selected-event button[data-action="restore"]').click();
  await page.locator('#selected-event button[data-action="skip"]').waitFor();
  await page.getByRole("tab",{name:"Événements"}).click();
  await page.locator('#events-list button[data-action="skip"][data-event-id="c9d5e575619404d1fad499a3"]').waitFor();
  await page.evaluate(async()=>fetch("/__test/optimizer?enabled=true"));
  await page.evaluate(async()=>fetch("/__test/qualification?enabled=false"));
  await page.waitForLoadState("networkidle");
  await navigate(base);
  await page.getByRole("tab",{name:"Plan global"}).click();
  await panel.getByText("Événement Alpha",{exact:true}).first().waitFor();
  await panel.getByText("Événement Bêta",{exact:true}).first().waitFor();
  await panel.getByText("Ressources nécessaires",{exact:true}).waitFor();
  assert.equal(await panel.locator(".planner-compact-row").count(),1,"one shared upgrade for both events");
  if(captureScreenshots)await page.screenshot({path:resolve("artifacts","planner-tabs",`${browserName}-plan-global-partage.png`),fullPage:true});
  await panel.getByText("Ressources nécessaires",{exact:true}).click();
  await panel.locator(".planner-cost-preview").filter({hasText:"1 · Composant d’équipement"}).waitFor();
  const expanded=await panel.evaluate(root=>({
    width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,
    contentHeight:Math.ceil(root.getBoundingClientRect().height),
    expandedDetails:[...root.querySelectorAll("details[open]")].map(d=>({
      title:d.querySelector("summary")?.textContent,height:Math.ceil(d.getBoundingClientRect().height)}))
  }));
  assert.ok(expanded.documentWidth<=expanded.width+1);
  assert.ok(expanded.expandedDetails.some(d=>d.title==="Ressources nécessaires"));
  measurements.push({name:"plan-global-ressources-depliees",...expanded});
  if(captureScreenshots)await page.screenshot({path:resolve("artifacts","planner-tabs",`${browserName}-plan-global-ressources-depliees.png`),fullPage:true});
  // Finish the detail requests before changing the simulated account or
  // navigating. WebKit reports canceled in-flight fetches as CORS errors.
  await page.waitForLoadState("networkidle");
  await page.evaluate(async()=>fetch("/__test/optimizer?enabled=false"));
  await page.getByRole("tab",{name:"Événements"}).click();
  await page.evaluate(async()=>fetch("/__test/profile?connected=false"));
  await page.getByRole("button",{name:"Actualiser"}).click();
  await page.getByRole("link",{name:"Connecter mon compte MSF"}).waitFor();
  if(process.env.PLANNER_BASELINE_ROOT){
    await page.evaluate(async()=>fetch("/__test/profile?connected=true"));
    await page.evaluate(async()=>fetch("/__test/qualification"));
    await page.route("**/admin/events-planner/**",async route=>{
      const relative=new URL(route.request().url()).pathname.split("/admin/events-planner/")[1];
      try{const bytes=await readFile(join(process.env.PLANNER_BASELINE_ROOT,relative));
        await route.fulfill({status:200,body:bytes,contentType:relative.endsWith(".css")?"text/css":relative.endsWith(".json")?"application/json":"text/javascript"});
      }catch{await route.continue();}
    });
    for(const [id,name] of [["da7b20077d49459c8f4eb522","decret-fatalis"],["87773c285b456c4373cda11b","briseur-volontes"]]){
      await page.waitForLoadState("networkidle");
      await navigate(base+"?eventId="+id);
      try{await page.locator("#selected-event h2").waitFor({timeout:8000});}
      catch(error){console.error("Baseline page:",(await page.locator("body").innerText()).slice(0,1200),runtimeErrors);throw error;}
      const before=await page.locator("#selected-event").evaluate(el=>({contentHeight:Math.ceil(el.getBoundingClientRect().height),
        pageHeight:Math.max(document.documentElement.scrollHeight,document.body.scrollHeight),height:innerHeight,width:innerWidth,
        navigationHeight:Math.ceil(document.querySelector(".planner-tabs").getBoundingClientRect().height)}));
      measurements.push({name:name+"-avant",...before,screens:Math.ceil(before.contentHeight/before.height)});
      if(captureScreenshots){
        await page.screenshot({path:resolve("artifacts","planner-tabs",`${browserName}-${name}-avant.png`),fullPage:true});
        await page.screenshot({path:resolve("artifacts","planner-tabs",`${browserName}-${name}-avant-premier-ecran.png`),fullPage:false});
      }
    }
    if(captureScreenshots){
      const {writeFile}=await import("node:fs/promises");
      await writeFile(resolve("artifacts","planner-tabs",process.env.WAVE25_ONLY?`${browserName}-wave25-${process.env.WAVE25_BASELINE?"avant":"apres"}-mesures.json`:`${browserName}-mesures.json`),JSON.stringify(measurements,null,2));
    }
  }
  await page.unroute("**/admin/events-planner/**");
  await page.evaluate(async()=>fetch("/__test/profile?connected=true"));
  await page.evaluate(async()=>fetch("/__test/regression?enabled=true"));
  await navigate(base);
  await page.locator('button[data-action="select"][data-event-id="da7b20077d49459c8f4eb522"]').click();
  await page.getByRole("button",{name:"Planifier"}).click();
  const solo=page.locator("#solo-view .strategic-optimizer");
  await solo.getByText("Vérification des coûts disponibles…",{exact:true}).waitFor({state:"hidden",timeout:120000});
  await solo.getByText("Projection conditionnelle",{exact:true}).first().waitFor({timeout:30000});
  await page.locator("#solo-view .planner-summary").getByText(/Palier visé 62/).waitFor();
  await page.locator("#solo-view .planner-summary").getByText(/12.?000 pts restants/).waitFor();
  await solo.getByText(/Dépenser 600 · noyaux d’énergie/i).first().waitFor({timeout:30000});
  assert.ok(await solo.getByText(/1.100.000/).count()>0,"the target is reached");
  if(captureScreenshots){
    await page.screenshot({path:resolve("artifacts","planner-tabs",`${browserName}-regression-plan-solo.png`),fullPage:true});
    await page.screenshot({path:resolve("artifacts","planner-tabs",`${browserName}-regression-plan-solo-premier-ecran.png`),fullPage:false});
  }
  await page.getByRole("tab",{name:"Plan global"}).click();
  await panel.getByText("Projection conditionnelle",{exact:true}).first().waitFor();
  await page.evaluate(async()=>fetch("/__test/regression?enabled=true&variant=upgrade"));
  await navigate(base);
  await page.locator('button[data-action="select"][data-event-id="da7b20077d49459c8f4eb522"]').click();
  await page.getByRole("button",{name:"Planifier"}).click();
  const upgradeSolo=page.locator("#solo-view .strategic-optimizer");
  await upgradeSolo.getByText("Vérification des coûts disponibles…",{exact:true}).waitFor({state:"hidden",timeout:120000});
  await upgradeSolo.getByText("Projection conditionnelle",{exact:true}).first().waitFor({timeout:30000});
  await upgradeSolo.getByText(/Bastion · palier d’équipement 19 → 21/).first().waitFor({timeout:30000});
  await upgradeSolo.getByText(/Personnage récent de Raid/).first().waitFor();
  if(captureScreenshots)await page.screenshot({path:resolve("artifacts","planner-tabs",`${browserName}-regression-strategie-conditionnelle.png`),fullPage:true});
  await page.evaluate(async()=>fetch("/__test/regression?enabled=false"));
  await page.getByRole("tab",{name:"Événements"}).click();
  await page.evaluate(async()=>fetch("/__test/profile?connected=true"));
  await page.evaluate(async()=>fetch("/__test/incomplete"));
  await page.waitForLoadState("networkidle");
  await navigate(base);
  await page.getByRole("button",{name:"Actualiser"}).click();
  await page.waitForFunction(()=>!document.getElementById("refresh").disabled);
  assert.equal(await page.locator(".planner-event-card").count(),0,"incomplete personal eligibility cannot enable planning");
  await page.evaluate(async()=>fetch("/__test/incomplete?enabled=false"));
  await page.evaluate(async()=>fetch("/__test/events-failure"));
  await navigate(base);
  await page.getByText("Le compte est connecté, mais la liste des événements n’est pas disponible.").waitFor();
  await page.evaluate(async()=>fetch("/__test/events-failure?enabled=false"));
  const beforeRefresh=apiCalls.length;
  await page.getByRole("button",{name:"Actualiser"}).click();
  await page.waitForFunction(()=>!document.getElementById("refresh").disabled);
  assert.ok(await page.locator(".planner-event-card").count()>0,"a connected session recovers after refresh");
  assert.deepEqual(apiCalls.slice(beforeRefresh).filter(call=>call.resource==="events")
    .map(call=>[call.lang,call.refresh]).sort(),[["en","1"],["fr","1"]]);
  await page.waitForLoadState("networkidle");
  await reloadPage();
  await page.locator(".planner-event-card").first().waitFor({state:"visible",timeout:60000});
  assert.ok(await page.locator(".planner-event-card").count()>0,"personal events survive reload");
  assert.equal(await page.getByRole("tab",{name:"Objectifs"}).count(),0);
  {
  // Phase 2 list and analysis journeys, including persisted state.
  await page.evaluate(async()=>fetch("/__test/phase2?enabled=true"));
  await navigate(base);
  const eventId="da7b20077d49459c8f4eb522";
  const card=page.locator(`#events-list .planner-event-card[data-event-id="${eventId}"]`);
  await card.waitFor();
  assert.match(await card.innerText(),/Décret de Fatalis/);
  assert.match(await card.innerText(),/Alliance de Fatalis/);
  assert.doesNotMatch(await card.innerText(),/Doom.s Decree/);
  assert.equal(await card.locator('[data-action="skip"]').evaluate(el=>el.classList.contains("button-ignore")),true);
  const shot=async(name,locator=null)=>{
    if(!captureScreenshots)return;
    const path=resolve("artifacts","planner-tabs",`${browserName}-phase2-${name}.png`);
    if(locator)await locator.screenshot({path});else await page.screenshot({path,fullPage:false});
  };
  await page.setViewportSize({width:390,height:844});
  await shot("liste-francaise");
  await card.locator('[data-action="skip"]').click();
  await page.locator(".skipped-wrap summary").click();
  const skipped=page.locator(`#skipped-list [data-action="select"][data-event-id="${eventId}"]`);
  assert.equal(await page.locator('#skipped-list [data-action="restore"]').evaluate(el=>el.classList.contains("button-restore")),true);
  await skipped.click();
  const restore=page.locator('#selected-event [data-action="restore"]');
  await restore.waitFor();assert.equal(await restore.innerText(),"Réintégrer");
  assert.equal(await restore.evaluate(el=>el.classList.contains("button-restore")),true);
  await shot("ignore-reintegrer");
  await reloadPage();
  await page.locator(".skipped-wrap summary").click();
  await page.locator(`#skipped-list [data-action="select"][data-event-id="${eventId}"]`).click();
  await page.locator('#selected-event [data-action="restore"]').click();
  await page.locator('#selected-event [data-action="skip"]').waitFor();
  await page.getByRole("tab",{name:"Événements"}).click();
  await card.waitFor();
  await shot("reintegre");
  await card.locator('[data-action="select"]').click();
  await page.locator("#selected-event h2").filter({hasText:"Décret de Fatalis"}).waitFor();
  await page.locator('#selected-event[data-costs-ready="true"]').waitFor();
  await page.waitForLoadState("networkidle");
  await shot("fiche");
  // Ignoring from the detail keeps the same source of truth as the list.
  await page.locator('#selected-event [data-action="skip"]').click();
  await page.locator('#selected-event [data-action="restore"]').waitFor();
  await page.locator('#selected-event [data-action="restore"]').click();
  await page.locator('#selected-event [data-action="skip"]').waitFor();
  const section=label=>page.locator("#selected-event details").filter({has:page.locator(":scope > summary").filter({hasText:label})}).first();
  const open=async label=>{const d=section(label);await d.locator(":scope > summary").click();await d.evaluate(el=>el.buildContent?.());return d;};
  await open("Objectifs nécessitant un investissement");
  for(const name of ["Bastion","Homme-taupe","M.O.D.O.K."]){
    const row=page.locator(".planner-compact-row").filter({hasText:name}).filter({hasText:"étoiles jaunes"}).first();
    await row.locator("summary").click();
    await row.locator(".overview-shards").waitFor();
  }
  const shards=page.locator(".overview-shards").filter({hasText:"Bastion"});
  await shards.waitFor();assert.match(await shards.innerText(),/710 éclats nécessaires/);
  assert.match(await shards.innerText(),/24 éclats détenus.*686 éclats manquants/);
  assert.match(await page.locator(".overview-shards").filter({hasText:"Homme-taupe"}).innerText(),/765 éclats nécessaires/);
  await shot("eclats",shards);
  assert.equal(await page.locator(".planner-stars").count()>=3,true);
  const equipment=page.locator(".planner-requirement").filter({hasText:"G19 → G21"}).first();
  if(!await equipment.count())await open("Personnages à améliorer");
  const gearResources=equipment.locator("..").locator("details").filter({hasText:"Ressources nécessaires"}).first();
  await gearResources.locator("summary").click();
  await page.locator(".overview-resource-grid").waitFor();
  const grid=page.locator(".overview-resource-grid").first();
  assert.equal(await grid.locator(".is-covered").count(),1);
  assert.equal(await grid.locator(".is-missing").count(),1);
  assert.equal(await grid.locator(".is-unknown").count(),2);
  assert.equal(await page.locator(".overview-gold").filter({hasText:"Solde inconnu"}).count()>0,true);
  assert.equal(await grid.locator(".overview-gold").count(),0);
  await shot("equipement-ressources",gearResources);
  for(const width of [320,360,390,430]){
    await page.setViewportSize({width,height:844});
    const layout=await grid.evaluate(el=>({columns:getComputedStyle(el).gridTemplateColumns.split(" ").length,
      scroll:document.documentElement.scrollWidth,viewport:innerWidth,pageHeight:document.documentElement.scrollHeight,
      expandedHeight:Math.round(el.closest("details").getBoundingClientRect().height),
      buttons:[...document.querySelectorAll(".planner-detail-actions button")].map(b=>({
        width:Math.round(b.getBoundingClientRect().width),height:Math.round(b.getBoundingClientRect().height),
        whiteSpace:getComputedStyle(b).whiteSpace,scroll:b.scrollWidth})),
      images:[...el.querySelectorAll("img")].map(img=>getComputedStyle(img).objectFit)}));
    measurements.push({name:"phase2-ressources-depliees",...layout});
    assert.ok(layout.buttons.every(b=>Math.abs(b.width-layout.buttons[0].width)<=1&&
      b.height===layout.buttons[0].height&&b.whiteSpace==="nowrap"&&b.scroll<=b.width+1),JSON.stringify(layout.buttons));
    assert.equal(layout.columns,4);
    assert.ok(layout.scroll<=layout.viewport+1,JSON.stringify(layout));
    assert.ok(layout.images.every(fit=>fit==="contain"));
  }
  await page.setViewportSize({width:390,height:844});
  const sources=await open("Sources sans plafond");
  assert.match(await sources.innerText(),/Dépenser des noyaux d’énergie/);
  assert.match(await sources.innerText(),/Passer un personnage G21/);
  await shot("sources",sources);
  const background=()=>page.evaluate(()=>{const s=getComputedStyle(document.body,"::before");return {
    position:s.position,image:s.backgroundImage,size:s.backgroundSize,height:s.height};});
  const before=await background();
  const description=await open("Description");
  assert.ok(await description.locator("li").count()>=3);
  assert.match(await description.innerText(),/Homme-taupe et l’iso-8/);
  assert.deepEqual(await background(),before);
  await shot("description",description);
  const rewards=section("Récompenses et paliers");
  if(await rewards.count()){
    await page.evaluate(()=>scrollTo({top:0,behavior:"instant"}));await shot("fond-replie");
    await rewards.locator(":scope > summary").click();
    assert.deepEqual(await background(),before);
    await page.evaluate(()=>scrollTo({top:0,behavior:"instant"}));await shot("fond-deplie");
    await rewards.locator(":scope > summary").click();
    assert.deepEqual(await background(),before);
  }
  assert.equal(before.position,"fixed");
  await page.getByRole("tab",{name:"Événements"}).click();
  await card.waitFor();
  await reloadPage();await card.waitFor();
  assert.equal(await page.locator(`#events-list [data-action="skip"][data-event-id="${eventId}"]`).count(),1);
  await page.evaluate(async()=>fetch("/__test/phase2?enabled=false"));
  }
  await runWave25();
  }
  assert.deepEqual(runtimeErrors,[]);
  if(captureScreenshots){
    const {writeFile}=await import("node:fs/promises");
    await writeFile(resolve("artifacts","planner-tabs",process.env.WAVE26_ONLY?`${browserName}-wave26-mesures.json`:
      process.env.WAVE25_ONLY?`${browserName}-wave25-${process.env.WAVE25_BASELINE?"avant":"apres"}-mesures.json`:`${browserName}-mesures.json`),JSON.stringify(measurements,null,2));
  }
  console.log(JSON.stringify({browser:browserName,result:"passed",measurements}));
  await context.close();
}finally{
  await browser.close();
  await new Promise(resolveClose=>server.close(resolveClose));
}
