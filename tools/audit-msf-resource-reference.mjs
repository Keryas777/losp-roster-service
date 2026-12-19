#!/usr/bin/env node
// Offline aggregate audit. Inputs must be authorized game evidence and private
// inventory counts. No individual inventory rows or account IDs are printed.
import {readFile} from "node:fs/promises";
import catalog from "../public/event-planner/data/msf-resource-catalog.json" with {type:"json"};
import {normalizeOfficialResource,normalizeLegacyResource,mergeResourceReferences} from "../public/scopely-resource-types.js";
const args=process.argv.slice(2);
const arg=name=>args[args.indexOf(name)+1];
if(!args.includes("--evidence")||!args.includes("--inventory")){
  console.error("Usage: node tools/audit-msf-resource-reference.mjs --evidence public-evidence.jsonl --inventory inventory-counts.jsonl");
  process.exit(1);
}
async function rows(file){return (await readFile(file,"utf8")).split(/\r?\n/).filter(s=>s.trim()).flatMap(s=>JSON.parse(s));}
const evidence=await rows(arg("--evidence")), inventory=await rows(arg("--inventory"));
const legacy=new Map(catalog.items.map(x=>[x.id,normalizeLegacyResource(x)]));
const refs=new Map(legacy),invalid=[];
for(const e of evidence){
  if(e?.path!=="/game/v1/items/"+e?.id||e.data?.id!==e.id||
     !/^[a-f0-9]{64}$/.test(e.sha256||"")||!Number.isFinite(Date.parse(e.checkedAt))){
    invalid.push(1);continue;
  }
  const r=normalizeOfficialResource(e.data,{source:"game-archive-r2",checkedAt:e.checkedAt,sha256:e.sha256});
  if(r)refs.set(r.id,mergeResourceReferences(legacy.get(r.id),r));
}
for(const r of [...refs.values()])for(const child of r.related||[])
  if(!refs.has(child.id))refs.set(child.id,child);
const counts=new Map();
for(const [id,n] of inventory)if(typeof id==="string"&&Number.isSafeInteger(n)&&n>0)
  counts.set(id,(counts.get(id)||0)+n);
function measure(map){
  const values=[...map.values()],byCategory={};
  for(const r of values)byCategory[r.category]=(byCategory[r.category]||0)+1;
  let ids=0,lines=0,frIds=0,frLines=0,images=0;
  for(const [id,n] of counts){const r=map.get(id);if(!r)continue;
    if(r.names?.fr||r.names?.en||r.names?.archived){ids++;lines+=n;}
    if(r.names?.fr){frIds++;frLines+=n;}
    if(r.image)images++;
  }
  return {resources:values.length,categories:byCategory,
    french:values.filter(r=>r.names?.fr).length,english:values.filter(r=>r.names?.en).length,
    archivedName:values.filter(r=>r.names?.archived).length,
    images:values.filter(r=>r.image).length,
    categorized:values.filter(r=>r.category!=="unknown").length,
    directRecipes:values.filter(r=>r.directCost?.length).length,
    inventory:{namedIds:ids,namedLines:lines,frenchIds:frIds,frenchLines:frLines,imageIds:images}};
}
console.log(JSON.stringify({evidenceRows:evidence.length,invalidEvidence:invalid.length,
  inventory:{unique:counts.size,lines:[...counts.values()].reduce((a,b)=>a+b,0)},
  before:measure(legacy),after:measure(refs),
  qualification:"Linked archive metadata; original-byte SHA is checked by the production R2 reader, not by this offline export."},null,2));
