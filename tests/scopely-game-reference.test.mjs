import test from "node:test";
import assert from "node:assert/strict";
import {lookupGameItemReferences,GAME_ARCHIVE_ROOT} from "../src/game-catalog-archive.js";

function fixture(){
  const data=new Map(),calls=[],locks=[];
  const env={GAME_ARCHIVE_AUTO_ENABLED:"true",SCOPELY_CLIENT_ID:"test",SCOPELY_CLIENT_SECRET:"test",
    CAPTAIN_BUCKET:{get:async k=>data.has(k)?{text:async()=>data.get(k)}:null,
      put:async(k,v)=>data.set(k,String(v))},
    ROSTER_BATCH_LOCK:{idFromName:k=>k,get:()=>({fetch:async r=>{
      const b=await r.json();locks.push(b.action);return Response.json({status:b.action==="acquire"?"acquired":"released"});}})}};
  const fetchImpl=async(url,options)=>{
    calls.push({url,method:options.method});
    if(options.method==="POST")return Response.json({access_token:"test-token",token_type:"bearer",expires_in:3600});
    const id=new URL(url).pathname.split("/").at(-1);
    if(id==="MISSING")return new Response(null,{status:404});
    if(id==="LIMIT")return new Response(null,{status:429,headers:{"Retry-After":"60"}});
    return Response.json({data:{id,name:"Name "+id,noInv:false}});
  };
  return {env,data,calls,locks,fetchImpl};
}
test("explicit game lookup uses only GETs, tracks budget and releases shared lock",async()=>{
  const f=fixture(),now=Date.parse("2026-12-18T10:00:00Z");
  const r=await lookupGameItemReferences(f.env,["SC","MISSING","LIMIT","HC"],"fr",f.fetchImpl,now);
  assert.equal(r.status,"rate-limited");
  assert.deepEqual(r.items.map(x=>x.status),["found","not-found"]);
  assert.equal(r.items[0].language,"fr");
  assert.equal(JSON.parse(f.data.get(GAME_ARCHIVE_ROOT+"budget/2026-12-18.json")).used,3);
  assert.deepEqual(f.locks,["acquire","release"]);
  assert.ok(f.calls.filter(x=>x.method==="GET").every(x=>x.url.includes("/game/v1/items/")&&x.url.endsWith("?lang=fr")));
});
test("invalid inputs never call the provider",async()=>{
  const f=fixture();
  for(const [ids,lang] of [[["../secret"],"fr"],[["SC"],"xx"],[Array(7).fill("SC"),"en"]])
    assert.equal((await lookupGameItemReferences(f.env,ids,lang,f.fetchImpl)).status,"invalid-request");
  assert.equal(f.calls.length,0);
});
