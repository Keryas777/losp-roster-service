import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import path from "node:path";
import {chromium,webkit} from "playwright";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const browserName=process.env.BROWSER||"chromium";
const browserType=browserName==="webkit"?webkit:chromium;
const routes=[{id:"personal-inventory",label:"Inventaire personnel",category:"Inventaire et ressources",
  path:"/player/v1/inventory",scope:"m3p.f.pr.inv",params:["lang","itemType","perPage"],paged:true,
  available:true,access:"selected-account-self",parameterOptions:{lang:["fr","en","none"],itemType:[null,"GEAR","ISOITEM","SHARD","RS","COSTUME","CONSUMABLE","ABILITY_MATERIAL"],perPage:[25,50,100]},defaults:{lang:"fr"},fullInventorySupported:true}];
const account={playerRef:"R".repeat(43),name:"Compte personnel",alliance:null,status:"authorized",
  explorerConsentStatus:"active",consentExpiresAt:new Date(Date.now()+86400000).toISOString(),
  accessExpiresAt:new Date(Date.now()+3600000).toISOString(),scopes:{profile:true,roster:true,inventory:true,
    activity:true,allianceProfile:true,sharedRoster:true,allianceHistory:false},lastRetrievedAt:null,isCurrentBrowserAccount:true};
const otherAccount={...account,playerRef:"S".repeat(43),name:"Autre compte autorisé",isCurrentBrowserAccount:false};
let readCalls=0,cacheCalls=0,consentActive=false,consentWrites=[],holdNextRead=false,releaseHeldRead=null,markReadStarted=null;
const explorerHtml=`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/admin-scopely-explorer.css"></head><body><header><h1>Explorateur des données Scopely</h1></header><main>
<section><button id="load-players">Charger les joueurs</button><input id="player-filter"><select id="player-select"></select><p id="player-status"></p><div id="player-details"></div></section>
<section><select id="category-select"></select><button id="load-cache">Consulter les données disponibles</button><button id="collect-selected">Explorer les endpoints sélectionnés</button><button id="collect-category">Explorer cette catégorie</button><button id="collect-all">Explorer toutes les routes</button><input type="checkbox" id="single-page"><input type="checkbox" id="force-refresh"><button id="cancel-collect" disabled>Annuler</button><p id="campaign-status"></p><div id="endpoint-catalog"></div></section>
<section><select id="search-mode"><option value="field">Nom de champ</option><option value="item">Identifiant d’objet</option><option value="text">Texte</option><option value="exact">Valeur numérique exacte</option><option value="approx">Valeur approximative</option><option value="range">Intervalle numérique</option></select><input id="search-value"><input id="search-tolerance" value="1"><input id="search-min"><input id="search-max"><button id="search-run">Rechercher</button><p id="search-status"></p><ol id="search-results"></ol></section>
<section><button data-view="original">Vue originale</button><button data-view="normalized">Vue normalisée</button><button data-view="comparison">Comparaison</button><div id="global-view"></div></section></main><script type="module" src="/admin-scopely-explorer.js"></script></body></html>`;

const server=createServer(async(req,res)=>{
  const url=new URL(req.url,"http://localhost");const pathname=decodeURIComponent(url.pathname);
  const send=(status,type,body)=>{res.writeHead(status,{"Content-Type":type,"Cache-Control":"no-store"});res.end(body);};
  if(pathname==="/admin/scopely-explorer")return send(200,"text/html; charset=utf-8",explorerHtml);
  if(pathname==="/admin/api/scopely-explorer/catalog")return send(200,"application/json",JSON.stringify({endpoints:routes,openApiVersion:"beta 0.2.1"}));
  if(pathname==="/admin/api/scopely-explorer/players")return send(200,"application/json",JSON.stringify({accounts:[account,otherAccount],identifiedPlayers:[
    {name:"Identified Player",alliance:"Kronos",status:"identified-no-account-link"}],identitiesComplete:true,accountsComplete:true}));
  if(pathname==="/admin/api/scopely-explorer/access")return send(200,"application/json",JSON.stringify({status:"authorized"}));
  if(pathname==="/admin/api/scopely-explorer/read"){
    readCalls++;let body={};try{body=JSON.parse(await new Promise(resolve=>{let data="";req.on("data",c=>data+=c);req.on("end",()=>resolve(data));}));}catch{}
    assert.equal(body.confirmed,true);assert.equal(body.endpoint,"personal-inventory");
    assert.equal(body.params.itemType,undefined);
    if(holdNextRead){holdNextRead=false;markReadStarted?.();await new Promise(resolve=>{releaseHeldRead=resolve;});}
    return send(200,"application/json",JSON.stringify({status:"ok",source:"live-provider",endpoint:body.endpoint,
      category:"Inventaire et ressources",route:"/player/v1/inventory",params:body.params,httpStatus:200,
      retrievedAt:new Date().toISOString(),rowCount:1,pageCount:1,totalAnnounced:1,complete:true,
      completeness:"confirmed",bytes:140,pageSizes:[{page:1,requested:100,reported:100,rows:1}],
      pages:[{page:1,httpStatus:200,receivedAt:new Date().toISOString(),payload:{
        data:[{id:"SC",item:{id:"SC",name:"Gold"},quantity:1234567,unmodeledField:{futureMetric:42}}],
        meta:{page:1,perPage:100,perTotal:1}}}],normalized:null,normalizationStatus:"no-existing-projection"}));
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
  const assets={"/admin-scopely-explorer.js":"public/admin-scopely-explorer.js",
    "/admin-scopely-explorer.css":"public/admin-scopely-explorer.css",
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
const browser=await browserType.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  await page.goto(base+"/admin/scopely-explorer");
  await page.getByRole("button",{name:"Charger les joueurs"}).click();
  await page.waitForFunction(()=>document.querySelector("#player-select")?.value.startsWith("account:"));
  assert.match(await page.locator("#player-status").textContent(),/identités connues/);
  await page.locator(".endpoint-category").filter({hasText:"Inventaire et ressources"}).locator("summary").click();
  const route=page.locator('.route-check[data-endpoint="personal-inventory"]');
  await route.check();
  await page.getByRole("button",{name:"Explorer les endpoints sélectionnés"}).click();
  await page.waitForFunction(()=>document.querySelector("#global-view details"));
  await page.locator("#search-mode").selectOption("exact");
  await page.locator("#search-value").fill("1 234 567");
  await page.getByRole("button",{name:"Rechercher"}).click();
  await page.waitForFunction(()=>document.querySelectorAll("#search-results li").length===1);
  assert.match(await page.locator("#search-results").textContent(),/quantity/);
  assert.match(await page.locator("#search-results").textContent(),/1 234 567/);
  await page.getByRole("button",{name:"Ouvrir dans l’arborescence JSON"}).click();
  await page.waitForFunction(()=>[...document.querySelectorAll("#global-view details[data-json-path]")].some(el=>el.open));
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
  await page.locator("#player-select").selectOption("identity:0");
  assert.match(await page.locator("#player-details").textContent(),/aucun lien de compte vérifié/i);
  assert.equal(readCalls,1,"the identified but unconsented identity must not trigger a private read");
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

  const consentPage=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await consentPage.goto(base+"/scopely-explorer-consent.html");
  await consentPage.getByRole("button",{name:"Autoriser l’exploration de mes données"}).click();
  await consentPage.waitForFunction(()=>document.querySelector("#status")?.textContent.includes("consentement est actif"));
  assert.ok(consentWrites.includes(true));
  const revokeResponse=consentPage.waitForResponse(response=>response.url().includes("/scopely-explorer/api/consent")&&response.request().method()==="POST");
  await consentPage.getByRole("button",{name:"Révoquer mon autorisation"}).click();
  await revokeResponse;
  assert.ok(consentWrites.includes(false));
  assert.ok(await consentPage.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"consent page should fit mobile viewport");
}finally{
  await browser.close();await new Promise(resolve=>server.close(resolve));
}
