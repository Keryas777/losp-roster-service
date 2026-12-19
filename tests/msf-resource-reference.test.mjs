import test from "node:test";
import assert from "node:assert/strict";
import {normalizeOfficialResource,normalizeLegacyResource,mergeResourceReferences,
  resourceCategory,officialResourceImage,resourceIdentification} from "../public/scopely-resource-types.js";
import {catalogResourceReference,combineResourceReference} from "../src/msf-resource-reference.js";

test("official references retain public fields and exclude personal data",()=>{
  const ref=normalizeOfficialResource({id:"GEAR_T1_TEST",name:"Equipment",
    icon:"https://assets.marvelstrikeforce.com/imgs/example.png",quantity:991,
    playerId:"private",directCost:[{item:{id:"GEAR_GREEN_DAMAGE_MAT"},quantity:2},
      {item:{id:"../private"},quantity:4}],flatCost:[{item:"SC",quantity:20}]},
    {source:"game-archive-r2",checkedAt:"2026-12-19T00:00:00Z"});
  assert.equal(ref.category,"gear");
  assert.deepEqual(ref.directCost,[{id:"GEAR_GREEN_DAMAGE_MAT",quantity:2}]);
  assert.deepEqual(ref.flatCost,[{id:"SC",quantity:20}]);
  assert.ok(!JSON.stringify(ref).includes("private"));
  assert.equal(ref.quantity,undefined);
  assert.equal(officialResourceImage("https://evil.example/imgs/a.png"),null);
  assert.equal(officialResourceImage("https://assets.marvelstrikeforce.com/imgs/a.png?token=x"),null);
});
test("existing labels and explicit localized responses merge without inventing names",()=>{
  const legacy=catalogResourceReference("CONSUMABLE_XPLVL20");
  assert.equal(legacy.names.fr,"Module d’entraînement N1");
  const archived=normalizeOfficialResource({id:legacy.id,name:"L1 Training Module"});
  const fr=normalizeOfficialResource({id:legacy.id,name:"Nom officiel"},{language:"fr"});
  const result=combineResourceReference(legacy.id,archived,{fr:{resource:fr}});
  assert.equal(result.names.fr,"Nom officiel");
  assert.equal(result.names.en,"L1 Training Module");
  assert.equal(result.names.archived,"L1 Training Module");
  assert.equal(mergeResourceReferences(null,null),null);
  assert.equal(normalizeLegacyResource({id:"../secret"}),null);
});
test("categories distinguish evidence and do not infer balances",()=>{
  assert.equal(resourceCategory("GEAR_GREEN_BIO_MAT_B2").subcategory,"component");
  assert.equal(resourceCategory("PD_EXAMPLE",{characterId:"Example",noInv:true,noDeco:true}).basis,"portrait probable");
  assert.equal(resourceCategory("PD_EXAMPLE").basis,"préfixe à confirmer");
  assert.equal(resourceCategory("UNRECOGNIZED").category,"unknown");
});

test("identification distinguishes absent evidence from missing localized fields",()=>{
  assert.equal(resourceIdentification({id:"GEAR_UNKNOWN",category:"gear"}).status,"Inconnue des références");
  const partial=resourceIdentification({id:"GEAR_TEST",names:{archived:"Test"}});
  assert.equal(partial.status,"Partiellement identifiée");
  assert.ok(partial.missing.includes("Nom français indisponible"));
  assert.equal(resourceIdentification({id:"TEST",names:{fr:"Essai",en:"Test"},
    descriptions:{fr:"Description"},image:"https://assets.marvelstrikeforce.com/imgs/test.png"}).status,"Identifiée");
});
