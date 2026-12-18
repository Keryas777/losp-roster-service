import test from "node:test";
import assert from "node:assert/strict";
import {resourceKind,quantityLabel} from "../public/scopely-resource-types.js";
import {cachedGameItemReference,lookupGameItemReferences} from "../src/game-catalog-archive.js";

test("classification distinguishes evidence from prefix hypotheses",()=>{
  assert.equal(resourceKind("SC").kind,"currency");
  assert.equal(resourceKind("ISO8-TIER-1-A-CURRENCY").kind,"currency");
  assert.equal(resourceKind("PD_DEADPOOL_5").kind,"unknown");
  assert.equal(resourceKind("PD_DEADPOOL_5",{characterId:"Deadpool",noInv:true,noDeco:true}).label,"Portrait probable");
  assert.equal(resourceKind("PERK_BW_BONUSKEY_FALLEN_ASGARD").kind,"mode");
  assert.equal(resourceKind("GEAR_X",null,"GEAR").kind,"progression");
  assert.equal(quantityLabel({quantity:0}),"0");
  assert.equal(quantityLabel({quantity:null}),"Inconnue");
  assert.equal(quantityLabel({quantity:null,quantityState:"unexposed"}),"Non exposée");
});
test("public bilingual reference cache is bounded and does not store player data",async()=>{
  const data=new Map(),bucket={
    get:async k=>data.has(k)?{text:async()=>data.get(k)}:null,
    put:async(k,v)=>data.set(k,String(v)),delete:async k=>data.delete(k)};
  const env={GAME_ARCHIVE_AUTO_ENABLED:"true",SCOPELY_CLIENT_ID:"test",SCOPELY_CLIENT_SECRET:"test",
    CAPTAIN_BUCKET:bucket,ROSTER_BATCH_LOCK:{idFromName:k=>k,get:()=>({fetch:async r=>{
      const b=await r.json();return Response.json({status:b.action==="acquire"?"acquired":"released"});}})}};
  let calls=0;
  const fetchImpl=async(url,opt)=>{
    if(opt.method==="POST")return Response.json({access_token:"test",token_type:"bearer",expires_in:3600});
    calls++;return Response.json({data:{id:"SC",name:new URL(url).searchParams.get("lang")==="fr"?"Or":"Gold"}});
  };
  const now=Date.parse("2026-12-19T00:00:00Z");
  await lookupGameItemReferences(env,["SC"],"fr",fetchImpl,now);
  await lookupGameItemReferences(env,["SC"],"en",fetchImpl,now);
  const again=await lookupGameItemReferences(env,["SC"],"fr",fetchImpl,now);
  assert.equal(calls,2);assert.equal(again.items[0].cache,true);
  assert.equal((await cachedGameItemReference(bucket,"SC","en",now)).name,"Gold");
  assert.equal(await cachedGameItemReference(bucket,"SC","fr",now+30*86400000),null);
  assert.ok([...data.values()].every(v=>!v.includes("playerRef")));
});
