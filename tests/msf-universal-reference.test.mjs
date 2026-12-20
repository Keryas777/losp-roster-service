import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {referenceShard,createUniversalReferenceReader,expandResourceRecipe,resourceDisplayName} from "../public/msf-universal-reference.js";
import {readResourceReference} from "../src/msf-resource-reference.js";
const assets={async fetch(request){
  const name=new URL(typeof request==="string"?request:request.url).pathname.split("/").pop();
  return new Response(await readFile(new URL("../public/msf-reference/v1/"+name,import.meta.url)),{status:200});
}};
const reader=createUniversalReferenceReader(name=>assets.fetch("https://example.test/"+name));
test("official French names and verified image references resolve from static shards",async()=>{
  for(const [id,fr] of [["CONSUMABLE_XPLVL20","Module d’entraînement N 1"],
    ["GEAR_GREEN_BIO_MAT_B2","Rayons X"],["GEAR_BLUE_SKILL_MAT_C3","Chemises confidentielles perfectionnées"],
    ["GEAR_GREEN_DAMAGE_MAT","Manuel tactique du S.T.R.I.K.E."]]){
    const r=await reader.resource(id);
    assert.equal(r.names.fr,fr);assert.ok(r.names.en);assert.ok(r.image);
    assert.equal(r.imageCheck.status,"decoded");
    assert.ok(r.nameSources.fr.includes("Localisation officielle"));
  }
  assert.equal(referenceShard("../secret"),null);
  assert.equal(await reader.resource("../secret"),null);
});
test("character gear contains six ordered slots per documented tier",async()=>{
  const tiers=await reader.characterGear("Abomination");
  assert.ok(tiers["2"]);assert.equal(tiers["2"].length,6);
  assert.ok((await reader.resource(tiers["2"][0][0])).id);
});
test("direct expansion aggregates shared materials without adding flat costs",async()=>{
  const refs={a:{directCost:[{id:"b",quantity:2},{id:"c",quantity:3}],flatCost:[{id:"z",quantity:999}]},
    b:{directCost:[{id:"z",quantity:4}]},c:{directCost:[{id:"z",quantity:2}]},z:{listedAsFlatMaterial:true}};
  const r=await expandResourceRecipe("a",2,id=>refs[id]);
  assert.deepEqual(r.materials,[{id:"z",quantity:28}]);assert.deepEqual(r.unresolved,[]);
});
test("cycles and undocumented leaves are reported",async()=>{
  const refs={a:{directCost:[{id:"b",quantity:1},{id:"x",quantity:1}]},b:{directCost:[{id:"a",quantity:1}]},x:{}};
  const r=await expandResourceRecipe("a",1,id=>refs[id]);
  assert.deepEqual(r.cycles,["a"]);assert.deepEqual(r.unresolved,["x"]);assert.deepEqual(r.materials,[]);
  await assert.rejects(()=>expandResourceRecipe("a",1,id=>refs[id],{maxVisits:1}));
});
test("complete static references need no R2 or provider request",async()=>{
  const forbidden={get(){throw Error("unexpected R2 read");}};
  const r=await readResourceReference(forbidden,"GEAR_GREEN_BIO_MAT_B2",Date.now(),assets);
  assert.equal(r.resource.names.fr,"Rayons X");assert.equal(r.archived,null);
});

test("linked character names remain explicitly derived",async()=>{
  const ref=await reader.resource("PD_ABOMINATION_1");
  const display=resourceDisplayName(ref,"PD_ABOMINATION_1");
  assert.equal(display.derived,true);
  assert.ok(display.text.includes("Abomination"));
  assert.equal(ref.names.fr,undefined);
});
test("bulk lookup respects the partition budget and preserves all distinct IDs",async()=>{
  const {groupUniversalResourceIds}=await import("../public/msf-universal-reference.js");
  const {readUniversalResourceBatch}=await import("../src/msf-resource-reference.js");
  const ids=Array.from({length:1424},(_,i)=>"GEAR_TEST_"+i);
  const batches=groupUniversalResourceIds([...ids,ids[0],"../bad"]);
  assert.deepEqual(new Set(batches.flat()),new Set(ids));
  for(const batch of batches){
    assert.ok(batch.length<=250);
    assert.ok(new Set(batch.map(id=>referenceShard(id))).size<=32);
  }
  const result=await readUniversalResourceBatch(assets,["GEAR_GREEN_BIO_MAT_B2","../bad"]);
  assert.equal(result[0].resource.names.fr,"Rayons X");
  assert.equal(result[1].resource,null);
});
test("equipment and ingredient roles come from documented slots and recipes",async()=>{
  const ref=await reader.resource("GEAR_GREEN_DAMAGE_MAT");
  assert.ok(ref.roles.includes("equipment"));
  assert.equal(ref.subcategory,"equipment");
  const xray=await reader.resource("GEAR_GREEN_BIO_MAT_B2");
  assert.ok(xray.roles?.includes("ingredient"));
  assert.equal(xray.subcategory,"component");
});
