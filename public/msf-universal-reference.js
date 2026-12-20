import {normalizeOfficialResource,mergeResourceReferences} from "./scopely-resource-types.js";

const ID=/^[A-Za-z0-9_-]{1,180}$/;
export function referenceShard(id,count=64){
  if(!ID.test(id||"")||!Number.isInteger(count)||count<1)return null;
  let hash=2166136261;
  for(let i=0;i<id.length;i++)hash=Math.imul(hash^id.charCodeAt(i),16777619)>>>0;
  return (hash%count).toString(16).padStart(2,"0");
}
// Group requests by asset partition. Each batch stays below the Worker
// subrequest budget and never contains more than 250 identifiers.
export function groupUniversalResourceIds(ids){
  const shards=new Map();
  for(const id of new Set(ids)){
    const shard=referenceShard(id);if(shard===null)continue;
    if(!shards.has(shard))shards.set(shard,[]);
    shards.get(shard).push(id);
  }
  const batches=[];let batch=[],count=0;
  for(const values of shards.values())for(let i=0;i<values.length;i+=250){
    const part=values.slice(i,i+250);
    if(batch.length&&(count===32||batch.length+part.length>250)){
      batches.push(batch);batch=[];count=0;
    }
    batch.push(...part);count++;
  }
  if(batch.length)batches.push(batch);
  return batches;
}
export function normalizeUniversalResource(record){
  if(!ID.test(record?.id||""))return null;
  const cost=rows=>Array.isArray(rows)?rows.map(([id,quantity])=>({id,quantity})):null;
  const base=normalizeOfficialResource({id:record.id,icon:record.image,tier:record.tier,
    stats:record.stats,roles:record.roles,characterId:record.characterId,noInv:record.noInv,noDeco:record.noDeco,
    directCost:Array.isArray(record.directCost)?record.directCost.map(([id,quantity])=>({item:{id},quantity})):null,
    flatCost:Array.isArray(record.flatCost)?record.flatCost.map(([id,quantity])=>({item:{id},quantity})):null},
    {source:"référentiel universel MSF v1"});
  const sources=record.sources||{};
  return mergeResourceReferences(base,{names:record.names,descriptions:record.descriptions,
    nameSources:{fr:sources.localization?.frNAME?"Localisation officielle · "+sources.localization.frNAME.join(" · "):null,
      en:sources.localization?.enNAME?"Localisation officielle · "+sources.localization.enNAME.join(" · "):null,
      archived:record.names?.archived?"Archive de jeu":null},
    directCost:cost(record.directCost),flatCost:cost(record.flatCost),
    roles:record.roles||null,characterIds:record.characterIds||null,characterLabels:record.characterLabels||null,costumeIndex:record.costumeIndex??null,
    listedAsFlatMaterial:record.listedAsFlatMaterial===true,imageCheck:record.imageCheck||null,
    discrepancies:record.discrepancies||null,identityBasis:record.identityBasis,
    sources,provenance:{source:"référentiel universel MSF v1",identityBasis:record.identityBasis}});
}
// Linked character labels are derived from official shard translations.
// They never become official resource names.
export function resourceDisplayName(ref,id){
  const names=ref?.names||{},linked=ref?.characterLabels?.[0]?.names?.fr;
  if(names.fr)return {text:names.fr,derived:false};
  if(linked){
    const prefix=id.startsWith("RS_")?"Étoile rouge":id.startsWith("COSTUME_")?"Costume":"Ressource liée";
    return {text:prefix+" · "+linked,derived:true};
  }
  return {text:names.archived||names.en||id,derived:false};
}
// Each file contains public game definitions only. The caller supplies its
// asset reader, allowing the same interface in a Worker and a static page.
export function createUniversalReferenceReader(readAsset){
  const files=new Map();
  let progressionIndex;
  async function read(name){
    if(!files.has(name)){
      const pending=Promise.resolve().then(()=>readAsset(name)).then(r=>{
        if(!r?.ok)throw Error("Référence indisponible");
        return r.json();
      }).catch(e=>{files.delete(name);throw e;});
      files.set(name,pending);
    }
    return files.get(name);
  }
  return {
    async resource(id){
      const shard=referenceShard(id);if(shard===null)return null;
      const records=await read("items-"+shard+".json");
      const resource=normalizeUniversalResource(records[id]);
      if(!resource)return null;
      // The small reverse index is cached once. An unavailable index must not
      // prevent the existing resource reference from being displayed.
      const index=await (progressionIndex||=read("progression-index.json").catch(()=>null));
      const uses=index?.uses?.[id];
      return uses?.length?{...resource,progressionUses:uses}:resource;
    },
    async progression(rule){
      const data=await read("progression.json");
      if(rule===undefined)return data;
      return Object.hasOwn(data.tables,rule)?data.tables[rule]:null;
    },
    async iso8Abilities(){return read("iso8-abilities.json");},
    async characterGear(id){
      const shard=referenceShard(id,16);if(shard===null)return null;
      const records=await read("characters-"+shard+".json");
      return records[id]||null;
    }
  };
}
// Expand direct recipes only. Flat costs are already expanded and must never
// be added again. Unknown leaves are reported separately from known costs.
export async function expandResourceRecipe(id,quantity,lookup,{maxVisits=50000}={}){
  if(!ID.test(id||"")||!Number.isSafeInteger(quantity)||quantity<0)throw Error("Entrée invalide");
  const totals=new Map(),unresolved=new Set(),cycles=new Set();
  let visits=0;
  async function visit(key,n,path){
    if(!n)return;
    if(++visits>maxVisits)throw Error("Limite de parcours atteinte");
    if(path.has(key)){cycles.add(key);return;}
    const ref=await lookup(key);
    if(!ref){unresolved.add(key);return;}
    if(!ref.directCost?.length){
      if(!ref.listedAsFlatMaterial&&ref.category!=="currency"){unresolved.add(key);return;}
      const total=(totals.get(key)||0)+n;
      if(!Number.isSafeInteger(total))throw Error("Quantité trop grande");
      totals.set(key,total);return;
    }
    const next=new Set(path);next.add(key);
    for(const c of ref.directCost){
      if(!ID.test(c?.id||"")||!Number.isSafeInteger(c.quantity)||c.quantity<0)throw Error("Coût invalide");
      const total=n*c.quantity;
      if(!Number.isSafeInteger(total))throw Error("Quantité trop grande");
      await visit(c.id,total,next);
    }
  }
  await visit(id,quantity,new Set());
  return {materials:[...totals].map(([id,quantity])=>({id,quantity})),unresolved:[...unresolved],cycles:[...cycles]};
}

// Expand several requested items together. The same ingredient is accumulated
// once per actual use. Direct and flat representations are never added together.
export async function expandResourceRecipes(requirements,lookup,options={}){
  if(!Array.isArray(requirements)||typeof lookup!=="function")throw Error("Entrée invalide");
  const roots=new Map(),cache=new Map(),materials=new Map(),unresolved=new Set(),cycles=new Set();
  for(const row of requirements){
    if(!ID.test(row?.id||"")||!Number.isSafeInteger(row.quantity)||row.quantity<0)
      throw Error("Entrée invalide");
    const total=(roots.get(row.id)||0)+row.quantity;
    if(!Number.isSafeInteger(total))throw Error("Quantité trop grande");
    roots.set(row.id,total);
  }
  const resolve=id=>{
    if(!cache.has(id))cache.set(id,Promise.resolve().then(()=>lookup(id)));
    return cache.get(id);
  };
  for(const [id,quantity] of roots){
    if(!quantity)continue;
    const result=await expandResourceRecipe(id,quantity,resolve,options);
    for(const row of result.materials){
      const total=(materials.get(row.id)||0)+row.quantity;
      if(!Number.isSafeInteger(total))throw Error("Quantité trop grande");
      materials.set(row.id,total);
    }
    for(const key of result.unresolved)unresolved.add(key);
    for(const key of result.cycles)cycles.add(key);
  }
  return {materials:[...materials].map(([id,quantity])=>({id,quantity})),
    unresolved:[...unresolved],cycles:[...cycles]};
}
