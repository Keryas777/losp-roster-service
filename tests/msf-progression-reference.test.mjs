import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {createUniversalReferenceReader} from "../public/msf-universal-reference.js";
import {buildProgression,PROGRESSION_PATHS,verifyExport} from "../tools/build-msf-progression-reference.mjs";
import {readVerifiedProgressionDefinition} from "../tools/msf-reference-archive-extract.mjs";

const hash=x=>createHash("sha256").update(typeof x==="string"?x:JSON.stringify(x)).digest("hex");
const assets=async name=>new Response(await readFile(new URL("../public/msf-reference/v1/"+name,import.meta.url)));
const reader=createUniversalReferenceReader(assets);
function fixture(){
  return PROGRESSION_PATHS.map(path=>{
    const object={data:path.endsWith("/characterXpCosts")?
      [{xpReward:50,cost:[{item:{id:"TRAIN",name:"Training"}},{item:{id:"SC",name:"Gold"},quantity:315}]}]:{},meta:{version:1,asOf:"test",hashes:{}}};
    const semantic=structuredClone(object);delete semantic.meta.asOf;delete semantic.meta.hashes;
    return {path,object,sha256:hash(object),semanticHash:hash(semantic),checkedAt:"2026-12-19T00:00:00Z"};
  });
}
test("progression exports require all verified sources",()=>{
  const records=fixture();assert.throws(()=>buildProgression(records.slice(1)),/Incomplete/);
  records[0].object.data={changed:true};assert.throws(()=>verifyExport(records[0]),/hash mismatch/);
});
test("training XP is not a resource quantity and costs retain their source paths",()=>{
  const result=buildProgression(fixture());
  assert.equal(result.progression.tables.characterXpCosts[0].cost[0].item,"TRAIN");
  assert.equal(result.index.uses.TRAIN[0].xpReward,50);
  assert.equal(result.index.uses.TRAIN[0].quantity,undefined);
  assert.equal(result.index.uses.SC[0].quantity,315);
  assert.deepEqual(result.index.uses.SC[0].path,[0,"cost",1]);
});
test("published progression is available lazily and links to resources",async()=>{
  const r=await reader.resource("SC");
  assert.ok(r.progressionUses.some(u=>u.rule==="yellowStarTotalCosts"));
  const xp=await reader.progression("characterXpCosts");
  assert.equal(xp[0].xpReward,50);
  assert.equal(await reader.progression("__proto__"),null);
  const iso=await reader.iso8Abilities();
  assert.ok(iso.abilities.striker.levels["1"].description);
});
test("archived nested items confirm previously localization-only identities",async()=>{
  const r=await reader.resource("ISO8-TIER-3-B-CURRENCY");
  assert.equal(r.identityBasis,"archived-game-id");
  assert.ok(r.image.startsWith("https://assets.marvelstrikeforce.com/imgs/"));
  assert.ok(r.progressionUses.length);
});
test("progression archive reader rejects player and arbitrary paths",async()=>{
  const forbidden={get(){throw Error("unexpected storage access");}};
  await assert.rejects(()=>readVerifiedProgressionDefinition(forbidden,"/player/v1/inventory"),/invalid-progression-path/);
  await assert.rejects(()=>readVerifiedProgressionDefinition(forbidden,"/game/v1/upgradeData/../../player"),/invalid-progression-path/);
});
test("an unavailable optional index does not block or repeat resource reads",async()=>{
  let failed=0;
  const r=createUniversalReferenceReader(async name=>{
    if(name==="progression-index.json"){failed++;throw Error("unavailable");}
    return assets(name);
  });
  assert.equal((await r.resource("SC")).id,"SC");
  assert.equal((await r.resource("SC")).id,"SC");
  assert.equal(failed,1);
});
test("authorized progression reader verifies original bytes and receipt",async()=>{
  const path="/game/v1/upgradeData/yellowStarTotalShards",run="12345678-1234-1234-1234-123456789abc";
  const raw=JSON.stringify({data:{"1":15},meta:{version:1}}),sha=hash(raw);
  const objectKey="game-archive/v1/diff/runs/"+run+"/objects/"+sha+".json";
  const receiptKey="game-archive/v1/diff/runs/"+run+"/checks/00000001.json";
  const stamp="2026-12-19T00:00:00.000Z";
  const pointer={path,sha256:sha,semanticHash:hash(raw),objectKey,receiptKey,storedAt:stamp,checkedAt:stamp};
  const receipt={version:2,status:"unchanged",path,sha256:sha,objectKey,storedAt:stamp,checkedAt:stamp};
  const key="game-archive/v1/diff/latest/"+hash(path)+".json";
  const data=new Map([[key,JSON.stringify(pointer)],[receiptKey,JSON.stringify(receipt)],[objectKey,raw]]);
  const bucket={async get(k){const v=data.get(k);return v===undefined?null:{size:Buffer.byteLength(v),text:async()=>v};}};
  const now=Date.parse(stamp)+1000;
  assert.equal((await readVerifiedProgressionDefinition(bucket,path,now)).object.data["1"],15);
  data.set(objectKey,raw+" ");
  await assert.rejects(()=>readVerifiedProgressionDefinition(bucket,path,now),/sha256-mismatch/);
});
