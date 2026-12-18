// Optional private archive for /player families NOT handled by roster microbatches.
// One admin-initiated family/account at a time; no cron, no public data, no writes to MSF.
// Provider JSON envelopes are preserved without rewriting unknown fields.
import {CAPTAIN_PREFIX,captainConfigReady,getCaptainRecord} from "./captain-vault.js";
import {tokenForKey} from "./admin-data-api.js";
import {API_KEY} from "./player-card.js";

export const PLAYER_EXTRA_FAMILIES=Object.freeze({
  "personal-squads": {path:"/player/v1/squads",scope:"m3p.f.pr.ros",kind:"object"},
  "personal-inventory": {path:"/player/v1/inventory",scope:"m3p.f.pr.inv",kind:"array"},
  "personal-wishlist": {path:"/player/v1/itemWishlist",scope:"m3p.f.pr.inv",kind:"array"},
  "personal-events": {path:"/player/v1/events",scope:"m3p.f.pr.act",kind:"array"},
  "shared-member-squads": {path:"/player/v1/squads/member/",scope:"m3p.f.ar.ros",kind:"array",shared:true,single:true}
});
const ORIGIN="https://losp-roster-service.deliriousfan7.workers.dev";
const ROOT="https://api.marvelstrikeforce.com";
const PREFIX="roster-batches/v1/player-extras/";
export const INVENTORY_TYPES=Object.freeze(["GEAR","ISOITEM","SHARD","RS","COSTUME","CONSUMABLE","ABILITY_MATERIAL"]);
const SESSION=/^[a-f0-9]{64}$/;
const MEMBER=/^[A-Za-z0-9:_-]{1,256}$/;
// Start with a large documented page request, then honor the provider's
// effective size or reduce it on rejection. Response memory remains bounded.
const MAX_CAPTURE_PAGES=1000,PER_PAGE=10000,LEGACY_PAGE_SIZE=100,MAX_BYTES=2_000_000;
const WORKER_FREE_SUBREQUESTS=50,MAX_PROVIDER_CONCURRENCY=3;
const AGE_MS=7*86_400_000, COOLDOWN_MS=10*60_000;
const HEADERS={"Cache-Control":"private, no-store","X-Robots-Tag":"noindex",
  "X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const json=(v,status=200)=>Response.json(v,{status,headers:HEADERS});
const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const options={httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}};
const hex=async value=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",
  new TextEncoder().encode(value)))].map(n=>n.toString(16).padStart(2,"0")).join("");
const resourceKey=(session,resource,target)=>PREFIX+session+"/"+resource+"/"+target+"/";
const codeReason=status=>status===429?"rate-limited":status===403||status===464?
  "not-authorized":status===401?"expired-oauth":status===472?"too-large":
  status===404?"not-found":"provider-error";

async function providerGet(path,token,fetchImpl){
  try{
    const response=await fetchImpl(ROOT+path,{method:"GET",cache:"no-store",
      redirect:"manual",signal:AbortSignal.timeout(12000),headers:{
        "Authorization":"Bearer "+token,"x-api-key":API_KEY,
        "User-Agent":"APIClient/1.0 (Server)","Accept":"application/json"
      }});
    if(!response.ok)return {error:codeReason(response.status),httpStatus:response.status,
      retryAfterSeconds:/^\d{1,6}$/.test(response.headers.get("retry-after")||"")?
        Number(response.headers.get("retry-after")):null};
    if(Number(response.headers.get("content-length")||0)>MAX_BYTES)
      return {error:"too-large",httpStatus:response.status};
    let raw="";
    if(response.body?.getReader){
      const reader=response.body.getReader(),decoder=new TextDecoder();let bytes=0;
      for(;;){
        const part=await reader.read();if(part.done)break;
        bytes+=part.value.byteLength;
        if(bytes>MAX_BYTES){await reader.cancel();return {error:"too-large",httpStatus:response.status};}
        raw+=decoder.decode(part.value,{stream:true});
      }
      raw+=decoder.decode();
    }else{
      raw=await response.text();
      if(raw.length>MAX_BYTES)return {error:"too-large",httpStatus:response.status};
    }
    const payload=JSON.parse(raw);
    return object(payload)&&Object.hasOwn(payload,"data")&&object(payload.meta)?
      {payload,httpStatus:response.status}:{error:"invalid-provider-response"};
  }catch{return {error:"provider-unavailable"};}
}
async function membership(token,member,fetchImpl){
  const result=await providerGet("/player/v1/alliance/members",token,fetchImpl);
  if(result.error)return {error:result.error};
  const list=result.payload.data;
  if(!Array.isArray(list)||list.length>100||
    list.filter(x=>x?.isSelf===true).length!==1 ||
    list.some(x=>!MEMBER.test(x?.id)||list.filter(y=>y?.id===x.id).length!==1))
    return {error:"invalid-membership"};
  const match=list.find(x=>x.id===member&&x.isSelf!==true);
  return match?.card?.rosterShare===true?{ok:true}:{error:"not-currently-shared"};
}
async function lock(env,fingerprint,holder,action){
  const binding=env?.ROSTER_BATCH_LOCK;
  if(!binding?.get||!binding?.idFromName)return "lock-unavailable";
  const stub=binding.get(binding.idFromName(fingerprint));
  try{
    const res=await stub.fetch(new Request("https://player-extras-lock.internal/",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({action,holder,fingerprint})
    }));
    return res.ok?(await res.json()).status:res.status===409?"busy":"lock-unavailable";
  }catch{return "lock-unavailable";}
}
async function recent(bucket,key,now){
  const obj=await bucket.get(key);
  if(!obj)return null;
  const value=JSON.parse(await obj.text());
  if(value?.version!==1||value.complete!==true||
    typeof value.capturedAt!=="string"||
    now-Date.parse(value.capturedAt)<0||
    now-Date.parse(value.capturedAt)>=AGE_MS)return null;
  return value;
}
async function purgeIfPresent(bucket,prefix){
  // A previously shared member can revoke sharing. Remove this feature's
  // snapshots on the next attempted access, not only its latest pointer.
  const listing=await bucket.list({prefix,limit:100});
  for(const obj of listing.objects||[])await bucket.delete(obj.key);
  // Never claim purged if provider revoked and pagination has leftovers.
  return listing.truncated!==true;
}
function pathFor(def,member,page,pageSize=PER_PAGE,itemType=null){
  const base=def.path+(def.shared?encodeURIComponent(member):"");
  if(def.kind==="object"||def.single)return base;
  const params=new URLSearchParams({lang:"fr",page:String(page),perPage:String(pageSize)});
  if(itemType)params.set("itemType",itemType);
  if(def.path==="/player/v1/events")params.set("eventInfo","full");
  return base+"?"+params.toString();
}
function validResponse(def,payload){
  return object(payload)&&object(payload.meta)&&
    (def.kind==="object"||def.single?
      object(payload.data)||Array.isArray(payload.data):
      Array.isArray(payload.data));
}

export async function handlePlayerExtraArchive(request,env,fetchImpl=fetch,now=Date.now(),internal={}){
  if(!["GET","POST"].includes(request.method))return json({error:"method-not-allowed"},405);
  if(!captainConfigReady(env)||!env?.ROSTER_BATCH_LOCK||
    !env?.CAPTAIN_BUCKET?.put||!env.CAPTAIN_BUCKET?.get)
    return json({error:"not-configured"},503);
  const url=new URL(request.url);
  if(url.origin!==ORIGIN)return json({error:"invalid-origin"},403);
  if(request.method==="GET"){
    const session=url.searchParams.get("session");
    if(!SESSION.test(session||"")||url.searchParams.size!==1)
      return json({error:"invalid-session"},400);
    try{
      const found={};
      for(const resource of Object.keys(PLAYER_EXTRA_FAMILIES).filter(id=>
        !PLAYER_EXTRA_FAMILIES[id].shared)){
        const base=resourceKey(session,resource,"self");
        const rec=await recent(env.CAPTAIN_BUCKET,base+"latest.json",now);
        const checks=rec&&env.CAPTAIN_BUCKET.head?
          await Promise.all(rec.pages.map(p=>env.CAPTAIN_BUCKET.head(p.key))):null;
        found[resource]=rec?{status:checks&&checks.some(x=>!x)?"missing-pages":
          "archived",capturedAt:rec.capturedAt,pages:rec.pages.length,
          entries:rec.total}: {status:"not-archived"};
      }
      const shared=await env.CAPTAIN_BUCKET.list({
        prefix:PREFIX+session+"/shared-member-squads/",limit:100});
      const sharedCount=(shared.objects||[]).filter(o=>
        o.key.endsWith("/latest.json")).length;
      return json({source:"private-r2-only",personal:found,
        sharedMemberSquads:{latestSnapshots:sharedCount,
          scanComplete:shared.truncated!==true},
        note:"No provider GET; status only, no player values"});
    }catch{return json({error:"archive-status-unavailable"},503);}
  }
  if(request.headers.get("Origin")!==ORIGIN||
    !(request.headers.get("Content-Type")||"").toLowerCase().startsWith("application/json") ||
    url.search)return json({error:"forbidden"},403);
  let body;
  try{
    const raw=await request.text();
    if(raw.length>450)return json({error:"invalid-request"},400);
    body=JSON.parse(raw);
    if(!object(body)||!SESSION.test(body.session)||
      !Object.hasOwn(PLAYER_EXTRA_FAMILIES,body.resource)||
      Object.keys(body).some(k=>!["session","resource","member","itemType"].includes(k)))
      return json({error:"invalid-request"},400);
  }catch{return json({error:"invalid-request"},400);}
  const itemType=body.itemType??null;
  if(itemType!==null&&(body.resource!=="personal-inventory"||!INVENTORY_TYPES.includes(itemType)))
    return json({error:"invalid-item-type"},400);
  const def=PLAYER_EXTRA_FAMILIES[body.resource],member=body.member;
  if(def.shared?!MEMBER.test(member):
      (member!==undefined&&member!==null))
    return json({error:"invalid-target"},400);
  const target=def.shared?await hex(member):"self";
  const prefix=resourceKey(body.session,body.resource+(itemType?"-type-"+itemType:""),target);
  const fingerprint=await hex(body.session+"|"+body.resource+"|"+target+(itemType?"|"+itemType:""));
  const holder=crypto.randomUUID();
  const obtained=await lock(env,fingerprint,holder,"acquire");
  if(obtained!=="acquired")return json({error:obtained},409);
  try{
    const grantKey=CAPTAIN_PREFIX+body.session;
    const grant=await getCaptainRecord(env.CAPTAIN_BUCKET,env.CAPTAIN_ENCRYPTION_KEY_HEX,grantKey,now);
    if(!grant||!grant.scope.split(/\s+/).includes(def.scope))
      return json({error:"not-authorized"},403);
    const token=await tokenForKey(env,grantKey);
    if(!token)return json({error:"session-unavailable"},503);
    if(def.shared){
      const before=await membership(token,member,fetchImpl);
      if(before.error){
        if(before.error==="not-currently-shared"){
          const purged=await purgeIfPresent(env.CAPTAIN_BUCKET,prefix);
          return json({error:before.error,purged},403);
        }
        return json({error:before.error},409);
      }
    }
    const previous=await recent(env.CAPTAIN_BUCKET,prefix+"latest.json",now);
    if(previous&&now-Date.parse(previous.capturedAt)<COOLDOWN_MS)
      return json({status:"recent-capture",resource:body.resource,
        capturedAt:previous.capturedAt,complete:true,pages:previous.pages.length,
        entries:previous.total});
    // A single immutable run owns its pages. Checkpoint after each page so
    // a later invocation can resume under the same per-resource lease.
    const checkpointKey=prefix+"progress.json";
    let progress=null;
    const saved=await env.CAPTAIN_BUCKET.get(checkpointKey);
    if(saved){
      try{progress=JSON.parse(await saved.text());}catch{}
      const age=now-Date.parse(progress?.capturedAt||"");
      if(progress?.version!==1||progress.resource!==body.resource||
        !/^[-a-f0-9]{36}$/.test(progress.runId||"")||
        !Number.isFinite(age)||age<0||age>=AGE_MS||
        !Array.isArray(progress.pages)||progress.pages.length>=MAX_CAPTURE_PAGES||
        !progress.pages.every((p,i)=>p.page===i+1&&Number.isSafeInteger(p.count)&&
          p.count>=0&&p.key===prefix+progress.runId+"/page-"+(i+1)+".json")||
        !Number.isSafeInteger(progress.total)||
        progress.pageSize!==undefined&&(!Number.isSafeInteger(progress.pageSize)||
          progress.pageSize<1||progress.pageSize>PER_PAGE)||
        progress.total!==progress.pages.reduce((n,p)=>n+p.count,0))
        progress=null;
    }
    if(!progress)progress={version:1,resource:body.resource,
      runId:crypto.randomUUID(),capturedAt:new Date(now).toISOString(),
      pages:[],total:0,expected:null,asOf:null,allPagesHaveAsOf:true,pageSize:PER_PAGE};
    // Reserve room for the enclosing campaign, lease, grant checks, checkpoint
    // and publication. Each page costs one provider GET and one R2 put.
    let remaining=WORKER_FREE_SUBREQUESTS-(internal?.trigger==="automatic-campaign"?20:8)-4;
    let resumed=progress.pages.length>0;
    progress.metrics=progress.metrics||{providerRequests:0,invocations:0};
    progress.metrics.invocations++;
    const pending=new Map();
    const checkpoint=()=>env.CAPTAIN_BUCKET.put(checkpointKey,JSON.stringify(progress),options);
    if(!saved)await checkpoint();
    const abandon=async reason=>{
      // Old raw pages remain subject to the existing retention policy.
      await env.CAPTAIN_BUCKET.delete(checkpointKey);
      return json({status:"incomplete",error:reason,resource:body.resource,
        pagesSaved:progress.pages.length,complete:false},409);
    };
    while(remaining>=2){
      const page=progress.pages.length+1;
      if(page>MAX_CAPTURE_PAGES)return await abandon("capture-safety-limit");
      const size=progress.pageSize||LEGACY_PAGE_SIZE;
      if(!pending.has(page)){
        const needed=progress.expected===null?1:Math.max(1,Math.ceil((progress.expected-progress.total)/size));
        const count=Math.min(MAX_PROVIDER_CONCURRENCY,needed,Math.floor(remaining/2));
        for(let i=0;i<count;i++){
          const path=pathFor(def,member,page+i,size,itemType);
          pending.set(page+i,providerGet(path,token,fetchImpl));
          progress.metrics.providerRequests++;
          remaining--;
        }
      }
      const path=pathFor(def,member,page,size,itemType);
      const response=await pending.get(page);
      pending.delete(page);
      if((response.httpStatus===472||response.error==="too-large"||
        response.httpStatus===422&&page===1)&&def.kind==="array"&&!def.single&&size>1){
        // Changing page size changes offsets. Start a new run, never mix pages.
        const pageSize=Math.max(1,Math.floor(size/2));
        const retry={version:1,resource:body.resource,runId:crypto.randomUUID(),
          capturedAt:new Date(now).toISOString(),pages:[],total:0,expected:null,
          asOf:null,allPagesHaveAsOf:true,pageSize,metrics:progress.metrics};
        await env.CAPTAIN_BUCKET.put(checkpointKey,JSON.stringify(retry),options);
        remaining--;
        progress=retry;resumed=false;pending.clear();
        // Retry immediately while this invocation still has room.
        continue;
      }
      if(response.error){
        await checkpoint();
        return json({status:"incomplete",error:response.error,
          retryAfterSeconds:response.retryAfterSeconds??null,
          upstreamStatus:response.httpStatus||null,resource:body.resource,
          pagesSaved:progress.pages.length,complete:false,resumable:true},
          response.error==="rate-limited"?429:502);
      }
      const payload=response.payload;
      if(!validResponse(def,payload)){
        await checkpoint();
        return json({error:"unexpected-response-shape",pagesSaved:progress.pages.length},502);
      }
      const meta=payload.meta;
      // Some providers clamp perPage without returning an error. The first
      // response establishes the effective offset size for the whole run.
      if(page===1&&def.kind==="array"&&!def.single&&
        Number.isSafeInteger(meta.perPage)&&meta.perPage>0&&meta.perPage<=size)
        progress.pageSize=meta.perPage;
      else if(page>1&&meta.perPage!==undefined&&meta.perPage!==size)
        return await abandon("inconsistent-page-size");
      const effectiveSize=progress.pageSize||LEGACY_PAGE_SIZE;
      const asOf=typeof meta.asOf==="string"&&meta.asOf?meta.asOf:null;
      const hashes=meta.hashes&&typeof meta.hashes==="object"&&!Array.isArray(meta.hashes)?
        JSON.stringify(Object.fromEntries(Object.entries(meta.hashes).sort(([a],[b])=>a.localeCompare(b)))):null;
      if(asOf&&progress.asOf&&asOf!==progress.asOf||
        hashes&&progress.hashes&&hashes!==progress.hashes)
        return await abandon("changed-during-pagination");
      if(hashes)progress.hashes=hashes;
      if(asOf)progress.asOf=asOf;else progress.allPagesHaveAsOf=false;
      const count=Array.isArray(payload.data)?payload.data.length:1;
      if(meta.page!==undefined&&def.kind==="array"&&meta.page!==page)
        return await abandon("inconsistent-page");
      if(meta.perTotal!==undefined){
        if(!Number.isSafeInteger(meta.perTotal)||meta.perTotal<0||
          (progress.expected!==null&&progress.expected!==meta.perTotal))
          return await abandon("inconsistent-total");
        progress.expected=meta.perTotal;
      }
      const total=progress.total+count;
      if(progress.expected!==null&&total>progress.expected)
        return await abandon("inconsistent-pagination");
      const complete=def.kind==="object"||def.single||
        progress.expected!==null&&total===progress.expected;
      if(def.kind==="array"&&!def.single&&count>effectiveSize)
        return await abandon("inconsistent-pagination");
      if(!complete&&count<effectiveSize)
        return await abandon(progress.expected===null?"pagination-completeness-unverified":
          "inconsistent-pagination");
      // Without a shared snapshot marker, multiple invocations cannot prove
      // temporal coherence. Keep the pages but never publish a complete pointer.
      if(complete&&page>1&&resumed&&!progress.allPagesHaveAsOf)
        return await abandon("snapshot-coherence-unverifiable");
      const key=prefix+progress.runId+"/page-"+page+".json";
      const capturedAt=progress.capturedAt;
      const source=JSON.stringify({version:1,resource:body.resource,...(itemType?{itemType}:{}),scope:def.scope,
        capturedAt,expiresAt:new Date(Date.parse(capturedAt)+AGE_MS).toISOString(),
        endpoint:path,httpStatus:response.httpStatus,providerResponse:payload});
      if(source.length>MAX_BYTES*1.2)
        return json({error:"snapshot-too-large",pagesSaved:progress.pages.length},502);
      await env.CAPTAIN_BUCKET.put(key,source,options);
      remaining--;
      const sha256=await hex(JSON.stringify(payload));
      progress.pages.push({key,page,count,sha256});
      progress.total=total;
      if(complete){
        const current=await getCaptainRecord(env.CAPTAIN_BUCKET,env.CAPTAIN_ENCRYPTION_KEY_HEX,
          grantKey,Date.now());
        if(!current||!current.scope.split(/\s+/).includes(def.scope))
          return json({error:"not-authorized",complete:false},403);
        if(def.shared){
          const after=await membership(token,member,fetchImpl);
          if(after.error){
            await purgeIfPresent(env.CAPTAIN_BUCKET,prefix);
            return json({error:"member-consent-changed",pagesSaved:0},409);
          }
        }
        const summary={version:1,complete:true,resource:body.resource,...(itemType?{itemType}:{}),
          scope:def.scope,mode:def.shared?"shared-member":"oauth-personal",
          trigger:internal?.trigger==="automatic-campaign"?"automatic-campaign":"admin-manual",
          capturedAt,expiresAt:new Date(Date.parse(capturedAt)+AGE_MS).toISOString(),
          total,pages:progress.pages,asOf:progress.asOf,
          temporalConsistency:progress.allPagesHaveAsOf?"matching-asOf":"unverified",
          metrics:{...progress.metrics,elapsedMs:Math.max(0,Date.now()-Date.parse(capturedAt))}};
        await env.CAPTAIN_BUCKET.put(prefix+progress.runId+"/manifest.json",
          JSON.stringify(summary),options);
        await env.CAPTAIN_BUCKET.put(prefix+"latest.json",JSON.stringify(summary),options);
        await env.CAPTAIN_BUCKET.delete(checkpointKey);
        return json({status:"archived",resource:body.resource,complete:true,
          pages:progress.pages.length,entries:total,retention:"existing-7-days"});
      }
    }
    await checkpoint();
    return json({status:"in-progress",resource:body.resource,complete:false,
      resumable:true,pagesSaved:progress.pages.length,entries:progress.total,
      totalAnnounced:progress.expected});

  }catch{return json({error:"archive-unavailable"},503);}
  finally{await lock(env,fingerprint,holder,"release");}
}
