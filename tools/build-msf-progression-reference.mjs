#!/usr/bin/env node
// Build public, static progression references from verified game-archive exports.
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {pathToFileURL} from "node:url";

import {PROGRESSION_TABLES,PROGRESSION_PATHS} from "./msf-progression-paths.mjs";
export {PROGRESSION_TABLES,PROGRESSION_PATHS};
const idPattern=/^[A-Za-z0-9_-]{1,180}$/;
const imagePattern=/^https:\/\/assets\.marvelstrikeforce\.com\/imgs\/[^?#]+$/;
const hash=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function verifyExport(record){
  if(!PROGRESSION_PATHS.includes(record?.path)||!/^[a-f0-9]{64}$/.test(record.sha256||"")||
    !/^[a-f0-9]{64}$/.test(record.semanticHash||"")||!Number.isFinite(Date.parse(record.checkedAt))||
    !record.object||!Object.hasOwn(record.object,"data"))throw Error("Invalid archive export");
  const semantic=structuredClone(record.object);
  if(semantic.meta){delete semantic.meta.asOf;delete semantic.meta.hashes;}
  if(hash(semantic)!==record.semanticHash)throw Error("Semantic hash mismatch: "+record.path);
}
export function buildProgression(records){
  const byPath=new Map();
  for(const record of records){
    verifyExport(record);
    if(byPath.has(record.path))throw Error("Duplicate source: "+record.path);
    byPath.set(record.path,record);
  }
  if(PROGRESSION_PATHS.some(p=>!byPath.has(p)))throw Error("Incomplete progression export");
  const tables={},sources={},uses={},items={};
  const source=r=>({path:r.path,sha256:r.sha256,semanticHash:r.semanticHash,checkedAt:r.checkedAt});
  function compact(value,rule,path=[],context={}){
    if(Array.isArray(value))return value.map((v,i)=>compact(v,rule,[...path,i],context));
    if(!value||typeof value!=="object")return value;
    if(path.length===1&&Number.isInteger(value.xpReward))context={xpReward:value.xpReward};
    if(value.item&&idPattern.test(value.item.id||"")){
      const item=value.item,id=item.id;
      const previous=items[id];
      if(previous&&JSON.stringify(previous)!==JSON.stringify(item))throw Error("Conflicting item: "+id);
      items[id]=item;
      const use={rule,path};
      if(Number.isSafeInteger(value.quantity)&&value.quantity>=0)use.quantity=value.quantity;
      if(context.xpReward!==undefined)use.xpReward=context.xpReward;
      (uses[id]||=[]).push(use);
      const rest={...value,item:id};
      return Object.fromEntries(Object.entries(rest).map(([k,v])=>[k,k==="item"?v:compact(v,rule,[...path,k],context)]));
    }
    return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,compact(v,rule,[...path,k],context)]));
  }
  for(const name of PROGRESSION_TABLES){
    const r=byPath.get("/game/v1/upgradeData/"+name);
    sources[name]=source(r);tables[name]=compact(r.object.data,name);
  }
  const iso=byPath.get("/game/v1/iso8Abilities");
  return {progression:{schemaVersion:1,sources,tables},index:{schemaVersion:1,uses},items,
    iso:{schemaVersion:1,source:source(iso),abilities:iso.object.data}};
}
function shard(id){
  let h=2166136261;
  for(const c of id)h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;
  return (h%64).toString(16).padStart(2,"0");
}
const serialize=x=>JSON.stringify(x)+"\n";
export async function writeProgression(records,output){
  const built=buildProgression(records);
  await mkdir(output,{recursive:true});
  for(const [name,value] of [["progression.json",built.progression],["progression-index.json",built.index],["iso8-abilities.json",built.iso]])
    await writeFile(join(output,name),serialize(value));
  const groups=new Map();
  for(const [id,item] of Object.entries(built.items)){
    const s=shard(id);if(!groups.has(s))groups.set(s,[]);
    groups.get(s).push([id,item]);
  }
  for(const [s,entries] of groups){
    const file=join(output,"items-"+s+".json");
    const rows=JSON.parse(await readFile(file,"utf8"));
    let changed=false;
    for(const [id,item] of entries){
      const r=rows[id]||{id,identityBasis:"archived-game-id",sources:{}};
      let enriched=!rows[id];
      if(r.identityBasis==="localization-key"){
        r.identityBasis="archived-game-id";enriched=true;
      }
      if(item.name&&!r.names?.archived){(r.names||={}).archived=item.name;enriched=true;}
      if(item.description&&!r.descriptions?.archived){(r.descriptions||={}).archived=item.description;enriched=true;}
      if(imagePattern.test(item.icon||"")&&!r.image){r.image=item.icon;enriched=true;}
      if(enriched){(r.sources||={}).progressionDefinition=true;rows[id]=r;changed=true;}
    }
    if(changed)await writeFile(file,serialize(rows));
  }
  return built;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [input,output]=process.argv.slice(2);
  if(!input||!output)throw Error("Usage: node tools/build-msf-progression-reference.mjs INPUT_DIR OUTPUT_DIR");
  const records=await Promise.all(PROGRESSION_PATHS.map(async path=>{
    const name=path.split("/").at(-1);
    return JSON.parse(await readFile(join(input,name+".json"),"utf8"));
  }));
  const r=await writeProgression(records,output);
  console.log(JSON.stringify({tables:Object.keys(r.progression.tables).length,items:Object.keys(r.items).length,
    uses:Object.values(r.index.uses).reduce((a,v)=>a+v.length,0)}));
}
