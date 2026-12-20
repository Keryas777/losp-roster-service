// Read-only adapter for the existing R2 game archive. Run with an authorized
// bucket binding or a local adapter exposing get(key). No player paths are read.
import {PROGRESSION_PATHS} from "./msf-progression-paths.mjs";
const ROOT="game-archive/v1/diff/";
const SHA=/^[a-f0-9]{64}$/;
const ID=/^[A-Za-z0-9_-]{1,180}$/;
const QUERIES=[
  "?abilityKits=none&costumes=none&gearTiers=full&pieceInfo=none&pieceDirectCost=full&pieceFlatCost=none",
  "?abilityKits=none&costumes=none&gearTiers=full&pieceInfo=none&pieceDirectCost=none&pieceFlatCost=full",
  "?abilityKits=none&costumes=none&gearTiers=full&pieceInfo=full&pieceDirectCost=none&pieceFlatCost=none"
];
const COSTUMES="?abilityKits=none&costumes=full&gearTiers=none&pieceInfo=none&pieceDirectCost=none&pieceFlatCost=none";
async function sha(text){
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text)))]
    .map(x=>x.toString(16).padStart(2,"0")).join("");
}
async function small(bucket,key){
  const obj=await bucket.get(key);
  if(!obj||obj.size>8000)throw Error("metadata-unavailable");
  return JSON.parse(await obj.text());
}
async function readVerifiedDefinition(bucket,path,now){

  const p=await small(bucket,ROOT+"latest/"+await sha(path)+".json");
  if(p.path!==path||!SHA.test(p.sha256||"")||
    !p.objectKey?.startsWith(ROOT+"runs/")||!p.objectKey.endsWith("/objects/"+p.sha256+".json")||
    !/^game-archive\/v1\/diff\/runs\/[a-f0-9-]{36}\/checks\/\d{8}\.json$/i.test(p.receiptKey||""))
    throw Error("invalid-pointer");
  const receipt=await small(bucket,p.receiptKey);
  if(receipt.version!==2||!["changed","unchanged"].includes(receipt.status)||
    receipt.path!==path||receipt.sha256!==p.sha256||receipt.objectKey!==p.objectKey||
    receipt.storedAt!==p.storedAt||receipt.checkedAt!==p.checkedAt)throw Error("invalid-receipt");
  const age=now-Date.parse(p.storedAt);
  if(!Number.isFinite(age)||age < -300000||age>=30*86400000)throw Error("expired");
  const obj=await bucket.get(p.objectKey);
  if(!obj||obj.size>750000)throw Error("object-unavailable");
  const raw=await obj.text();
  if(await sha(raw)!==p.sha256)throw Error("sha256-mismatch");
  const parsed=JSON.parse(raw);
  if(!Object.hasOwn(parsed,"data"))throw Error("invalid-game-json");
  return {parsed,p};
}
export async function readVerifiedGameDefinition(bucket,path,now=Date.now()){
  if(!/^\/game\/v1\/characters(?:\?page=[1-9]\d*&perPage=100|\/[A-Za-z0-9_-]+\?[^#]+)$/.test(path))
    throw Error("invalid-game-path");
  const {parsed,p}=await readVerifiedDefinition(bucket,path,now);
  return {data:parsed.data,source:{path,sha256:p.sha256,checkedAt:p.checkedAt}};
}
// One definition per call keeps R2 reads bounded. No player paths are accepted.
export async function readVerifiedProgressionDefinition(bucket,path,now=Date.now()){
  if(!PROGRESSION_PATHS.includes(path))throw Error("invalid-progression-path");
  const {parsed,p}=await readVerifiedDefinition(bucket,path,now);
  return {path,sha256:p.sha256,semanticHash:p.semanticHash,checkedAt:p.checkedAt,
    storedAt:p.storedAt,object:parsed};
}
export async function extractCharacterDefinition(bucket,id,now=Date.now()){
  if(!ID.test(id||""))throw Error("invalid-character");
  const items=new Map(),recipes={},slots={},costumes=[],sources=[],issues=[];
  function item(v){
    if(!ID.test(v?.id||""))return;
    const dest=items.get(v.id)||{id:v.id};
    for(const k of ["name","description","icon","tier","stats"])
      if(v[k]!==undefined&&v[k]!==null)dest[k]=v[k];
    items.set(v.id,dest);
  }
  for(const query of QUERIES){
    let result;
    try{result=await readVerifiedGameDefinition(bucket,"/game/v1/characters/"+id+query,now);}
    catch(e){issues.push(String(e.message));continue;}
    if(result.data?.id!==id){issues.push("character-mismatch");continue;}
    sources.push(result.source);
    for(const [tier,t] of Object.entries(result.data.gearTiers||{})){
      if(!Array.isArray(t?.slots))continue;
      const row=[];
      for(const slot of t.slots){
        const piece=slot?.piece;
        if(!ID.test(piece?.id||""))continue;
        item(piece);row.push([piece.id,slot.level??null]);
        for(const kind of ["directCost","flatCost"]){
          const cost=[];
          for(const c of piece[kind]||[]){
            if(!ID.test(c?.item?.id||"")||!Number.isSafeInteger(c.quantity)||c.quantity<0)continue;
            item(c.item);cost.push([c.item.id,c.quantity]);
          }
          if(cost.length){recipes[piece.id]||={};recipes[piece.id][kind]=cost;}
        }
      }
      if(row.length===6){slots[id]||={};slots[id][tier]=row;}
    }
  }
  try{
    const r=await readVerifiedGameDefinition(bucket,"/game/v1/characters/"+id+COSTUMES,now);
    if(r.data?.id===id){
      sources.push(r.source);
      for(const [n,c] of Object.entries(r.data.costumes||{}))if(ID.test(c?.id||""))costumes.push([c.id,id,n]);
    }
  }catch(e){issues.push(String(e.message));}
  return {gear:{items:[...items.values()],recipes,slots},costumes,sources,issues};
}
export async function extractCharacterLinks(bucket,now=Date.now()){
  const links=[],sources=[];
  for(let page=1;page<=6;page++){
    const r=await readVerifiedGameDefinition(bucket,"/game/v1/characters?page="+page+"&perPage=100",now);
    if(!Array.isArray(r.data))throw Error("invalid-character-list");
    sources.push(r.source);
    for(const c of r.data)for(const item of c.starItems||[])
      if(ID.test(item?.id||"")&&ID.test(c.id||""))links.push([item.id,c.id,c.name||null]);
  }
  return {links,sources};
}

// Exact documented item IDs only. The same receipt, retention and byte SHA
// checks as the progression reader apply. No player endpoint is accepted.
export async function readVerifiedItemRecipeDefinition(bucket,id,now=Date.now()){
  if(!ID.test(id||""))throw Error("invalid-item-id");
  const path="/game/v1/items/"+id;
  const {parsed,p}=await readVerifiedDefinition(bucket,path,now);
  if(parsed.data?.id!==id)throw Error("item-id-mismatch");
  return {item:parsed.data,source:{path,sha256:p.sha256,semanticHash:p.semanticHash,checkedAt:p.checkedAt}};
}
