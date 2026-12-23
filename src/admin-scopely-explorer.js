import {referenceShard} from "../public/msf-universal-reference.js";
import {INVENTORY_TYPES} from "./player-extras-archive.js";
// Consent-bound, read-only exploration of official /player/v1 resources.
// Every upstream call is GET and uses the selected account's own OAuth grant.
// Raw responses live only in request memory; this module never archives them.
import { verifiedAdminEmail } from "./admin-auth.js";
import { CAPTAIN_PREFIX, PLANNER_PREFIX, captainConfigReady, captainSessionKey, plannerSessionKey, validDurableGrantKey, getCaptainRecord } from "./captain-vault.js";
import { readConnectedPersonalRoster } from "./connected-personal-rosters.js";
import { CONNECTED_ALLIANCE_PREFIX } from "./connected-alliance-index.js";
import { validAccountLinkTag, validMembershipVersion } from "./account-link-provenance.js";
import { API_KEY } from "./player-card.js";
import { normalizePlannerRoster } from "./personal-roster-normalization.js";
import { lookupGameItemReferences } from "./game-catalog-archive.js";
import {catalogResourceReferences,readResourceReference,readUniversalResourceBatch} from "./msf-resource-reference.js";

const ORIGIN="https://losp-roster-service.deliriousfan7.workers.dev";
const API="https://api.marvelstrikeforce.com";
const CONSENT_PREFIX="scopely-explorer-consents/v1/";
const CONSENT_INDEX_PREFIX="scopely-explorer-consent-index/v1/";
const CONSENT_MS=30*24*60*60*1000;
const CAPTAIN_COOKIE="__Host-losp_captain_session",PLANNER_COOKIE="__Host-losp_planner_session";
const SESSION_ID=/^[A-Za-z0-9_-]{43}$/;
const MAX_PAGES=2, MAX_PAGE_INDEX=Number.MAX_SAFE_INTEGER-2, DEFAULT_PAGE_SIZE=100, MAX_PAGE_SIZE=Number.MAX_SAFE_INTEGER, MAX_BYTES=2_000_000, MAX_BATCH_BYTES=4_000_000;
const PRIVATE_HEADERS={"Cache-Control":"private, no-store, max-age=0",
  "CDN-Cache-Control":"no-store","Surrogate-Control":"no-store",
  "Pragma":"no-cache","X-Robots-Tag":"noindex, nofollow, noarchive",
  "X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer",
  "Vary":"Cookie"};
const json=(value,status=200)=>Response.json(value,{status,headers:PRIVATE_HEADERS});
const isObject=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const hasScope=(scope,required)=>typeof scope==="string"&&scope.split(/\s+/).includes(required);

// Official GET inventory captured from the current Scopely OpenAPI beta 0.2.1.
// Relationship-specific paths are visible in the catalog but deliberately
// blocked until the target is the consenting account itself or a documented
// roster-share relationship applies.
export const SCOPELY_PLAYER_ENDPOINTS=Object.freeze([
  {id:"player-card",label:"Profil personnel",category:"Profil",path:"/player/v1/card",scope:"m3p.f.pr.pro",params:[],mode:"self"},
  {id:"personal-roster",label:"Roster personnel",category:"Roster",path:"/player/v1/roster",scope:"m3p.f.pr.ros",params:["lang","urls","statsFormat","charInfo","war","since","page","perPage"],parameterOptions:{charInfo:["none","full"],war:[null,"attack","defend;ABCHM"]},paged:true,mode:"self"},
  {id:"personal-inventory",label:"Inventaire personnel",category:"Inventaire et ressources",path:"/player/v1/inventory",scope:"m3p.f.pr.inv",params:["lang","urls","itemFormat","statsFormat","pieceInfo","since","itemType","quantityFormat","page","perPage"],paged:true,mode:"self"},
  {id:"personal-wishlist",label:"Liste de souhaits",category:"Inventaire et ressources",path:"/player/v1/itemWishlist",scope:"m3p.f.pr.inv",params:["lang","urls","statsFormat","itemFormat","pieceInfo","since","quantityFormat","page","perPage"],paged:true,mode:"self"},
  {id:"personal-squads",label:"Équipes enregistrées",category:"Équipes",path:"/player/v1/squads",scope:"m3p.f.pr.ros",params:["since"],mode:"self"},
  {id:"personal-events",label:"Événements et progressions",category:"Événements et progressions",path:"/player/v1/events",scope:"m3p.f.pr.act",params:["lang","urls","statsFormat","itemFormat","traitFormat","eventInfo","eventType","objRewards","pieceInfo","quantityFormat","page","perPage"],paged:true,mode:"self"},
  {id:"personal-event",label:"Détail d’un événement personnel",category:"Événements et progressions",path:"/player/v1/events/{eventId}",scope:"m3p.f.pr.act",params:["lang","urls","statsFormat","itemFormat","traitFormat","eventInfo","objRewards","pieceInfo","quantityFormat"],parameterOptions:{objRewards:["none","full"]},mode:"event-detail"},
  {id:"alliance-card",label:"Fiche de l’alliance actuelle",category:"Données d’alliance",path:"/player/v1/alliance/card",scope:"m3p.f.ar.pro",params:["lang","urls"],mode:"self"},
  {id:"alliance-members",label:"Membres de l’alliance actuelle",category:"Données d’alliance",path:"/player/v1/alliance/members",scope:"m3p.f.ar.pro",params:[],mode:"self"},
  {id:"alliance-card-by-id",label:"Fiche de l’alliance par identifiant",category:"Données d’alliance",path:"/player/v1/alliance/{allianceId}/card",scope:"m3p.f.ar.pro",params:["lang","urls"],mode:"current-alliance"},
  {id:"alliance-members-by-id",label:"Membres par identifiant d’alliance",category:"Données d’alliance",path:"/player/v1/alliance/{allianceId}/members",scope:"m3p.f.ar.pro",params:[],mode:"current-alliance"},
  {id:"alliance-applications",label:"Candidatures reçues",category:"Données d’alliance",path:"/player/v1/alliance/recruiting/applications",scope:"m3p.f.ar.pro",params:[],mode:"self"},
  {id:"alliance-applications-manual",label:"Candidatures reçues (route du manuel)",category:"Données d’alliance",path:"/player/v1/alliance/applications",scope:null,params:["lang","urls","page","perPage"],paged:true,mode:"self",source:"manuel-2026-11-05",requiresManualValidation:true},
  {id:"recruiting-recruits",label:"Joueurs proposés au recrutement",category:"Autres données autorisées",path:"/player/v1/recruiting/recruits",scope:null,params:["minTcp","maxTcp","page","perPage","search"],paged:true,mode:"self",source:"manuel-2026-11-05"},
  {id:"recruiting-recruit",label:"Détail d’un profil de recrutement listé",category:"Autres données autorisées",path:"/player/v1/recruiting/recruits/{recruitId}",scope:null,params:[],mode:"recruit-detail",source:"manuel-2026-11-05"},
  {id:"alliance-recruiters",label:"Alliances recruteuses",category:"Autres données autorisées",path:"/player/v1/alliance/recruiting/recruiters",scope:null,params:["langs","raids","search","sortDir","style","avgTcp","warLeague","warZone","page","perPage"],paged:true,mode:"self",source:"manuel-2026-11-05"},
  {id:"applicant",label:"Candidature personnelle",category:"Autres données autorisées",path:"/player/v1/applicant",scope:null,params:[],mode:"self",source:"manuel-2026-11-05"},
  {id:"applicants",label:"Candidats à une alliance",category:"Autres données autorisées",path:"/player/v1/applicant/applicants",scope:null,params:["page","perPage"],paged:true,mode:"self",source:"manuel-2026-11-05"},
  {id:"invites",label:"Invitations reçues",category:"Autres données autorisées",path:"/player/v1/invites",scope:null,params:["page","perPage"],paged:true,mode:"self",source:"manuel-2026-11-05"},
  {id:"player-card-member",label:"Fiche d’un membre actuel",category:"Données d’alliance",path:"/player/v1/card/member/{memberId}",scope:null,params:[],mode:"relationship-blocked"},
  {id:"player-card-applicant",label:"Fiche d’un candidat",category:"Autres données autorisées",path:"/player/v1/card/applicant/{applicantId}",scope:null,params:[],mode:"relationship-blocked"},
  {id:"player-card-requester",label:"Fiche d’un demandeur",category:"Autres données autorisées",path:"/player/v1/card/requester/{requesterId}",scope:null,params:[],mode:"relationship-blocked"},
  {id:"roster-applicant",label:"Roster d’un candidat",category:"Roster",path:"/player/v1/roster/applicant/{applicantId}",scope:null,params:["lang","urls","statsFormat","charInfo","war","since","page","perPage"],parameterOptions:{charInfo:["none","full"],war:[null,"attack","defend;ABCHM"]},paged:true,mode:"relationship-blocked"},
  {id:"roster-member",label:"Roster d’un autre membre (bloqué)",category:"Roster",path:"/player/v1/roster/member/{memberId}",scope:"m3p.f.ar.ros",params:["lang","urls","statsFormat","charInfo","war","since","page","perPage"],parameterOptions:{charInfo:["none","full"],war:[null,"attack","defend;ABCHM"]},paged:true,mode:"relationship-blocked"},
  {id:"roster-requester",label:"Roster d’un demandeur",category:"Roster",path:"/player/v1/roster/requester/{requesterId}",scope:null,params:["lang","urls","statsFormat","charInfo","war","since","page","perPage"],parameterOptions:{charInfo:["none","full"],war:[null,"attack","defend;ABCHM"]},paged:true,mode:"relationship-blocked"},
  {id:"squads-applicant",label:"Équipes d’un candidat",category:"Équipes",path:"/player/v1/squads/applicant/{applicantId}",scope:null,params:["since"],mode:"relationship-blocked"},
  {id:"squads-member",label:"Équipes d’un membre",category:"Équipes",path:"/player/v1/squads/member/{memberId}",scope:"m3p.f.ar.ros",params:["since"],mode:"relationship-blocked"},
  {id:"squads-requester",label:"Équipes d’un demandeur",category:"Équipes",path:"/player/v1/squads/requester/{requesterId}",scope:null,params:["since"],mode:"relationship-blocked"},
  {id:"alliance-history-index",label:"Modes d’historique d’alliance",category:"Données d’alliance",path:"/player/v1/alliance/history",scope:"m3p.f.ar.pro",params:["lang","urls","page","perPage"],defaults:{urls:"part"},paged:true,mode:"self"},
  {id:"alliance-history",label:"Historique de guerre / raid / Battleworld",category:"Données d’alliance",path:"/player/v1/alliance/history/{allianceHistoryMode}",scope:"m3p.f.ar.raid|m3p.f.ar.war",params:["lang","urls","page","perPage"],defaults:{urls:"part"},paged:true,mode:"history-mode"},
  {id:"alliance-history-detail",label:"Détail d’un historique d’alliance",category:"Données d’alliance",path:"/player/v1/alliance/history/{allianceHistoryMode}/{historyId}",scope:"m3p.f.ar.raid|m3p.f.ar.war",params:["lang","urls","page","perPage"],defaults:{urls:"part"},paged:true,mode:"history-detail"},
  {id:"timeheist-target-tcp",label:"TCP cible d’un Time Heist",category:"Profil",path:"/player/v1/timeheists/{itemId}/tcp",scope:"m3p.f.pr.pro",params:[],mode:"timeheist-target"},
  {id:"personal-offers",label:"Offres personnelles actives",category:"Autres données autorisées",path:"/player/v1/offers",scope:"m3p.f.pr.buy",params:["lang","urls","statsFormat","itemFormat","traitFormat","location","chainId","pieceInfo","quantityFormat","page","perPage"],parameterOptions:{pieceInfo:["none","full"]},paged:true,mode:"self",refreshPolicy:"Respecter meta.refreshAt; une nouvelle requête anticipée ne dépasse pas une fois par minute."}
]);

const PARAM_RULES={
  lang:v=>typeof v==="string"&&v.length<=35&&/^(?:none|[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*)$/.test(v),
  urls:v=>["none","part","full"].includes(v),
  statsFormat:v=>["object","csv"].includes(v),
  itemFormat:v=>["object","id"].includes(v),
  traitFormat:v=>["object","id"].includes(v),
  charInfo:v=>["none","full"].includes(v),
  war:v=>["attack","defend;ABCHM"].includes(v),
  pieceInfo:v=>["none","full"].includes(v),
  eventInfo:v=>["none","part","full"].includes(v),
  eventType:v=>["info","bonus","blitz","episodic","milestone","raid","raidSeason","warSeason","donation","battlePass","strikePass","tower","pickYourPoison"].includes(v),
  minTcp:v=>Number.isSafeInteger(Number(v))&&Number(v)>=0,
  maxTcp:v=>Number.isSafeInteger(Number(v))&&Number(v)>=0,
  search:v=>typeof v==="string"&&v.length<=120&&!/[\u0000-\u001f]/.test(v),
  langs:v=>typeof v==="string"&&/^[A-Za-z0-9_, -]{1,120}$/.test(v),
  raids:v=>typeof v==="string"&&/^[A-Za-z0-9_,:-]{1,120}$/.test(v),
  sortDir:v=>["asc","desc"].includes(String(v).toLowerCase()),
  style:v=>typeof v==="string"&&/^[A-Za-z0-9_, -]{1,80}$/.test(v),
  avgTcp:v=>Number.isSafeInteger(Number(v))&&Number(v)>=0,
  location:v=>typeof v==="string"&&v.length<=120&&!/[\u0000-\u001f]/.test(v),
  chainId:v=>typeof v==="string"&&v.length<=120&&!/[\u0000-\u001f]/.test(v),
  warLeague:v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,40}$/.test(v),
  warZone:v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,40}$/.test(v),
  objRewards:v=>["none","part","full"].includes(v),
  quantityFormat:v=>["int","local"].includes(v),
  itemType:v=>["GEAR","ISOITEM","SHARD","RS","COSTUME","CONSUMABLE","ABILITY_MATERIAL"].includes(v),
  since:v=>typeof v==="string"&&v.length<=80&&!/[\u0000-\u001f]/.test(v),
  page:v=>Number.isSafeInteger(Number(v))&&Number(v)>=1&&Number(v)<=MAX_PAGE_INDEX,
  perPage:v=>Number.isSafeInteger(Number(v))&&Number(v)>=1&&Number(v)<=MAX_PAGE_SIZE
};
const PARAM_OPTIONS={urls:["none","part","full"],
  statsFormat:["object","csv"],itemFormat:["object","id"],traitFormat:["object","id"],
  charInfo:["none","full"],war:["attack","defend;ABCHM"],pieceInfo:["none","full"],
  eventInfo:["none","part","full"],objRewards:["none","part","full"],
  eventType:[null,"info","bonus","blitz","episodic","milestone","raid","raidSeason","warSeason","donation","battlePass","strikePass","tower","pickYourPoison"],
  quantityFormat:["int","local"],itemType:[null,"GEAR","ISOITEM","SHARD","RS","COSTUME","CONSUMABLE","ABILITY_MATERIAL"],
  perPage:[1,25,50,100,10000]};
const DEFAULT_PARAMS={lang:"fr",urls:"full",statsFormat:"object",itemFormat:"object",
  traitFormat:"object",charInfo:"full",pieceInfo:"full",eventInfo:"full",
  objRewards:"full",quantityFormat:"int"};
const SENSITIVE_KEY=/(?:token|secret|authorization|headers?|cookie|api[_-]?key|password|email|phone|address|oidc|openid|jwt|credential|auth|session[_-]?(?:id|key)|device[_-]?id)/i;
const SENSITIVE_VALUE=/(?:\bBearer\s+[A-Za-z0-9._~+\/-]{16,}|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|(?:[?&](?:access_token|refresh_token|id_token|token|signature|sig|auth|api_key)=)[^&#\s]+)/i;
const EMAIL_VALUE=/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;

export function redactScopelySecrets(value,path="$",redacted=[]){
  if(Array.isArray(value))return value.map((item,index)=>redactScopelySecrets(item,`${path}[${index}]`,redacted));
  if(typeof value==="string"){
    if(SENSITIVE_VALUE.test(value)){redacted.push(path);return "[REDACTED_SECRET]";}
    if(EMAIL_VALUE.test(value)){redacted.push(path);return value.replace(EMAIL_VALUE,"[REDACTED_PERSONAL_EMAIL]");}
    return value;
  }
  if(!isObject(value))return value;
  const result=Object.create(null);
  for(const [key,item] of Object.entries(value)){
    if(SENSITIVE_KEY.test(key)){redacted.push(`${path}.${key}`);continue;}
    result[key]=redactScopelySecrets(item,`${path}.${key}`,redacted);
  }
  return result;
}

async function hashRef(env,sessionKey){
  const secret=env?.CAPTAIN_ENCRYPTION_KEY_HEX;
  if(typeof secret!=="string"||!/^[a-f0-9]{64}$/i.test(secret))return null;
  const raw=Uint8Array.from(secret.match(/../g),part=>parseInt(part,16));
  const key=await crypto.subtle.importKey("raw",raw,{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const signed=new Uint8Array(await crypto.subtle.sign("HMAC",key,
    new TextEncoder().encode("losp-scopely-explorer-v1|"+sessionKey)));
  return btoa(String.fromCharCode(...signed)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
}
function sessionLocator(key){
  if(typeof key!=="string")return null;
  if(key.startsWith(PLANNER_PREFIX)){
    const hash=key.slice(PLANNER_PREFIX.length);
    return /^[a-f0-9]{64}$/.test(hash)?{type:"planner",hash,key}:null;
  }
  if(key.startsWith(CAPTAIN_PREFIX)){
    const hash=key.slice(CAPTAIN_PREFIX.length);
    return /^[a-f0-9]{64}$/.test(hash)?{type:"captain",hash,key}:null;
  }
  return null;
}
function safeSessionHash(key){return sessionLocator(key)?.hash||null;}
function sessionKeyFor(type,hash){
  if(!/^[a-f0-9]{64}$/.test(hash||""))return null;
  if(type==="planner")return PLANNER_PREFIX+hash;
  if(type==="captain")return CAPTAIN_PREFIX+hash;
  return null;
}
function consentKey(hash,type="captain"){return CONSENT_PREFIX+(type==="planner"?"planner/":"")+hash+".json";}
function validConsent(record,now=Date.now()){
  return record?.version===1&&record.permission==="player-v1-get"&&
    (record.sessionType===undefined||["captain","planner"].includes(record.sessionType))&&
    Number.isSafeInteger(record.grantedAt)&&Number.isSafeInteger(record.expiresAt)&&
    record.expiresAt>now&&record.expiresAt-record.grantedAt<=CONSENT_MS+1000;
}

async function coordinatorGrant(env,key,action="access"){
  if(!validDurableGrantKey(key)||!env?.CAPTAIN_REFRESH_COORDINATOR?.get||
    !env.CAPTAIN_REFRESH_COORDINATOR?.idFromName)return null;
  try{
    const stub=env.CAPTAIN_REFRESH_COORDINATOR.get(env.CAPTAIN_REFRESH_COORDINATOR.idFromName(key));
    const response=await stub.fetch(new Request("https://captain-coordinator.internal/",{
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,key})}));
    if(!response.ok)return null;
    const grant=await response.json();
    return grant.status==="active"&&typeof grant.accessToken==="string"?
      {accessToken:grant.accessToken,scope:typeof grant.scope==="string"?grant.scope:"",
        accessExpiresAt:Number.isSafeInteger(grant.accessExpiresAt)?grant.accessExpiresAt:null}:null;
  }catch{return null;}
}

async function coordinatorOffersWindow(env,key,action,nextAllowedAt=null){
  const binding=env?.CAPTAIN_REFRESH_COORDINATOR;
  if(!validDurableGrantKey(key)||!binding?.get||!binding?.idFromName)return {status:"unavailable"};
  try{
    const stub=binding.get(binding.idFromName(key));
    const response=await stub.fetch(new Request("https://captain-coordinator.internal/",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({action,key,...(nextAllowedAt===null?{}:{nextAllowedAt})})}));
    if(response.status===429)return response.json();
    if(!response.ok)return {status:"unavailable"};
    return response.json();
  }catch{return {status:"unavailable"};}
}

async function providerGet(path,token,params={},fetchImpl=fetch,requestSignal=null){
  if(!path.startsWith("/player/v1/")||path.includes(".."))return {error:"route-not-allowed"};
  const url=new URL(API+path);
  for(const [key,value] of Object.entries(params))url.searchParams.set(key,String(value));
  try{
    const signal=requestSignal?AbortSignal.any([AbortSignal.timeout(12000),requestSignal]):AbortSignal.timeout(12000);
    const response=await fetchImpl(url.toString(),{method:"GET",cache:"no-store",redirect:"manual",
      signal,headers:{Authorization:"Bearer "+token,
        "x-api-key":API_KEY,"User-Agent":"APIClient/1.0 (Server)",Accept:"application/json"}});
    const httpStatus=response.status;
    if(!response.ok)return {error:httpStatus===429?"rate-limited":httpStatus===401?"expired-oauth":
      httpStatus===403||httpStatus===464?"scope-or-access-denied":httpStatus===472?"response-too-large":
      httpStatus===404?"not-found":"provider-error",httpStatus,
      retryAfterSeconds:response.headers.get("retry-after")};
    if(Number(response.headers.get("content-length")||0)>MAX_BYTES)return {error:"response-too-large",httpStatus};
    const raw=await response.text();
    const rawBytes=new TextEncoder().encode(raw).length;
    if(rawBytes>MAX_BYTES)return {error:"response-too-large",httpStatus};
    let payload;try{payload=JSON.parse(raw);}catch{return {error:"invalid-provider-json",httpStatus};}
    if(!isObject(payload))return {error:"invalid-provider-shape",httpStatus};
    const redactedPaths=[];
    const clean=redactScopelySecrets(payload,"$",redactedPaths);
    return {payload:clean,httpStatus,redactedPaths,bytes:rawBytes};
  }catch(error){return {error:requestSignal?.aborted?"cancelled":error?.name==="TimeoutError"?"provider-timeout":"provider-unavailable"};}
}

async function resolveConsentOnly(env,playerRef,now=Date.now()){
  if(typeof playerRef!=="string"||!/^[-_A-Za-z0-9]{43}$/.test(playerRef))return null;
  let index;try{const object=await env.CAPTAIN_BUCKET.get(CONSENT_INDEX_PREFIX+playerRef+".json");
    index=object?JSON.parse(await object.text()):null;}catch{return null;}
  if(![1,2].includes(index?.version)||!/^[a-f0-9]{64}$/.test(index.sessionHash||""))return null;
  const type=index.version===1?"captain":index.sessionType;
  const key=sessionKeyFor(type,index.sessionHash);
  if(!key)return null;
  const hash=index.sessionHash;
  if(await hashRef(env,key)!==playerRef)return null;
  let record;try{const object=await env.CAPTAIN_BUCKET.get(consentKey(hash,type));
    record=object?JSON.parse(await object.text()):null;}catch{return null;}
  if(!validConsent(record,now)||record.playerRef!==playerRef||
    (record.sessionType&&record.sessionType!==type))return null;
  return {hash,type,key,record,playerRef};
}
// Resolve only opaque references derived from actual vault keys. Never accept
// a browser-supplied key or match an account by name.
async function registryAccount(env,playerRef){
  if(typeof playerRef!=="string"||!/^[-_A-Za-z0-9]{43}$/.test(playerRef))return null;
  let cursor,seen=0;
  do{
    const page=await env.CAPTAIN_BUCKET.list({prefix:CAPTAIN_PREFIX,limit:1000,...(cursor?{cursor}:{})});
    for(const entry of page.objects||[]){
      if(!validDurableGrantKey(entry.key))continue;
      if(++seen>REGISTRY_LIMIT)return null;
      if(await hashRef(env,entry.key)===playerRef){
        if(await explorerRevoked(env,entry.key))return null;
        return {key:entry.key,playerRef,authorization:"existing-archive-admin"};
      }
    }
    if(!page.truncated)return null;
    if(!page.cursor||page.cursor===cursor)return null;
    cursor=page.cursor;
  }while(seen<REGISTRY_LIMIT);
  return null;
}
async function explorerRevoked(env,key){
  const locator=sessionLocator(key);
  if(!locator)return true;
  const object=await env.CAPTAIN_BUCKET.get(consentKey(locator.hash,locator.type));
  if(!object)return false;
  try{return !!JSON.parse(await object.text()).revokedAt;}catch{return true;}
}
async function ownerSession(request,env,playerRef){
  if(typeof playerRef!=="string"||!/^[-_A-Za-z0-9]{43}$/.test(playerRef))return null;
  const identity=await requestSessionIdentity(request,env);
  if(!identity.sessionKey||await hashRef(env,identity.sessionKey)!==playerRef||
    await explorerRevoked(env,identity.sessionKey))return null;
  return {key:identity.sessionKey,playerRef,authorization:"owner-session"};
}
async function liveAuthorization(request,env,playerRef,now){
  return await resolveConsentOnly(env,playerRef,now)||await ownerSession(request,env,playerRef);
}
async function cacheAuthorization(request,env,playerRef,now){
  return await liveAuthorization(request,env,playerRef,now)||await registryAccount(env,playerRef);
}
async function cacheAuthorizationStillValid(request,env,auth,now){
  if(auth.authorization==="existing-archive-admin")
    return !await explorerRevoked(env,auth.key)&&
      !!await getCaptainRecord(env.CAPTAIN_BUCKET,env.CAPTAIN_ENCRYPTION_KEY_HEX,auth.key,now);
  const current=await liveAuthorization(request,env,auth.playerRef,now);
  return !!current&&current.key===auth.key&&
    (auth.authorization==="owner-session"?current.authorization==="owner-session":!current.authorization);
}
async function resolvePlayer(request,env,playerRef,now=Date.now()){
  const auth=await liveAuthorization(request,env,playerRef,now);if(!auth)return null;
  const grant=await coordinatorGrant(env,auth.key);
  return grant?{...auth,...grant}:null;
}
async function revalidateAccount(request,env,grant,now=Date.now()){
  const consent=grant?.authorization==="owner-session"?
    await ownerSession(request,env,grant.playerRef):await resolveConsentOnly(env,grant?.playerRef,now);
  if(!consent||consent.key!==grant.key)return {error:"player-consent-revoked-or-expired"};
  const current=await coordinatorGrant(env,consent.key,"cache-access");
  if(!current)return {error:"session-unavailable"};
  return {...consent,...current};
}
function scopesSummary(scope){
  const granted=new Set(typeof scope==="string"?scope.split(/\s+/):[]);
  return {profile:granted.has("m3p.f.pr.pro"),roster:granted.has("m3p.f.pr.ros"),
    inventory:granted.has("m3p.f.pr.inv"),activity:granted.has("m3p.f.pr.act"),
    offers:granted.has("m3p.f.pr.buy"),
    allianceProfile:granted.has("m3p.f.ar.pro"),sharedRoster:granted.has("m3p.f.ar.ros"),
    allianceInventory:granted.has("m3p.f.ar.inv"),allianceActivity:granted.has("m3p.f.ar.act"),
    allianceHistoryRaid:granted.has("m3p.f.ar.raid"),allianceHistoryWar:granted.has("m3p.f.ar.war")};
}
// The encrypted OAuth vault is the connection registry. Consent is a separate
// permission, and the public player directory is never used to establish identity.
const REGISTRY_BATCH=4, REGISTRY_LIMIT=10000;
async function registryKeys(bucket,offset){
  let cursor,seen=0;const keys=[];
  do{
    const page=await bucket.list({prefix:CAPTAIN_PREFIX,limit:1000,...(cursor?{cursor}:{})});
    for(const entry of page.objects||[]){
      if(!validDurableGrantKey(entry.key))continue;
      if(seen>=offset&&keys.length<REGISTRY_BATCH+1)keys.push(entry.key);
      seen++;
      if(keys.length>REGISTRY_BATCH||seen>=REGISTRY_LIMIT)break;
    }
    if(keys.length>REGISTRY_BATCH||seen>=REGISTRY_LIMIT||!page.truncated)break;
    if(!page.cursor||page.cursor===cursor)throw Error("registry-pagination-unavailable");
    cursor=page.cursor;
  }while(cursor);
  return {keys:keys.slice(0,REGISTRY_BATCH),more:keys.length>REGISTRY_BATCH,
    limited:seen>=REGISTRY_LIMIT&&keys.length<=REGISTRY_BATCH};
}
async function readJsonObject(bucket,key){
  try{const item=await bucket.get(key);return item?JSON.parse(await item.text()):null;}catch{return null;}
}
// A membership tag binds this OAuth session to a specific archived member.
// Names and volatile member IDs alone are never used as identity evidence.
async function boundRosterArchive(env,index,now){
  if(index?.version!==1||!/^[a-f0-9]{64}$/.test(index.fingerprint||"")||
    index.memberBindingVersion!==2||!validAccountLinkTag(index.memberTag)||
    !validMembershipVersion(index.membershipVersion)||
    !(Date.parse(index.memberObservedAt)<=now&&Date.parse(index.memberObservedAt)>now-7*86400000))return null;
  const base="roster-batches/v1/"+index.fingerprint+"/";
  const manifest=await readJsonObject(env.CAPTAIN_BUCKET,base+"latest-complete.json");
  if(manifest?.version!==1||manifest.fingerprint!==index.fingerprint||
    manifest.memberBindingVersion!==2||manifest.membershipVersion!==index.membershipVersion||
    !validAccountLinkTag(manifest.membershipContextTag)||
    !/^[-a-f0-9]{36}$/.test(manifest.runId||"")||!(Date.parse(manifest.expiresAt)>now)||
    !Array.isArray(manifest.memberBindings))return null;
  const matches=manifest.memberBindings.filter(row=>row?.tag===index.memberTag);
  if(matches.length!==1)return null;
  const role=String(matches[0].index);
  if(role!=="self"&&(!/^(0|[1-9]\d{0,2})$/.test(role)||Number(role)>=manifest.coMembers))return null;
  const roster=await readJsonObject(env.CAPTAIN_BUCKET,base+manifest.runId+"/member-"+role+".json");
  if(roster?.version!==1||roster.runId!==manifest.runId||roster.allianceFingerprint!==index.fingerprint||
    String(roster.memberIndex)!==role||roster.expiresAt!==manifest.expiresAt||
    !Array.isArray(roster.characters))return null;
  return roster;
}
async function partialInventorySummary(bucket,hash,now){
  // Metadata only. The full run is inspected when the owner opens it.
  try{
    const prefix=`roster-batches/v1/player-extras/${hash}/personal-inventory/self/`;
    const list=await bucket.list({prefix,limit:1000});
    const first=(list.objects||[]).filter(o=>
      /^[a-f0-9-]{36}\/page-1\.json$/.test(o.key.slice(prefix.length)))
      .sort((a,b)=>(Date.parse(b.uploaded||"")||0)-(Date.parse(a.uploaded||"")||0))[0];
    if(!first)return null;
    const record=await readJsonObject(bucket,first.key);
    const at=Date.parse(record?.capturedAt||""),expiry=Date.parse(record?.expiresAt||"");
    if(record?.version!==1||record.resource!=="personal-inventory"||
      record.scope!=="m3p.f.pr.inv"||!Number.isFinite(at)||at>now||
      !Number.isFinite(expiry)||expiry<=now||expiry-at>7*86400000+1000)return null;
    return {capturedAt:record.capturedAt,count:null,complete:false,
      source:"pages personnelles R2 sans manifeste complet"};
  }catch{return null;}
}
async function archiveSummary(env,key,now){
  const locator=sessionLocator(key);
  if(locator?.type!=="captain")return {lastRetrievedAt:null,playerName:null,allianceName:null};
  const hash=locator.hash;
  const [roster,alliance,...manifests]=await Promise.all([
    readConnectedPersonalRoster(env,key,now).catch(()=>null),
    readJsonObject(env.CAPTAIN_BUCKET,CONNECTED_ALLIANCE_PREFIX+hash),
    ...["personal-inventory","personal-wishlist","personal-squads","personal-events"].map(resource=>
      readJsonObject(env.CAPTAIN_BUCKET,`roster-batches/v1/player-extras/${hash}/${resource}/self/latest.json`))
  ]);
  const bound=roster?null:await boundRosterArchive(env,alliance,now);
  const availability={};
  if(roster||bound)availability["personal-roster"]={capturedAt:(roster||bound).capturedAt,
    count:(roster?.characters||bound?.characters)?.length??null,complete:true,source:roster?"roster personnel R2":"roster d’alliance lié et vérifié"};
  let last=roster?.capturedAt||bound?.capturedAt||null;
  for(const manifest of manifests){
    const time=Date.parse(manifest?.capturedAt||"");
    if(manifest?.version===1&&manifest.mode==="oauth-personal"&&Date.parse(manifest.expiresAt)>now&&Number.isFinite(time)){
      availability[manifest.resource]={capturedAt:manifest.capturedAt,count:manifest.total??null,
        complete:manifest.complete===true,source:"archive personnelle R2"};
      if(!last||time>Date.parse(last))last=manifest.capturedAt;
    }
  }
  if(!availability["personal-inventory"]){
    const partial=await partialInventorySummary(env.CAPTAIN_BUCKET,hash,now);
    if(partial){
      availability["personal-inventory"]=partial;
      if(!last||Date.parse(partial.capturedAt)>Date.parse(last))last=partial.capturedAt;
    }
  }
  return {lastRetrievedAt:last,availability,allianceIndex:alliance,playerName:roster?.playerName||bound?.name||null,
    allianceName:roster?.allianceName||(alliance?.version===1&&typeof alliance.name==="string"&&
      Date.parse(alliance.observedAt)>now-7*86400000?alliance.name:null)};
}
async function listPlayers(request,env,now,offset){
  const batch=await registryKeys(env.CAPTAIN_BUCKET,offset),accounts=[];
  const current=await requestSessionIdentity(request,env);
  const counts={connected:0,usable:0,refreshRequired:0,unavailable:0,consented:0};
  for(const key of batch.keys){
    const playerRef=await hashRef(env,key);
    if(!playerRef)continue;
    const locator=sessionLocator(key);
    const record=await getCaptainRecord(env.CAPTAIN_BUCKET,env.CAPTAIN_ENCRYPTION_KEY_HEX,key,now);
    const evidence=await readJsonObject(env.CAPTAIN_BUCKET,
      "oauth-account-links/v1/sessions/"+key.slice(CAPTAIN_PREFIX.length)+".json");
    const subjectGroup=evidence?.version===1&&evidence.evidence==="validated-oidc-issuer-subject"&&
      /^[a-f0-9]{64}$/.test(evidence.subjectTag||"")?evidence.subjectTag:null;
    const consent=await resolveConsentOnly(env,playerRef,now);
    const archive=await archiveSummary(env,key,now);
    const index=archive.allianceIndex;
    // Equality is proven only inside the same verified membership snapshot.
    const memberProof=index?.memberBindingVersion===2&&validAccountLinkTag(index.memberTag)&&
      validAccountLinkTag(index.fingerprint)&&validMembershipVersion(index.membershipVersion)&&
      Date.parse(index.memberObservedAt)>now-7*86400000&&Date.parse(index.memberObservedAt)<=now;
    const msfGroup=memberProof?await hashRef(env,"msf-snapshot:"+index.fingerprint+"|"+index.membershipVersion+"|"+index.memberTag):null;
    const revoked=await explorerRevoked(env,key);
    const self=current.sessionKey===key&&!revoked;
    const archiveAccess=!revoked&&locator?.type==="captain"&&record&&Object.entries(archive.availability||{}).some(([id])=>
      archiveScope(id)&&hasScope(record.scope,archiveScope(id)));
    const readable=!!record&&(!!consent||self||!!archiveAccess);
    const oauthStatus=!record?"reconnect-or-unavailable":
      record.accessExpiresAt>now?"active":"refresh-required";
    counts.connected++;
    if(oauthStatus==="active")counts.usable++;
    else if(oauthStatus==="refresh-required")counts.refreshRequired++;
    else counts.unavailable++;
    if(consent)counts.consented++;
    const visibleArchives=readable?Object.fromEntries(Object.entries(archive.availability||{}).filter(([id])=>
      !!consent||self||!!archiveScope(id)&&hasScope(record.scope,archiveScope(id)))):{};
    const lastVisible=Object.values(visibleArchives).map(x=>x.capturedAt)
      .filter(Boolean).sort((a,b)=>Date.parse(b)-Date.parse(a))[0]||null;
    accounts.push({playerRef,subjectGroup,msfGroup,msfIdentityStatus:msfGroup?"verified-membership-snapshot":"unverified",name:archive.playerName||consent?.record.playerName||null,
      alliance:archive.allianceName||consent?.record.allianceName||null,
      oauthStatus,explorerConsentStatus:consent?"active":"not-authorized",
      status:!record?"session-unavailable":!consent&&!self?(archiveAccess?"archive-only":"consent-required"):
        oauthStatus==="active"?"authorized":"refresh-required",
      consentExpiresAt:consent?new Date(consent.record.expiresAt).toISOString():null,
      accessExpiresAt:record?new Date(record.accessExpiresAt).toISOString():null,
      scopes:record?scopesSummary(record.scope):null,lastRetrievedAt:lastVisible,
      archiveAvailability:visibleArchives,
      canReadCache:readable,canExploreLive:!!record&&(!!consent||self),
      isCurrentBrowserAccount:self});
  }
  return {accounts,counts,accountsComplete:!batch.more&&!batch.limited,
    registryLimited:batch.limited,nextCursor:batch.more?String(offset+batch.keys.length):null,
    countUnit:"oauth-session-records"};
}
function archiveScope(id){
  const scopes={"personal-inventory":"m3p.f.pr.inv","personal-wishlist":"m3p.f.pr.inv",
    "personal-squads":"m3p.f.pr.ros","personal-events":"m3p.f.pr.act"};
  return Object.hasOwn(scopes,id)?scopes[id]:null;
}
export function publicRoute(route){
  const mode=typeof route?.mode==="string"?route.mode:"";
  const knownModes=["self","event-detail","current-alliance","recruit-detail","shared-member",
    "relationship-blocked","timeheist-target","history-mode","history-detail"].includes(mode);
  const modeBlocked=!knownModes||mode.endsWith("blocked");
  return {id:route.id,label:route.label,category:route.category,path:route.path,
    scope:route.scope,params:route.params,paged:route.paged===true,mode,
    parameterOptions:{...Object.fromEntries(route.params.filter(key=>PARAM_OPTIONS[key]).map(key=>[key,PARAM_OPTIONS[key]])),...(route.parameterOptions||{})},
    defaults:{...Object.fromEntries(route.params.filter(key=>Object.hasOwn(DEFAULT_PARAMS,key)).map(key=>[key,DEFAULT_PARAMS[key]])),...(route.defaults||{})},
    fullInventorySupported:route.id==="personal-inventory",
    refreshPolicy:route.refreshPolicy||null,
    available:knownModes&&!modeBlocked&&!route.source&&!route.requiresManualValidation,
    source:route.source||"openapi-beta-0.2.1",
    availabilityReason:route.source||route.requiresManualValidation?"route-only-in-manual-not-confirmed-by-current-openapi":
      !knownModes?"route-mode-unavailable":modeBlocked?"other-player-consent-or-relationship-not-verifiable":null,
    validationEndpoint:{"shared-member":"/player/v1/alliance/members",
      "event-detail":"/player/v1/events",
      "current-alliance":"/player/v1/alliance/card","history-detail":"/player/v1/alliance/history/{allianceHistoryMode}",
      "recruit-detail":"/player/v1/recruiting/recruits"}[mode]||null,
    access:mode==="shared-member"?"current-member-roster-share":mode==="relationship-blocked"?
      "blocked-other-player-consent-required":mode.startsWith("history-")?
      "selected-account-scope-checked":"selected-account-self"};
}
export function publicExplorerCatalog(){
  return {openApiVersion:"beta 0.2.1",source:"https://developer.marvelstrikeforce.com/beta/msf-api.json",
    endpoints:SCOPELY_PLAYER_ENDPOINTS.map(publicRoute),resourceReferences:catalogResourceReferences()};
}
function validatedParams(route,supplied={},page=null){
  if(!isObject(supplied)||Object.keys(supplied).some(key=>!route.params.includes(key)))return null;
  const params={};
  for(const [key,value] of Object.entries({...DEFAULT_PARAMS,...(route.defaults||{}),...supplied})){
    if(!route.params.includes(key))continue;
    if(value===null||value===undefined||value==="")continue;
    if(route.parameterOptions?.[key]&&!route.parameterOptions[key].includes(value))return null;
    if(!PARAM_RULES[key]?.(value))return null;
    params[key]=String(value);
  }
  if(route.paged){
    const perPage=Number(supplied.perPage??DEFAULT_PAGE_SIZE);
    if(!PARAM_RULES.perPage(perPage))return null;
    params.perPage=String(perPage);
    if(page!==null)params.page=String(page);
  }
  if(route.id==="personal-inventory"&&(!Object.hasOwn(supplied,"itemType")||supplied.itemType===""))delete params.itemType;
  return params;
}
function routeById(id){return SCOPELY_PLAYER_ENDPOINTS.find(route=>route.id===id)||null;}
function fail(status,reason,extra={}){return json({status:"unavailable",reason,...extra},status);}

async function currentMembers(token,fetchImpl,requestSignal){
  const result=await providerGet("/player/v1/alliance/members",token,{},fetchImpl,requestSignal);
  const rows=result.payload?.data;
  if(result.error||!Array.isArray(rows)||rows.filter(row=>row?.isSelf===true).length!==1)
    return {error:result.error||"invalid-membership"};
  return {rows};
}
async function resolvePath(route,body,grant,fetchImpl,requestSignal){
  if(route.mode==="shared-member"){
    const memberId=body.targetId;
    if(typeof memberId!=="string"||!/^[A-Za-z0-9:_-]{1,256}$/.test(memberId))return {error:"member-required"};
    if(!hasScope(grant.scope,"m3p.f.ar.ros"))return {error:"scope-insufficient"};
    const members=await currentMembers(grant.accessToken,fetchImpl,requestSignal);
    if(members.error)return {error:members.error};
    const matches=members.rows.filter(row=>row.id===memberId&&row.isSelf!==true&&
      (row?.rosterShare===true||row?.card?.rosterShare===true));
    if(matches.length!==1)return {error:"not-a-current-shared-member"};
    return {path:route.path.replace("{memberId}",encodeURIComponent(memberId)),verifiedTarget:"current-member-roster-shared",
      validationEndpoint:"/player/v1/alliance/members"};
  }
  if(route.mode==="recruit-detail"){
    const recruitId=body.targetId;
    if(typeof recruitId!=="string"||!/^[A-Za-z0-9:_-]{1,128}$/.test(recruitId))return {error:"recruit-id-required"};
    const listing=await providerGet("/player/v1/recruiting/recruits",grant.accessToken,
      {page:"1",perPage:"100"},fetchImpl,requestSignal);
    if(listing.error||!Array.isArray(listing.payload?.data))return {error:listing.error||"recruit-list-unavailable"};
    if(!listing.payload.data.some(item=>item?.id===recruitId))return {error:"recruit-not-in-current-list"};
    return {path:route.path.replace("{recruitId}",encodeURIComponent(recruitId)),verifiedTarget:"listed-recruit",
      validationEndpoint:"/player/v1/recruiting/recruits"};
  }
  if(route.mode==="event-detail"){
    const eventId=body.targetId;
    if(typeof eventId!=="string"||!/^[A-Za-z0-9:_-]{1,128}$/.test(eventId))return {error:"event-id-required"};
    if(!hasScope(grant.scope,route.scope))return {error:"scope-insufficient"};
    const list=await providerGet("/player/v1/events",grant.accessToken,{lang:"fr",page:"1",perPage:"100"},fetchImpl,requestSignal);
    if(list.error||!Array.isArray(list.payload?.data))return {error:list.error||"event-list-unavailable"};
    if(!list.payload.data.some(event=>event?.id===eventId))return {error:"event-not-in-account-list"};
    return {path:route.path.replace("{eventId}",encodeURIComponent(eventId)),verifiedTarget:"listed-account-event",
      validationEndpoint:"/player/v1/events"};
  }
  if(route.mode==="current-alliance"){
    const current=await providerGet("/player/v1/alliance/card",grant.accessToken,{lang:"fr"},fetchImpl,requestSignal);
    const id=current.payload?.data?.id;
    if(current.error||typeof id!=="string")return {error:current.error||"current-alliance-unavailable"};
    return {path:route.path.replace("{allianceId}",encodeURIComponent(id)),verifiedTarget:"current-alliance",
      validationEndpoint:"/player/v1/alliance/card"};
  }
  if(route.mode==="timeheist-target"){
    const itemId=body.targetId;
    if(typeof itemId!=="string"||!/^[A-Za-z0-9:_-]{1,128}$/.test(itemId))return {error:"timeheist-id-required"};
    return {path:route.path.replace("{itemId}",encodeURIComponent(itemId)),verifiedTarget:"selected-account-self"};
  }
  if(route.mode==="history-mode"||route.mode==="history-detail"){
    const mode=body.allianceHistoryMode;
    if(!["raid","war","battleworld"].includes(mode))return {error:"history-mode-required"};
    const requiredScope=mode==="war"?"m3p.f.ar.war":"m3p.f.ar.raid";
    if(!hasScope(grant.scope,requiredScope))return {error:"scope-insufficient-for-history-mode"};
    const historyId=body.historyId;
    if(route.mode==="history-detail"&&
      (typeof historyId!=="string"||!/^[A-Za-z0-9:_-]{1,128}$/.test(historyId)))
      return {error:"history-id-required"};
    if(route.mode==="history-detail"){
      const listing=await providerGet(`/player/v1/alliance/history/${mode}`,grant.accessToken,
        {lang:"fr",page:"1",perPage:"100"},fetchImpl,requestSignal);
      if(listing.error||!Array.isArray(listing.payload?.data))return {error:listing.error||"history-list-unavailable"};
      if(historyId!=="full"&&!listing.payload.data.some(item=>item?.id===historyId))return {error:"history-id-not-in-list"};
    }
    return {path:route.mode==="history-mode"?
      route.path.replace("{allianceHistoryMode}",mode):
      route.path.replace("{allianceHistoryMode}",mode).replace("{historyId}",encodeURIComponent(historyId)),
      verifiedTarget:"selected-account-alliance",
      ...(route.mode==="history-detail"?{validationEndpoint:`/player/v1/alliance/history/${mode}`}:{})};
  }
  if(route.mode!=="self")return {error:"relationship-consent-required"};
  return {path:route.path,verifiedTarget:"selected-account-self"};
}

function rowCount(payload){return Array.isArray(payload?.data)?payload.data.length:
  isObject(payload?.data)?1:payload&&Object.hasOwn(payload,"data")?1:0;}
function totalFromMeta(meta){
  for(const key of ["perTotal","total"]){
    if(Number.isSafeInteger(meta?.[key])&&meta[key]>=0)return meta[key];
  }
  return null;
}
function duplicateIds(data,seen){
  if(!Array.isArray(data))return 0;
  let duplicates=0;
  for(const row of data){
    const id=typeof row?.id==="string"?row.id:
      typeof row?.item==="string"?row.item:
      typeof row?.item?.id==="string"?row.item.id:null;
    if(!id)continue;
    if(seen.has(id))duplicates++;else seen.add(id);
  }
  return duplicates;
}
async function collect(request,route,body,grant,env,fetchImpl,now,requestSignal){
  let active=await revalidateAccount(request,env,grant,now);
  if(active.error)return fail(403,active.error);
  if(route.scope&&!route.scope.includes("|")&&!hasScope(active.scope,route.scope))
    return fail(403,"scope-insufficient",{requiredScope:route.scope});
  if(route.scope?.includes("|")&&!route.scope.split("|").some(scope=>hasScope(active.scope,scope)))
    return fail(403,"scope-insufficient",{requiredScope:route.scope});
  const resolved=await resolvePath(route,body,active,fetchImpl,requestSignal);
  if(resolved.error)return fail(403,resolved.error);
  const selectedParams=validatedParams(route,body.params||{},null);
  if(!selectedParams)return fail(400,"unsupported-or-invalid-parameters");
  if(route.id==="personal-offers"){
    const window=await coordinatorOffersWindow(env,grant.key,"reserve-offers-read");
    if(window.status==="cooldown")return json({status:"error",endpoint:route.id,
      reason:"offers-refresh-window-active",httpStatus:429,
      nextAllowedAt:new Date(window.nextAllowedAt).toISOString(),
      message:"Les offres restent bloquées jusqu’à meta.refreshAt, avec au moins 60 secondes entre les lectures."},429);
    if(window.status!=="reserved")return fail(503,"offers-refresh-window-unavailable");
  }
  const startPage=route.paged&&body.pages!=="one"?(body.startPage||1):1;
  const pageLimit=route.paged&&body.pages!=="one"?(body.batchPages||MAX_PAGES):1;
  const envelopes=[],pageSizes=[],seenIds=new Set();let totalRows=0,totalAnnounced=null,
    duplicateIdCount=0,complete=!route.paged,incompleteReason=null,bytes=0,
    httpStatus=null,redactedPaths=[],asOf=null,technicalReason=null,technicalHttpStatus=null,
    retryAfterSeconds=null,nextPage=null,effectivePageSize=null;
  for(let offset=0;offset<pageLimit;offset++){
    const page=startPage+offset;
    if(page>MAX_PAGE_INDEX){incompleteReason="page-index-limit-reached";nextPage=null;break;}
    const params=validatedParams(route,body.params||{},route.paged?page:null);
    if(!params)return fail(400,"unsupported-or-invalid-parameters");
    if(route.paged&&offset>0&&effectivePageSize)params.perPage=String(effectivePageSize);
    if(requestSignal?.aborted)return json({status:"cancelled",endpoint:route.id,
      pagesReceived:envelopes.length,totalRows,complete:false,nextPage:page},499);
    active=await revalidateAccount(request,env,grant,Date.now());
    if(active.error){
      if(envelopes.length){technicalReason=active.error;incompleteReason=active.error;nextPage=page;break;}
      return fail(403,active.error);
    }
    if(route.scope&&!route.scope.split("|").some(scope=>hasScope(active.scope,scope))){
      if(envelopes.length){technicalReason="scope-insufficient";incompleteReason=technicalReason;nextPage=page;break;}
      return fail(403,"scope-insufficient",{requiredScope:route.scope});
    }
    const received=await providerGet(resolved.path,active.accessToken,params,fetchImpl,requestSignal);
    if(received.error==="cancelled")return json({status:"cancelled",endpoint:route.id,
      pagesReceived:envelopes.length,totalRows,complete:false,nextPage:page},499);
    if(received.error){
      if(envelopes.length){technicalReason=received.error;incompleteReason=received.error;
        technicalHttpStatus=received.httpStatus??null;retryAfterSeconds=received.retryAfterSeconds??null;
        nextPage=page;break;}
      return json({status:"error",endpoint:route.id,reason:received.error,
        httpStatus:received.httpStatus||null,retryAfterSeconds:received.retryAfterSeconds??null,route:resolved.path,params,receivedAt:new Date(now).toISOString(),
        pagesReceived:0,totalRows,complete:false,nextPage:page},received.error==="rate-limited"?429:
        received.error==="scope-or-access-denied"?403:502);
    }
    if(bytes+received.bytes>MAX_BATCH_BYTES){
      incompleteReason="batch-response-limit";nextPage=page;break;
    }
    httpStatus=received.httpStatus;bytes+=received.bytes;
    const payload=received.payload,meta=isObject(payload.meta)?payload.meta:{};
    const count=rowCount(payload),receivedAt=new Date().toISOString();
    if(route.paged&&Number.isSafeInteger(meta.perPage)&&meta.perPage>0){
      if(offset===0)effectivePageSize=meta.perPage;
      else if(meta.perPage!==effectivePageSize){
        incompleteReason="inconsistent-page-size";nextPage=null;break;
      }
    }
    totalRows+=count;redactedPaths.push(...received.redactedPaths);
    if(route.paged&&Array.isArray(payload.data))duplicateIdCount+=duplicateIds(payload.data,seenIds);
    pageSizes.push({page:route.paged?page:null,requested:route.paged?Number(params.perPage)||DEFAULT_PAGE_SIZE:null,
      reported:route.paged&&Number.isSafeInteger(Number(meta.perPage))?Number(meta.perPage):null,rows:count});
    envelopes.push({page:route.paged?page:null,httpStatus,receivedAt,payload});
    if(typeof meta.asOf==="string"){
      if(asOf!==null&&asOf!==meta.asOf){incompleteReason="data-changed-during-pagination";nextPage=page+1;break;}
      asOf=meta.asOf;
    }
    if(!route.paged){complete=true;break;}
    if(!Array.isArray(payload.data)){incompleteReason="invalid-paged-response-shape";nextPage=page+1;break;}
    if(meta.page!==undefined&&Number(meta.page)!==page){incompleteReason="inconsistent-page-number";nextPage=page+1;break;}
    const announced=totalFromMeta(meta);
    if(announced!==null){
      if(totalAnnounced!==null&&announced!==totalAnnounced){incompleteReason="inconsistent-total";nextPage=page+1;break;}
      totalAnnounced=announced;
    }
    if(totalAnnounced!==null){
      if(startPage===1&&totalRows===totalAnnounced||startPage>1&&effectivePageSize&&(page-1)*effectivePageSize+count===totalAnnounced){complete=true;nextPage=null;break;}
      if(startPage===1&&totalRows>totalAnnounced){incompleteReason="received-more-than-announced-total";nextPage=page+1;break;}
    }
    if(payload.data.length===0){incompleteReason=totalAnnounced===null?
      "provider-total-not-announced-empty-terminator":"announced-total-not-reached";nextPage=null;break;}
    if(offset===pageLimit-1){
      incompleteReason=body.pages==="one"?"one-page-selected":"batch-limit-reached";
      nextPage=body.pages==="one"?page+1:page+1;break;
    }
  }
  const finalAuthorization=await revalidateAccount(request,env,grant,Date.now());
  if(finalAuthorization.error)return fail(403,finalAuthorization.error);
  if(route.scope&&!route.scope.split("|").some(scope=>hasScope(finalAuthorization.scope,scope)))
    return fail(403,"scope-insufficient",{requiredScope:route.scope});
  if(body.params?.since){complete=false;incompleteReason="since-filter-is-differential";}
  if(!complete&&!incompleteReason)incompleteReason="completeness-not-confirmed";
  let normalized=null,normalizationStatus="no-existing-projection";
  if(route.id==="personal-roster"){
    const characters=envelopes.flatMap(page=>Array.isArray(page.payload?.data)?page.payload.data:[]);
    try{normalized=normalizePlannerRoster(characters);normalizationStatus="available";}
    catch{normalizationStatus="normalization-rejected-response";}
  }
  const result={status:technicalReason?"partial":"ok",source:"live-provider",endpoint:route.id,category:route.category,
    ...(technicalReason?{reason:technicalReason,providerHttpStatus:technicalHttpStatus,retryAfterSeconds}:{}),
    route:resolved.path,params:selectedParams,
    targetVerification:resolved.verifiedTarget,validationEndpoint:resolved.validationEndpoint||null,
    validationRequestCount:resolved.validationEndpoint?1:0,httpStatus,retrievedAt:new Date(now).toISOString(),
    rowCount:totalRows,pageCount:envelopes.length,totalAnnounced,complete,
    completeness:route.paged?(complete?"confirmed":"unconfirmed"):"single-response",
    completenessReason:incompleteReason,bytes,pageSizes,duplicateIdCount,
    redactedFields:redactedPaths,asOf,normalized,normalizationStatus,pages:envelopes,
    ...(nextPage?{nextPage}: {})};
  if(route.id==="personal-offers"&&envelopes.length){
    const value=envelopes[0]?.payload?.meta?.refreshAt;
    const parsed=typeof value==="number"?(value>1e12?value:value*1000):Date.parse(String(value||""));
    const minimum=now+60_000,nextAllowedAt=Number.isFinite(parsed)?Math.max(minimum,parsed):minimum;
    const reserved=await coordinatorOffersWindow(env,grant.key,"extend-offers-read",nextAllowedAt);
    if(reserved.status!=="extended")return fail(503,"offers-refresh-window-update-unavailable");
  }
  return json(result);
}

async function plannerCache(env,account,resource,itemType,now){
  const binding=env?.PERSONAL_EVENT_CACHE;
  if(!binding?.get||!binding?.idFromName)return {status:"unavailable",reason:"cache-binding-unavailable"};
  const namespace=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("losp-event-planner-local-v1:"+account.key));
  const name=[...new Uint8Array(namespace)].map(byte=>byte.toString(16).padStart(2,"0")).join("");
  try{
    const stub=binding.get(binding.idFromName(name));
    const response=await stub.fetch(new Request("https://personal-event-cache.internal/planner",{
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:account.accessToken,
        resource,lang:"fr",...(itemType?{itemType}:{}),refresh:false,cacheOnly:true,requestedAt:now})}));
    const body=await response.json();
    if(!response.ok)return {status:response.status===404?"not-requested":"unavailable",reason:body.error||"cache-unavailable"};
    const redactedPaths=[];
    return {status:"cached",representation:"normalized-cache",originalAvailable:false,
      receivedAt:body.retrievedAt||body.upstream?.asOf||null,endpoint:body.upstream?.endpoint||null,
      pageCount:body.upstream?.pages??null,totalAnnounced:body.upstream?.total??null,
      complete:body.upstream?.totalVerified===true,data:redactScopelySecrets(body.data,"$",redactedPaths),
      redactedFields:redactedPaths};
  }catch{return {status:"unavailable",reason:"cache-read-failed"};}
}
async function archivedRaw(bucket,sessionHash,archiveResource,now,start=1,itemType=null,run=null){
  if(!archiveResource)return null;
  const prefix=`roster-batches/v1/player-extras/${sessionHash}/${archiveResource}${itemType?"-type-"+itemType:""}/self/`;
  try{
    if(run&&!/^[-a-f0-9]{36}$/.test(run))return null;
    const latest=await bucket.get(prefix+(run?run+"/manifest.json":"latest.json"));if(!latest)return null;
    const manifest=JSON.parse(await latest.text());
    const captured=Date.parse(manifest?.capturedAt||""),expires=Date.parse(manifest?.expiresAt||"");
    if(manifest?.version!==1||manifest.complete!==true||manifest.resource!==archiveResource||
      manifest.scope!==archiveScope(archiveResource)||(manifest.itemType||null)!==itemType||
      manifest.mode!=="oauth-personal"||!Array.isArray(manifest.pages)||!manifest.pages.length||
      !Number.isFinite(captured)||!Number.isFinite(expires)||expires<=now||expires-captured>7*86400000+1000)return null;
    const pages=[];let totalBytes=0;
    for(const page of manifest.pages.slice(start-1,start+1)){
      if(typeof page?.key!=="string"||!page.key.startsWith(prefix)||!page.key.endsWith(".json"))return null;
      const object=await bucket.get(page.key);if(!object)return null;
      const record=JSON.parse(await object.text());
      if(record?.version!==1||record.resource!==archiveResource||record.scope!==archiveScope(archiveResource)||record.capturedAt!==manifest.capturedAt||
        !isObject(record.providerResponse))return null;
      if(page.sha256){
        const bytes=new TextEncoder().encode(JSON.stringify(record.providerResponse));
        const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
        const hash=[...digest].map(b=>b.toString(16).padStart(2,"0")).join("");
        if(hash!==page.sha256)return null;
      }
      const redactedPaths=[],payload=redactScopelySecrets(record.providerResponse,"$",redactedPaths);
      const bytes=new TextEncoder().encode(JSON.stringify(payload)).length;totalBytes+=bytes;
      if(totalBytes>5_000_000)return null;
      pages.push({page:page.page,httpStatus:record.httpStatus||null,receivedAt:record.capturedAt,
        endpoint:record.endpoint,payload,redactedFields:redactedPaths});
    }
    return {status:"cached",representation:"original-archive",originalAvailable:true,
      ...(itemType?{itemType}:{}),runId:manifest.pages[0]?.key?.split("/").at(-2)||null,endpoint:pages[0]?.endpoint||null,retrievedAt:manifest.capturedAt,rowCount:manifest.total??null,
      pageCount:manifest.pages.length,totalAnnounced:manifest.total??null,
      bytes:totalBytes,provenance:"private-r2-player-extras",complete:manifest.complete===true,
      collectionMetrics:manifest.metrics||null,
      nextArchivePage:start+pages.length<=manifest.pages.length?start+pages.length:null,pages};
  }catch{return null;}
}
// Legacy interrupted runs have no latest.json. Inspect only the selected
// account's prefix, and never combine pages from different run IDs.
export async function partialArchive(bucket,hash,resource,now,start=1,requestedRun=null){
  const prefix=`roster-batches/v1/player-extras/${hash}/${resource}/self/`;
  if(requestedRun&&!/^[-a-f0-9]{36}$/.test(requestedRun))return null;
  try{
    let cursor,scanned=0;const runs=new Map();
    do{
      const listing=await bucket.list({prefix,limit:1000,...(cursor?{cursor}:{})});
      for(const item of listing.objects||[]){
        if(++scanned>20000)return null;
        const m=/^([a-f0-9-]{36})\/page-([1-9]\d*)\.json$/.exec(item.key.slice(prefix.length));
        if(!m||requestedRun&&m[1]!==requestedRun)continue;
        if(!runs.has(m[1]))runs.set(m[1],[]);
        runs.get(m[1]).push({key:item.key,page:Number(m[2]),uploaded:Date.parse(item.uploaded||"")||0});
      }
      if(!listing.truncated)break;
      if(!listing.cursor||listing.cursor===cursor)return null;
      cursor=listing.cursor;
    }while(true);
    // Inspect the newest candidate runs, using capturedAt as the authority.
    let chosen=null;
    for(const [run,items] of [...runs].sort((a,b)=>
      Math.max(...b[1].map(x=>x.uploaded))-Math.max(...a[1].map(x=>x.uploaded))).slice(0,20)){
      const first=items.find(x=>x.page===1);if(!first)continue;
      const obj=await bucket.get(first.key);if(!obj)continue;
      const rec=JSON.parse(await obj.text());
      const at=Date.parse(rec?.capturedAt||""),expiry=Date.parse(rec?.expiresAt||"");
      if(rec?.version!==1||rec.resource!==resource||rec.scope!==archiveScope(resource)||
        !Number.isFinite(at)||at>now||!Number.isFinite(expiry)||expiry<=now||
        expiry-at>7*86400000+1000)continue;
      if(!chosen||at>chosen.at)chosen={run,items,rec,at};
    }
    if(!chosen)return null;
    const entries=chosen.items.sort((a,b)=>a.page-b.page);
    const valid=[],all=entries.map(x=>x.page);
    const announced=Number.isSafeInteger(chosen.rec.providerResponse?.meta?.perTotal)&&
      chosen.rec.providerResponse.meta.perTotal>=0?chosen.rec.providerResponse.meta.perTotal:null;
    // Legacy runs have no per-page manifest. Read at most two requested
    // payloads; do not claim an exact row count without inspecting every page.
    let inspectedRows=0,inspectedPages=0;
    for(const item of entries.length<=8?entries:entries.filter(x=>x.page>=start).slice(0,2)){
      const obj=await bucket.get(item.key);if(!obj)continue;
      const rec=JSON.parse(await obj.text()),meta=rec?.providerResponse?.meta;
      if(rec?.version!==1||rec.resource!==resource||rec.scope!==archiveScope(resource)||
        rec.capturedAt!==chosen.rec.capturedAt||rec.expiresAt!==chosen.rec.expiresAt||
        !Array.isArray(rec.providerResponse?.data)||!meta||
        meta.page!==undefined&&meta.page!==item.page||
        chosen.rec.providerResponse?.meta?.asOf&&meta.asOf&&
          chosen.rec.providerResponse.meta.asOf!==meta.asOf||
        announced!==null&&meta.perTotal!==undefined&&announced!==meta.perTotal)continue;
      inspectedRows+=rec.providerResponse.data.length;inspectedPages++;
      if(item.page>=start&&valid.length<2){
        const redactedPaths=[],payload=redactScopelySecrets(rec.providerResponse,"$",redactedPaths);
        valid.push({page:item.page,httpStatus:rec.httpStatus||null,receivedAt:rec.capturedAt,
          endpoint:rec.endpoint,payload,redactedFields:redactedPaths});
      }
    }
    const total=inspectedPages===all.length?inspectedRows:null;
    if(!all.length)return null;
    const next=valid.length?all.find(n=>n>valid[valid.length-1].page):null;
    return {status:"cached",representation:"original-archive",originalAvailable:true,
      runId:chosen.run,endpoint:valid[0]?.endpoint||null,retrievedAt:chosen.rec.capturedAt,
      rowCount:total,pageCount:all.length,totalAnnounced:announced,
      expectedPages:announced===null?null:Math.ceil(announced/100),
      percentage:announced>0&&total!==null?Math.min(100,100*total/announced):null,
      complete:false,completeness:"partial",completenessReason:"legacy-run-without-complete-manifest",
      provenance:"private-r2-partial-run",bytes:new TextEncoder().encode(JSON.stringify(valid)).length,
      nextArchivePage:next||null,pages:valid};
  }catch{return null;}
}
async function personalRosterArchive(env,key,now){
  const roster=await readConnectedPersonalRoster(env,key,now).catch(()=>null);
  if(!roster)return null;
  const prefix="roster-batches/v1/connected-personal-rosters/"+sessionLocator(key).hash+"/";
  let cursor,scanned=0;
  do{
    const listing=await env.CAPTAIN_BUCKET.list({prefix,limit:100,...(cursor?{cursor}:{})});
    for(const item of listing.objects||[]){
      if(++scanned>500)break;
      if(!/^[-a-f0-9]{36}\/source\.json$/.test(item.key.slice(prefix.length)))continue;
      if(Number.isFinite(item.size)&&item.size>5_000_000)continue;
      const source=await readJsonObject(env.CAPTAIN_BUCKET,item.key);
      if(source?.version!==1||source.kind!=="private-provider-source"||
        source.session!==sessionLocator(key).hash||source.capturedAt!==roster.capturedAt||
        source.allianceFingerprint!==roster.allianceFingerprint||!Array.isArray(source.pages))continue;
      const redactedFields=[];
      const pages=source.pages.filter(p=>isObject(p?.payload)).map(p=>({
        endpoint:p.path,httpStatus:p.httpStatus,receivedAt:source.capturedAt,
        payload:redactScopelySecrets(p.payload,"$",redactedFields)}));
      if(pages.length)return {status:"cached",representation:"original-archive",originalAvailable:true,
        provenance:"private-r2-connected-personal-roster",retrievedAt:roster.capturedAt,
        endpoint:"/player/v1/roster",rowCount:roster.characters.length,pageCount:pages.length,
        complete:true,bytes:new TextEncoder().encode(JSON.stringify(pages)).length,pages};
    }
    if(scanned>500||!listing.truncated||!listing.cursor||listing.cursor===cursor)break;
    cursor=listing.cursor;
  }while(cursor);
  return {status:"cached",representation:"normalized-cache",originalAvailable:false,
    provenance:"private-r2-connected-personal-roster",retrievedAt:roster.capturedAt,
    rowCount:roster.characters.length,complete:true,data:redactScopelySecrets(roster.characters)};
}
async function cachedData(env,account,route,now,start=1,run=null,itemType=null){
  const archiveMap={"personal-inventory":"personal-inventory","personal-wishlist":"personal-wishlist",
    "personal-squads":"personal-squads","personal-events":"personal-events"};
  const locator=sessionLocator(account.key),hash=locator?.hash,sources=[];
  if(locator?.type==="captain"&&hash&&archiveMap[route.id]){
    const raw=await archivedRaw(env.CAPTAIN_BUCKET,hash,archiveMap[route.id],now,start,itemType,run);
    if(raw)sources.push(raw);
    if(!sources.length&&route.id==="personal-inventory"&&!itemType){
      const partial=await partialArchive(env.CAPTAIN_BUCKET,hash,archiveMap[route.id],now,start,run);
      if(partial)sources.push(partial);
    }
  }
  if(account.authorization!=="existing-archive-admin"&&route.id==="personal-roster"&&locator?.type==="captain"){
    const raw=await personalRosterArchive(env,account.key,now);
    if(raw)sources.push(raw);
    if(!raw){
      const index=await readJsonObject(env.CAPTAIN_BUCKET,CONNECTED_ALLIANCE_PREFIX+hash);
      const bound=await boundRosterArchive(env,index,now);
      if(bound)sources.push({status:"cached",representation:"normalized-cache",originalAvailable:false,
        provenance:"private-r2-verified-alliance-roster",receivedAt:bound.capturedAt,
        rowCount:bound.characters.length,complete:true,data:redactScopelySecrets(bound.characters)});
    }
  }
  if(account.authorization!=="existing-archive-admin"&&route.id==="personal-roster"&&account.accessToken&&!sources.length){
    const cached=await plannerCache(env,account,"roster",null,now);
    if(cached.status==="cached")sources.push(cached);
  }
  if(account.authorization!=="existing-archive-admin"&&route.id==="personal-events"&&account.accessToken&&!sources.length){
    const cached=await plannerCache(env,account,"events",null,now);
    if(cached.status==="cached")sources.push(cached);
  }
  if(account.authorization!=="existing-archive-admin"&&route.id==="personal-inventory"&&!itemType&&account.accessToken&&!sources.length){
    for(const itemType of ["CONSUMABLE","ISOITEM","SHARD"]){
      const cached=await plannerCache(env,account,"inventory",itemType,now);
      if(cached.status==="cached")sources.push({...cached,itemType});
    }
  }
  if(sources.length)return json({endpoint:route.id,category:route.category,status:"cached",sources});
  return json({endpoint:route.id,category:route.category,status:"not-requested",
    reason:"Aucune réponse de cache ou archive autorisée n’est disponible."});
}

async function ownerStatus(request,env,fetchImpl){
  const configured=typeof env?.PERSONAL_EVENT_LAB_ADMIN_EMAIL==="string"&&
    env.PERSONAL_EVENT_LAB_ADMIN_EMAIL.includes("@");
  if(!configured)return "disabled";
  const email=await verifiedAdminEmail(request,env,fetchImpl);
  if(!email)return "denied";
  return email===env.PERSONAL_EVENT_LAB_ADMIN_EMAIL.trim().toLowerCase()?"allowed":"denied";
}
function sessionCookie(request,name){
  const values=(request.headers.get("Cookie")||"").split(";").map(value=>value.trim())
    .filter(value=>value.startsWith(name+"="));
  if(values.length!==1)return null;
  const id=values[0].slice(name.length+1);
  return SESSION_ID.test(id)?id:null;
}
async function requestSessionIdentity(request,env){
  if(!captainConfigReady(env))return {error:"not-configured",status:503};
  const plannerId=sessionCookie(request,PLANNER_COOKIE);
  const captainId=plannerId?null:sessionCookie(request,CAPTAIN_COOKIE);
  if(!plannerId&&!captainId)return {error:"not-connected",status:401};
  const sessionType=plannerId?"planner":"captain",sessionId=plannerId||captainId;
  let key;try{key=sessionType==="planner"?await plannerSessionKey(sessionId):await captainSessionKey(sessionId);}
  catch{return {error:"invalid-session",status:401};}
  return {sessionKey:key,sessionId,sessionType};
}
function sameOrigin(request){return request.headers.get("Origin")===ORIGIN;}
function jsonBody(request,max=1500){return request.text().then(raw=>{
  if(raw.length>max)throw Error("too-large");const body=JSON.parse(raw);
  if(!isObject(body))throw Error("invalid-json");return body;});}

export async function handleScopelyExplorerPage(request,env,fetchImpl=fetch){
  const access=await ownerStatus(request,env,fetchImpl);
  if(access!=="allowed")return new Response(access==="disabled"?"Explorateur désactivé":"Accès administrateur refusé",{
    status:access==="disabled"?404:403,headers:{...PRIVATE_HEADERS,"Content-Type":"text/plain; charset=utf-8"}});
  const html='<!doctype html><html lang="fr"><head><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'+
    '<meta name="robots" content="noindex,nofollow,noarchive">'+
    '<title>Explorateur des données Scopely — LoSP</title><link rel="stylesheet" href="/admin-scopely-explorer.css"></head><body>'+ 
    '<header><a href="/admin#scopely">← Administration LoSP</a><h1>Explorateur des données Scopely</h1>'+ 
    '<p>Consultation et recherche dans les données API des joueurs</p></header><main>'+ 
    '<section class="notice"><h2>Confidentialité et autorisations</h2>'+ 
    '<p>Seules les sessions OAuth enregistrées figurent dans la liste. Les archives personnelles déjà accessibles dans l’administration restent consultables. La collecte directe d’un autre compte exige son consentement explorateur. Le partage de roster ne donne pas accès à l’inventaire.</p>'+ 
    '<p>Aucune réponse Scopely n’est enregistrée par cet outil. Les réponses affichées restent en mémoire de cette page et sont effacées au changement de compte, à la révocation ou à la fermeture.</p>'+ 
    '<a class="button secondary" href="/scopely-explorer-consent.html" target="_blank" rel="noopener">Gérer le consentement de mon compte</a></section>'+ 
    '<section><h2>Sélection du compte</h2><button id="load-players" type="button">Charger les comptes connectés à Scopely</button><label for="player-filter">Rechercher un nom</label><input id="player-filter" type="search" autocomplete="off" placeholder="Nom MSF ou alliance">'+
    '<label for="player-select">Comptes connectés</label><select id="player-select"><option value="">Charger les comptes connectés</option></select>'+ 
    '<p id="player-status" role="status">Aucune donnée Scopely n’est demandée au chargement.</p><div id="player-details"></div></section>'+ 
    '<section><h2>Endpoints GET disponibles</h2><p>Le catalogue inclut les endpoints /player/v1 officiellement documentés. Les routes exigeant une autre identité ou un consentement non vérifiable restent bloquées.</p>'+ 
    '<div class="toolbar"><label for="category-select">Catégorie à explorer</label><select id="category-select"><option value="">Choisir une catégorie</option></select><button id="load-cache" class="secondary" type="button">Consulter les données disponibles</button><button id="collect-selected" type="button">Explorer les endpoints sélectionnés</button><button id="collect-category" class="secondary" type="button">Explorer cette catégorie</button><button id="collect-all" class="secondary" type="button">Explorer toutes les routes accessibles</button><label class="inline"><input id="single-page" type="checkbox">Première page seulement (résultat partiel)</label><label class="inline"><input id="force-refresh" type="checkbox">Forcer une nouvelle récupération</label><button id="cancel-collect" class="danger" type="button" disabled>Annuler la campagne</button></div>'+ 
    '<button id="export-original" class="secondary" type="button">Exporter toutes les réponses originales en JSON privé</button><button id="clear-results" class="secondary" type="button">Effacer les résultats en mémoire</button><p id="campaign-status" role="status">Choisis un compte autorisé, puis coche les endpoints.</p><div id="endpoint-catalog"></div></section>'+ 
    '<section><h2>Ressources de l’inventaire chargé</h2><p>Consulte les lignes originales avec leur provenance. Les noms proviennent du référentiel officiel archivé ou d’une recherche explicite dans le catalogue Scopely. Une quantité inconnue reste inconnue.</p>'+
    '<div class="toolbar"><button id="resource-archive" class="secondary" type="button">Actualiser les références archivées</button><button id="resource-fr" class="secondary" type="button">Compléter les noms en français via Scopely</button><button id="resource-en" class="secondary" type="button">Compléter les noms en anglais via Scopely</button><button id="resource-stop" class="danger" type="button">Arrêter la recherche de noms</button><button id="resource-export" class="secondary" type="button">Exporter les lignes en CSV privé</button></div>'+
    '<div class="search-grid"><label>Identifiant, nom, préfixe ou provenance<input id="resource-query" type="search"></label><label>Quantité exacte<input id="resource-quantity" inputmode="decimal" type="text"></label><label>Catégorie<select id="resource-kind"><option value="">Toutes</option></select></label><label>Sous-catégorie<select id="resource-subkind"><option value="">Toutes</option></select></label></div><p id="resource-origin" class="small-note"></p><p id="resource-status" role="status">Charge d’abord un inventaire.</p><div id="resource-table"></div><div class="toolbar"><button id="resource-prev" class="secondary" type="button">Page précédente</button><button id="resource-next" class="secondary" type="button">Afficher la suite</button></div></section>'+
    '<section><h2>Recherche transversale</h2><p>La recherche parcourt les réponses chargées dans cette page. Une correspondance numérique reste une piste à vérifier.</p>'+ 
    '<div class="search-grid"><label>Mode<select id="search-mode"><option value="field">Nom de champ</option><option value="item">Identifiant d’objet</option><option value="text">Texte</option><option value="exact">Valeur numérique exacte</option><option value="approx">Valeur numérique approximative</option><option value="range">Intervalle numérique</option></select></label>'+ 
    '<label>Valeur<input id="search-value" type="search" inputmode="decimal" placeholder="ex. 1 234 567"></label>'+ 
    '<label>Tolérance<input id="search-tolerance" type="text" inputmode="decimal" value="1"></label>'+ 
    '<label>Minimum<input id="search-min" type="text" inputmode="decimal"></label><label>Maximum<input id="search-max" type="text" inputmode="decimal"></label><button id="search-run" type="button">Rechercher</button></div>'+ 
    '<p id="search-status" role="status"></p><ol id="search-results"></ol></section>'+ 
    '<section><h2>Toutes les données chargées</h2><div class="view-tabs" role="group" aria-label="Représentation"><button data-view="original" class="active">Vue originale</button><button data-view="normalized">Vue normalisée</button><button data-view="comparison">Comparaison</button></div><div id="global-view"></div></section>'+ 
    '</main><script type="module" src="/admin-scopely-explorer.js"></script></body></html>';
  return new Response(html,{headers:{...PRIVATE_HEADERS,"Content-Type":"text/html; charset=utf-8",
    "X-Frame-Options":"DENY","Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' https://assets.marvelstrikeforce.com; base-uri 'none'; frame-ancestors 'none'"}});
}

export async function handleScopelyExplorerConsent(request,env,fetchImpl=fetch,now=Date.now()){
  if(!captainConfigReady(env))return fail(503,"session-storage-unavailable");
  const url=new URL(request.url);
  if(url.origin!==ORIGIN)return fail(403,"origin-not-allowed");
  if(url.pathname!=="/scopely-explorer/api/consent")return fail(404,"not-found");
  if(request.method==="GET"){
    const grant=await requestSessionIdentity(request,env);
    if(grant.error)return json({status:"not-connected",reason:grant.error});
    const stored=await getCaptainRecord(env.CAPTAIN_BUCKET,env.CAPTAIN_ENCRYPTION_KEY_HEX,grant.sessionKey,now);
    if(!stored)return json({status:"not-connected",reason:"session-unavailable"});
    const locator=sessionLocator(grant.sessionKey),hash=locator?.hash,type=locator?.type;
    if(!hash||!type)return json({status:"not-connected",reason:"session-type-not-supported"});
    let record=null;try{const object=await env.CAPTAIN_BUCKET.get(consentKey(hash,type));record=object?JSON.parse(await object.text()):null;}catch{}
    return json({status:validConsent(record,now)?"authorized":"not-authorized",
      consentExpiresAt:validConsent(record,now)?new Date(record.expiresAt).toISOString():null,
      oauthStatus:stored.accessExpiresAt>now?"active":"refresh-required",scopeAvailable:scopesSummary(stored.scope)});
  }
  if(request.method!=="POST")return fail(405,"method-not-allowed");
  if(!sameOrigin(request)||!(request.headers.get("Content-Type")||"").toLowerCase().startsWith("application/json"))
    return fail(403,"origin-or-content-type-not-allowed");
  let body;try{body=await jsonBody(request);}catch{return fail(400,"invalid-request");}
  if(Object.keys(body).some(key=>key!=="accept")||typeof body.accept!=="boolean")return fail(400,"invalid-request");
  const grant=await requestSessionIdentity(request,env);
  if(grant.error)return fail(grant.status||401,grant.error);
  const locator=sessionLocator(grant.sessionKey),hash=locator?.hash,type=locator?.type;
  if(!hash||!type)return fail(403,"session-type-not-supported");
  const key=consentKey(hash,type);
  if(body.accept===false){
    // Keep only the refusal so archive access cannot silently replace a
    // withdrawn explorer permission. A later explicit grant replaces it.
    await env.CAPTAIN_BUCKET.put(key,JSON.stringify({version:1,revokedAt:now}),
      {httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});
    const oldRef=await hashRef(env,grant.sessionKey);
    if(oldRef)await env.CAPTAIN_BUCKET.delete(CONSENT_INDEX_PREFIX+oldRef+".json");
    return json({status:"revoked"});
  }
  // The authenticated browser session binds consent to its own encrypted grant.
  // A profile scope is not required to consent to other already granted scopes.
  const stored=await getCaptainRecord(env.CAPTAIN_BUCKET,env.CAPTAIN_ENCRYPTION_KEY_HEX,grant.sessionKey,now);
  if(!stored)return fail(401,"session-unavailable");
  const archive=await archiveSummary(env,grant.sessionKey,now);
  const playerRef=await hashRef(env,grant.sessionKey);
  if(!playerRef)return fail(503,"account-reference-unavailable");
  const grantedAt=now,record={version:1,permission:"player-v1-get",playerRef,sessionType:type,
    playerName:archive.playerName||null,allianceName:archive.allianceName||null,
    grantedAt,expiresAt:grantedAt+CONSENT_MS,policyVersion:1};
  try{
    await env.CAPTAIN_BUCKET.put(key,JSON.stringify(record),{httpMetadata:{contentType:"application/json",
      cacheControl:"private, no-store"}});
    await env.CAPTAIN_BUCKET.put(CONSENT_INDEX_PREFIX+playerRef+".json",
      JSON.stringify({version:2,sessionHash:hash,sessionType:type}),{httpMetadata:{contentType:"application/json",
        cacheControl:"private, no-store"}});
  }catch{return fail(503,"consent-storage-unavailable");}
  return json({status:"authorized",player:{name:record.playerName},
    grantedAt:new Date(grantedAt).toISOString(),expiresAt:new Date(record.expiresAt).toISOString(),
    scopes:scopesSummary(stored.scope)});
}

export async function handleAdminScopelyExplorer(request,env,fetchImpl=fetch,now=Date.now()){
  const access=await ownerStatus(request,env,fetchImpl);
  if(access!=="allowed")return fail(access==="disabled"?404:403,
    access==="disabled"?"explorer-not-configured":"owner-only");
  if(!captainConfigReady(env))return fail(503,"session-storage-unavailable");
  const url=new URL(request.url),path=url.pathname;
  if(path==="/admin/api/scopely-explorer/catalog"&&request.method==="GET")
    return json(publicExplorerCatalog());
  if(path==="/admin/api/scopely-explorer/resources"&&request.method==="POST"){
    if(!sameOrigin(request)||!(request.headers.get("Content-Type")||"").toLowerCase().startsWith("application/json"))
      return fail(403,"origin-or-content-type-not-allowed");
    let body;try{body=await jsonBody(request,24000);}catch{return fail(400,"invalid-request");}
    if(Object.keys(body).some(k=>!["playerRef","ids","mode","confirmed"].includes(k))||
      !Array.isArray(body.ids)||!body.ids.length||body.ids.length>(body.mode==="universal"?250:8)||
      new Set(body.ids).size!==body.ids.length||
      body.ids.some(id=>typeof id!=="string"||!/^[A-Za-z0-9_-]{1,180}$/.test(id))||
      !["archive","fr","en","universal"].includes(body.mode)||
      (body.mode==="universal"&&new Set(body.ids.map(id=>referenceShard(id))).size>32)||
      (["fr","en"].includes(body.mode)&&(body.confirmed!==true||body.ids.length>6)))
      return fail(400,"invalid-request");
    const auth=await cacheAuthorization(request,env,body.playerRef,now);
    if(!auth)return fail(403,"player-consent-revoked-or-expired");
    const grant=await getCaptainRecord(env.CAPTAIN_BUCKET,env.CAPTAIN_ENCRYPTION_KEY_HEX,auth.key,now);
    if(!grant||!hasScope(grant.scope,"m3p.f.pr.inv"))return fail(403,"scope-insufficient");
    if(body.mode==="universal"){
      try{return json({status:"complete",items:await readUniversalResourceBatch(env.ASSETS,body.ids)});}
      catch{return fail(503,"universal-reference-unavailable");}
    }
    if(body.mode!=="archive"){
      const result=await lookupGameItemReferences(env,body.ids,body.mode,fetchImpl,now);
      return json(result);
    }
    const items=[];
    for(const id of body.ids){
      try{
        const {archived:item,localized,resource}=await readResourceReference(env.CAPTAIN_BUCKET,id,now,env.ASSETS);
        items.push(item?{...item,status:"found",localized,resource}:
          resource?{id,status:"found",localized,resource}:{id,status:"not-indexed"});
      }catch{items.push({id,status:"archive-unavailable"});}
    }
    return json({status:"complete",items});
  }
  if(path==="/admin/api/scopely-explorer/players"&&request.method==="GET"){
    const cursor=url.searchParams.get("cursor")||"0";
    if(!/^\d{1,5}$/.test(cursor)||Number(cursor)>=REGISTRY_LIMIT)return fail(400,"invalid-cursor");
    try{return json(await listPlayers(request,env,now,Number(cursor)));}
    catch{return fail(503,"oauth-registry-unavailable");}
  }
  if(path==="/admin/api/scopely-explorer/access"&&request.method==="GET"){
    const auth=await cacheAuthorization(request,env,url.searchParams.get("playerRef"),now);
    if(!auth)return fail(403,"player-consent-revoked-or-expired");
    const grant=await getCaptainRecord(env.CAPTAIN_BUCKET,env.CAPTAIN_ENCRYPTION_KEY_HEX,auth.key,now);
    return json({status:!grant?"session-unavailable":auth.authorization==="existing-archive-admin"?"archive-only":
      grant.accessExpiresAt>now?"authorized":"refresh-required",
      canExploreLive:!!grant&&auth.authorization!=="existing-archive-admin",
      consentExpiresAt:auth.record?new Date(auth.record.expiresAt).toISOString():null,
      accessExpiresAt:grant?.accessExpiresAt?new Date(grant.accessExpiresAt).toISOString():null,
      scopes:grant?scopesSummary(grant.scope):null});
  }
  if(path==="/admin/api/scopely-explorer/cache"&&request.method==="GET"){
    const route=routeById(url.searchParams.get("endpoint"));
    if(!route)return fail(400,"unknown-endpoint");
    const auth=await cacheAuthorization(request,env,url.searchParams.get("playerRef"),now);
    if(!auth)return fail(403,"player-consent-revoked-or-expired");
    // This is the same owner-visible private R2 family already exposed by
    // the existing admin archive viewer. It grants no live provider access.
    if(auth.authorization==="existing-archive-admin"&&
      (sessionLocator(auth.key)?.type!=="captain"||!archiveScope(route.id)))
      return fail(403,"player-consent-revoked-or-expired");
    // Cache-only reads must never trigger token refresh or any Scopely request.
    const grant=await getCaptainRecord(env.CAPTAIN_BUCKET,env.CAPTAIN_ENCRYPTION_KEY_HEX,auth.key,now);
    if(!grant)return fail(403,"session-unavailable");
    if(route.scope&&!route.scope.split("|").some(scope=>hasScope(grant.scope,scope)))
      return fail(403,"scope-insufficient",{requiredScope:route.scope});
    const page=url.searchParams.get("archivePage")||"1";
    if(!/^\d{1,5}$/.test(page)||Number(page)<1)return fail(400,"invalid-archive-page");
    const run=url.searchParams.get("archiveRun");
    if(run&&!/^[-a-f0-9]{36}$/.test(run))return fail(400,"invalid-archive-run");
    const itemType=url.searchParams.get("inventoryType");
    if(itemType&&(route.id!=="personal-inventory"||!INVENTORY_TYPES.includes(itemType)))
      return fail(400,"invalid-inventory-type");
    const response=await cachedData(env,{...auth,...grant},route,now,Number(page),run,itemType);
    const stillStored=await getCaptainRecord(env.CAPTAIN_BUCKET,env.CAPTAIN_ENCRYPTION_KEY_HEX,auth.key,Date.now());
    if(!await cacheAuthorizationStillValid(request,env,auth,Date.now())||!stillStored||
      route.scope&&!route.scope.split("|").some(scope=>hasScope(stillStored.scope,scope)))
      return fail(403,"player-consent-revoked-or-expired");
    return response;
  }
  if(path==="/admin/api/scopely-explorer/read"&&request.method==="POST"){
    if(!sameOrigin(request)||!(request.headers.get("Content-Type")||"").toLowerCase().startsWith("application/json"))
      return fail(403,"origin-or-content-type-not-allowed");
    let body;try{body=await jsonBody(request,2000);}catch{return fail(400,"invalid-request");}
    if(Object.keys(body).some(key=>!["playerRef","endpoint","params","targetId","pages","confirmed",
      "allianceHistoryMode","historyId","startPage","batchPages"].includes(key))||
      typeof body.playerRef!=="string"||typeof body.endpoint!=="string"||body.confirmed!==true||
      body.pages!==undefined&&!['all','one'].includes(body.pages)||
      body.startPage!==undefined&&(!Number.isSafeInteger(body.startPage)||body.startPage<1||body.startPage>MAX_PAGE_INDEX)||
      body.batchPages!==undefined&&(!Number.isSafeInteger(body.batchPages)||body.batchPages<1||body.batchPages>MAX_PAGES))return fail(400,"invalid-request");
    const route=routeById(body.endpoint);if(!route)return fail(400,"unknown-endpoint");
    if(route.source||route.requiresManualValidation)return fail(403,"manual-only-route-not-currently-confirmed-by-openapi");
    const account=await resolvePlayer(request,env,body.playerRef,now);
    if(!account)return fail(403,"player-consent-or-session-unavailable");
    if(["relationship-blocked","unvalidated-scope"].includes(route.mode))
      return fail(403,route.mode==="unvalidated-scope"?"scope-not-currently-requested":"other-player-consent-required");
    return collect(request,route,body,account,env,fetchImpl,now,request.signal);
  }
  return fail(404,"not-found");
}

