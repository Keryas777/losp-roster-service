import assert from "node:assert/strict";
import {createServer} from "node:http";
import {mkdir,readFile} from "node:fs/promises";
import {join,resolve} from "node:path";
import {createRequire} from "node:module";

const require=createRequire(import.meta.url);
const {chromium,webkit}=require("playwright");
const browserName=process.env.BROWSER||"webkit";
const browserType=browserName==="chromium"?chromium:webkit;
const root=resolve(new URL("../public/event-planner/",import.meta.url).pathname);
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
const apiCalls=[];
const upgradeCostCalls=[];
let externalResourceCatalogRequests=0;
const captureScreenshots=process.env.CAPTURE_SCREENSHOTS==="1";
if(captureScreenshots)await mkdir(resolve("artifacts","planner-tabs"),{recursive:true});
let failEvents=false,incompleteEligibility=false;
let failRoster=false;
let failUpgradeCostCount=0;
const productionRoster=()=>[
  {id:"CaptainAmerica",activeYellow:7,activeRed:0,gearTier:20,level:90,iso8:{active:"raider",raider:10}},
  {id:"AbsorbingMan",activeYellow:6,activeRed:0,gearTier:19,level:90},
  ...Array.from({length:391},(_,index)=>({id:`FixtureCharacter${String(index+1).padStart(3,"0")}`,level:1,gearTier:1}))
];
let currentNamespace="a".repeat(64),currentConnected=true;
let xpFixtureEnabled=false;
let optimizerFixtureEnabled=false;
let holdOptimizerCostResponse=false,releaseOptimizerCostResponse=null;
const server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,"http://localhost").pathname;
  if(pathname==="/__test/incomplete"){incompleteEligibility=true;res.writeHead(204);res.end();return;}
  if(pathname==="/__test/profile"){const params=new URL(req.url,"http://localhost").searchParams;currentNamespace=params.get("namespace")||currentNamespace;currentConnected=params.get("connected")!=="false";res.writeHead(204);res.end();return;}
  if(pathname==="/__test/roster"){const params=new URL(req.url,"http://localhost").searchParams;failRoster=params.get("missing")==="true";res.writeHead(204);res.end();return;}
  if(pathname==="/__test/optimizer"){const params=new URL(req.url,"http://localhost").searchParams;optimizerFixtureEnabled=params.get("enabled")==="true";holdOptimizerCostResponse=params.get("holdCosts")==="true";res.writeHead(204);res.end();return;}
  if(pathname==="/__test/release-optimizer-costs"){holdOptimizerCostResponse=false;releaseOptimizerCostResponse?.();releaseOptimizerCostResponse=null;res.writeHead(204);res.end();return;}
  if(pathname==="/__test/upgrade-costs"){failUpgradeCostCount=Number(new URL(req.url,"http://localhost").searchParams.get("failCount"))||0;res.writeHead(204);res.end();return;}
  if(pathname.startsWith("/admin/api/event-planner")){
    const params=new URL(req.url,"http://localhost").searchParams,resource=params.get("resource");
    if(resource==="upgrade-costs")upgradeCostCalls.push({targets:params.get("targets")});
    else apiCalls.push({resource,lang:params.get("lang"),itemType:params.get("itemType"),eventId:params.get("eventId"),refresh:params.get("refresh")});
    let body;
    if(resource==="status")body=currentConnected?{status:"connected",storageNamespace:currentNamespace,scopes:["m3p.f.pr.act","m3p.f.pr.ros","m3p.f.pr.inv"]}:{status:"disconnected",reason:"session-revoked"};
    else if(resource==="character-names")body={status:"ok",source:"verified-r2-game-archive",total:2,characters:[
      {id:"CaptainAmerica",nameEn:"Captain America"},{id:"AbsorbingMan",nameEn:"Absorbing Man",yellowStarShardItemId:"SHARD_ABSORBING_MAN"}]};
    else if(!currentConnected){res.writeHead(403,{"Content-Type":"application/json"});res.end(JSON.stringify({error:"disconnected"}));return;}
    else if(resource==="events"&&failEvents){res.writeHead(502,{"Content-Type":"application/json"});res.end(JSON.stringify({error:"provider-error",upstreamStatus:502,diagnostic:{endpoint:"/player/v1/events",httpStatus:502,providerCode:"event-list-unavailable",error:"provider-error",lang:params.get("lang"),page:1}}));return;}
    else if(resource==="events")body=optimizerFixtureEnabled?{status:"ok",data:params.get("lang")==="fr"?optimizerEventsFr:optimizerEventsEn}:
      {status:"ok",data:[...privateById.values()].map(item=>
        xpFixtureEnabled&&item.id===enEvent.id?(params.get("lang")==="fr"?xpEventFr:xpEventEn):
          item.id===enEvent.id&&params.get("lang")==="fr"?frEvent:
            item.id===commandFeeder.id&&params.get("lang")==="fr"?commandFeederFr:item)};
    else if(resource==="roster"&&failRoster){res.writeHead(503,{"Content-Type":"application/json"});res.end(JSON.stringify({error:"provider-error",diagnostic:{error:"temporary-roster-read-failed"}}));return;}
    else if(resource==="roster")body={status:"ok",retrievedAt:new Date().toISOString(),data:optimizerFixtureEnabled?
      [{id:"CaptainAmerica",activeYellow:7,activeRed:0,gearTier:20,level:90,iso8:{active:"raider",raider:10}}]:productionRoster()};
    else if(resource==="upgrade-costs"&&failUpgradeCostCount>0){failUpgradeCostCount--;res.writeHead(503,{"Content-Type":"application/json"});res.end(JSON.stringify({error:"provider-error",diagnostic:{error:"temporary-cost-read-failed"}}));return;}
    else if(resource==="upgrade-costs")body={status:"ok",source:"verified-r2-game-archive",retrievedAt:new Date().toISOString(),results:JSON.parse(params.get("targets")||"[]").map(target=>optimizerFixtureEnabled&&target.kind==="gearTier"?{...target,status:"known",costQuality:"exact",costScope:"complete-tier-recipes",costs:[{itemId:"MAT_UPGRADE_TEST",quantity:1}],prerequisite:{status:"met"},storedAt:new Date().toISOString()}:target.kind==="level"?{...target,status:"known",costQuality:"verified-upper-bound",costScope:"level-xp-and-training-modules",xpRange:{minimum:1771,maximum:1800},xpRoute:{moduleId:"CONSUMABLE_XPLVL20",moduleCount:36,xpGranted:1800,goldPerModule:315},costs:[{itemId:"CONSUMABLE_XPLVL20",quantity:36},{itemId:"SC",quantity:11340}],alternatives:[{xpPerModule:50,moduleId:"CONSUMABLE_XPLVL20",goldPerModule:315},{xpPerModule:200,moduleId:"CONSUMABLE_XPLVL40",goldPerModule:1250},{xpPerModule:800,moduleId:"CONSUMABLE_XPLVL60",goldPerModule:5000},{xpPerModule:1600,moduleId:"CONSUMABLE_XPLVL80",goldPerModule:10000}],storedAt:new Date().toISOString()}:{...target,status:"known",costQuality:target.kind==="gearTier"?"verified-upper-bound":target.kind==="yellowStars"?"partial":"exact",costScope:target.kind==="iso"?"combat-class-only":"complete-tier-recipes",costs:target.kind==="yellowStars"?[{itemId:"SC",quantity:1000}]:[{itemId:"MAT_UPGRADE_TEST",quantity:3},{itemId:"MAT_UPGRADE_UNKNOWN",quantity:1}],...(target.kind==="yellowStars"?{shardRange:{minimum:0,maximum:100}}:{}),storedAt:new Date().toISOString()})};
    else if(resource==="inventory")body={status:"ok",retrievedAt:new Date().toISOString(),upstream:{asOf:"inventory-test"},data:params.get("itemType")==="SHARD"?[{item:"SHARD_ABSORBING_MAN",quantity:25}]:params.get("itemType")==="ISOITEM"?[{item:"ISO8-TIER-0-CURRENCY",quantity:0},{item:"ISO8-TIER-1-A-CURRENCY",quantity:125},{item:"ISOITEM_ORANGE_BLASTER_HEALTH_16",quantity:16},{item:"ISOITEM_ORANGE_BLASTER_DAMAGE_16",quantity:26},{item:"ISOITEM_ORANGE_BLASTER_ARMOR_16",quantity:17},{item:"ISOITEM_ORANGE_BLASTER_FOCUS_16",quantity:42},{item:"ISOITEM_ORANGE_BLASTER_RESIST_16",quantity:16}]:[{item:"SC",quantity:0},{item:"CONSUMABLE_XPLVL80",quantity:24},{item:"MAT_UPGRADE_TEST",quantity:2},{item:"UNMAPPED_ITEM",name:"English Technical Name",icon:art}]};
    else if(resource==="detail"){await new Promise(resolve=>setTimeout(resolve,180));const id=params.get("eventId"),item=detailsById.get(id)||privateById.get(id)||enEvent;body={status:"ok",data:
      optimizerFixtureEnabled?(params.get("lang")==="fr"?optimizerEventsFr:optimizerEventsEn).find(event=>event.id===id)||item:
        xpFixtureEnabled&&id===enEvent.id?(params.get("lang")==="fr"?xpEventFr:xpEventEn):item.id===enEvent.id&&params.get("lang")==="fr"?frEvent:item};}
    else {res.writeHead(400);res.end("{}");return;}
    if(resource==="events"&&body.status==="ok"){
      body.resource="events";body.retrievedAt=new Date().toISOString();
      body.upstream={pages:1,total:body.data.length,totalVerified:!incompleteEligibility};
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
  page.on("pageerror",error=>runtimeErrors.push(error.message));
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
      {id:"AbsorbingMan",nameKey:"Homme-absorbant",nameEn:null,nameFr:null,portraitUrl:art,player_Character:true}
    ];
    else if(url.endsWith("dd-character-traits.json"))body={characters:{CaptainAmerica:["Avenger"]}};
    else if(url.endsWith("evenements-snapshot.json"))body=optimizerFixtureEnabled?{...snapshot,events:optimizerEventsFr,pages:1}:snapshot;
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
  if(process.env.LIVE_LOSP_STYLES!=="1"){
    await page.route("https://keryas777.github.io/msf/style.css*",route=>route.fulfill({status:200,contentType:"text/css",body:":root{--text:#eee;--muted:#aaa;--muted2:#888;--border:#444;--panel:#181818;--panel2:#222;--shadow:none;--toggle-on-bg:#292929}"}));
    await page.route("https://keryas777.github.io/msf/evenements.css*",route=>route.fulfill({status:200,contentType:"text/css",body:".ev-page{display:flex;flex-direction:column;width:100%;max-width:800px}.ev-overview{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}.ev-stat{display:flex;flex-direction:column}.ev-card{display:flex}.ev-cover{position:relative;flex:0 0 100px;min-height:135px}.ev-card-copy{flex:1;min-width:0}.ev-card h3{overflow-wrap:anywhere}.ev-section{display:flex;flex-direction:column}"}));
  }
  await page.route("https://keryas777.github.io/msf/HeaderObjectifs.webp",route=>route.fulfill({status:200,contentType:"image/gif",body:Buffer.from("R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=","base64")}));
  await page.route("https://assets.marvelstrikeforce.com/**",route=>route.fulfill({status:200,contentType:"image/gif",body:Buffer.from("R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=","base64")}));
  await page.goto(`http://127.0.0.1:${address.port}/admin/events-planner?eventId=a74451b429bea59562612925`,{waitUntil:"networkidle"});
  assert.equal(externalResourceCatalogRequests,0,`${browserName} resource catalog loads from the Worker assets, not unpublished MSF Pages`);
  await page.locator(".planner-event-card").first().waitFor({state:"attached"});
    assert.equal(await page.locator(".planner-event-card").count(),6,`${browserName} current filter matches the LoSP catalog and excludes both matched and unmatched feeders`);
  await page.locator('.planner-event-card[data-event-id="a74451b429bea59562612925"] .event-card__progress').getByText("10 / 20 pts",{exact:true}).waitFor({state:"attached"});
  await page.locator('.planner-event-card[data-event-id="88e0be38efa67c8eee0e642a"] .event-card__progress').getByText("Palier 1 · 100 pts",{exact:true}).waitFor({state:"attached"});
  const commandProgressCard=page.locator('.planner-event-card[data-event-id="88e0be38efa67c8eee0e642a"] .event-card__progress');
  await commandProgressCard.locator('[role="progressbar"][aria-label="Progression du poste de commandement"]').waitFor({state:"attached"});
  assert.equal(await page.getByRole("tab",{name:"Mon inventaire"}).count(),1);
  assert.equal(await page.getByText("Recalculer les relevés Maddoxx",{exact:true}).count(),0);
  assert.equal(await page.getByText("Passe de combat",{exact:true}).count(),0);
  assert.equal(await page.getByText("Jalon passé",{exact:true}).count(),0);
  assert.equal(await page.getByText("First S.T.R.I.K.E.",{exact:true}).count(),0);
  await page.locator("#selected-event h2").filter({hasText:"Événement de test"}).waitFor();
  await page.waitForTimeout(250);
  await page.locator("#selected-event").getByText(/Homme-absorbant/).first().waitFor();
  await page.locator("#selected-event").getByText("Borne haute vérifiée",{exact:false}).waitFor();
  await page.locator("#selected-event details.upgrade-cost").filter({hasText:"Fragments jaunes restants selon l’inventaire personnel : 75."}).waitFor();
  assert.ok(await page.locator("#selected-event details.upgrade-cost").filter({hasText:"75 · Fragments · Homme-absorbant"}).count()>0,
    `${browserName} uses the current shard count with the official character-item mapping`);
  assert.deepEqual(upgradeResponses.map(({status})=>status),[200],browserName+" archived upgrade costs return successfully and render in the planner");
  assert.equal(upgradeCostCalls.length,1,`${browserName} gear-upgrade estimates use the archived game-data route once per target`);
  assert.equal(await page.locator("#selected-event").getByText(/Stock partiellement inconnu/).count(),1,`${browserName} missing inventory components remain unknown instead of zero`);
  const gearCostDetails=page.locator("#selected-event details.upgrade-cost").first();
  await gearCostDetails.locator("summary").click();
  const manualGearInput=gearCostDetails.locator('input[data-stock-item-id="MAT_UPGRADE_UNKNOWN"]');
  await manualGearInput.fill("1");
  await manualGearInput.press("Tab");
  await page.locator("#selected-event").getByText(/Stock partiellement inconnu/).waitFor({state:"detached"});
  assert.equal(await page.locator("#selected-event").getByText(/Le stock est inférieur à la recette complète/).count(),1,`${browserName} does not claim exact remaining gear costs without installed-slot data`);
  assert.equal((await page.locator("#selected-event").innerText()).includes("MAT_UPGRADE_UNKNOWN"),false,`${browserName} raw gear item IDs stay hidden`);
  const savedGearState=await page.evaluate(()=>JSON.parse(localStorage.getItem("losp-event-planner-v1:"+"a".repeat(64))||"{}"));
  assert.equal(Object.hasOwn(savedGearState,"manualGearStock"),false,`${browserName} manual gear quantities are not persisted in browser storage`);

  assert.equal(await page.locator("#event-list-view").isHidden(),true,`${browserName} direct eventId link opens the matching event fiche`);
  assert.deepEqual(apiCalls.filter(call=>call.resource==="detail").map(({eventId,lang})=>({eventId,lang})).sort((a,b)=>a.lang.localeCompare(b.lang)),
    [{eventId:"a74451b429bea59562612925",lang:"en"},{eventId:"a74451b429bea59562612925",lang:"fr"}],`${browserName} opening an ordinary milestone loads both analysis and display details once`);
  assert.equal(apiCalls.filter(call=>call.resource==="events"&&call.lang==="en").length,1,`${browserName} loads one English scoring source for objective classification`);
  assert.deepEqual(apiCalls.filter(call=>call.resource==="events").map(call=>call.lang).sort(),["en","fr"],`${browserName} loads each event language once`);
  assert.ok(apiCalls.filter(call=>call.resource==="roster").every(call=>call.lang==="fr"),`${browserName} roster is only addressed in French`);
  await page.getByRole("tab",{name:"Objectifs"}).click();
  assert.ok(await page.locator("#objectives-view").getByText("Captain America",{exact:false}).count()>0,`${browserName} English scoring actions are evaluated against the personal roster`);
  const loginGroup=page.locator("#objectives-view details.objective-group").filter({hasText:/4 connexions restantes ·/}).first();
  if(!(await loginGroup.evaluate(group=>group.open)))await loginGroup.locator("summary").click();
  await loginGroup.locator(".row-detail:visible").filter({hasText:/4 connexions restantes · \d+ réinitialisations? avant la fin/}).waitFor();
  assert.equal(await page.locator("#selected-event").getByText(/Lignes non analysées ·/).count(),1,`${browserName} keeps the single unsupported English source line visible for review`);
  await page.getByRole("tab",{name:"Événements"}).click();
  await page.locator(`#selected-event button[data-action="back-list"]`).click();
  await page.locator('[data-event-filter="upcoming"]').click();
  await page.locator('.planner-event-card[data-event-id="246a83b26c71f5fd11630550"]').waitFor();
  assert.equal(await page.locator(".planner-event-card").count(),1,`${browserName} upcoming filter shows personal events starting later`);
  await page.locator('[data-event-filter="past"]').click();
  await page.locator('.planner-event-card[data-event-id="931826e2faa6b87c1ee21973"]').waitFor();
  assert.equal(await page.locator(".planner-event-card").count(),1,`${browserName} completed-period filter shows ended events`);
  await page.locator('[data-event-filter="all"]').click();
  assert.equal(await page.locator(".planner-event-card").count(),8,`${browserName} all-period filter includes only LoSP-approved current, upcoming and past events`);
  await page.locator('[data-event-filter="current"]').click();
  assert.equal(await page.locator(".planner-event-card").count(),6,`${browserName} can return to the LoSP-filtered current-event list`);
  const detailCallsBeforeFilteredLink=apiCalls.filter(call=>call.resource==="detail").length;
  await page.goto(`http://127.0.0.1:${address.port}/admin/events-planner?eventId=246a83b26c71f5fd11630550`,{waitUntil:"networkidle"});
  await page.getByText("Cet événement ne figure pas dans le calendrier LoSP actif ou est ignoré.",{exact:false}).waitFor();
  assert.equal(apiCalls.filter(call=>call.resource==="detail").length,detailCallsBeforeFilteredLink,`${browserName} filtered event deep links never fetch personal details`);
  await page.goto(`http://127.0.0.1:${address.port}/admin/events-planner`,{waitUntil:"networkidle"});
  await page.locator(".planner-event-card").first().waitFor();
  await page.locator('.planner-event-card[data-event-id="a74451b429bea59562612925"] .event-card__progress').getByText("10 / 20 pts",{exact:true}).waitFor();
  await page.locator('.planner-event-card[data-event-id="88e0be38efa67c8eee0e642a"] .event-card__progress').getByText("Palier 1 · 100 pts",{exact:true}).waitFor();
  await page.locator('.planner-event-card[data-event-id="88e0be38efa67c8eee0e642a"] .event-card__progress').getByRole("progressbar",{name:"Progression du poste de commandement"}).waitFor();
  const callsBeforeTabChanges=apiCalls.length,upgradeCostsBeforeTabChanges=upgradeCostCalls.length;
  await page.getByRole("tab",{name:"Objectifs"}).click();
  await page.getByRole("tab",{name:"Planifier"}).click();
  await page.getByText("Sélectionne un événement pour afficher ton plan.",{exact:true}).waitFor();
  assert.equal(await page.locator("#plan-view .warning").count(),0,`${browserName} an unselected plan is an invitation, not an event-data error`);
  await page.getByRole("tab",{name:"Mon inventaire"}).click();
  await page.getByRole("tab",{name:"Événements"}).click();
  assert.equal(apiCalls.length,callsBeforeTabChanges,`${browserName} changing tabs does not repeat personal reads`);
  assert.equal(upgradeCostCalls.length,upgradeCostsBeforeTabChanges,`${browserName} changing tabs does not repeat archived cost reads`);
  await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
  const selectButton=page.locator('button[data-action="select"][data-event-id="a74451b429bea59562612925"]');
  await selectButton.scrollIntoViewIfNeeded();
  const savedScroll=await page.evaluate(()=>window.scrollY);
  const savedHeight=await page.evaluate(()=>document.documentElement.scrollHeight);
  await selectButton.click();
  await page.locator("#selected-event").waitFor({state:"visible"});
  await page.locator("#selected-event h2").filter({hasText:"Événement de test"}).waitFor();
  const completedObjectives=page.locator("#selected-event details.completed-objectives");
  await completedObjectives.locator("summary").getByText(/Consulter les \d+ objectifs terminés/).waitFor();
  await completedObjectives.locator("summary").click();
  await completedObjectives.getByText("Terminé confirmé").first().waitFor();
  await page.locator("#selected-event").getByText("Faisable gratuitement").first().waitFor();
  await page.locator("#selected-event").getByText(/Objectif associé au Passe Premium/).first().waitFor();
  await page.locator("#selected-event").getByText("Palier visé : 2",{exact:true}).first().waitFor();
  await page.locator("#selected-event").getByText("Classement : #128",{exact:true}).first().waitFor();
  assert.equal(await page.locator("#selected-event .event-locations").count(),0,`${browserName} an event without a LoSP location hint does not display an invented location`);
  await page.locator("#selected-event").getByText("Récompenses réclamables dans le jeu.",{exact:true}).waitFor();
  const eventDescription=page.locator("#selected-event details.event-description");
  await eventDescription.locator("summary").click();
  await eventDescription.getByText("Détails principaux",{exact:true}).waitFor();
  await eventDescription.getByText("Détails contextuels",{exact:true}).waitFor();
  await page.locator("#selected-event .event-uncapped-sources").getByText("Sources de points sans plafond",{exact:true}).waitFor();
  await page.locator("#selected-event .event-uncapped-sources").getByText("+50 pts",{exact:true}).waitFor();
  const unknownObjectives=page.locator("#selected-event details.panel-card").filter({has:page.getByText(/Lignes non analysées/)}).first();
  await unknownObjectives.locator("summary").getByText(/Lignes non analysées/).waitFor();
  await unknownObjectives.locator("summary").click();
  await unknownObjectives.getByText("À analyser · libellé original : Gather cosmic seals",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Planifier cet événement"}).click();
  await page.getByRole("heading",{name:"Événement planifié"}).waitFor();
  await page.locator(".shared-upgrade-recommendation").first().waitFor();
  assert.equal(await page.locator(".shared-upgrade-recommendation").first().evaluate(node=>getComputedStyle(node).display),"grid",
    `${browserName} shared recommendations use a wrapping mobile grid`);
  assert.equal(await page.locator("#plan-event-name").textContent(),"Événement de test");
  await page.getByRole("progressbar",{name:"Progression vers le palier 2"}).waitFor();
  await page.getByText("Potentiel théorique · coût ou stock inconnu",{exact:true}).waitFor();
  await page.getByText(/Stock inconnu pour/).waitFor();
  await page.getByText(/Coût estimé : 3 · Composant d’équipement/).waitFor();
  await page.getByText(/Le stock est inférieur à la recette complète/).waitFor();
  assert.equal(await page.locator("#plan-view").getByText(/MAT_UPGRADE_/).count(),0,browserName+" raw game material IDs stay out of the planner");
  assert.equal(await page.locator("#selected-event").getByText(/MAT_UPGRADE_/).count(),0,browserName+" raw game material IDs stay out of the event details");
  assert.equal(await page.locator("#plan-view").getByText("Atteignable avec les données connues",{exact:true}).count(),0,
    `${browserName} must not mark a tier attainable when the required resource is absent`);
  await page.getByRole("button",{name:"Retour à la fiche"}).click();
  await page.getByRole("button",{name:/Liste des événements/}).waitFor();
  await page.getByRole("button",{name:/Liste des événements/}).click();
  await page.waitForTimeout(60);
  const returnedScroll=await page.evaluate(()=>window.scrollY);
  const returnedHeight=await page.evaluate(()=>document.documentElement.scrollHeight);
  assert.ok(Math.abs(returnedScroll-savedScroll)<=2,`${browserName} list scroll position restored (${savedScroll} → ${returnedScroll}; height ${savedHeight} → ${returnedHeight})`);
  await page.locator('button[data-action="skip"][data-event-id="e932c0e0883c982a3d676908"]').click();
  await page.locator(".skipped-wrap summary").click();
  await page.locator("#skipped-list").getByText("Campagne de test").waitFor();
  await page.locator('#skipped-list button[data-action="restore"][data-event-id="e932c0e0883c982a3d676908"]').click();
  assert.equal(await page.locator(".planner-event-card").count(),6,`${browserName} skipped event restored with one grouped command-center wrapper`);
  const widthChecks={};
  const checkMobileWidths=async tabName=>{
    widthChecks[tabName]=[];
    for(const viewportWidth of [320,360,390,430]){
      await page.setViewportSize({width:viewportWidth,height:844});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())));
      const metrics=await page.evaluate(()=>{
        const client=document.documentElement.clientWidth,scroll=document.documentElement.scrollWidth;
        const overflow=[...document.querySelectorAll("*")].map(node=>{
          const rect=node.getBoundingClientRect(),computed=getComputedStyle(node);
          return {tag:node.tagName,id:node.id,className:typeof node.className==="string"?node.className:"",
            left:Math.round(rect.left),right:Math.round(rect.right),width:Math.round(rect.width),
            scrollWidth:node.scrollWidth,clientWidth:node.clientWidth,overflowX:computed.overflowX};
        }).filter(item=>(item.right>client+1||item.left< -1)&&item.scrollWidth>item.clientWidth+1)
          .sort((a,b)=>b.right-a.right).slice(0,12);
        return {scroll,client,overflow};
      });
      widthChecks[tabName].push({viewportWidth,...metrics});
      assert.ok(metrics.scroll<=metrics.client+1,`horizontal overflow on ${browserName} in ${tabName} at ${viewportWidth}px: ${JSON.stringify(metrics)}`);
    }
    await page.setViewportSize({width:390,height:844});
  };
  const capture=async name=>{if(captureScreenshots)await page.screenshot({path:resolve("artifacts","planner-tabs",`${browserName}-${name}.png`),fullPage:true});};
  await page.getByRole("tab",{name:"Événements"}).click();
  await page.locator("#panel-events").waitFor({state:"visible"});await checkMobileWidths("Événements");await capture("evenements");
  assert.equal(await page.locator('.planner-event-card[data-event-id="0b3e34b39cdbe49792662ba9"]').count(),0,
    `${browserName} an unmatched feeder remains excluded like the LoSP reference app`);
  assert.equal(await page.locator('.planner-event-card[data-event-id="dc18525de31afbbcfe817764"]').count(),0,
    `${browserName} command-center objectives are nested under their wrapper instead of duplicated in the event list`);
  await page.locator('button[data-action="select"][data-event-id="88e0be38efa67c8eee0e642a"]').click();
  await page.locator("#selected-event h2").filter({hasText:"Poste de commandement de test"}).waitFor();
  await page.getByRole("heading",{name:"Séries d’objectifs en cours"}).waitFor();
  await page.locator("#selected-event .cc-parent-summary").getByText("100 points de phase",{exact:false}).waitFor();
  await page.locator("#selected-event .cc-parent-summary").getByText(/Points potentiels du poste indisponibles tant qu’un compteur/).waitFor();
  await page.locator("#selected-event .cc-mission-card").getByText(/0\/2 ligne\(s\) terminée\(s\) confirmée\(s\) · 1 progression\(s\) inconnue\(s\)/).waitFor();
  await page.locator("#selected-event .cc-mission-card").getByText("1 objectif(s) faisable(s) sur 2",{exact:false}).waitFor();
  assert.ok(await page.locator("#selected-event .cc-mission-card .cc-line__points").filter({hasText:"+5 points de phase"}).count()>0,
    `${browserName} feeder reward tiers expose their phase-point values`);
  const unknownLoginLine=page.locator("#selected-event .cc-mission-card .cc-line").filter({hasText:"Connexion quotidienne"}).first();
  await unknownLoginLine.locator(".cc-line__label").getByText("Connexion quotidienne",{exact:true}).waitFor();
  await unknownLoginLine.locator(".cc-line__progress").getByText("Progression inconnue",{exact:true}).waitFor();
  const commandDetails=()=>apiCalls.filter(call=>call.resource==="detail"&&["dc18525de31afbbcfe817764","88e0be38efa67c8eee0e642a"].includes(call.eventId));
  assert.deepEqual(commandDetails().map(({eventId,lang})=>({eventId,lang})).sort((a,b)=>a.eventId.localeCompare(b.eventId)),
    [{eventId:"88e0be38efa67c8eee0e642a",lang:"en"},{eventId:"88e0be38efa67c8eee0e642a",lang:"fr"},{eventId:"dc18525de31afbbcfe817764",lang:"en"},{eventId:"dc18525de31afbbcfe817764",lang:"fr"}],`${browserName} opening the parent loads both-language details for the parent and active feeder`);
  await page.locator('#selected-event button[data-action="select-feeder"][data-event-id="dc18525de31afbbcfe817764"]').click();
  await page.locator("#selected-event h2").filter({hasText:"Poste de commandement de test"}).waitFor();
  const detailCalls=commandDetails();
  assert.deepEqual(detailCalls.map(({eventId,lang})=>({eventId,lang})).sort((a,b)=>a.eventId.localeCompare(b.eventId)),
    [{eventId:"88e0be38efa67c8eee0e642a",lang:"en"},{eventId:"88e0be38efa67c8eee0e642a",lang:"fr"},{eventId:"dc18525de31afbbcfe817764",lang:"en"},{eventId:"dc18525de31afbbcfe817764",lang:"fr"}],`${browserName} the individual series view reuses the parent-loaded detail`);
  await page.locator('#selected-event button[data-action="back-list"]').click();
  await page.locator('button[data-action="select"][data-event-id="88e0be38efa67c8eee0e642a"]').click();
  await page.locator('#selected-event button[data-action="select-feeder"][data-event-id="dc18525de31afbbcfe817764"]').click();
  assert.equal(commandDetails().length,4,`${browserName} reopening the same command-center series does not request details again`);
  await page.locator('#selected-event button[data-action="back-list"]').click();
  await checkMobileWidths("Poste de commandement");await capture("poste-commandement");
  await page.locator('button[data-action="select"][data-event-id="e932c0e0883c982a3d676908"]').click();
  await page.locator("#selected-event h2").filter({hasText:"Campagne de test"}).waitFor();
  await page.locator("#selected-event details.event-data > summary").getByText("Détails de l’événement",{exact:true}).click();
  await page.locator("#selected-event").getByText("Bonus de campagne accessible",{exact:true}).waitFor();
  assert.equal(apiCalls.filter(call=>call.resource==="detail"&&call.eventId==="e932c0e0883c982a3d676908"&&call.lang==="fr").length,1,
    `${browserName} a selected episodic event loads and presents its original nested data once`);
  await page.locator('#selected-event button[data-action="back-list"]').click();
  await page.locator('button[data-action="select"][data-event-id="4dfae357c24f3f7e1c96c540"]').click();
  await page.locator("#selected-event h2").filter({hasText:"Jalon à vérifier"}).waitFor();
  await page.locator("#selected-event").getByText("Données de calcul des points insuffisantes.",{exact:false}).waitFor();
  const unknownEventDescription=page.locator("#selected-event details.event-description");
  await unknownEventDescription.locator("summary").click();
  await unknownEventDescription.getByText("Description détaillée du jalon à vérifier.",{exact:true}).waitFor();
  const unknownMilestoneDetails=page.locator("#selected-event details.event-source-details");
  await unknownMilestoneDetails.locator("summary").getByText("Paliers et sources de points",{exact:true}).click();
  await unknownMilestoneDetails.locator("details.event-bracket-details > summary").getByText("Objectifs",{exact:true}).click();
  await page.locator("#selected-event .event-bracket-details .row-detail").filter({hasText:"Valeur d’objectif non publiée"}).waitFor();
  assert.equal(apiCalls.filter(call=>call.resource==="detail"&&call.eventId==="4dfae357c24f3f7e1c96c540"&&call.lang==="fr").length,1,
    `${browserName} an unanalysable milestone still loads and presents its source details without inventing a score`);
  await page.locator('#selected-event button[data-action="back-list"]').click();
  assert.equal(await page.locator('.planner-event-card[data-event-id="af1f446d9d50a8e84ab21487"]').count(),0,`${browserName} ordinary Blitz is excluded by the LoSP calendar rules`);
  assert.equal(await page.locator('.planner-event-card[data-event-id="ac28cd3e56f0645c55d9873f"]').count(),0,`${browserName} unknown event types are excluded by the LoSP calendar rules`);
  assert.equal(await page.locator('.planner-event-card[data-event-id="4dfae357c24f3f7e1c96c540"]').count(),1,`${browserName} an official milestone with artwork remains selectable even when its scoring is incomplete`);
  await page.locator('button[data-action="select"][data-event-id="a74451b429bea59562612925"]').click();
  await page.locator("#selected-event h2").filter({hasText:"Événement de test"}).waitFor();
  await page.getByRole("tab",{name:"Objectifs"}).click();
  await page.locator("#objectives-view .objective-group").first().waitFor();
  await page.locator("#objectives-view .objective-group-summary").getByText("Nom français de test",{exact:true}).waitFor();
  const loginObjective=page.locator("#objectives-view").getByText("Connexion quotidienne",{exact:true}).first();
  if(!(await loginObjective.isVisible()))await page.locator("#objectives-view .objective-completed-summary").first().click();
  await loginObjective.waitFor();
  const unknownProgressRow=page.locator("#objectives-view .action-row").filter({hasText:"Progression : données indisponibles"}).first();
  await unknownProgressRow.waitFor();
  await unknownProgressRow.getByText(/7\/8 étoiles jaunes/).waitFor();
  assert.equal(await unknownProgressRow.getByRole("progressbar").count(),0,`${browserName} unknown objective progress is not rendered as a zero-valued bar`);
  assert.equal(await page.locator("#objectives-view .objective-group-portrait").count(),2,`${browserName} objectives share one portrait per character group`);
  await page.locator("#objectives-view details").evaluateAll(details=>details.forEach(detail=>{detail.open=true;}));
  await page.locator("#objectives-view [role=progressbar]").first().waitFor();await checkMobileWidths("Objectifs");await capture("objectifs");
  await page.getByRole("tab",{name:"Planifier"}).click();
  await page.getByRole("heading",{name:"Événement planifié"}).waitFor();await checkMobileWidths("Planifier");await capture("planifier");
  await page.getByRole("tab",{name:"Mon inventaire"}).click();
  await page.getByRole("heading",{name:"Ressources MSF"}).waitFor();await checkMobileWidths("Mon inventaire");await capture("mon-inventaire");
  await page.locator(".inventory-quantity").filter({hasText:"0"}).first().waitFor();
  assert.equal(await page.locator(".inventory-technical").count(),0,`${browserName} player inventory contains no technical diagnostics`);
  assert.ok(await page.locator("#inventory-priority").getByText("Certaines quantités ne sont pas disponibles.",{exact:true}).count()>0,`${browserName} missing inventory quantities are summarized without being converted to zero`);
  assert.equal(await page.locator("#inventory-priority .inventory-quantity").filter({hasText:"Inconnue"}).count(),0,`${browserName} unavailable resource groups do not repeat one unknown label for every catalog entry`);
  assert.equal(await page.getByText("English Technical Name",{exact:true}).count(),0,`${browserName} raw English inventory names are not presented as French`);
  assert.equal(await page.locator("#inventory-priority .inventory-row").filter({hasText:"Module d’entraînement N4"}).count(),1,`${browserName} French module appears once in the player inventory`);
  assert.equal(await page.locator("#inventory-iso-matrix").getByText(/ISOITEM_/).count(),0,`${browserName} crystal identifiers stay out of the player matrix`);
  assert.equal(await page.locator("#panel-stock").getByText(/diagnostic|référentiel|non classifiés|identifiants reconnus/i).count(),0,`${browserName} player inventory contains no developer terminology`);
  assert.equal(await page.locator("#panel-stock").getByText(/ISOITEM_|CONSUMABLE_|Identifiant|Cache/i).count(),0,`${browserName} player inventory exposes no provider IDs or cache details`);
  await page.locator("#inventory-iso-matrix select[aria-label='Palier ISO-8 des cristaux']").selectOption("P4");
  await page.locator("#inventory-iso-matrix select[aria-label='Niveau des cristaux ISO-8']").selectOption("1");
  const isoRow=page.locator(".iso-matrix tbody tr").filter({hasText:"Tireur"});
  assert.deepEqual(await page.locator(".iso-matrix thead th").allTextContents(),["Classe","Vie","Dégâts","Armure","Focalisation","Résistance","Niveau accessible"]);
  assert.deepEqual(await page.locator(".iso-matrix tbody tr th").allTextContents(),["Cogneur","Tireur","Contrôleur","Protecteur","Soutien"]);
  assert.deepEqual(await isoRow.locator("td").evaluateAll(cells=>cells.map(cell=>cell.childNodes[0].textContent.trim())),["16","26","17","42","16","Niv. 16"],`${browserName} the owner-provided P4 level-1 matrix totals 117 crystals`);
  const matrixScroll=await page.locator(".iso-matrix-scroll").evaluate(element=>({scrollWidth:element.scrollWidth,clientWidth:element.clientWidth,firstColumn:getComputedStyle(element.querySelector("th:first-child")).position}));
  assert.ok(matrixScroll.scrollWidth>matrixScroll.clientWidth,`${browserName} ISO-8 matrix remains horizontally scrollable on mobile`);
  assert.equal(matrixScroll.firstColumn,"sticky",`${browserName} ISO-8 class names remain fixed during horizontal scroll`);
  await capture("matrice-iso-p4-n1");
  const stickyGeometry=await page.locator(".iso-matrix-scroll").evaluate(element=>{
    element.scrollLeft=element.scrollWidth;
    const outer=element.getBoundingClientRect(),first=element.querySelector("tbody th").getBoundingClientRect();
    return {outerLeft:outer.left,firstLeft:first.left,scrollLeft:element.scrollLeft};
  });
  assert.ok(stickyGeometry.scrollLeft>0,`${browserName} horizontal swipe reaches the remaining crystal categories`);
  assert.ok(Math.abs(stickyGeometry.outerLeft-stickyGeometry.firstLeft)<=1,`${browserName} class labels stay visible after swiping the ISO-8 matrix`);
  if(captureScreenshots)await page.locator(".iso-matrix-scroll").screenshot({path:resolve("artifacts","planner-tabs",`${browserName}-matrice-iso-p4-n1-apres-defilement.png`)});
  await page.locator(".iso-matrix-scroll").evaluate(element=>element.scrollLeft=0);
  await page.locator("#stock-view").getByRole("button",{name:"Enregistrer la déclaration"}).waitFor();
  const inventoryCallsBeforeRepaint=apiCalls.filter(call=>call.resource==="inventory").length;
  await page.getByRole("button",{name:"Réafficher l’inventaire"}).click();
  assert.equal(apiCalls.filter(call=>call.resource==="inventory").length,inventoryCallsBeforeRepaint,`${browserName} inventory repaint reuses the first read instead of requesting again`);
  const width=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
  assert.ok((await page.locator("#tab-events").getAttribute("class")).includes("ev-stat"));
  assert.equal(await page.getByText(/Roster personnel récupéré le/).count(),1,`${browserName} displays the direct roster retrieval time in French`);
  assert.deepEqual(consoleErrors,[],`${browserName} console errors before simulated provider failure`);
  await page.getByRole("tab",{name:"Mon inventaire"}).click();
  const manualInput=page.locator("#stock-view input[data-stock-key]").first();
  await manualInput.fill("12345");
  await page.locator('#stock-view button[data-action="save-stock"]').first().click();
  await page.getByRole("tab",{name:"Événements"}).click();
  await page.locator('#selected-event button[data-action="back-list"]').click();
  await page.locator("#event-list-view").waitFor({state:"visible"});
  await page.locator('button[data-action="skip"][data-event-id="e932c0e0883c982a3d676908"]').click();
  const shardCallsBeforeExplicitRefresh=apiCalls.filter(call=>call.resource==="inventory"&&call.itemType==="SHARD").length;
  const explicitShardResponse=page.waitForResponse(response=>{
    const url=new URL(response.url());
    return url.searchParams.get("resource")==="inventory"&&url.searchParams.get("itemType")==="SHARD";
  });
  await page.getByRole("button",{name:"Actualiser"}).click();
  await explicitShardResponse;
  await page.waitForFunction(()=>!document.getElementById("refresh")?.disabled);
  assert.equal(apiCalls.filter(call=>call.resource==="inventory"&&call.itemType==="SHARD").length,
    shardCallsBeforeExplicitRefresh+1,`${browserName} explicit overview refresh requests one fresh in-memory SHARD read`);
  await page.locator('#selected-event button[data-action="back-list"]').click();
  await page.locator("#event-list-view").waitFor({state:"visible"});
  const savedForA=await page.evaluate(()=>localStorage.getItem("losp-event-planner-v1:"+"a".repeat(64)));
  const parsedForA=JSON.parse(savedForA||"{}");
  assert.ok(savedForA?.includes("e932c0e0883c982a3d676908"),`${browserName} account A ignored event uses its session-scoped key`);
  assert.ok(Object.keys(parsedForA.stock||{}).length>0,`${browserName} account A manual stock is saved in its session-scoped key`);
  await page.evaluate(async()=>fetch("/__test/profile?namespace="+"b".repeat(64)));
  await page.getByRole("button",{name:"Actualiser"}).click();
  await page.locator('button[data-action="skip"][data-event-id="e932c0e0883c982a3d676908"]').waitFor();
  const savedForB=await page.evaluate(()=>localStorage.getItem("losp-event-planner-v1:"+"b".repeat(64)));
  const parsedForB=JSON.parse(savedForB||"{}");
  assert.ok(savedForB&&!savedForB.includes("e932c0e0883c982a3d676908"),`${browserName} switching accounts does not load account A ignored events`);
  assert.equal(Object.keys(parsedForB.stock||{}).length,0,`${browserName} switching accounts does not load account A manual stock`);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem("losp-event-planner-roster-session-v1:active-namespace")),"b".repeat(64),`${browserName} a roster snapshot is bound to the confirmed account namespace`);
  const eventsBeforeDisconnect=apiCalls.filter(call=>call.resource==="events").length;
  await page.evaluate(async()=>fetch("/__test/profile?connected=false"));
  await page.getByRole("button",{name:"Actualiser"}).click();
  await page.getByRole("link",{name:"Connecter mon compte MSF"}).waitFor();
  assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).some(key=>key.startsWith("losp-event-planner-roster-session-v1:"))),false,`${browserName} disconnect clears the session roster snapshot`);
  assert.equal(apiCalls.filter(call=>call.resource==="events").length,eventsBeforeDisconnect,`${browserName} disconnect triggers no additional personal event requests`);
  await page.evaluate(async()=>fetch("/__test/profile?namespace="+"c".repeat(64)+"&connected=true"));
  await page.getByRole("button",{name:"Actualiser"}).click();
  await page.waitForFunction(()=>!document.getElementById("refresh")?.disabled);
  await page.locator(".planner-event-card").first().waitFor();
  assert.ok(await page.evaluate(()=>Object.keys(localStorage).includes("losp-event-planner-v1:"+"a".repeat(64))),`${browserName} previous account preferences remain partitioned`);
  const rosterCallsBeforeMissingRefresh=apiCalls.filter(call=>call.resource==="roster").length;
  await page.evaluate(async()=>fetch("/__test/roster?missing=true"));
  await page.getByRole("tab",{name:"Événements"}).click();
  await page.getByRole("button",{name:"Actualiser"}).click();
  await page.waitForFunction(()=>!document.getElementById("refresh")?.disabled);
  await page.locator(".planner-event-card").first().waitFor();
  const fallbackConnection=await page.locator("#connection").innerText();
  assert.match(fallbackConnection,/Roster personnel conservé temporairement après une erreur de lecture/,
    browserName+" keeps the valid roster after a temporary read failure; connection="+fallbackConnection+
    "; rosterRequests="+JSON.stringify(apiCalls.filter(call=>call.resource==="roster")));
  assert.equal(apiCalls.filter(call=>call.resource==="roster").length,rosterCallsBeforeMissingRefresh+1,`${browserName} explicit refresh makes one same-origin roster request`);
  assert.equal(apiCalls.filter(call=>call.resource==="roster").at(-1).refresh,"1",`${browserName} explicit refresh bypasses only the short in-memory roster cache`);
  await page.locator('button[data-action="select"][data-event-id="a74451b429bea59562612925"]').click();
  await page.locator("#selected-event").getByText("Personnages : 393",{exact:true}).waitFor();
  await page.locator("#selected-event").getByText(/Les recommandations utilisent temporairement le dernier roster valide \(393 personnages\)/).waitFor();
  assert.ok(await page.locator("#selected-event").getByText("Captain America",{exact:false}).count()>0,`${browserName} recommendations remain available from the temporary same-account roster`);
  await page.getByRole("tab",{name:"Objectifs"}).click();
  await page.locator("#objectives-view").getByText("Captain America",{exact:false}).first().waitFor();
  await page.getByRole("tab",{name:"Planifier"}).click();
  await page.locator("#plan-view").getByText(/roster provisoire peut avoir changé/).first().waitFor();
  assert.equal(await page.getByText("Aucune ressource de stock n’est requise",{exact:true}).count(),0,`${browserName} stale roster is never misrepresented as a zero-resource plan`);
  assert.equal(await page.locator(".planner-diagnostic").count(),0,`${browserName} unavailable roster exposes no technical diagnostic in the player view`);
  const sessionSnapshot=await page.evaluate(()=>{
    const active=sessionStorage.getItem("losp-event-planner-roster-session-v1:active-namespace");
    const payload=JSON.parse(sessionStorage.getItem("losp-event-planner-roster-session-v1:"+active)||"null");
    return {active,length:payload?.roster?.length,hasPlayerId:payload?.roster?.some(row=>Object.hasOwn(row,"playerId")||Object.hasOwn(row,"accountId"))};
  });
  assert.deepEqual(sessionSnapshot,{active:"c".repeat(64),length:393,hasPlayerId:false},`${browserName} reload snapshot contains only the normalized roster for the current account`);
  await page.evaluate(()=>{
    const key="losp-event-planner-roster-session-v1:active-namespace",active=sessionStorage.getItem(key),snapshotKey="losp-event-planner-roster-session-v1:"+active;
    const payload=JSON.parse(sessionStorage.getItem(snapshotKey));payload.retrievedAt=new Date(Date.now()-6*60*1000).toISOString();sessionStorage.setItem(snapshotKey,JSON.stringify(payload));
  });
  await page.goto(`http://127.0.0.1:${address.port}/admin/events-planner?eventId=a74451b429bea59562612925`,{waitUntil:"networkidle"});
  await page.locator("#selected-event").getByText("Personnages : 393",{exact:true}).waitFor();
  await page.locator("#connection").getByText(/Roster personnel conservé temporairement/).waitFor();
  assert.ok(await page.locator("#selected-event").getByText("Captain America",{exact:false}).count()>0,`${browserName} a page reload after the five-minute Worker cache window keeps same-session analysis coherent`);
  await page.evaluate(()=>{
    const active=sessionStorage.getItem("losp-event-planner-roster-session-v1:active-namespace"),key="losp-event-planner-roster-session-v1:"+active;
    const payload=JSON.parse(sessionStorage.getItem(key));payload.retrievedAt=new Date(Date.now()-16*60*1000).toISOString();sessionStorage.setItem(key,JSON.stringify(payload));
  });
  await page.goto(`http://127.0.0.1:${address.port}/admin/events-planner?eventId=a74451b429bea59562612925`,{waitUntil:"networkidle"});
  await page.locator("#selected-event").getByText("Personnages : indisponible",{exact:true}).waitFor();
  assert.equal(await page.locator("#connection").getByText(/conservé temporairement/).count(),0,`${browserName} a roster older than the bounded session freshness window is not reused`);
  await page.evaluate(async()=>fetch("/__test/roster?missing=false"));
  await page.locator('#selected-event button[data-action="back-list"]').click();
  await page.locator("#event-list-view").waitFor({state:"visible"});
  const refreshControl=await page.locator("#refresh").evaluate(button=>({
    hidden:button.hidden,display:getComputedStyle(button).display,visibility:getComputedStyle(button).visibility,
    parentHidden:button.closest("#event-list-view")?.hidden,disabled:button.disabled,text:button.textContent.trim()
  }));
  assert.equal(refreshControl.hidden,false,browserName+" explicit refresh remains available after returning from an event");
  assert.equal(refreshControl.parentHidden,false,browserName+" refresh control is inside the visible event list");
  await page.locator("#refresh").click();
  await page.waitForFunction(()=>!document.getElementById("refresh")?.disabled);
  await page.locator("#connection").getByText(/Roster personnel récupéré/).waitFor();
  assert.equal(await page.locator("#connection").getByText(/conservé temporairement après une erreur/).count(),0,`${browserName} a successful read replaces the stale roster and clears its warning`);
  failEvents=true;
  await page.evaluate(async()=>fetch("/__test/profile?namespace="+"d".repeat(64)));
  await page.locator('#selected-event button[data-action="back-list"]').click();
  await page.locator("#event-list-view").waitFor({state:"visible"});
  await page.getByRole("button",{name:"Actualiser"}).click();
  await page.waitForFunction(()=>!document.getElementById("refresh")?.disabled);
  await page.getByText("Les événements ne sont pas disponibles pour le moment.",{exact:true}).waitFor();
  assert.equal(await page.locator(".planner-diagnostic").count(),0,`${browserName} provider diagnostics are not shown in the player interface`);
  assert.equal(await page.getByText(/event-list-unavailable|\/player\/v1\/events/).count(),0);
  assert.ok(apiCalls.some(call=>call.resource==="roster"));
  assert.ok(apiCalls.some(call=>call.resource==="inventory"&&call.itemType==="CONSUMABLE"&&call.lang==="fr"));
  assert.ok(apiCalls.some(call=>call.resource==="inventory"&&call.itemType==="SHARD"&&call.lang==="fr"));
  const finalDetailCounts=Object.entries(apiCalls.filter(call=>call.resource==="detail").reduce((counts,call)=>{
    counts[call.eventId]=(counts[call.eventId]||0)+1;return counts;
  },{})).sort(([a],[b])=>a.localeCompare(b));
  assert.deepEqual(finalDetailCounts,[
    ["e932c0e0883c982a3d676908",2],["dc18525de31afbbcfe817764",2],["88e0be38efa67c8eee0e642a",2],
    ["a74451b429bea59562612925",10],["4dfae357c24f3f7e1c96c540",2]
  ].sort(([a],[b])=>a.localeCompare(b)),`${browserName} ordinary details are fetched once per fresh page or player session and reused within it`);

  failEvents=false;failRoster=false;currentConnected=true;xpFixtureEnabled=false;optimizerFixtureEnabled=true;
  currentNamespace="f".repeat(64);
  await page.evaluate(async()=>fetch("/__test/profile?namespace="+"f".repeat(64)));
  await page.evaluate(async()=>fetch("/__test/optimizer?enabled=true"));
  const costCallsBeforeStrategicPlan=upgradeCostCalls.length;
  await page.goto(`http://127.0.0.1:${address.port}/admin/events-planner?eventId=56d469103521ff2a7352869c`,{waitUntil:"networkidle"});
  await page.locator("#selected-event h2").filter({hasText:"Événement Alpha"}).waitFor();
  await page.getByRole("button",{name:"Planifier cet événement"}).click();
  await page.getByRole("heading",{name:"Événement planifié"}).waitFor();
  const strategyPanel=page.locator(".strategic-optimizer");
  await strategyPanel.getByText("Comparer des stratégies entre événements",{exact:true}).waitFor();
  assert.deepEqual(apiCalls.filter(call=>call.resource==="detail"&&call.eventId==="56d469103521ff2a7352869c").map(call=>call.lang).sort(),["en","fr"],
    `${browserName} optimizer analyzes the English detail and retains the French display detail`);
  await strategyPanel.getByText(/Événement Alpha : 0 → 10 pts .*cible atteinte/).waitFor();
  await strategyPanel.getByText(/Événement Bêta : 0 → 10 pts .*cible atteinte/).waitFor();
  await strategyPanel.getByText(/Dépenses réservées une fois pour toute la stratégie : 1 Composant d’équipement/).waitFor();
  assert.equal(upgradeCostCalls.length,costCallsBeforeStrategicPlan+1,`${browserName} requests the common official upgrade cost once for two active events`);
  assert.equal(await strategyPanel.locator(".strategy-card").count(),1,`${browserName} presents the shared known-cost plan as one strategy`);
  await checkMobileWidths("Optimisation multi-événements");

  const alphaTarget=strategyPanel.locator("select[aria-label='Palier cible · Événement Alpha']");
  const betaTarget=strategyPanel.locator("select[aria-label='Palier cible · Événement Bêta']");
  await betaTarget.selectOption("off");
  await strategyPanel.getByText(/Événement Alpha : 0 → 10 pts .*cible atteinte/).waitFor();
  assert.equal(await strategyPanel.getByText(/Événement Bêta :/).count(),0,`${browserName} an excluded event contributes no displayed points or target result`);
  assert.equal(await strategyPanel.getByText(/Récompense.*Événement Bêta/).count(),0,`${browserName} an excluded event contributes no tier reward`);
  assert.equal(await strategyPanel.getByText(/Dépenses réservées une fois pour toute la stratégie : 1 Composant d’équipement/).count(),1,
    `${browserName} excluding an event does not duplicate its shared upgrade expenditure`);
  assert.equal(await betaTarget.inputValue(),"off",`${browserName} the excluded target remains off after the optimizer recalculates`);
  await strategyPanel.locator("select[aria-label='Critère de classement des stratégies']").selectOption("gold");
  assert.equal(await betaTarget.inputValue(),"off",`${browserName} changing the ranking criterion preserves an excluded event`);
  await betaTarget.selectOption("2");
  await strategyPanel.getByText(/Événement Bêta : 0 → 10 pts .*cible non atteinte/).waitFor();
  assert.equal(await betaTarget.inputValue(),"2",`${browserName} an excluded event can be re-included at its chosen tier`);
  await alphaTarget.selectOption("off");
  await betaTarget.selectOption("off");
  await strategyPanel.getByText("Choisis au moins un palier cible.",{exact:true}).waitFor();
  assert.equal(await alphaTarget.inputValue(),"off",`${browserName} the first event can remain excluded when all events are excluded`);
  assert.equal(await betaTarget.inputValue(),"off",`${browserName} every event can be excluded without implicit re-selection`);
  assert.equal(await strategyPanel.locator(".strategy-card").count(),0,`${browserName} excluding all events produces no strategy gains or expenses`);
  await alphaTarget.selectOption("1");
  await strategyPanel.locator(".strategy-card").first().waitFor();
  await page.getByRole("tab",{name:"Événements"}).click();
  await page.locator('#selected-event button[data-action="back-list"]').click();
  await page.locator("#event-list-view").waitFor({state:"visible"});
  await page.locator('button[data-action="skip"][data-event-id="f041bf288551f20966bce151"]').click();
  await page.getByRole("tab",{name:"Planifier"}).click();
  assert.equal(await strategyPanel.locator("select[aria-label='Palier cible · Événement Bêta']").count(),0,
    `${browserName} an event ignored in the planner is excluded from optimizer targets`);
  assert.equal(await strategyPanel.getByText(/Événement Bêta :/).count(),0,`${browserName} an ignored event adds no optimizer gains`);
  await page.getByRole("tab",{name:"Événements"}).click();
  await page.locator(".skipped-wrap summary").click();
  await page.locator("#skipped-list").getByText("Événement Bêta",{exact:true}).waitFor();
  await page.locator('#skipped-list button[data-action="restore"][data-event-id="f041bf288551f20966bce151"]').click();
  await page.getByRole("tab",{name:"Planifier"}).click();
  assert.equal(await strategyPanel.locator("select[aria-label='Palier cible · Événement Bêta']").inputValue(),"off",
    `${browserName} restoring an ignored event does not override its explicit excluded target`);

  currentNamespace="1".repeat(64);
  await page.evaluate(async()=>fetch("/__test/profile?namespace="+"1".repeat(64)));
  await page.evaluate(async()=>fetch("/__test/optimizer?enabled=true&holdCosts=true"));
  const costCallsBeforeAsyncSelection=upgradeCostCalls.length;
  await page.goto(`http://127.0.0.1:${address.port}/admin/events-planner?eventId=56d469103521ff2a7352869c`,{waitUntil:"domcontentloaded"});
  await page.locator("#selected-event h2").filter({hasText:"Événement Alpha"}).waitFor();
  await page.getByRole("button",{name:"Planifier cet événement"}).click();
  const pendingStrategyPanel=page.locator(".strategic-optimizer");
  const pendingAlpha=pendingStrategyPanel.locator("select[aria-label='Palier cible · Événement Alpha']");
  const pendingBeta=pendingStrategyPanel.locator("select[aria-label='Palier cible · Événement Bêta']");
  await pendingStrategyPanel.getByText(/Vérification des coûts officiels archivés/).waitFor();
  await pendingBeta.selectOption("2");
  await pendingStrategyPanel.locator("select[aria-label='Critère de classement des stratégies']").selectOption("gold");
  assert.equal(await pendingAlpha.inputValue(),"1",`${browserName} an async cost read preserves the first selected tier`);
  assert.equal(await pendingBeta.inputValue(),"2",`${browserName} an async cost read preserves the second selected tier`);
  await page.evaluate(async()=>fetch("/__test/release-optimizer-costs"));
  await pendingStrategyPanel.locator(".strategy-card").first().waitFor();
  assert.equal(await pendingAlpha.inputValue(),"1",`${browserName} completed async costs preserve the first selected tier`);
  assert.equal(await pendingBeta.inputValue(),"2",`${browserName} completed async costs preserve the second selected tier`);
  assert.equal(await pendingStrategyPanel.locator("select[aria-label='Critère de classement des stratégies']").inputValue(),"gold",
    `${browserName} completed async costs preserve the selected ranking criterion`);
  assert.equal(upgradeCostCalls.length,costCallsBeforeAsyncSelection+1,`${browserName} the held async cost read is not duplicated during recalculation`);

  const costCallsBeforeXpScenario=upgradeCostCalls.length;
  optimizerFixtureEnabled=false;currentNamespace="e".repeat(64);xpFixtureEnabled=true;
  await page.evaluate(async()=>fetch("/__test/upgrade-costs?failCount=1"));
  await page.evaluate(async()=>fetch("/__test/optimizer?enabled=false"));
  await page.evaluate(async()=>fetch("/__test/profile?namespace="+"e".repeat(64)));
  await page.goto(`http://127.0.0.1:${address.port}/admin/events-planner?eventId=a74451b429bea59562612925`,{waitUntil:"networkidle"});
  await page.locator("#selected-event h2").filter({hasText:"Événement de test"}).waitFor();
  await page.getByText("Améliorer n’importe quel personnage au niveau 91",{exact:true}).waitFor();
  await page.locator("#selected-event").getByText(/récupération temporairement en échec/).waitFor();
  const xpFailureCalls=upgradeCostCalls.length;
  await page.waitForTimeout(5200);
  await page.getByRole("button",{name:"Planifier cet événement"}).click();
  await page.getByRole("heading",{name:"Événement planifié"}).waitFor();
  const trainingCost=page.locator("#plan-view .upgrade-cost").filter({hasText:"Borne haute vérifiée"}).first();
  await trainingCost.waitFor();
  assert.ok(upgradeCostCalls.length>xpFailureCalls,`${browserName} a temporary official cost-read error is retried after its short backoff`);
  await trainingCost.locator("summary").click();
  await trainingCost.getByText(/Route officielle au coût d’or minimal/).waitFor();
  const strategyLine=await trainingCost.locator("p.row-detail").filter({hasText:"XP restant vérifié"}).innerText();
  assert.match(strategyLine,/1 × Module d’entraînement N4 \+ 1 × Module d’entraînement N2/,
    `${browserName} the minimum-gold strategy combines the official N4 and N2 modules`);
  assert.ok(upgradeCostCalls.slice(costCallsBeforeXpScenario).some(({targets})=>JSON.parse(targets||"[]").some(target=>target.kind==="level"&&target.from===90&&target.to===91)),
    `${browserName} production-shaped level objectives request the verified 90 → 91 cost`);
  assert.match(strategyLine,/1\s*800 XP et 11\s*250 or/,
    `${browserName} the selected route keeps XP and gold costs explicit`);
  const trainingModules=trainingCost.locator(".upgrade-cost-list");
  await trainingModules.getByText("1 · Module d’entraînement N4",{exact:true}).waitFor();
  await trainingModules.getByText("1 · Module d’entraînement N2",{exact:true}).waitFor();
  assert.equal(await trainingModules.getByText(/Module d’entraînement N1/).count(),0,
    `${browserName} the planner replaces the N1-only route with the official N4/N2 combination`);
  await page.getByText("Potentiel théorique · coût ou stock inconnu",{exact:true}).waitFor();
  assert.equal(await page.locator("#plan-view").getByText("Atteignable avec les données connues",{exact:true}).count(),0,
    `${browserName} does not claim a level objective is attainable when required modules or gold are unknown`);
  await page.evaluate(async()=>fetch("/__test/incomplete"));
  await page.goto(`http://127.0.0.1:${address.port}/admin/events-planner`,{waitUntil:"networkidle"});
  await page.getByText("Éligibilité personnelle indisponible ou périmée. Actualise les événements pour reprendre la planification.").waitFor();
  assert.match(await page.locator("#event-count").textContent(),/indisponible/);
  assert.equal(await page.locator(".planner-event-card").count(),0);
  assert.deepEqual(runtimeErrors,[],`${browserName} page errors`);
  assert.ok(consoleErrors.every(message=>/Failed to load resource: the server responded with a status of (404|502|503) \((?:Not Found|Bad Gateway|Service Unavailable)\)/.test(message)),
    `${browserName} only expected HTTP failure responses are logged during simulated unavailable-data checks`);
  console.log(JSON.stringify({browser:browserName,version:browser.version(),result:"passed",eligibleCards:9,apiCalls:apiCalls.length,mobileViewport:width}));
  await context.close();
}finally{
  await browser.close();
  await new Promise(resolveClose=>server.close(resolveClose));
}
