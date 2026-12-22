import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {stripVTControlCharacters} from "node:util";

const {CLOUDFLARE_ACCOUNT_ID:account,CLOUDFLARE_API_TOKEN:token,
  EXPECTED_ACTIVE_VERSION:expected="",RUNNER_TEMP:temp}=process.env;
assert.ok(account&&token&&temp,"Cloudflare verification configuration missing");
const base="https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/scripts/losp-roster-service";
async function get(path){
  const res=await fetch(base+path,{headers:{Authorization:"Bearer "+token}});
  assert.ok(res.ok,"Cloudflare read failed: "+path+" HTTP "+res.status);
  const body=await res.json();
  assert.ok(body.success,"Cloudflare read failed: "+path);
  return body.result;
}
const deployments=await get("/deployments");
const active=deployments.deployments.toSorted((a,b)=>Date.parse(b.created_on)-Date.parse(a.created_on))[0];
assert.ok(active?.versions?.length===1&&active.versions[0].percentage===100,"Expected a single active version");
const id=active.versions[0].version_id;
const version=await get("/versions/"+id);
const bindings=version.resources.bindings.map(b=>b.name).sort();
const schedules=(await get("/schedules")).schedules.map(s=>s.cron).sort();
const required=["ASSETS","CAPTAIN_BUCKET","CAPTAIN_REFRESH_COORDINATOR","PERSONAL_EVENT_CACHE",
  "ROSTER_BATCH_LOCK","LOSP_AUTH","CF_ACCESS_AUD","CF_ACCESS_TEAM_DOMAIN",
  "PERSONAL_EVENT_LAB_ADMIN_EMAIL","MSF_ADMIN_EMAILS","CAPTAIN_ENCRYPTION_KEY_HEX"];
assert.ok(required.every(name=>bindings.includes(name)),"Required binding missing");
assert.deepEqual(schedules,["* * * * *","* 2-3,14-15 * * *","15 * * * *","15 3 * * *"].sort());
const snapshot=temp+"/losp-worker-before.json";
if(process.argv[2]==="before"){
  if(expected)assert.equal(id,expected,"Production changed since incident review");
  await writeFile(snapshot,JSON.stringify({id,bindings,schedules}));
  console.log("Active version before deployment:",version.number,id,"bindings:",bindings.length);
}else if(process.argv[2]==="after"){
  const before=JSON.parse(await readFile(snapshot,"utf8"));
  const log=stripVTControlCharacters(await readFile(temp+"/losp-wrangler-deploy.log","utf8"));
  const deployed=log.match(/Current Version ID:\s*([0-9a-f-]{36})/i)?.[1];
  assert.ok(deployed,"Wrangler did not report a version ID");
  assert.notEqual(deployed,before.id,"No new version reported");
  assert.equal(id,deployed,"Active version differs from the deployed version");
  assert.deepEqual(bindings,before.bindings,"Bindings changed during deployment");
  assert.deepEqual(schedules,before.schedules,"Schedules changed during deployment");
  console.log("Verified active version:",version.number,id,"bindings:",bindings.length,"crons:",schedules.length);
  const origin="https://losp-roster-service.deliriousfan7.workers.dev";
  const health=await fetch(origin+"/health",{redirect:"manual",signal:AbortSignal.timeout(15000)});
  assert.equal(health.status,200,"Worker health check failed");
  assert.equal((await health.json()).status,"ok");
  const privatePage=await fetch(origin+"/admin/events-planner",{redirect:"manual",signal:AbortSignal.timeout(15000)});
  assert.ok([302,303,307,403].includes(privatePage.status),"Private route must require authentication");
  console.log("Public health and private access checks passed");
}else throw Error("Expected before or after");
