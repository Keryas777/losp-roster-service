import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
const {chromium,webkit}=createRequire(import.meta.url)("playwright");
const engine=process.env.BROWSER==="chromium"?chromium:webkit;
const script=await readFile(new URL("../public/admin-events-reference.js",import.meta.url));
let calls=[];
const server=createServer((req,res)=>{
  calls.push(req.url);
  if(req.url==="/admin-events-reference.js"){res.setHeader("Content-Type","text/javascript");return res.end(script);}
  if(req.url.startsWith("/admin/api/events-reference")){
    res.setHeader("Content-Type","application/json");
    return res.end(JSON.stringify({configured:false,health:{status:"alert",
      authStatus:"selection-missing",storageStatus:"missing",collectionStatus:"stale",
      checkedAt:"2026-12-18T03:15:00Z"}}));
  }
  if(req.url.startsWith("/admin/api/sessions")){
    res.setHeader("Content-Type","application/json");
    return res.end(JSON.stringify({sessions:[{id:"a".repeat(64),status:"active",
      playerName:"Compte test",allianceName:"Zeus",playerLevel:110},
      {id:"b".repeat(64),status:"active",playerName:"Autre compte",playerLevel:109}]}));
  }
  res.setHeader("Content-Type","text/html; charset=utf-8");
  res.end('<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<button id="events-reference-load">Charger</button><select id="events-reference-session"></select>'+
    '<button id="events-reference-select">Sélectionner</button><button id="events-reference-clear">Effacer</button>'+
    '<p id="events-reference-status"></p><script src="/admin-events-reference.js"></script>');
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
let browser;
try{
  browser=await engine.launch(process.env.CHROMIUM_EXECUTABLE&&engine===chromium?
    {executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];page.on("pageerror",error=>errors.push(error.message));
  await page.goto("http://127.0.0.1:"+server.address().port);
  await page.waitForFunction(()=>document.querySelector("#events-reference-status").textContent.includes("Alerte"));
  assert.match(await page.locator("#events-reference-status").textContent(),/sélection absente/);
  assert.equal(calls.some(x=>x.startsWith("/admin/api/sessions")),false);
  await page.locator("#events-reference-load").click();
  await page.waitForFunction(()=>document.querySelectorAll("#events-reference-session option").length===2);
  assert.match(await page.locator("#events-reference-status").textContent(),/1 compte niveau 110/);
  assert.deepEqual(errors,[]);
  console.log("Event reference mobile browser qualification passed");
}finally{
  await browser?.close();
  await new Promise(r=>server.close(r));
}
