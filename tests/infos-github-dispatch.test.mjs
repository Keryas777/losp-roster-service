import test from "node:test";
import assert from "node:assert/strict";
import {publicationSlot,dispatchInfoPublication} from "../src/infos-github-dispatch.js";
const at=t=>Date.parse("2026-12-03T"+t+":00Z");
test("publication windows follow collection and separate writers",()=>{
  assert.equal(publicationSlot(at("04:00")),null);
  assert.equal(publicationSlot(at("04:05")).workflow,"pull-infos-r2.yml");
  assert.equal(publicationSlot(at("05:35")).workflow,"publish-guest-joueurs.yml");
  assert.equal(publicationSlot(at("16:35")).period,"pm");
  assert.equal(publicationSlot(at("18:05")).workflow,"publish-guest-joueurs.yml");
});
test("accepted dispatch is not success; retries and observes completed run",async()=>{
  const map=new Map();
  const env={ROSTER_GITHUB_DISPATCH_ENABLED:"true",ROSTER_GITHUB_DISPATCH_TOKEN:"test",CAPTAIN_BUCKET:{
    get:async k=>map.has(k)?{text:async()=>map.get(k)}:null,
    put:async(k,v)=>map.set(k,v)
  }};
  let runs=[],posts=0;
  const fetcher=async(url,options)=>{
    if(options.method==="POST"){posts++;return new Response(null,{status:204});}
    return Response.json({workflow_runs:runs});
  };
  assert.equal((await dispatchInfoPublication(env,at("04:05"),fetcher)).status,"dispatched");
  assert.equal((await dispatchInfoPublication(env,at("04:10"),fetcher)).status,"waiting");
  assert.equal((await dispatchInfoPublication(env,at("04:20"),fetcher)).status,"dispatched");
  runs=[{created_at:"2026-12-03T04:20:00Z",status:"completed",conclusion:"success"}];
  assert.equal((await dispatchInfoPublication(env,at("04:25"),fetcher)).status,"success");
  assert.equal(posts,2);
});
