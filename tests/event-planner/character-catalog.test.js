import test from "node:test";
import assert from "node:assert/strict";
import {resolveCharacterNames} from "../../public/event-planner/lib/character-catalog.js";

test("an ID-shaped nameKey is displayed only when the official character name attests it",()=>{
  assert.deepEqual(resolveCharacterNames({id:"Bastion",nameKey:"Bastion"},{nameEn:"Bastion"}),
    {nameEn:"Bastion",nameFr:"Bastion"});
  assert.deepEqual(resolveCharacterNames({id:"ShadowWar_Unit_07",nameKey:"ShadowWar_Unit_07"},
    {nameEn:"Doctor Doom"}),{nameEn:"Doctor Doom",nameFr:null});
});

test("verified French names stay in the display layer and official English names feed analysis",()=>{
  assert.deepEqual(resolveCharacterNames({id:"Doom",nameKey:"Docteur Fatalis"},{nameEn:"Doctor Doom"}),
    {nameEn:"Doctor Doom",nameFr:"Docteur Fatalis"});
});

test("the official English name remains a safe fallback when French catalog data is absent",()=>{
  assert.deepEqual(resolveCharacterNames({id:"MODOK",nameKey:"MODOK"},{nameEn:"M.O.D.O.K."}),
    {nameEn:"M.O.D.O.K.",nameFr:null});
});
