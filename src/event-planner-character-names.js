// English character names come from the receipt-verified public game archive.
// The French character catalog remains the presentation source in the browser.
import {GAME_ARCHIVE_ROOT} from "./game-catalog-archive.js";
import {readVerifiedGameObject} from "./event-planner-upgrade-costs.js";

const PAGE_SIZE=100,MAX_CHARACTERS=2000;
const HEADERS={"Cache-Control":"private, no-store, max-age=0",
  "CDN-Cache-Control":"no-store","X-Robots-Tag":"noindex",
  "X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const json=(body,status=200)=>Response.json(body,{status,headers:HEADERS});
const pagePath=page=>"/game/v1/characters?page="+page+"&perPage="+PAGE_SIZE;

export async function readPlannerEnglishCharacterNames(bucket,now=Date.now()){
  if(!bucket?.get)return json({error:"storage-unavailable"},503);
  const first=await readVerifiedGameObject(bucket,pagePath(1),now);
  if(first.status!=="available"||!Array.isArray(first.payload))
    return json({status:"unavailable",reason:first.reason||"invalid-character-page"},503);
  const total=first.meta?.perTotal;
  if(!Number.isSafeInteger(total)||total<1||total>MAX_CHARACTERS||
     first.meta?.page!==1||first.meta?.perPage!==PAGE_SIZE)
    return json({status:"unavailable",reason:"invalid-character-pagination"},503);
  const pageCount=Math.ceil(total/PAGE_SIZE);
  const pages=[first];
  for(let page=2;page<=pageCount;page++){
    const source=await readVerifiedGameObject(bucket,pagePath(page),now);
    if(source.status!=="available"||!Array.isArray(source.payload))
      return json({status:"unavailable",reason:source.reason||"character-page-unavailable",page},503);
    if(source.meta?.page!==page||source.meta?.perPage!==PAGE_SIZE||source.meta?.perTotal!==total)
      return json({status:"unavailable",reason:"inconsistent-character-pagination",page},503);
    pages.push(source);
  }
  const names=new Map(),ids=new Set();let unresolvedNameCount=0;
  for(let pageIndex=0;pageIndex<pages.length;pageIndex++){
    const expected=Math.min(PAGE_SIZE,total-pageIndex*PAGE_SIZE);
    const rows=pages[pageIndex].payload;
    if(rows.length!==expected)return json({status:"unavailable",reason:"incomplete-character-page",page:pageIndex+1},503);
    for(const row of rows){
      if(typeof row?.id!=="string"||! /^[A-Za-z0-9:_-]{1,120}$/.test(row.id)||ids.has(row.id))
        return json({status:"unavailable",reason:"invalid-character-name",page:pageIndex+1},503);
      ids.add(row.id);
      if(typeof row?.name!=="string"||!row.name.trim()){
        unresolvedNameCount++;
        continue;
      }
      const character={nameEn:row.name.trim()};
      if(Array.isArray(row.traits)&&row.traits.every(trait=>
        typeof trait==="string"&&/^[A-Za-z0-9:_-]{1,120}$/.test(trait)))
        character.traits=[...new Set(row.traits)];
      const firstStarItem=Array.isArray(row.starItems)?row.starItems[0]:null;
      const shardItemId=typeof firstStarItem==="string"?firstStarItem:firstStarItem?.id??firstStarItem?.item?.id;
      if(typeof shardItemId==="string"&&/^SHARD_[A-Z0-9:_-]{1,190}$/.test(shardItemId))
        character.yellowStarShardItemId=shardItemId;
      names.set(row.id,character);
    }
  }
  if(ids.size!==total)return json({status:"unavailable",reason:"incomplete-character-catalog"},503);
  return json({status:"ok",source:"verified-r2-game-archive",retrievedAt:new Date(now).toISOString(),
    total,covered:names.size,unresolvedNameCount,characters:[...names].map(([id,character])=>({id,...character}))});
}

export const eventPlannerCharacterNameInternals={pagePath};
