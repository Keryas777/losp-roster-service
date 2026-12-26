// Shared private cache handler for the existing consent-scoped Durable Object.
import { API_KEY } from "./player-card.js";
import {fetchPersonalRoster} from "./roster-collector.js";
import {normalizePlannerRoster} from "./personal-roster-normalization.js";
import {plannerPersonalProgressResponse} from "./event-planner-personal-progress.js";
const ROOT="https://api.marvelstrikeforce.com";
const MAX_BYTES=5_000_000, CACHE_MS=300_000, PAGE_SIZE=100;
const HEADERS={"Cache-Control":"private, no-store, max-age=0","CDN-Cache-Control":"no-store",
  "X-Robots-Tag":"noindex","X-Content-Type-Options":"nosniff",
  "Referrer-Policy":"no-referrer","Vary":"Cookie"};
const json=(value,status=200)=>Response.json(plannerPersonalProgressResponse(value),{status,headers:HEADERS});
const object=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const requiredScope={events:"m3p.f.pr.act",detail:"m3p.f.pr.act",roster:"m3p.f.pr.ros",inventory:"m3p.f.pr.inv"};
const PERSONAL_EVENTS_MAX_AGE=15*60_000,EVENT_REFRESH_COOLDOWN=10_000;
function validEventCache(entry,lang,now){
  const response=entry?.response,upstream=response?.upstream,rows=response?.data;
  const observed=Date.parse(response?.retrievedAt||"");
  return Number.isSafeInteger(entry?.expiresAt)&&response?.status==="ok"&&response.resource==="events"&&response.lang===lang&&
    Number.isFinite(observed)&&observed<=now+60_000&&now-observed<=PERSONAL_EVENTS_MAX_AGE&&
    upstream?.totalVerified===true&&Number.isSafeInteger(upstream.total)&&
    Number.isSafeInteger(upstream.pages)&&upstream.pages>0&&Array.isArray(rows)&&
    upstream.total===rows.length&&rows.every(row=>typeof row?.id==="string"&&/^[a-f0-9]{24}$/.test(row.id))&&
    new Set(rows.map(row=>row.id)).size===rows.length;
}
function providerCode(body){
  const candidates=[body?.errorCode,body?.error_code,body?.code,
    body?.error,body?.error?.code,body?.error?.errorCode,
    Array.isArray(body?.errors)?body.errors[0]?.code:null];
  for(const value of candidates){
    const code=String(value??"");
    if(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(code))return code;
  }
  return null;
}
function providerDiagnostic(path,params,status,error,code=null){
  const endpoint=path.startsWith("/player/v1/events/")?"/player/v1/events/{eventId}":path;
  const diagnostic={endpoint,httpStatus:Number.isInteger(status)?status:null,
    providerCode:code,error};
  if(["en","fr"].includes(params?.lang))diagnostic.lang=params.lang;
  if(Number.isSafeInteger(Number(params?.page))&&Number(params.page)>0)diagnostic.page=Number(params.page);
  if(["CONSUMABLE","ISOITEM","SHARD"].includes(params?.itemType))diagnostic.itemType=params.itemType;
  return diagnostic;
}
function unwrap(value,kind){
  let current=value;
  for(let depth=0;depth<5;depth++){
    if(object(current)&&kind==="array"&&Array.isArray(current.data))return {data:current.data,meta:object(current.meta)?current.meta:{}};
    if(object(current)&&kind==="object"&&object(current.data)&&current.data.milestone)return {data:current.data,meta:object(current.meta)?current.meta:{}};
    if(object(current)&&kind==="object"&&current.milestone)return {data:current,meta:{}};
    if(object(current)&&Object.hasOwn(current,"data")){current=current.data;continue;}
    break;
  }
  if(kind==="object"&&object(current))return {data:current,meta:{}};
  return null;
}

async function providerGet(token,path,params,fetchImpl){
  const url=new URL(ROOT+path);
  for(const [key,value] of Object.entries(params))url.searchParams.set(key,String(value));
  let response,body;
  try{
    response=await fetchImpl(url,{method:"GET",cache:"no-store",redirect:"manual",
      signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,
        "x-api-key":API_KEY,"User-Agent":"APIClient/1.0 (Server)",Accept:"application/json"}});
    const raw=await response.text();
    if(raw.length>MAX_BYTES)return {error:"response-too-large",status:response.status,
      diagnostic:providerDiagnostic(path,params,response.status,"response-too-large")};
    if(response.status===344){try{body=JSON.parse(raw);}catch{body=null;}}
    else try{body=JSON.parse(raw);}catch{return {error:"invalid-provider-response",status:response.status,
      diagnostic:providerDiagnostic(path,params,response.status,"invalid-provider-response")};}
  }catch(error){
    const failure=error?.name==="TimeoutError"?"provider-timeout":"provider-unavailable";
    return {error:failure,status:null,diagnostic:providerDiagnostic(path,params,null,failure)};
  }
  if(response.status===344)return {unchanged:true,status:344,data:body};
  if(!response.ok){
    const error=response.status===429?"rate-limited":response.status===401?"expired-oauth":
      response.status===403||response.status===464?"scope-or-access-denied":"provider-error";
    return {error,status:response.status,
      diagnostic:providerDiagnostic(path,params,response.status,error,providerCode(body))};
  }
  return {status:response.status,data:body};
}

async function fetchPaged(token,path,params,fetchImpl,maxPages){
  const rows=[],calls=[];let expected=null,asOf=null,requestPageSize=path==="/player/v1/events"?10000:PAGE_SIZE;
  for(let page=1;page<=maxPages;page++){
    // The verified personal archive and reference collector both request an
    // explicit first page. Follow the effective size returned by Scopely.
    const requestParams={...params,page,perPage:requestPageSize};
    const reply=await providerGet(token,path,requestParams,fetchImpl);
    calls.push({path,status:reply.status});
    if(reply.error)return {error:reply.error,status:reply.status,calls:calls.length,
      diagnostic:reply.diagnostic?{...reply.diagnostic,page}:undefined};
    if(reply.unchanged)return {unchanged:true,calls:calls.length,pages:null,total:null,totalVerified:false,asOf:params.since??null};
    const pageData=unwrap(reply.data,"array");
    if(!pageData)return {error:"invalid-provider-response",status:reply.status,calls:calls.length,
      diagnostic:providerDiagnostic(path,requestParams,reply.status,"invalid-provider-response")};
    const meta=pageData.meta;
    if(meta.page!==undefined&&Number(meta.page)!==page)return {error:"inconsistent-page",status:reply.status,calls:calls.length,
      diagnostic:providerDiagnostic(path,requestParams,reply.status,"inconsistent-page")};
    if(path==="/player/v1/events"&&
      (meta.perTotal===undefined&&meta.total===undefined||meta.perPage===undefined||meta.page===undefined))
      return {error:"incomplete-pagination",status:reply.status,calls:calls.length,
        diagnostic:providerDiagnostic(path,requestParams,reply.status,"incomplete-pagination")};
    const reportedPageSize=Number(meta.perPage);
    const pageSize=Number.isSafeInteger(reportedPageSize)&&reportedPageSize>0?reportedPageSize:PAGE_SIZE;
    if(path==="/player/v1/events"&&page>1&&pageSize!==requestPageSize)
      return {error:"inconsistent-page",status:reply.status,calls:calls.length,
        diagnostic:providerDiagnostic(path,requestParams,reply.status,"inconsistent-page")};
    requestPageSize=pageSize;
    const total=meta.perTotal??meta.total;
    if(total!==undefined){
      if(!Number.isSafeInteger(Number(total))||Number(total)<0)return {error:"invalid-total",status:reply.status,calls:calls.length,
        diagnostic:providerDiagnostic(path,requestParams,reply.status,"invalid-total")};
      if(expected!==null&&expected!==Number(total))return {error:"inconsistent-total",status:reply.status,calls:calls.length,
        diagnostic:providerDiagnostic(path,requestParams,reply.status,"inconsistent-total")};
      expected=Number(total);
    }
    if(path==="/player/v1/events"&&page>1&&(meta.asOf??null)!==asOf)
      return {error:"changed-during-pagination",status:reply.status,calls:calls.length,
        diagnostic:providerDiagnostic(path,requestParams,reply.status,"changed-during-pagination")};
    if(meta.asOf!==undefined){
      if(typeof meta.asOf!=="string"||(asOf!==null&&asOf!==meta.asOf))return {error:"changed-during-pagination",status:reply.status,calls:calls.length,
        diagnostic:providerDiagnostic(path,requestParams,reply.status,"changed-during-pagination")};
      asOf=meta.asOf;
    }
    rows.push(...pageData.data);
    if(path==="/player/v1/events"&&(pageData.data.length>pageSize||
      rows.some(row=>typeof row?.id!=="string"||!/^[a-f0-9]{24}$/.test(row.id))||
      new Set(rows.map(row=>row.id)).size!==rows.length))
      return {error:"invalid-event-ids",status:reply.status,calls:calls.length,
        diagnostic:providerDiagnostic(path,requestParams,reply.status,"invalid-event-ids")};
    if(expected!==null&&rows.length===expected)return {data:rows,calls:calls.length,pages:page,total:expected,totalVerified:true,asOf};
    if(expected!==null&&rows.length>expected)return {error:"inconsistent-total",status:reply.status,calls:calls.length,
      diagnostic:providerDiagnostic(path,requestParams,reply.status,"inconsistent-total")};
    if(pageData.data.length<pageSize){
      if(expected!==null&&rows.length<expected)return {error:"incomplete-pagination",status:reply.status,calls:calls.length,
        diagnostic:{...providerDiagnostic(path,requestParams,reply.status,"incomplete-pagination"),page}};
      return {data:rows,calls:calls.length,pages:page,total:expected??rows.length,totalVerified:expected!==null,asOf};
    }
  }
  return {error:"page-budget-exceeded",calls:calls.length,
    pages:maxPages,diagnostic:providerDiagnostic(path,{...params,page:maxPages},null,"page-budget-exceeded")};
}

async function loadResource(input,fetchImpl){
  const {resource,lang="fr",eventId,itemType}=input;
  if(resource==="roster"){
    const result=await fetchPersonalRoster(input.token,fetchImpl);
    if(result.status!=="complete")return {error:result.status,status:null,
      calls:result.requests||0};
    let data;
    try{data=normalizePlannerRoster(result.characters);}
    catch{return {error:"invalid-provider-response",status:null,calls:result.requests||0};}
    return {data,calls:result.requests,pages:result.pages,asOf:result.asOf};
  }
  if(resource==="events"){
    // Keep the high-volume list lean; request full rewards only for a selected detail.
    const listParams={lang,eventInfo:"full"};
    const result=await fetchPaged(input.token,"/player/v1/events",listParams,fetchImpl,8);
    if(result.error)return result;
    return {data:result.data,calls:result.calls,pages:result.pages,total:result.total,
      totalVerified:result.totalVerified,asOf:result.asOf};
  }
  if(resource==="detail"){
    const result=await providerGet(input.token,"/player/v1/events/"+encodeURIComponent(eventId),{lang,objRewards:"full"},fetchImpl);
    if(result.error)return result;
    const detail=unwrap(result.data,"object");
    if(!detail)return {error:"invalid-provider-response",status:result.status,calls:1};
    return {data:detail.data,calls:1,asOf:detail.meta.asOf??null};
  }
  if(resource==="inventory"){
    const previousAsOf=input.previous?.upstream?.asOf;
    const result=await fetchPaged(input.token,"/player/v1/inventory",{itemType,lang,...(previousAsOf?{since:previousAsOf}:{})},fetchImpl,20);
    if(result.error)return result;
    if(result.unchanged){
      if(!Array.isArray(input.previous?.data))return {error:"invalid-provider-response",status:344,calls:result.calls};
      return {data:input.previous.data,calls:result.calls,pages:input.previous.upstream?.pages??null,
        total:input.previous.upstream?.total??null,totalVerified:input.previous.upstream?.totalVerified===true,
        asOf:previousAsOf,unchanged:true};
    }
    let data=result.data;
    if(previousAsOf&&Array.isArray(input.previous?.data)){
      const itemId=row=>typeof row?.item==="string"?row.item:row?.item?.id??row?.id;
      const merged=new Map(input.previous.data.map(row=>[itemId(row),row]));
      if(data.some(row=>!itemId(row)))return {error:"invalid-provider-response",calls:result.calls};
      for(const row of data)merged.set(itemId(row),row);
      data=[...merged.values()];
    }
    return {data,calls:result.calls,pages:result.pages,total:data.length,
      totalVerified:result.totalVerified,asOf:result.asOf};
  }
  return {error:"invalid-request",status:400};
}

async function handlePersonalRoster(input,fetchImpl,instance){
  const now=Number.isSafeInteger(input.requestedAt)?input.requestedAt:Date.now();
  const cached=instance.rosterMemory;
  if(input.cacheOnly===true){
    if(!cached||cached.expiresAt<=now)
      return json({error:"cache-miss",calls:0},404);
    return json({...cached.response,cache:{hit:true,expiresAt:new Date(cached.expiresAt).toISOString()}});
  }
  if(cached&&cached.expiresAt>now&&!input.refresh)
    return json({...cached.response,cache:{hit:true,expiresAt:new Date(cached.expiresAt).toISOString()}});
  instance.rosterInflight??=new Map();
  if(instance.rosterInflight.has("personal")){
    const prior=instance.rosterInflight.get("personal");
    if(!input.refresh||instance.rosterInflightRefresh)return (await prior).clone();
    await prior;
    if(instance.rosterInflight.get("personal")===prior)instance.rosterInflight.delete("personal");
    if(instance.rosterInflight.has("personal"))return (await instance.rosterInflight.get("personal")).clone();
  }
  const task=(async()=>{
    const result=await loadResource(input,fetchImpl);
    if(result.error){
      const error=result.error==="rate-limited"?"rate-limited":
        ["forbidden","unauthorized","no-access"].includes(result.error)?"scope-or-access-denied":
        result.error==="provider-error"?"provider-error":"provider-error";
      const status=error==="rate-limited"?429:error==="scope-or-access-denied"?403:502;
      return json({error,calls:result.calls||0},status);
    }
    const expiresAt=now+CACHE_MS;
    const response={status:"ok",resource:"roster",lang:input.lang||"fr",
      retrievedAt:new Date(now).toISOString(),cache:{hit:false,expiresAt:new Date(expiresAt).toISOString()},
      upstream:{endpoint:"/player/v1/roster",calls:result.calls,pages:result.pages,
        asOf:result.asOf??null},data:result.data};
    instance.rosterMemory={expiresAt,response};
    return json(response);
  })();
  instance.rosterInflight.set("personal",task);
  instance.rosterInflightRefresh=Boolean(input.refresh);
  try{return (await task).clone();}finally{
    if(instance.rosterInflight.get("personal")===task){
      instance.rosterInflight.delete("personal");instance.rosterInflightRefresh=false;
    }
  }
}

export async function handleEventPlannerCache(request,fetchImpl=fetch){
  if(request.method!=="POST"||new URL(request.url).pathname!=="/planner")return json({error:"not-found"},404);
  let input;try{input=await request.json();}catch{return json({error:"invalid-request"},400);}
  if(!object(input)||typeof input.token!=="string"||!input.token||!requiredScope[input.resource]||
    (input.resource==="events"&&!['en','fr'].includes(input.lang))||
    (input.resource==="detail"&&!['en','fr'].includes(input.lang))||
    (input.resource==="inventory"&&input.lang!=="fr")||
    input.resource==="detail"&&!/^[A-Za-z0-9_-]{1,128}$/.test(input.eventId||"")||
    input.resource==="inventory"&&!['CONSUMABLE','ISOITEM','SHARD','GEAR','ABILITY_MATERIAL'].includes(input.itemType)||
    typeof input.refresh!=="boolean"||
    input.cacheOnly!==undefined&&typeof input.cacheOnly!=="boolean")return json({error:"invalid-request"},400);
  if(input.resource==="roster")return handlePersonalRoster.call(this,input,fetchImpl,this);
  // SHARD inventory is read only for this request. It contains personal
  // character resources, so never read or write it in Durable Object storage.
  const ephemeralInventory=input.resource==="inventory"&&["SHARD","GEAR","ABILITY_MATERIAL"].includes(input.itemType);
  const suffix=input.resource==="detail"?input.eventId+":"+input.lang:input.resource==="inventory"?input.itemType:
    input.resource==="events"?input.lang+":full-v2":"";
  const slot="planner:"+[input.resource,suffix].filter(Boolean).join(":");
  this.inflight??=new Map();
  this.inflightRefresh??=new Set();
  if(this.inflight.has(slot)){
    const prior=this.inflight.get(slot);
    if(!input.refresh||this.inflightRefresh.has(slot))return (await prior).clone();
    await prior;
    if(this.inflight.get(slot)===prior)this.inflight.delete(slot);
    if(this.inflight.has(slot))return (await this.inflight.get(slot)).clone();
  }
  const task=(async()=>{
    const now=Number.isSafeInteger(input.requestedAt)?input.requestedAt:Date.now();
    let cached=null;
    if(!ephemeralInventory){try{
      cached=await this.ctx.storage.get(slot);
      if(input.resource==="events"){
        if(!cached)cached=await this.ctx.storage.get("planner:events:"+input.lang+":full-v1");
        if(!validEventCache(cached,input.lang,now))cached=null;
      }
    }catch{return json({error:"cache-unavailable"},503);}}
    if(input.cacheOnly===true){
      if(ephemeralInventory)return json({error:"cache-miss",calls:0},404);
      if(!cached||!Number.isSafeInteger(cached.expiresAt)||cached.expiresAt<=now)
        return json({error:"cache-miss",calls:0},404);
      return json({...cached.response,cache:{hit:true,expiresAt:new Date(cached.expiresAt).toISOString()}});
    }
    if(cached&&Number.isSafeInteger(cached.expiresAt)&&cached.expiresAt>now&&!input.refresh)
      return json({...cached.response,cache:{hit:true,expiresAt:new Date(cached.expiresAt).toISOString()}});
    if(input.resource==="events"&&input.refresh){
      const refreshKey=slot+":last-refresh";
      try{
        const last=await this.ctx.storage.get(refreshKey);
        if(Number.isSafeInteger(last)&&now-last<EVENT_REFRESH_COOLDOWN){
          if(cached&&cached.expiresAt>now)
            return json({...cached.response,cache:{hit:true,refreshDeferred:true,expiresAt:new Date(cached.expiresAt).toISOString()}});
          return json({error:"refresh-too-soon"},429);
        }

      }catch{return json({error:"cache-unavailable"},503);}
    }
    const loaded=await loadResource({...input,previous:cached?.response},fetchImpl);
    if(loaded.error){
      if(input.resource==="events"&&input.refresh){
        try{await this.ctx.storage.put(slot+":last-refresh",now);}catch{}
      }
      const diagnostic=loaded.diagnostic||null;
      if(diagnostic)console.warn("event-planner-provider-failure",JSON.stringify({resource:input.resource,...diagnostic}));
      if(input.resource==="events"&&[401,403,464].includes(loaded.status)){
        try{
          await this.ctx.storage.delete(slot);
          await this.ctx.storage.delete("planner:events:"+input.lang+":full-v1");
        }catch{return json({error:"cache-unavailable"},503);}
      }
      // Only a recent, complete selection belonging to this same session and
      // language can be used after a transient failure. Never mask revoked access.
      if(input.resource==="events"&&cached&&
        ![401,403,464].includes(loaded.status)&&
        !["expired-oauth","scope-or-access-denied"].includes(loaded.error)){
        return json({...cached.response,cache:{hit:true,stale:true,
          expiresAt:new Date(cached.expiresAt).toISOString()}});
      }
      return json({error:loaded.error,upstreamStatus:loaded.status??null,calls:loaded.calls||0,
        ...(diagnostic?{diagnostic}:{})},loaded.error==="rate-limited"?429:loaded.status===400?400:502);
    }
    if(input.resource==="events")console.info("event-planner-availability",JSON.stringify({
      status:"complete",lang:input.lang,pages:loaded.pages,total:loaded.total
    }));
    const expiresAt=now+CACHE_MS;
    const response={status:"ok",resource:input.resource,...(input.lang?{lang:input.lang}:{}),
      ...(input.eventId?{eventId:input.eventId}:{}),...(input.itemType?{itemType:input.itemType}:{}),
      retrievedAt:new Date(now).toISOString(),cache:ephemeralInventory?{hit:false,persisted:false}:
        {hit:false,expiresAt:new Date(expiresAt).toISOString()},
      upstream:{calls:loaded.calls,pages:loaded.pages??null,total:loaded.total??null,
        totalVerified:loaded.totalVerified===true,asOf:loaded.asOf??null,...(loaded.unchanged?{unchanged:true}:{})},data:loaded.data};
    if(!ephemeralInventory){
      try{await this.ctx.storage.put(slot,{expiresAt,response});}
      catch{return json({error:"cache-write-failed",calls:loaded.calls||0},503);}
    }
    return json(response);
  })();
  this.inflight.set(slot,task);
  if(input.refresh)this.inflightRefresh.add(slot);
  try{return (await task).clone();}finally{
    if(this.inflight.get(slot)===task){this.inflight.delete(slot);this.inflightRefresh.delete(slot);}
  }
}

export const eventPlannerInternals={unwrap,fetchPaged,loadResource,providerGet};
