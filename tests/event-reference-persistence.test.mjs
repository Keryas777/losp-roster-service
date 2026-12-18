import test from "node:test";
import assert from "node:assert/strict";
import {CAPTAIN_PREFIX,putCaptainRecord} from "../src/captain-vault.js";
import {EVENT_REFERENCE_CONFIG_KEY as CURRENT,LEGACY_EVENT_REFERENCE_CONFIG_KEY as LEGACY,
  EVENT_REFERENCE_HEALTH_KEY as HEALTH,readEventReferenceConfig,migrateEventReference,
  manageEventReference,attachLevel110Reference} from "../src/game-events-reference.js";
import {checkEventReference} from "../src/event-reference-monitor.js";
import {DAILY_EVENTS_KEY} from "../src/public-events.js";

const DAY=86400000,session="a".repeat(64),secret="ab".repeat(32);
const config={version:1,session,bracket:"85_and_up",approvedAt:new Date().toISOString()};
class Bucket{
  constructor(){this.objects=new Map();}
  async get(k){const s=this.objects.get(k);return s===undefined?null:{
    size:s.length,etag:s,text:async()=>s};}
  async put(k,v,options={}){
    if(options.onlyIf?.get?.("If-None-Match")==="*"&&this.objects.has(k))return null;
    if(options.onlyIf?.etagMatches!==undefined&&this.objects.get(k)!==options.onlyIf.etagMatches)return null;
    this.objects.set(k,String(v));return {key:k};
  }
  async delete(k){this.objects.delete(k);}
  expire(prefix,age,elapsed){
    if(elapsed>=age)for(const k of this.objects.keys())if(k.startsWith(prefix))this.objects.delete(k);
  }
}
async function fixture(){
  const bucket=new Bucket(),now=Date.now();
  await putCaptainRecord(bucket,secret,CAPTAIN_PREFIX+session,{version:2,createdAt:now,
    expiresAt:now+365*DAY,accessExpiresAt:now+3600000,accessToken:"test-access",
    refreshToken:"test-refresh",scope:"offline m3p.f.ar.ros m3p.f.pr.act"});
  const env={CAPTAIN_BUCKET:bucket,CAPTAIN_ENCRYPTION_KEY_HEX:secret,
    CAPTAIN_REFRESH_COORDINATOR:{idFromName:k=>k,get:()=>({fetch:async()=>Response.json({
      status:"active",accessExpiresAt:now+3600000})})}};
  return {bucket,env,now};
}
test("temporary lifecycle cannot expire migrated selection or encrypted grant",async()=>{
  const {bucket,env,now}=await fixture();
  await bucket.put(LEGACY,JSON.stringify(config));
  await bucket.put("roster-batches/v1/a/run.json","temporary");
  assert.equal((await migrateEventReference(env,now)).status,"migrated");
  bucket.expire("roster-batches/v1/",7*DAY,8*DAY);
  assert.deepEqual(await readEventReferenceConfig(bucket),config);
  assert.ok(await bucket.get(CAPTAIN_PREFIX+session));
  assert.equal(await bucket.get(LEGACY),null);
  assert.equal(await bucket.get("roster-batches/v1/a/run.json"),null);
});
test("clear tombstone suppresses legacy fallback and concurrent migration",async()=>{
  const {bucket,env,now}=await fixture();
  await bucket.put(LEGACY,JSON.stringify(config));
  const req=new Request("https://example.com/admin/api/events-reference",{method:"POST",
    headers:{Origin:"https://example.com"},body:JSON.stringify({action:"clear"})});
  assert.equal((await manageEventReference(req,env,fetch,now)).status,200);
  assert.equal(await readEventReferenceConfig(bucket),null);
  assert.equal((await migrateEventReference(env,now)).status,"cleared");
  assert.equal(await bucket.put(CURRENT,JSON.stringify(config),{
    onlyIf:new Headers({"If-None-Match":"*"})}),null);
  assert.equal(await readEventReferenceConfig(bucket),null);
});
test("legacy selection without an authorized grant is never migrated",async()=>{
  const {bucket,env,now}=await fixture();
  await bucket.put(LEGACY,JSON.stringify({...config,session:"b".repeat(64)}));
  assert.equal((await migrateEventReference(env,now)).status,"reconnect-required");
  assert.equal(await bucket.get(CURRENT),null);
});
test("daily health distinguishes missing selection, stale collection and active reference",async()=>{
  const {bucket,env,now}=await fixture();
  let report=await checkEventReference(env,now);
  assert.equal(report.status,"alert");assert.equal(report.authStatus,"selection-missing");
  report=await checkEventReference(env,now+1000);
  assert.equal(report.consecutiveFailures,1);
  await bucket.put(CURRENT,JSON.stringify(config));
  await bucket.put(DAILY_EVENTS_KEY,JSON.stringify({catalog:{objectiveEligibility:{
    source:"scopely-player-level110-reference",bracket:"85_and_up",
    eligibleEventIds:["a"],observedAt:new Date(now-3*DAY).toISOString()}}}));
  report=await checkEventReference(env,now);
  assert.equal(report.collectionStatus,"stale");assert.equal(report.status,"alert");
  await bucket.put(DAILY_EVENTS_KEY,JSON.stringify({catalog:{objectiveEligibility:{
    source:"scopely-player-level110-reference",bracket:"85_and_up",
    eligibleEventIds:["a"],observedAt:new Date(now).toISOString()}}}));
  report=await checkEventReference(env,now);
  assert.equal(report.status,"ok");assert.equal(report.consecutiveFailures,0);
  assert.doesNotMatch(await (await bucket.get(HEALTH)).text(),/test-access|test-refresh|a{64}/);
});
test("gated refresh is reported as temporary and does not erase the selection",async()=>{
  const {bucket,env,now}=await fixture();
  await bucket.put(CURRENT,JSON.stringify(config));
  env.CAPTAIN_REFRESH_COORDINATOR.get=()=>({fetch:async()=>Response.json({
    status:"retry-later",reason:"gated-refresh"},{status:503})});
  const report=await checkEventReference(env,now);
  assert.equal(report.authStatus,"gated-refresh");
  assert.deepEqual(await readEventReferenceConfig(bucket),config);
});
test("missing selection does not fabricate eligibility",async()=>{
  const {env}=await fixture(),catalog={events:[]};
  assert.equal(await attachLevel110Reference(catalog,env),catalog);
  assert.equal(catalog.objectiveEligibility,undefined);
});

test("revoking a selected grant clears its reference without affecting another grant",async()=>{
  const {bucket}=await fixture();
  const {deleteCaptainRecord}=await import("../src/captain-vault.js");
  await bucket.put(CURRENT,JSON.stringify(config));
  await deleteCaptainRecord(bucket,CAPTAIN_PREFIX+"b".repeat(64));
  assert.deepEqual(await readEventReferenceConfig(bucket),config);
  await deleteCaptainRecord(bucket,CAPTAIN_PREFIX+session);
  assert.equal(await readEventReferenceConfig(bucket),null);
  assert.equal(await bucket.get(CAPTAIN_PREFIX+session),null);
});
