import {test} from "node:test";
import assert from "node:assert/strict";
import {putCaptainRecord,CAPTAIN_PREFIX} from "../src/captain-vault.js";
import {collectionEligibility,rememberConnection} from "../src/collection-eligibility.js";
const fp=n=>String(n).repeat(64),key=CAPTAIN_PREFIX+"1".repeat(64);
async function fixture(){
 const data=new Map(),bucket={
   get:async k=>data.has(k)?{text:async()=>data.get(k)}:null,
   put:async(k,v)=>data.set(k,v),delete:async k=>data.delete(k),
   list:async({prefix})=>({objects:[...data.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key})),truncated:false})
 };
 const env={CAPTAIN_SESSIONS_ENABLED:"true",CAPTAIN_ENCRYPTION_KEY_HEX:"ab".repeat(32),
   CAPTAIN_BUCKET:bucket,CAPTAIN_REFRESH_COORDINATOR:{idFromName:()=>null}};
 data.set("roster-sync/v1/approved-alliances.json",JSON.stringify({version:1,
   alliances:[{fingerprint:fp(1),name:"A"},{fingerprint:fp(2),name:"B"}]}));
 const connect=async()=>{
   await putCaptainRecord(bucket,env.CAPTAIN_ENCRYPTION_KEY_HEX,key,{
     version:2,createdAt:Date.now()-1000,expiresAt:Date.now()+60000,
     accessExpiresAt:Date.now()+30000,accessToken:"test",refreshToken:"test",scope:"offline m3p.f.ar.ros"});
   data.set("roster-batches/v1/connected-alliances/sessions/"+key.slice(CAPTAIN_PREFIX.length),
     JSON.stringify({version:1,fingerprint:fp(1),observedAt:new Date().toISOString()}));
 };
 return {env,data,connect};
}
test("approved, connected, revoked and dynamic alliances are distinct",async()=>{
 const f=await fixture();
 let r=await collectionEligibility(f.env);
 assert.deepEqual(r.rows.map(x=>x.status),["awaiting-connection","awaiting-connection"]);
 await f.connect();
 r=await collectionEligibility(f.env,Date.now(),{remember:true});
 assert.equal(r.rows[0].status,"connected");
 f.data.delete(key);
 f.data.delete("roster-batches/v1/connected-alliances/sessions/"+key.slice(CAPTAIN_PREFIX.length));
 r=await collectionEligibility(f.env);
 assert.equal(r.rows[0].status,"connection-unavailable");
 assert.equal(r.rows[1].status,"awaiting-connection");
 const registry=JSON.parse(f.data.get("roster-sync/v1/approved-alliances.json"));
 registry.alliances.push({fingerprint:fp(3),name:"New"});
 f.data.set("roster-sync/v1/approved-alliances.json",JSON.stringify(registry));
 assert.equal((await collectionEligibility(f.env)).rows[2].status,"awaiting-connection");
});
test("invalid registry and storage fail closed",async()=>{
 const f=await fixture();
 f.data.set("roster-sync/v1/approved-alliances.json","{");
 assert.equal((await collectionEligibility(f.env)).status,"invalid-registry");
 f.env.CAPTAIN_BUCKET.list=async()=>{throw Error("unavailable")};
 assert.equal((await collectionEligibility(f.env)).rows.length,0);
 await assert.rejects(rememberConnection(f.env.CAPTAIN_BUCKET,"bad"));
});
