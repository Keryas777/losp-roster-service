// Temporary, one-shot production qualification. Remove after the incident is resolved.
// Only aggregate response shapes are retained. The selected reference's OAuth
// grant is used through the existing coordinator and never leaves the Worker.
import {readEventReferenceConfig} from "./game-events-reference.js";
import {CAPTAIN_PREFIX,getCaptainRecord} from "./captain-vault.js";
import {tokenForKey} from "./admin-data-api.js";
import {eventPlannerInternals} from "./event-planner-cache.js";

const KEY="oauth-reference/v1/planner-availability-qualification-20261219.json";
const opts={httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}};
export async function qualifyPlannerProduction(env,fetchImpl=fetch,now=Date.now()){
  const bucket=env?.CAPTAIN_BUCKET;
  if(!bucket?.get||!bucket?.put)return;
  if(await bucket.get(KEY))return;
  const claim=await bucket.put(KEY,JSON.stringify({status:"running",at:new Date(now).toISOString()}),
    {...opts,onlyIf:new Headers({"If-None-Match":"*"})});
  if(!claim)return;
  const report={version:1,at:new Date(now).toISOString(),status:"unavailable",checks:[]};
  try{
    const config=await readEventReferenceConfig(bucket);
    if(!config)throw Error("reference-unavailable");
    const grant=await getCaptainRecord(bucket,env.CAPTAIN_ENCRYPTION_KEY_HEX,CAPTAIN_PREFIX+config.session,now);
    if(!grant?.scope?.split(/\s+/).includes("m3p.f.pr.act"))throw Error("scope-unavailable");
    const token=await tokenForKey(env,CAPTAIN_PREFIX+config.session);
    if(!token)throw Error("oauth-unavailable");
    for(const lang of ["fr","en"])for(const mode of ["previous","explicit"]){
      const samples=[];
      const instrument=async(url,options)=>{
        const u=new URL(url);
        if(mode==="previous"&&u.searchParams.get("page")==="1"){
          u.searchParams.delete("page");u.searchParams.delete("perPage");
        }
        const response=await fetchImpl(u,options);
        let body=null;try{body=await response.clone().json();}catch{}
        const meta=body?.meta,rows=body?.data;
        samples.push({httpStatus:response.status,topKeys:body&&typeof body==="object"?Object.keys(body).sort():[],
          metaKeys:meta&&typeof meta==="object"?Object.keys(meta).sort():[],
          page:Number.isSafeInteger(meta?.page)?meta.page:null,
          perPage:Number.isSafeInteger(meta?.perPage)?meta.perPage:null,
          total:Number.isSafeInteger(meta?.perTotal)?meta.perTotal:null,
          asOfType:typeof meta?.asOf,count:Array.isArray(rows)?rows.length:null,
          invalidIds:Array.isArray(rows)?rows.filter(row=>typeof row?.id!=="string"||!/^[a-f0-9]{24}$/.test(row.id)).length:null,
          duplicates:Array.isArray(rows)?rows.length-new Set(rows.map(row=>row?.id)).size:null});
        return response;
      };
      const result=await eventPlannerInternals.fetchPaged(token,"/player/v1/events",{lang,eventInfo:"full"},instrument,2);
      report.checks.push({lang,mode,result:result.error||"complete",count:result.data?.length??null,samples});
    }
    report.status="completed";
  }catch{report.status="unavailable";}
  await bucket.put(KEY,JSON.stringify(report),opts);
}
