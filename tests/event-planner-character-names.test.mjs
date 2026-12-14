import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {GAME_ARCHIVE_ROOT} from "../src/game-catalog-archive.js";
import {plannerGamePathHash} from "../src/event-planner-upgrade-costs.js";
import {readPlannerEnglishCharacterNames} from "../src/event-planner-character-names.js";

const now=Date.parse("2026-12-12T10:00:00.000Z");
const run="11111111-2222-4333-8444-555555555555";
const hash=value=>createHash("sha256").update(value).digest("hex");
const pathFor=page=>"/game/v1/characters?page="+page+"&perPage=100";

function archive(pages){
  const values=new Map(),reads=[];
  const put=(key,value)=>values.set(key,typeof value==="string"?value:JSON.stringify(value));
  for(const [page,payload] of pages){
    const path=pathFor(page),stamp=new Date(now-2*86400000).toISOString();
    const body=JSON.stringify(payload),sha=hash(body);
    const objectKey=GAME_ARCHIVE_ROOT+`diff/runs/${run}/objects/${sha}.json`;
    const receiptKey=GAME_ARCHIVE_ROOT+`diff/runs/${run}/checks/${String(page).padStart(8,"0")}.json`;
    const receipt={version:2,path,status:"changed",checkedAt:stamp,storedAt:stamp,
      sha256:sha,observedSha256:sha,objectKey,sourceRun:run};
    put(objectKey,body);put(receiptKey,receipt);
    put(GAME_ARCHIVE_ROOT+"diff/latest/"+hash(path)+".json",{...receipt,receiptKey,runId:run});
  }
  const bucket={get:async key=>{
    reads.push(key);const text=values.get(key);
    return text===undefined?null:{size:new TextEncoder().encode(text).byteLength,text:async()=>text};
  }};
  return {bucket,reads};
}

test("English names are returned only after every archived page passes receipt and pagination checks",async()=>{
  const first=Array.from({length:100},(_,index)=>({id:"Character"+index,name:"English "+index}));
  const second=[{id:"AbsorbingMan",name:"Absorbing Man",starItems:[{id:"SHARD_ABSORBING_MAN"}]}];
  const source=archive([[1,{data:first,meta:{page:1,perPage:100,perTotal:101}}],
    [2,{data:second,meta:{page:2,perPage:100,perTotal:101}}]]);
  const response=await readPlannerEnglishCharacterNames(source.bucket,now),body=await response.json();
  assert.equal(response.status,200);assert.equal(body.status,"ok");
  assert.equal(body.source,"verified-r2-game-archive");assert.equal(body.total,101);
  assert.equal(body.characters.length,101);
  assert.deepEqual(body.characters.at(-1),{id:"AbsorbingMan",nameEn:"Absorbing Man",
    yellowStarShardItemId:"SHARD_ABSORBING_MAN"});
  assert.equal(source.reads.length,6);
});

test("a missing archived page does not return a partial English-name catalog",async()=>{
  const first=Array.from({length:100},(_,index)=>({id:"Character"+index,name:"English "+index}));
  const source=archive([[1,{data:first,meta:{page:1,perPage:100,perTotal:101}}]]);
  const response=await readPlannerEnglishCharacterNames(source.bucket,now),body=await response.json();
  assert.equal(response.status,503);assert.equal(body.status,"unavailable");
  assert.equal(body.reason,"archive-miss");assert.equal(body.page,2);
});

test("duplicate IDs fail closed while official unnamed non-player rows do not discard valid names",async()=>{
  const duplicate=archive([[1,{data:[{id:"Same",name:"One"},{id:"Same",name:"Two"}],
    meta:{page:1,perPage:100,perTotal:2}}]]);
  const partial=archive([[1,{data:[{id:"Hero",name:"Hero"},{id:"MysteryMan",starItems:[{id:"SHARD_MYSTERYMAN"}]}],
    meta:{page:1,perPage:100,perTotal:2}}]]);
  const duplicateResponse=await readPlannerEnglishCharacterNames(duplicate.bucket,now);
  const partialResponse=await readPlannerEnglishCharacterNames(partial.bucket,now);
  assert.equal(duplicateResponse.status,503);
  const body=await partialResponse.json();
  assert.equal(partialResponse.status,200);assert.equal(body.status,"ok");
  assert.equal(body.total,2);assert.equal(body.covered,1);assert.equal(body.unresolvedNameCount,1);
  assert.deepEqual(body.characters,[{id:"Hero",nameEn:"Hero"}]);
});

test("the production-shaped 539-row catalog preserves all named playable examples across six pages",async()=>{
  const wanted=new Map([["Bastion","Bastion"],["MoleMan","Mole Man"],["MODOK","M.O.D.O.K."],
    ["Doom","Doctor Doom"],["KangTheConqueror","Kang the Conqueror"],
    ["MrFantasticMCU","Mister Fantastic (MCU)"],["InvisibleWomanMCU","Invisible Woman (MCU)"],
    ["FranklinRichards","Franklin Richards"],["Thor","Thor"]]);
  const missingIds=["Groot_Props","RocketRaccoon_BBMinn","RocketRaccoon_Props","Punisher_Iso8NUE","MysteryMan"];
  const all=Array.from({length:539},(_,index)=>({id:"CatalogEntry"+index,name:"Official name "+index}));
  [...wanted].forEach(([id,name],index)=>{all[index]={id,name};});
  missingIds.forEach((id,index)=>{all[all.length-1-index]={id};});
  const pages=[];for(let page=1;page<=6;page++)pages.push([page,{data:all.slice((page-1)*100,page*100),meta:{page,perPage:100,perTotal:539}}]);
  const source=archive(pages),response=await readPlannerEnglishCharacterNames(source.bucket,now),body=await response.json();
  assert.equal(response.status,200);assert.equal(body.total,539);assert.equal(body.covered,534);
  assert.equal(body.unresolvedNameCount,5);assert.equal(body.characters.length,534);
  for(const [id,name] of wanted)assert.equal(body.characters.find(row=>row.id===id)?.nameEn,name);
  assert.equal(source.reads.length,18);
});
