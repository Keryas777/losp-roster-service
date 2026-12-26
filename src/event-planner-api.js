// Same-origin, session-bound routes for on-demand Maddoxx planner data.
import {handlePlannerBalances} from "./event-planner-balances.js";
import { getPersonalEventGrant } from "./personal-event-progress.js";
import {eventPlannerAccessStatus,eventPlannerAccessResponse} from "./event-planner-auth.js";
import {safeOAuthObservation,readOAuthObservationCookie,clearOAuthObservationCookie} from "./oauth-identity-observation.js";
import {readPlannerUpgradeCosts} from "./event-planner-upgrade-costs.js";
import {readPlannerItemReferences} from "./event-planner-item-references.js";
import {readPlannerEnglishCharacterNames} from "./event-planner-character-names.js";
const ORIGIN="https://losp-roster-service.deliriousfan7.workers.dev";
const HEADERS={"Cache-Control":"private, no-store, max-age=0","CDN-Cache-Control":"no-store",
  "X-Robots-Tag":"noindex","X-Content-Type-Options":"nosniff",
  "Referrer-Policy":"no-referrer","Vary":"Cookie"};
const json=(value,status=200)=>Response.json(value,{status,headers:HEADERS});
const requiredScope={events:"m3p.f.pr.act",detail:"m3p.f.pr.act",roster:"m3p.f.pr.ros",inventory:"m3p.f.pr.inv"};
async function localStorageNamespace(key){
  if(typeof key!=="string"||!key)return null;
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("losp-event-planner-v32-local-v1:"+key));
  return [...new Uint8Array(digest)].map(value=>value.toString(16).padStart(2,"0")).join("");
}
function plannerStub(env,key){
  if(!env?.PERSONAL_EVENT_CACHE?.idFromName||!env?.PERSONAL_EVENT_CACHE?.get)return null;
  return env.PERSONAL_EVENT_CACHE.get(env.PERSONAL_EVENT_CACHE.idFromName(key));
}
async function cachedResource(stub,token,resource,now,itemType=null){
  try{
    const response=await stub.fetch(new Request("https://personal-event-cache.internal/planner",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({token,resource,lang:"fr",...(itemType?{itemType}:{}),
        refresh:false,cacheOnly:true,requestedAt:now})
    }));
    return {ok:response.ok,body:await response.json()};
  }catch{return {ok:false,body:{error:"cache-unavailable"}};}
}
function inventoryCoverage(data,itemType){
  const rows=Array.isArray(data)?data:[];
  const idOf=row=>typeof row?.item==="string"?row.item:
    typeof row?.item?.id==="string"?row.item.id:typeof row?.id==="string"?row.id:null;
  const ids=new Set(rows.map(idOf).filter(Boolean));
  if(itemType==="CONSUMABLE"){
    const known=new Set(["SC","HC","CONSUMABLE_XPLVL20","CONSUMABLE_XPLVL40","CONSUMABLE_XPLVL60","CONSUMABLE_XPLVL80"]);
    return {
    goldPresent:ids.has("SC"),coresPresent:ids.has("HC"),
    trainingModules:{N1:ids.has("CONSUMABLE_XPLVL20"),N2:ids.has("CONSUMABLE_XPLVL40"),
      N3:ids.has("CONSUMABLE_XPLVL60"),N4:ids.has("CONSUMABLE_XPLVL80")},
    otherRows:rows.filter(row=>{const id=idOf(row);return id&&!known.has(id);}).length
    };
  }
  if(itemType==="ISOITEM")return {
    ionCurrencyRows:[...ids].filter(id=>/^ISO8-TIER-\d+(?:-[A-Z0-9]+)*-CURRENCY$/.test(id)).length,
    crystalRows:[...ids].filter(id=>/^ISOITEM_[A-Z]+_[A-Z]+_[A-Z]+_\d+$/i.test(id)).length,
    unclassifiedRows:[...ids].filter(id=>!/^ISO8-TIER-\d+(?:-[A-Z0-9]+)*-CURRENCY$/.test(id)&&!/^ISOITEM_[A-Z]+_[A-Z]+_[A-Z]+_\d+$/i.test(id)).length
  };
  return null;
}


export async function handleEventPlannerApi(request,env,fetchImpl=fetch,now=Date.now()){
  const access=await eventPlannerAccessStatus(request,env,fetchImpl);
  if(access!=="allowed")return eventPlannerAccessResponse(access);
  const url=new URL(request.url);
  const resource=url.searchParams.get("resource");
  const balanceResource=resource==="balances"||resource==="balances-v32";
  if(request.method!=="GET"&&!(request.method==="PUT"&&balanceResource))return json({error:"method-not-allowed"},405);
  if(url.origin!==ORIGIN||(request.headers.get("Origin")&&request.headers.get("Origin")!==ORIGIN))return json({error:"forbidden"},403);
  const allowed=balanceResource?new Set(["resource"]):resource==="status"?new Set(["resource"]):resource==="events"?new Set(["resource","lang","refresh"]):
    resource==="detail"?new Set(["resource","lang","eventId","refresh"]):resource==="roster"?new Set(["resource","lang","refresh"]):
    resource==="diagnostics"?new Set(["resource"]):
    resource==="inventory"?new Set(["resource","itemType","lang","refresh"]):
    resource==="upgrade-costs"?new Set(["resource","targets"]):
    resource==="character-names"?new Set(["resource"]):resource==="item-references"?new Set(["resource","ids"]):null;
  if(!allowed||[...url.searchParams.keys()].some(key=>!allowed.has(key)))return json({error:"invalid-request"},400);
  if(resource==="character-names")return readPlannerEnglishCharacterNames(env.CAPTAIN_BUCKET,now);
  const grant=await getPersonalEventGrant(request,env,null);
  if(grant.error)return json({status:"disconnected",reason:grant.error},grant.status);
  if(resource==="balances")return handlePlannerBalances(request,env,grant,now);
  if(resource==="balances-v32")return handlePlannerBalances(request,env,grant,now,"experimental-v32");
  if(resource==="item-references"){
    let ids;
    try{const raw=url.searchParams.get("ids");if(!raw||raw.length>1500)throw Error();ids=JSON.parse(raw);}
    catch{return json({error:"invalid-items"},400);}
    return readPlannerItemReferences(env.CAPTAIN_BUCKET,ids,now,env.ASSETS);
  }
  if(resource==="upgrade-costs"){
    let targets;
    try{
      const encoded=url.searchParams.get("targets");
      if(typeof encoded!=="string"||encoded.length>2500)return json({error:"invalid-targets"},400);
      targets=JSON.parse(encoded);
    }catch{return json({error:"invalid-targets"},400);}
    return readPlannerUpgradeCosts(env.CAPTAIN_BUCKET,targets,now);
  }
  const granted=new Set((grant.scope||"").split(/\s+/).filter(Boolean));
  if(resource==="status")return json({status:"connected",scopes:[...granted],
    storageNamespace:await localStorageNamespace(grant.sessionKey)});
  if(resource==="diagnostics"){
    const missing=["m3p.f.pr.ros"].filter(scope=>!granted.has(scope));
    if(missing.length)return json({error:"scope-insufficient",requiredScope:missing[0]},403);
    const stub=plannerStub(env,grant.sessionKey);
    if(!stub)return json({error:"not-configured"},503);
    const inventoryAllowed=granted.has("m3p.f.pr.inv");
    const [rosterResult,consumableResult,isoResult]=await Promise.all([
      cachedResource(stub,grant.accessToken,"roster",now),
      inventoryAllowed?cachedResource(stub,grant.accessToken,"inventory",now,"CONSUMABLE"):
        Promise.resolve({ok:false,body:{error:"scope-insufficient"}}),
      inventoryAllowed?cachedResource(stub,grant.accessToken,"inventory",now,"ISOITEM"):
        Promise.resolve({ok:false,body:{error:"scope-insufficient"}})
    ]);
    const roster=rosterResult.body,consumable=consumableResult.body,iso=isoResult.body;
    let trainingCosts={status:"unavailable",checks:[]};
    try{
      const sample=await readPlannerUpgradeCosts(env.CAPTAIN_BUCKET,[
        {kind:"level",id:"diagnostic-character",from:109,to:110},
        {kind:"level",id:"diagnostic-character",from:95,to:100}
      ],now);
      const result=await sample.json();
      trainingCosts={status:result.status||"unavailable",checks:(result.results||[]).map(row=>({
        from:row.from,to:row.to,status:row.status,reason:row.reason||null,
        costQuality:row.costQuality||null,costScope:row.costScope||null,
        storedAt:row.storedAt||null,checkedAt:row.checkedAt||null,
        materialCount:Array.isArray(row.costs)?row.costs.length:null
      }))};
    }catch{}
    const oauthObservation=safeOAuthObservation(grant.oauthObservation)||
      await readOAuthObservationCookie(request,env);
    return clearOAuthObservationCookie(json({status:"ok",resource,oauthObservation,
      trainingCosts,
      roster:{status:rosterResult.ok?"available":roster.error||"unavailable",
        retrievedAt:roster.retrievedAt||null,expiresAt:roster.cache?.expiresAt||null,
        characterCount:Array.isArray(roster.data)?roster.data.length:0},
      inventories:[
        {itemType:"CONSUMABLE",status:consumableResult.ok?"available":consumable.error||"unavailable",
          retrievedAt:consumable.retrievedAt||null,reason:consumable.error||null,
          pages:consumable.upstream?.pages??null,total:consumable.upstream?.total??null,
          totalVerified:consumable.upstream?.totalVerified===true,calls:consumable.upstream?.calls??0,
          rowCount:Array.isArray(consumable.data)?consumable.data.length:0,coverage:inventoryCoverage(consumable.data,"CONSUMABLE")},
        {itemType:"ISOITEM",status:isoResult.ok?"available":iso.error||"unavailable",
          retrievedAt:iso.retrievedAt||null,reason:iso.error||null,
          pages:iso.upstream?.pages??null,total:iso.upstream?.total??null,
          totalVerified:iso.upstream?.totalVerified===true,calls:iso.upstream?.calls??0,
          rowCount:Array.isArray(iso.data)?iso.data.length:0,coverage:inventoryCoverage(iso.data,"ISOITEM")},
        {itemType:"SHARD",status:"session-only-not-in-cache",retrievedAt:null,reason:null,
          pages:null,total:null,totalVerified:false,calls:0,rowCount:null}
      ]}));
  }
  const lang=url.searchParams.get("lang")||"fr";
  const eventId=url.searchParams.get("eventId");
  const itemType=url.searchParams.get("itemType");
  const refresh=url.searchParams.get("refresh")==="1";
  if((resource==="events"&&!['en','fr'].includes(lang))||
    (["detail"].includes(resource)&&!['en','fr'].includes(lang))||
    (["roster","inventory"].includes(resource)&&lang!=="fr"))return json({error:"invalid-request"},400);
  if(resource==="detail"&&(!eventId||!/^[A-Za-z0-9_-]{1,128}$/.test(eventId)))return json({error:"invalid-request"},400);
  if(resource==="inventory"&&!['CONSUMABLE','ISOITEM','SHARD','GEAR','ABILITY_MATERIAL'].includes(itemType))return json({error:"invalid-request"},400);
  if(url.searchParams.has("refresh")&&!refresh)return json({error:"invalid-request"},400);
  const scope=requiredScope[resource];
  if(!granted.has(scope))return json({error:"scope-insufficient",requiredScope:scope},403);
  const stub=plannerStub(env,grant.sessionKey);
  if(!stub)return json({error:"not-configured"},503);
  try{
    const response=await stub.fetch(new Request("https://personal-event-cache.internal/planner",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({token:grant.accessToken,resource,lang,eventId,itemType,refresh,requestedAt:now})
    }));
    return new Response(response.body,{status:response.status,headers:HEADERS});
  }catch{return json({error:"service-unavailable"},503);}
}
