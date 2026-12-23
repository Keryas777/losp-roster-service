import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import path from "node:path";
import {chromium,webkit} from "playwright";
import {publicExplorerCatalog} from "../src/admin-scopely-explorer.js";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const browserName=process.env.BROWSER||"chromium";
const browserType=browserName==="webkit"?webkit:chromium;
const catalog=publicExplorerCatalog();
const routes=catalog.endpoints;
const officialRoutes=routes.filter(route=>route.source==="openapi-beta-0.2.1");
const documentaryRoutes=routes.filter(route=>route.source==="manuel-2026-11-05");
assert.equal(officialRoutes.length,26,"the browser contract must include all 26 official GET routes");
assert.ok(routes.filter(route=>route.path.includes("{")).every(route=>typeof route.mode==="string"&&route.mode.length>0),
  "every dynamic route must carry its authorization mode");
assert.ok(documentaryRoutes.length>0&&documentaryRoutes.every(route=>route.available===false),
  "manual-only routes remain visible and blocked");
const account={playerRef:"R".repeat(43),name:"Compte personnel",alliance:null,status:"consent-required",
  oauthStatus:"active",canReadCache:true,canExploreLive:true,
  explorerConsentStatus:"not-authorized",consentExpiresAt:null,
  accessExpiresAt:new Date(Date.now()+3600000).toISOString(),scopes:{profile:true,roster:true,inventory:true,
    activity:true,allianceProfile:true,sharedRoster:true,allianceHistory:false},lastRetrievedAt:null,isCurrentBrowserAccount:true};
const otherAccount={...account,playerRef:"S".repeat(43),name:"Autre compte autorisé",status:"authorized",
  oauthStatus:"active",canReadCache:true,canExploreLive:true,explorerConsentStatus:"active",isCurrentBrowserAccount:false};
let readCalls=0,cacheCalls=0,consentActive=false,consentWrites=[],holdNextRead=false,releaseHeldRead=null,markReadStarted=null;
let nextCatalogMutation=null,playersStatus=200,largeInventory=false,partialRetry=false;
let retryRequests=[];
const explorerHtml=`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/admin-scopely-explorer.css"></head><body><header><h1>Explorateur des données Scopely</h1></header><main>
<section><button id="load-players">Charger les comptes connectés à Scopely</button><input id="player-filter"><select id="player-select"></select><p id="player-status"></p><div id="player-details"></div></section>
<section><select id="category-select"></select><button id="load-cache">Consulter les données disponibles</button><button id="collect-selected">Explorer les endpoints sélectionnés</button><button id="collect-category">Explorer cette catégorie</button><button id="collect-all">Explorer toutes les routes</button><input type="checkbox" id="single-page"><input type="checkbox" id="force-refresh"><button id="cancel-collect" disabled>Annuler</button><p id="campaign-status"></p><div id="endpoint-catalog"></div></section>
<section><button id="resource-archive">Catalogue R2</button><button id="resource-fr">Noms français</button><button id="resource-en">Noms anglais</button><button id="resource-stop">Arrêter</button><button id="resource-export">Exporter</button><input id="resource-query"><input id="resource-quantity"><select id="resource-kind"><option value="">Tous</option><option value="currency">Monnaie</option><option value="cosmetic">Cosmétique</option></select><p id="resource-status"></p><div id="resource-table"></div><button id="resource-prev">Précédent</button><button id="resource-next">Suite</button></section>
<section><select id="search-mode"><option value="field">Nom de champ</option><option value="item">Identifiant d’objet</option><option value="text">Texte</option><option value="exact">Valeur numérique exacte</option><option value="approx">Valeur approximative</option><option value="range">Intervalle numérique</option></select><input id="search-value"><input id="search-tolerance" value="1"><input id="search-min"><input id="search-max"><button id="search-run">Rechercher</button><p id="search-status"></p><ol id="search-results"></ol></section>
<section><button data-view="original">Vue originale</button><button data-view="normalized">Vue normalisée</button><button data-view="comparison">Comparaison</button><div id="global-view"></div></section></main><script type="module" src="/admin-scopely-explorer.js"></script></body></html>`;

const server=createServer(async(req,res)=>{
  const url=new URL(req.url,"http://localhost");const pathname=decodeURIComponent(url.pathname);
  const send=(status,type,body)=>{res.writeHead(status,{"Content-Type":type,"Cache-Control":"no-store"});res.end(body);};
  if(pathname==="/admin/scopely-explorer")return send(200,"text/html; charset=utf-8",explorerHtml);
  if(pathname==="/admin/api/scopely-explorer/catalog"){
    const payload=JSON.parse(JSON.stringify(catalog)),mutation=nextCatalogMutation;nextCatalogMutation=null;
    if(mutation==="missing-mode")delete payload.endpoints.find(route=>route.path.includes("{")).mode;
    if(mutation==="render-error")payload.endpoints.find(route=>route.path.includes("{")).params=42;
    return send(200,"application/json",JSON.stringify(payload));
  }
  if(pathname==="/admin/api/scopely-explorer/players"&&playersStatus!==200)
    return send(playersStatus,"application/json",JSON.stringify({reason:playersStatus===403?"owner-only":"authentication-required"}));
  if(pathname==="/admin/api/scopely-explorer/players")return send(200,"application/json",JSON.stringify({accounts:[
    {...account,status:consentActive?"authorized":"consent-required",
      canReadCache:true,canExploreLive:true,
      explorerConsentStatus:consentActive?"active":"not-authorized",
      consentExpiresAt:consentActive?new Date(Date.now()+86400000).toISOString():null},otherAccount],
    counts:{connected:2,usable:2,refreshRequired:0,unavailable:0,consented:consentActive?2:1},accountsComplete:true}));
  if(pathname==="/admin/api/scopely-explorer/access")return send(200,"application/json",JSON.stringify({status:"authorized",canExploreLive:true}));
  if(pathname==="/admin/api/scopely-explorer/resources"){
    const raw=await new Promise(resolve=>{let data="";req.on("data",c=>data+=c);req.on("end",()=>resolve(data));});
    const body=JSON.parse(raw);
    return send(200,"application/json",JSON.stringify({status:"complete",
      items:body.ids.map(id=>({id,status:"found",name:body.mode==="fr"?"Or":"Gold"}))}));
  }
  if(pathname==="/admin/api/scopely-explorer/read"){
    readCalls++;let body={};try{body=JSON.parse(await new Promise(resolve=>{let data="";req.on("data",c=>data+=c);req.on("end",()=>resolve(data));}));}catch{}
    assert.equal(body.confirmed,true);assert.equal(body.endpoint,"personal-inventory");
    assert.equal(body.params.itemType,undefined);
    if(holdNextRead){holdNextRead=false;markReadStarted?.();await new Promise(resolve=>{releaseHeldRead=resolve;});}
    if(partialRetry){
      const start=body.startPage||1;retryRequests.push({start,time:Date.now()});
      const indices=start===1?[1]:[2,3];
      const pages=indices.map(page=>({page,httpStatus:200,receivedAt:new Date().toISOString(),
        payload:{data:[{item:"RETRY_"+page,quantity:page}],meta:{page,perPage:1,perTotal:3,asOf:"retry-snapshot"}}}));
      const complete=start!==1;
      return send(200,"application/json",JSON.stringify({status:complete?"ok":"partial",
        ...(complete?{}:{reason:"rate-limited",providerHttpStatus:429,retryAfterSeconds:"1",nextPage:2}),
        endpoint:body.endpoint,route:"/player/v1/inventory",rowCount:pages.length,
        pageCount:pages.length,totalAnnounced:3,complete,bytes:100,pages}));
    }
    const total=largeInventory?1405:1,size=largeInventory?100:1,start=body.startPage||1;
    const pages=[];
    for(let page=start;page<start+2&&(page-1)*size<total;page++){
      const data=largeInventory?Array.from({length:Math.min(size,total-(page-1)*size)},(_,i)=>{
        const index=(page-1)*size+i;return {item:"GEAR_TEST_"+index,quantity:index,unknown:{marker:index===1404?"last-page-marker":null}};
      }):[{id:"SC",item:{id:"SC",name:"Gold"},quantity:1234567,unmodeledField:{futureMetric:42}}];
      pages.push({page,httpStatus:200,receivedAt:new Date().toISOString(),
        payload:{data,meta:{page,perPage:size,perTotal:total,asOf:"snapshot-1"}}});
    }
    const last=pages.at(-1).page,complete=last*size>=total;
    return send(200,"application/json",JSON.stringify({status:"ok",source:"live-provider",endpoint:body.endpoint,
      category:"Inventaire et ressources",route:"/player/v1/inventory",params:body.params,httpStatus:200,
      retrievedAt:new Date().toISOString(),rowCount:pages.reduce((n,p)=>n+p.payload.data.length,0),
      pageCount:pages.length,totalAnnounced:total,complete,completeness:complete?"confirmed":"unconfirmed",
      completenessReason:complete?"announced-total-confirmed":"batch-limit-reached",
      ...(complete?{}:{nextPage:last+1}),bytes:140,pages,normalized:null}));

  }
  if(pathname==="/admin/api/scopely-explorer/cache"){
    cacheCalls++;return send(200,"application/json",JSON.stringify({status:"not-requested",endpoint:"personal-inventory",
      category:"Inventaire et ressources",reason:"Aucune archive disponible."}));
  }
  if(pathname==="/scopely-explorer/api/consent"){
    if(req.method==="POST"){
      const raw=await new Promise(resolve=>{let data="";req.on("data",c=>data+=c);req.on("end",()=>resolve(data));});
      const body=JSON.parse(raw);consentWrites.push(body.accept);consentActive=body.accept;
      return send(200,"application/json",JSON.stringify({status:body.accept?"authorized":"revoked",
        player:{name:"My MSF Account"},grantedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString()}));
    }
    return send(200,"application/json",JSON.stringify({status:consentActive?"authorized":"not-authorized",
      consentExpiresAt:consentActive?new Date(Date.now()+86400000).toISOString():null,
      scopeAvailable:{profile:true,roster:true,inventory:true,activity:true}}));
  }
  const assets={"/scopely-pagination.js":"public/scopely-pagination.js","/admin-scopely-explorer.js":"public/admin-scopely-explorer.js",
    "/admin-scopely-explorer.css":"public/admin-scopely-explorer.css",
    "/scopely-resource-types.js":"public/scopely-resource-types.js",
    "/msf-universal-reference.js":"public/msf-universal-reference.js",
    "/scopely-explorer-consent.html":"public/scopely-explorer-consent.html",
    "/scopely-explorer-consent.js":"public/scopely-explorer-consent.js",
    "/scopely-explorer-consent.css":"public/scopely-explorer-consent.css"};
  if(assets[pathname]){
    const file=await readFile(path.join(root,assets[pathname]),"utf8");
    return send(200,pathname.endsWith(".css")?"text/css; charset=utf-8":pathname.endsWith(".js")?"text/javascript; charset=utf-8":"text/html; charset=utf-8",file);
  }
  send(404,"text/plain","not found");
});

await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const address=server.address();const base=`http://127.0.0.1:${address.port}`;
const browser=await browserType.launch({headless:true,...(process.env.BROWSER_EXECUTABLE_PATH?{executablePath:process.env.BROWSER_EXECUTABLE_PATH}:{})});
try{
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  await page.goto(base+"/admin/scopely-explorer");
  await page.waitForFunction(()=>document.querySelectorAll(".endpoint-card").length>0);
  assert.equal(await page.locator(".endpoint-card").count(),routes.length,
    "the browser must render every route from the server serializer");
  const eventRoute=routes.find(route=>route.path==="/player/v1/events/{eventId}");
  assert.ok(eventRoute&&typeof eventRoute.mode==="string");
  const eventCard=page.locator(".endpoint-card").filter({hasText:eventRoute.path});
  assert.equal(await eventCard.locator("[data-target]").count(),1,
    "dynamic parameters must render from the complete catalog");
  const manualCard=page.locator(".endpoint-card").filter({hasText:"/player/v1/alliance/applications"});
  assert.equal(await manualCard.locator(".route-check").isDisabled(),true,
    "manual-only routes must remain blocked");
  await page.getByRole("button",{name:"Charger les comptes connectés à Scopely"}).click();
  await page.waitForFunction(()=>document.querySelector("#player-select")?.value.startsWith("account:"));
  assert.match(await page.locator("#player-status").textContent(),/2 sessions OAuth/);
  assert.equal(await page.locator("#collect-all").isDisabled(),false);
  assert.equal(await page.locator("#load-cache").isDisabled(),false);
  assert.match(await page.locator("#player-details").textContent(),/Aucun consentement supplémentaire/);
  let consentPage=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await consentPage.goto(base+"/scopely-explorer-consent.html");
  await consentPage.getByRole("button",{name:"Autoriser l’exploration de mes données"}).click();
  await consentPage.waitForFunction(()=>document.querySelector("#status")?.textContent.includes("consentement est actif"));
  assert.ok(consentWrites.includes(true));
  await page.getByRole("button",{name:"Charger les comptes connectés à Scopely"}).click();
  await page.waitForFunction(()=>document.querySelector("#player-details")?.textContent.includes("consentement explorateur : accordé"));
  assert.equal(await page.locator("#player-select").inputValue(),"account:"+account.playerRef,
    "the authorized personal account must remain selected after granting consent");
  await page.locator(".endpoint-category").filter({hasText:"Inventaire et ressources"}).locator("summary").click();
  const route=page.locator('.route-check[data-endpoint="personal-inventory"]');
  await route.check();
  await page.getByRole("button",{name:"Explorer les endpoints sélectionnés"}).click();
  await page.waitForFunction(()=>document.querySelector("#global-view details"));
  await page.locator("#resource-fr").click();
  await page.waitForFunction(()=>document.querySelector("#resource-table")?.textContent.includes("Or"));
  await page.locator("#resource-quantity").fill("1 234 567");
  assert.match(await page.locator("#resource-table").textContent(),/1234567/);
  await page.locator("#resource-kind").selectOption("currency");
  assert.equal(await page.locator("#resource-table .resource-entry").count(),1);
  await page.locator("#resource-query").fill("absent");
  assert.equal(await page.locator("#resource-table .resource-entry").count(),0);
  await page.locator("#resource-query").fill("");
  await page.locator("#resource-kind").selectOption("");
  await page.locator("#resource-quantity").fill("0");
  assert.equal(await page.locator("#resource-table .resource-entry").count(),0);
  await page.locator("#search-mode").selectOption("exact");
  await page.locator("#search-value").fill("1 234 567");
  await page.getByRole("button",{name:"Rechercher"}).click();
  await page.waitForFunction(()=>document.querySelectorAll("#search-results li").length===1);
  assert.match(await page.locator("#search-results").textContent(),/quantity/);
  assert.match(await page.locator("#search-results").textContent(),/1 234 567/);
  await page.getByRole("button",{name:"Ouvrir dans l’arborescence JSON"}).click();
  await page.waitForFunction(()=>[...document.querySelectorAll("#global-view details[data-json-path]")].some(el=>el.open));
  await page.waitForFunction(()=>document.querySelector("#global-view")?.textContent.includes("unmodeledField"));
  await page.waitForFunction(()=>[...document.querySelectorAll("#global-view .json-value")].some(el=>el.textContent==="1234567"),
    "the search result path must open the matching numeric value in the JSON tree");
  await page.locator("#global-view summary").filter({hasText:"unmodeledField: objet"}).click();
  await page.waitForFunction(()=>document.querySelector("#global-view")?.textContent.includes("futureMetric"));
  assert.match(await page.locator("#global-view").textContent(),/futureMetric/,
    "the original response must preserve unknown nested business fields");
  const overflow=await page.evaluate(()=>({viewport:window.innerWidth,
    html:{scrollWidth:document.documentElement.scrollWidth,clientWidth:document.documentElement.clientWidth},
    body:{scrollWidth:document.body.scrollWidth,clientWidth:document.body.clientWidth},
    elements:[...document.querySelectorAll("body *")].filter(el=>el.scrollWidth>el.clientWidth+1)
      .map(el=>({tag:el.tagName,id:el.id,className:String(el.className||"").slice(0,80),
        left:Math.round(el.getBoundingClientRect().left),right:Math.round(el.getBoundingClientRect().right),
        scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,overflowX:getComputedStyle(el).overflowX,
        text:(el.textContent||"").trim().slice(0,80)})).slice(0,20)}));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),
    `mobile layout should not overflow horizontally: ${JSON.stringify(overflow)}`);
  assert.equal(await page.locator("#player-select option").count(),3,
    "only OAuth-connected accounts and the placeholder are listed");
  await page.locator("#player-select").selectOption("account:"+account.playerRef);
  await page.locator(".endpoint-category").filter({hasText:"Inventaire et ressources"}).locator("summary").click();
  await page.locator(".route-check[data-endpoint='personal-inventory']").check();
  const cacheResponse=page.waitForResponse(response=>response.url().includes("/admin/api/scopely-explorer/cache"));
  await page.getByRole("button",{name:"Consulter les données disponibles"}).click();
  await cacheResponse;
  assert.equal(cacheCalls,1);
  assert.equal(readCalls,1,"cache consultation must not call the live read endpoint");

  let releaseStarted;const readStarted=new Promise(resolve=>{releaseStarted=resolve;});
  markReadStarted=releaseStarted;holdNextRead=true;
  const delayedRequest=page.waitForRequest(request=>request.url().includes("/admin/api/scopely-explorer/read"));
  await page.getByRole("button",{name:"Explorer les endpoints sélectionnés"}).click();
  await delayedRequest;await readStarted;
  await page.locator("#player-select").selectOption("account:"+otherAccount.playerRef);
  releaseHeldRead?.();
  await page.waitForTimeout(100);
  assert.equal(await page.locator("#global-view details").count(),0,
    "a late response from the previous account must not repopulate the new account view");
  assert.match(await page.locator("#player-details").textContent(),/Autre compte autorisé/);
  assert.equal(readCalls,2);

  const revokeResponse=consentPage.waitForResponse(response=>response.url().includes("/scopely-explorer/api/consent")&&response.request().method()==="POST");
  await consentPage.getByRole("button",{name:"Révoquer mon autorisation"}).click();
  await revokeResponse;
  assert.ok(consentWrites.includes(false));
  assert.ok(await consentPage.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"consent page should fit mobile viewport");

  largeInventory=true;
  const largePage=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await largePage.goto(base+"/admin/scopely-explorer");
  await largePage.getByRole("button",{name:"Charger les comptes connectés à Scopely"}).click();
  await largePage.waitForFunction(()=>document.querySelector("#player-select")?.value.startsWith("account:"));
  await largePage.locator(".endpoint-category").filter({hasText:"Inventaire et ressources"}).locator("summary").click();
  await largePage.locator('.route-check[data-endpoint="personal-inventory"]').check();
  await largePage.getByRole("button",{name:"Explorer les endpoints sélectionnés"}).click();
  await largePage.waitForFunction(()=>document.querySelector("#resource-status")?.textContent.includes("1 405 lignes")||document.querySelector("#resource-status")?.textContent.includes("1405 lignes"),null,{timeout:30000});
  assert.doesNotMatch(await largePage.locator("#endpoint-status-personal-inventory").textContent(),/Complétude non confirmée/);
  assert.equal(await largePage.locator("#resource-table .resource-entry").count(),100);
  assert.ok(await largePage.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
  await largePage.locator("#resource-next").click();
  assert.match(await largePage.locator("#resource-status").textContent(),/101–200/);
  await largePage.locator("#resource-query").fill("GEAR_TEST_1404");
  assert.equal(await largePage.locator("#resource-table .resource-entry").count(),1);
  await largePage.locator("#search-mode").selectOption("text");
  await largePage.locator("#search-value").fill("last-page-marker");
  await largePage.locator("#search-run").click();
  await largePage.waitForFunction(()=>document.querySelectorAll("#search-results li").length===1);
  const download=largePage.waitForEvent("download");
  await largePage.locator("#resource-export").click();
  assert.equal((await download).suggestedFilename(),"ressources-scopely-privees.csv");
  largeInventory=false;
  await largePage.close();

  partialRetry=true;retryRequests=[];
  const retryPage=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await retryPage.goto(base+"/admin/scopely-explorer");
  await retryPage.getByRole("button",{name:"Charger les comptes connectés à Scopely"}).click();
  await retryPage.waitForFunction(()=>document.querySelector("#player-select")?.value.startsWith("account:"));
  await retryPage.locator(".endpoint-category").filter({hasText:"Inventaire et ressources"}).locator("summary").click();
  await retryPage.locator('.route-check[data-endpoint="personal-inventory"]').check();
  await retryPage.getByRole("button",{name:"Explorer les endpoints sélectionnés"}).click();
  await retryPage.waitForFunction(()=>document.querySelector("#resource-status")?.textContent.includes("3 lignes"));
  assert.deepEqual(retryRequests.map(r=>r.start),[1,2]);
  assert.ok(retryRequests[1].time-retryRequests[0].time>=900,"Retry-After must be honored");
  await retryPage.locator("#search-mode").selectOption("item");
  await retryPage.locator("#search-value").fill("RETRY_3");
  await retryPage.locator("#search-run").click();
  await retryPage.waitForFunction(()=>document.querySelectorAll("#search-results li").length===1);
  partialRetry=false;await retryPage.close();

  playersStatus=403;
  const authPage=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await authPage.goto(base+"/admin/scopely-explorer");
  await authPage.getByRole("button",{name:"Charger les comptes connectés à Scopely"}).click();
  await authPage.waitForFunction(()=>document.querySelector("#player-status")?.textContent.includes("Accès administrateur refusé"));
  assert.doesNotMatch(await authPage.locator("#player-status").textContent(),/Erreur JavaScript/);
  playersStatus=200;

  nextCatalogMutation="missing-mode";
  const missingModePage=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const missingModeErrors=[];missingModePage.on("pageerror",error=>missingModeErrors.push(error.message));
  await missingModePage.goto(base+"/admin/scopely-explorer");
  await missingModePage.waitForFunction(expected=>document.querySelectorAll(".endpoint-card").length===expected,routes.length);
  const missingModeRoute=routes.find(route=>route.path.includes("{"));
  const missingModeCard=missingModePage.locator(".endpoint-card").filter({hasText:missingModeRoute.path});
  assert.equal(await missingModeCard.locator(".route-check").isDisabled(),true);
  assert.match(await missingModeCard.textContent(),/mode de route indisponible/);
  assert.deepEqual(missingModeErrors,[],"a missing route mode must fail closed without a JavaScript exception");

  nextCatalogMutation="render-error";
  const jsErrorPage=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await jsErrorPage.goto(base+"/admin/scopely-explorer");
  await jsErrorPage.waitForFunction(()=>document.querySelector("#campaign-status")?.textContent.includes("Erreur JavaScript"));
  assert.doesNotMatch(await jsErrorPage.locator("#campaign-status").textContent(),/authentification administrateur refusée/i);
}finally{
  await browser.close();await new Promise(resolve=>server.close(resolve));
}

