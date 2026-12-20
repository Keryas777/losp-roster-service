// The existing LoSP catalog and verified game archives share one resource
// model. The archive collector owns freshness and retention.
import catalog from "../public/event-planner/data/msf-resource-catalog.json" with {type:"json"};
import {normalizeLegacyResource,mergeResourceReferences} from "../public/scopely-resource-types.js";
import {archivedGameItemReference} from "./game-archive-item-search.js";
import {createUniversalReferenceReader} from "../public/msf-universal-reference.js";
import {cachedGameItemReference} from "./game-catalog-archive.js";

const legacy=new Map(catalog.items.map(item=>[item.id,normalizeLegacyResource(item)]).filter(([,item])=>item));
export function catalogResourceReference(id){return legacy.get(id)||null;}
export function catalogResourceReferences(){return [...legacy.values()];}
export function combineResourceReference(id,archived,localized={}){
  return mergeResourceReferences(catalogResourceReference(id),archived,
    localized.en?.resource,localized.fr?.resource);
}
// Shared read-only lookup for authorized consumers. The existing game
// collector refreshes the underlying archive and enforces its retention.
let assetBinding=null,universalReader=null;
function readerFor(assets){
  if(!assets?.fetch)return null;
  if(assets!==assetBinding){
    assetBinding=assets;
    universalReader=createUniversalReferenceReader(name=>assets.fetch(
      new Request("https://msf-reference.invalid/msf-reference/v1/"+name)));
  }
  return universalReader;
}
export async function readUniversalResourceBatch(assets,ids){
  const reader=readerFor(assets);
  if(!reader)throw Error("assets-unavailable");
  return Promise.all(ids.map(async id=>({id,resource:await reader.resource(id)})));
}
export async function readResourceReference(bucket,id,now=Date.now(),assets=null){
  const reader=readerFor(assets);
  const universal=reader?await reader.resource(id).catch(()=>null):null;
  // Fully localized definitions already contain the static archive fields.
  // Keep the existing archive lookup as a fallback for incomplete entries.
  if(universal?.names?.fr&&universal?.names?.en&&universal?.image){
    return {archived:null,localized:{},resource:mergeResourceReferences(
      catalogResourceReference(id),universal)};
  }
  const archived=await archivedGameItemReference(bucket,id,now);
  const localized={};
  for(const lang of ["en","fr"]){
    const ref=await cachedGameItemReference(bucket,id,lang,now).catch(()=>null);
    if(ref)localized[lang]=ref;
  }
  return {archived,localized,resource:mergeResourceReferences(combineResourceReference(id,archived?.resource,localized),universal)};
}
