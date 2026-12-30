import test from "node:test";
import assert from "node:assert/strict";
import {mergeCalendarEvent} from "../../public/event-planner/lib/calendar.js";
import {overviewCostRows,overviewFeasibility,overviewCategory,descriptionBlocks,gearRequirementLabel,isoRequirementLabel} from "../../public/event-planner/lib/overview-presentation.js";

test("French personal text wins over English calendar metadata by ID",()=>{
  const catalog={id:"a",name:"Doom's Decree",subName:"Spend Campaign Energy",details:"English",type:"milestone",startTime:10};
  const personal={id:"a",name:"Décret de Fatalis",subName:"Dépenser de l’énergie de campagne",details:"Texte officiel",type:"wrong",startTime:0,milestone:{scoring:{}}};
  const result=mergeCalendarEvent(catalog,personal);
  assert.equal(result.name,personal.name);assert.equal(result.subName,personal.subName);
  assert.equal(result.details,personal.details);assert.equal(result.type,"milestone");assert.equal(result.startTime,10);
  assert.equal(mergeCalendarEvent(catalog,{id:"a",name:"",subName:null}).name,catalog.name);
  assert.equal(mergeCalendarEvent(catalog,personal,"en").name,catalog.name);
});
test("official cumulative shard costs are shown gross and inventory is subtracted once",()=>{
  // Values from the verified yellowStarTotalShards game archive.
  for(const [from,held,gross,missing] of [[3,24,710,686],[2,30,765,735],[6,0,300,300],[3,900,710,0]]){
    const thresholds={2:45,3:100,6:510,7:810};
    const cost={status:"known",kind:"yellowStars",yellowStarShardItemId:"SHARD_TEST",
      shardRange:{minimum:0,maximum:thresholds[7]-thresholds[from]},costs:[{itemId:"SC",quantity:500000}]};
    const rows=overviewCostRows(cost,{stockFor:id=>id==="SHARD_TEST"?{quantity:held}:null});
    assert.equal(rows[0].id,"SC");assert.equal(rows[0].held,null);
    assert.deepEqual(rows[1],{id:"SHARD_TEST",required:gross,held,missing,status:missing?"missing":"covered"});
  }
});
test("unknown stock is distinct from zero and known shortages take priority",()=>{
  const cost={status:"known",kind:"gearTier",costs:[{itemId:"A",quantity:10},{itemId:"B",quantity:3}]};
  const rows=overviewCostRows(cost,{stockFor:id=>id==="A"?{quantity:0}:null});
  assert.equal(overviewFeasibility(rows),"resource");assert.equal(rows[1].missing,null);
  assert.equal(overviewFeasibility(rows,{quality:"verified-upper-bound"}),"unknown");
  assert.equal(overviewFeasibility(overviewCostRows(cost,{stockFor:()=>({quantity:20})})),"doable");
  assert.equal(overviewCategory({status:"done"}, "resource"),"done");
  assert.equal(overviewCategory({status:"unknown",requirementDetails:[{code:"yellowStars",status:"unmet"}]}),"upgrade");
  assert.equal(overviewCategory({status:"unknown"},"resource"),"resource");
});
test("official descriptions preserve wording and compound names while formatting lists",()=>{
  const blocks=descriptionBlocks("Progressez ainsi : - Combattre avec Homme-taupe. - Améliorer l’ISO-8.\n\nRécompenses : 10 éclats.\nClassement : les meilleurs.");
  assert.deepEqual(blocks.filter(x=>x.kind==="bullet").map(x=>x.text),["Combattre avec Homme-taupe.","Améliorer l’ISO-8."]);
  assert.ok(blocks.some(x=>x.topic==="rewards"));assert.ok(blocks.some(x=>x.topic==="ranking"));
  assert.equal(descriptionBlocks("<p>Texte officiel</p><ul><li>Action A</li><li>Action B</li></ul>").filter(x=>x.kind==="bullet").length,2);
});

test("gear requirement display only uses an arrow when an upgrade is needed",()=>{
  assert.equal(gearRequirementLabel(20,21),"G20 → G21");
  assert.equal(gearRequirementLabel(20,20),"Condition remplie · G20 actuel · G20 requis");
  assert.equal(gearRequirementLabel(21,20),"Condition remplie · G21 actuel · G20 requis");
  assert.equal(gearRequirementLabel(null,19),"G? · G19 requis");
});


test("ISO-8 requirements display the shared P4 level threshold and higher levels as satisfied",()=>{
  assert.equal(isoRequirementLabel(18,18),"Condition remplie · P4 niveau 3 minimum");
  assert.equal(isoRequirementLabel(20,18),"Condition remplie · P4 niveau 3 minimum");
  assert.equal(isoRequirementLabel(17,18),"P4 niveau 2 → P4 niveau 3");
  assert.equal(isoRequirementLabel(null,18),"ISO-8 actuel à vérifier · P4 niveau 3 requis");
  assert.equal(isoRequirementLabel(0,18),"Aucun ISO-8 → P4 niveau 3");
});
