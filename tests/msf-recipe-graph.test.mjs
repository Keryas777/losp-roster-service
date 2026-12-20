import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {auditRecipeGraph} from "../tools/msf-recipe-graph.mjs";
import {expandResourceRecipes} from "../public/msf-universal-reference.js";
import {referenceShard} from "../public/msf-universal-reference.js";

test("multiple requested items share lookup and aggregate direct costs", async () => {
  const refs = {
    a:{directCost:[{id:"b",quantity:2},{id:"z",quantity:1}],flatCost:[{id:"z",quantity:99}]},
    b:{directCost:[{id:"z",quantity:3}]},z:{listedAsFlatMaterial:true}
  };
  const calls = new Map();
  const result = await expandResourceRecipes([{id:"a",quantity:2},{id:"a",quantity:1},{id:"b",quantity:4}],
    id => {calls.set(id,(calls.get(id)||0)+1);return refs[id];});
  assert.deepEqual(result.materials,[{id:"z",quantity:33}]);
  assert.deepEqual(result.unresolved,[]);
  assert.ok([...calls.values()].every(n=>n===1));
});
test("unknown quantities never become zero", async () => {
  await assert.rejects(() => expandResourceRecipes([{id:"a",quantity:1}],
    id=>id==="a"?{directCost:[{id:"b",quantity:null}]}:{listedAsFlatMaterial:true}),/Coût invalide/);
});
test("cycles and missing references remain visible across roots", async () => {
  const refs={a:{directCost:[{id:"b",quantity:1}]},b:{directCost:[{id:"a",quantity:1},{id:"missing",quantity:2}]}};
  const result=await expandResourceRecipes([{id:"a",quantity:1}],id=>refs[id]);
  assert.deepEqual(result.cycles,["a"]);assert.deepEqual(result.unresolved,["missing"]);
});
test("archived intermediate recipes reconcile with every available flat cost", async () => {
  const records = {};
  for(let i=0;i<64;i++){
    const file="items-"+i.toString(16).padStart(2,"0")+".json";
    Object.assign(records,JSON.parse(await readFile(new URL("../public/msf-reference/v1/"+file,import.meta.url))));
  }
  const evidence=JSON.parse(await readFile(new URL("../tools/data/msf-item-recipe-evidence-20261220.json",import.meta.url)));
  let count=0;
  for(const [id,{item,source}] of Object.entries(evidence.records)){
    if(!item.directCost?.length)continue;
    count++;
    assert.equal(source.path,"/game/v1/items/"+id);
    assert.deepEqual(records[id].sources.itemRecipe,source);
    assert.ok(records[id].directCost?.length);
  }
  assert.equal(count,267);
  const report=auditRecipeGraph(records);
  assert.ok(report.flat>=9372);
  assert.equal(report.matched,report.flat);
  assert.deepEqual(report.mismatched,[]);
  assert.deepEqual(report.incomplete,[]);
  assert.deepEqual(report.cycles,[]);
});
