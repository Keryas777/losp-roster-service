import test from "node:test";
import assert from "node:assert/strict";
import {handlePlannerBalances,validBalanceUpdate,balanceSubject} from "../src/event-planner-balances.js";
const key="oauth-captains/v1/planner/"+"a".repeat(64);
const other="oauth-captains/v1/planner/"+"b".repeat(64);
const origin="https://losp-roster-service.deliriousfan7.workers.dev";
function bucket(){
  const data=new Map();
  return {data,async get(k){const v=data.get(k);return v?{httpEtag:'"'+v.etag+'"',text:async()=>v.text}:null;},
    async put(k,text,options={}){const prev=data.get(k),match=options.onlyIf?.get("If-Match"),none=options.onlyIf?.get("If-None-Match");
      if(match&&match!=='"'+prev?.etag+'"'||none==="*"&&prev)return null;
      data.set(k,{text,etag:String(Number(prev?.etag||0)+1)});return {etag:"1"};}};
}
const evidence=k=>"oauth-account-links/v1/sessions/"+k.slice("oauth-captains/v1/".length)+".json";
function request(method="GET",body,from=origin){return new Request(origin+"/admin/api/event-planner?resource=balances",
  {method,headers:{"Origin":from,"Content-Type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});}
test("verified identities persist across sessions and isolate accounts",async()=>{
  const b=bucket(),same="oauth-captains/v1/planner/"+"c".repeat(64);
  for(const [k,tag] of [[key,"1"],[same,"1"],[other,"2"]])
    await b.put(evidence(k),JSON.stringify({version:1,evidence:"validated-oidc-issuer-subject",subjectTag:tag.repeat(64)}));
  const env={CAPTAIN_BUCKET:b};
  assert.equal((await handlePlannerBalances(request("PUT",{SC:8046000}),env,{sessionKey:key},1000)).status,200);
  assert.equal((await handlePlannerBalances(request("PUT",{HC:0}),env,{sessionKey:same},2000)).status,200);
  const a=await (await handlePlannerBalances(request(),env,{sessionKey:same})).json();
  assert.equal(a.balances.SC.quantity,8046000);assert.equal(a.balances.HC.quantity,0);
  const c=await (await handlePlannerBalances(request(),env,{sessionKey:other})).json();
  assert.deepEqual(c.balances,{});
  await handlePlannerBalances(request("PUT",{SC:null}),env,{sessionKey:key});
  assert.equal((await (await handlePlannerBalances(request(),env,{sessionKey:key})).json()).balances.SC,undefined);
});
test("experimental V3.2 manual balances use a separate R2 key from production",async()=>{
  const b=bucket(),subject="1".repeat(64),env={CAPTAIN_BUCKET:b},grant={sessionKey:key};
  await b.put(evidence(key),JSON.stringify({version:1,evidence:"validated-oidc-issuer-subject",subjectTag:subject}));
  await handlePlannerBalances(request("PUT",{SC:100}),env,grant,1000);
  await handlePlannerBalances(request("PUT",{SC:25}),env,grant,2000,"experimental-v32");
  const production=await (await handlePlannerBalances(request(),env,grant,3000)).json();
  const experimental=await (await handlePlannerBalances(request(),env,grant,3000,"experimental-v32")).json();
  assert.equal(production.balances.SC.quantity,100);
  assert.equal(experimental.balances.SC.quantity,25);
  assert.ok(b.data.has("maddoxx-personal-balances/v1/"+subject+".json"));
  assert.ok(b.data.has("maddoxx-personal-balances/experimental-v32/v1/"+subject+".json"));
});
test("unverified identity, cross-origin and invalid writes are rejected",async()=>{
  const b=bucket(),env={CAPTAIN_BUCKET:b};
  assert.equal(await balanceSubject(b,key),null);
  assert.equal((await handlePlannerBalances(request(),env,{sessionKey:key})).status,503);
  await b.put(evidence(key),JSON.stringify({version:1,evidence:"validated-oidc-issuer-subject",subjectTag:"1".repeat(64)}));
  assert.equal((await handlePlannerBalances(request("PUT",{SC:1},"https://example.org"),env,{sessionKey:key})).status,403);
  for(const value of [{SC:-1},{HC:1.5},{SC:1,HC:2},{other:0},{SC:"0"}]){
    assert.equal(validBalanceUpdate(value),false);
    assert.equal((await handlePlannerBalances(request("PUT",value),env,{sessionKey:key})).status,400);
  }
});
test("conflicting concurrent writes do not overwrite another device",async()=>{
  const b=bucket();
  await b.put(evidence(key),JSON.stringify({version:1,evidence:"validated-oidc-issuer-subject",subjectTag:"1".repeat(64)}));
  const env={CAPTAIN_BUCKET:b},grant={sessionKey:key};
  const results=await Promise.all([handlePlannerBalances(request("PUT",{SC:10}),env,grant),handlePlannerBalances(request("PUT",{HC:20}),env,grant)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
});
