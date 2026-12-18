import {readVerifiedGameObject} from "./event-planner-upgrade-costs.js";

// Read only the existing verified archive. No Scopely request or collection is triggered.
export async function readPlannerItemReferences(bucket,ids,now=Date.now()){
  const headers={"Cache-Control":"private, no-store, max-age=0","CDN-Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
  const reply=(body,status=200)=>Response.json(body,{status,headers});
  if(!Array.isArray(ids)||!ids.length||ids.length>6||new Set(ids).size!==ids.length||
    ids.some(id=>typeof id!=="string"||!/^[A-Za-z0-9:_-]{1,120}$/.test(id)))
    return reply({error:"invalid-items"},400);
  const items=[];
  for(const id of ids){
    let source;
    try{source=await readVerifiedGameObject(bucket,"/game/v1/items/"+id,now);}catch{}
    const item=source?.status==="available"?source.payload:null;
    if(item?.id!==id){items.push({id,status:"unknown"});continue;}
    let french;
    try{french=await readVerifiedGameObject(bucket,"/game/v1/items/"+id+"?lang=fr",now);}catch{}
    const localized=french?.status==="available"&&french.payload?.id===id?french.payload:null;
    const named=typeof localized?.name==="string"&&localized.name?localized.name:item.name;
    const name=typeof named==="string"&&named.length<=180?named:null;
    const icon=typeof item.icon==="string"&&/^https:\/\/assets\.marvelstrikeforce\.com\//i.test(item.icon)?item.icon:null;
    items.push({id,status:"known",name,icon,language:localized?.name?"fr":"source"});
  }
  return reply({status:"ok",items});
}
