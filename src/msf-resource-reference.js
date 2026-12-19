// The existing LoSP catalog and verified game archives share one resource
// model. The archive collector owns freshness and retention.
import catalog from "../public/event-planner/data/msf-resource-catalog.json" with {type:"json"};
import {normalizeLegacyResource,mergeResourceReferences} from "../public/scopely-resource-types.js";
import {archivedGameItemReference} from "./game-archive-item-search.js";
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
export async function readResourceReference(bucket,id,now=Date.now()){
  const archived=await archivedGameItemReference(bucket,id,now);
  const localized={};
  for(const lang of ["en","fr"]){
    const ref=await cachedGameItemReference(bucket,id,lang,now).catch(()=>null);
    if(ref)localized[lang]=ref;
  }
  return {archived,localized,resource:combineResourceReference(id,archived?.resource,localized)};
}
