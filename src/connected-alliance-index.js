// Private, connection-driven alliance directory for the authenticated admin.
// Never stores OAuth tokens, member IDs, rosters or persistent player identities.
// Alliance approval for collection remains EXPLICIT and separate.
import {CAPTAIN_PREFIX,captainConfigReady,getCaptainRecord} from "./captain-vault.js";
import {discoverAlliance,listCaptainSessionKeys} from "./alliance-coverage.js";
import {readApproval} from "./roster-sync-preflight.js";
import {readGuestApprovals} from "./guest-alliance-approvals.js";
import {
  accountLinkTag,memberBindingTag,validAccountLinkTag,validMembershipVersion
} from "./account-link-provenance.js";

// Under the existing seven-day R2 lifecycle; expired entries are rebuilt
// from still-valid OAuth grants when Admin is opened.
export const CONNECTED_ALLIANCE_PREFIX="roster-batches/v1/connected-alliances/sessions/";
const HEX=/^[a-f0-9]{64}$/;
const CACHE_HEADERS={"Cache-Control":"private, no-store",
  "X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex"};
const response=(data,status=200)=>Response.json(data,{status,headers:CACHE_HEADERS});
const keyFor=key=>CONNECTED_ALLIANCE_PREFIX+key.slice(CAPTAIN_PREFIX.length);
const sha=async value=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",
  new TextEncoder().encode(value)))].map(b=>b.toString(16).padStart(2,"0")).join("");

function valid(item){
  return item?.version===1&&HEX.test(item.fingerprint)&&
    typeof item.name==="string"&&item.name.trim().length>0&&
    item.name.length<=90&&typeof item.observedAt==="string"&&
    Number.isFinite(Date.parse(item.observedAt))&&
    (item.memberBindingVersion===undefined||
      item.memberBindingVersion===2&&validAccountLinkTag(item.memberTag)&&
      validMembershipVersion(item.membershipVersion)&&
      Number.isFinite(Date.parse(item.memberObservedAt)));
}

export async function saveConnectedAlliance(env,sessionKey,card){
  if(!sessionKey.startsWith(CAPTAIN_PREFIX)||
     !HEX.test(sessionKey.slice(CAPTAIN_PREFIX.length))||
     !card?.ok||typeof card.aid!=="string"||
     typeof card.name!=="string"||!card.name.trim())
    return false;
  const fingerprint=await sha(card.aid);
  let memberTag=null;
  let memberObservedAt=null;
  let memberBindingVersion=null;
  let preserveExistingProof=false;
  const membershipVersion=validMembershipVersion(card._membershipVersion)?
    card._membershipVersion:null;
  if(typeof card.selfMemberId==="string"&&
     membershipVersion&&validAccountLinkTag(card.memberContextTag)){
    try{memberTag=await memberBindingTag(env.CAPTAIN_ENCRYPTION_KEY_HEX,
      card.memberContextTag,card.selfMemberId);}catch{}
    if(validAccountLinkTag(memberTag))memberObservedAt=new Date().toISOString();
    if(validAccountLinkTag(memberTag))memberBindingVersion=2;
  }
  // Ordinary alliance-card refreshes must not rewrite a valid proof-bearing
  // index for this same alliance and membership version.
  if(!validAccountLinkTag(memberTag)){
    try{
      const previous=await readIndexed(env.CAPTAIN_BUCKET,sessionKey);
      if(previous?.fingerprint===fingerprint&&previous.memberBindingVersion===2&&
         membershipVersion&&previous.membershipVersion===membershipVersion&&
         validAccountLinkTag(previous.memberTag)&&
         Number.isFinite(Date.parse(previous.memberObservedAt))&&
         Date.parse(previous.memberObservedAt)<=Date.now()&&
         Date.parse(previous.memberObservedAt)>=Date.now()-7*86400000){
        memberTag=previous.memberTag;
        memberObservedAt=previous.memberObservedAt;
        memberBindingVersion=2;
        preserveExistingProof=true;
      }
    }catch{}
  }
  // Rewriting the same R2 object would restart its lifecycle timer. Keep a
  // still-valid proof in place without extending its seven-day retention.
  if(preserveExistingProof)return true;
  const value={version:1,fingerprint,
    name:card.name.trim().slice(0,90),observedAt:new Date().toISOString(),
    ...(validAccountLinkTag(memberTag)?{
      memberTag,memberObservedAt,memberBindingVersion,membershipVersion
    }:{})};
  await env.CAPTAIN_BUCKET.put(keyFor(sessionKey),JSON.stringify(value),{
    httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}
  });
  return true;
}

// A successful OAuth grant is already saved before this runs.
// A temporary Scopely/R2 failure never revokes consent or fakes an alliance.
export async function registerConnectedAlliance(env,sessionKey,token,fetchImpl=fetch){
  try{
    const card=await discoverAlliance(token,fetchImpl);
    return await saveConnectedAlliance(env,sessionKey,card);
  }catch{return false;}
}

export async function removeConnectedAlliance(env,sessionKey){
  try{
    const previous=await readIndexed(env.CAPTAIN_BUCKET,sessionKey);
    if(previous){
      try{
        const tag=await accountLinkTag(env.CAPTAIN_ENCRYPTION_KEY_HEX,
          "collector-session",sessionKey);
        const manifestKey="roster-batches/v1/"+previous.fingerprint+"/latest-complete.json";
        if(validAccountLinkTag(tag))await removeCollectorProof(env.CAPTAIN_BUCKET,
          manifestKey,previous.fingerprint,tag);
      }catch{/* Revocation must not depend on optional provenance cleanup. */}
    }
    await env.CAPTAIN_BUCKET.delete(keyFor(sessionKey));
  }catch{try{await env.CAPTAIN_BUCKET.delete(keyFor(sessionKey));}catch{}}
}

async function removeCollectorProof(bucket,manifestKey,fingerprint,tag){
  // R2 conditional PUT is compare-and-swap. Never replace a manifest that a
  // concurrent collection published after this revocation read.
  for(let attempt=0;attempt<3;attempt++){
    const object=await bucket.get(manifestKey);
    if(!object||typeof object.etag!=="string"||
       (Number.isSafeInteger(object.size)&&object.size>40000))return;
    const raw=await object.text();
    if(raw.length>40000)return;
    const manifest=JSON.parse(raw);
    if(manifest?.version!==1||manifest.fingerprint!==fingerprint||
       manifest.collectorSessionTag!==tag)return;
    delete manifest.collectorSessionTag;
    const saved=await bucket.put(manifestKey,JSON.stringify(manifest),{
      onlyIf:{etagMatches:object.etag},
      httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}
    });
    if(saved)return;
  }
}

async function readIndexed(bucket,key){
  const object=await bucket.get(keyFor(key));
  if(!object)return null;
  if(Number.isSafeInteger(object.size)&&object.size>1024)return null;
  try{
    const raw=await object.text();
    if(raw.length>1024)return null;
    const value=JSON.parse(raw);
    return valid(value)?value:null;
  }catch{return null;}
}
// R2-only resolver for admin diagnostics: read the existing Scopely-derived
// directory, NEVER refresh OAuth grants or call Scopely. Only requested guest
// fingerprints are eligible; the newest valid cached name wins. A missing,
// expired or incomplete directory leaves the caller's generic label intact.
export async function cachedConnectedAllianceNames(bucket,fingerprints,now=Date.now()){
  const names=new Map(),latest=new Map();
  if(!bucket?.list||!bucket?.get||!(fingerprints instanceof Set)||
     fingerprints.size===0)return names;
  let cursor=null;
  try{
    for(let pageNumber=0;pageNumber<5;pageNumber++){
      const page=await bucket.list({prefix:CONNECTED_ALLIANCE_PREFIX,limit:100,
        ...(cursor?{cursor}:{})});
      if(!Array.isArray(page?.objects)||page.objects.length>100)
        return new Map();
      const keys=page.objects.map(o=>o?.key).filter(key=>
        typeof key==="string"&&key.startsWith(CONNECTED_ALLIANCE_PREFIX)&&
        HEX.test(key.slice(CONNECTED_ALLIANCE_PREFIX.length)));
      // Limit parallel R2 GETs; never inspect captain grants or member data.
      for(let i=0;i<keys.length;i+=5){
        const records=await Promise.all(keys.slice(i,i+5).map(async key=>{
          try{return await readIndexed(bucket,CAPTAIN_PREFIX+
            key.slice(CONNECTED_ALLIANCE_PREFIX.length));}
          catch{return null;}
        }));
        for(const item of records){
          if(!item||!fingerprints.has(item.fingerprint))continue;
          const observed=Date.parse(item.observedAt);
          if(observed>now||observed<now-7*86400000)continue;
          if(!latest.has(item.fingerprint)||observed>latest.get(item.fingerprint)){
            latest.set(item.fingerprint,observed);
            names.set(item.fingerprint,item.name);
          }
        }
      }
      if(page.truncated!==true)return names;
      if(typeof page.cursor!=="string"||!page.cursor||page.cursor===cursor)
        return new Map();
      cursor=page.cursor;
    }
  }catch{/* Name lookup must not break a valid roster diagnosis. */}
  return new Map(); // Never use a partial R2 directory after a listing failure.
}

async function accessGrant(env,key){
  const stub=env.CAPTAIN_REFRESH_COORDINATOR.get(
    env.CAPTAIN_REFRESH_COORDINATOR.idFromName(key));
  const result=await stub.fetch(new Request("https://captain-coordinator.internal/",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action:"access",key})
  }));
  if(!result.ok)return null;
  const data=await result.json();
  return data.status==="active"&&typeof data.accessToken==="string"?
    data.accessToken:null;
}

// R2-only for previously registered sessions. Older sessions are backfilled
// once by reading ONLY their current /player/v1/alliance/card with their grant.
// Thus Hadès appears without forcing a fresh OAuth login.
export async function listConnectedAlliances(env,fetchImpl=fetch,now=Date.now(),verifyCurrent=false){
  if(!captainConfigReady(env)||!env.CAPTAIN_BUCKET?.list)
    return {status:"storage-unavailable"};
  const bucket=env.CAPTAIN_BUCKET;
  const keys=await listCaptainSessionKeys(bucket);
  const groups=new Map();
  let unresolved=0,connected=0;
  // Bound Scopely concurrency, never cap the number of OAuth sessions.
  let cursor=0;
  const worker=async()=>{
    while(cursor<keys.length){
      const key=keys[cursor++];
      try{
        const active=await getCaptainRecord(bucket,env.CAPTAIN_ENCRYPTION_KEY_HEX,key,now);
        if(!active)continue; // revoked/expired: no directory entry
        connected++;
        let item=verifyCurrent?null:await readIndexed(bucket,key);
        if(!item){
          const token=await accessGrant(env,key).catch(()=>null);
          if(token){
            // Recheck current Scopely membership on Admin refresh. An old R2
            // index must never make a former alliance appear current.
            const card=await discoverAlliance(token,fetchImpl);
            if(card.ok&&await saveConnectedAlliance(env,key,card))
              item=await readIndexed(bucket,key);
          }
        }
        if(!item){unresolved++;continue;}
        const existing=groups.get(item.fingerprint);
        if(existing){
          existing.captainConnections++;
          if(Date.parse(item.observedAt)>Date.parse(existing.observedAt)){
            existing.observedAt=item.observedAt;
            existing.name=item.name;
          }
        }else groups.set(item.fingerprint,{fingerprint:item.fingerprint,
          name:item.name,observedAt:item.observedAt,captainConnections:1});
      }catch{unresolved++;}
    }
  };
  await Promise.all(Array.from({length:Math.min(3,keys.length)},worker));
  const registry=await readApproval(env);
  const guests=await readGuestApprovals(env);
  const approved=new Set(registry.alliances.map(x=>x.fingerprint));
  const guestApproved=guests.status==="configured"?
    new Set(guests.alliances.map(x=>x.fingerprint)):new Set();
  const guestKeys=new Map((guests.status==="configured"?guests.alliances:[])
    .filter(x=>x.allianceKey).map(x=>[x.fingerprint,x.allianceKey]));
  const alliances=[...groups.values()].map(a=>({
    ...a,approved:approved.has(a.fingerprint),
    guestApproved:!approved.has(a.fingerprint)&&guestApproved.has(a.fingerprint),
    ...(!approved.has(a.fingerprint)&&guestKeys.has(a.fingerprint)?
      {guestAllianceKey:guestKeys.get(a.fingerprint)}:{})
  })).sort((a,b)=>a.name.localeCompare(b.name,"fr"));
  return {status:"ok",source:"private-r2-captain-consent",
    connectedSessions:connected,unresolvedSessions:unresolved,
    registryStatus:registry.status,alliances,
    complete:unresolved===0};
}
export async function handleConnectedAlliances(request,env,fetchImpl=fetch){
  if(request.method!=="GET")return response({error:"method-not-allowed"},405);
  if(new URL(request.url).search)return response({error:"invalid-query"},400);
  try{
    const data=await listConnectedAlliances(env,fetchImpl,Date.now(),true);
    return response(data,data.status==="ok"?200:503);
  }catch{return response({status:"unavailable"},503);}
}

// Public scope contains only already-public alliance labels / bound keys.
// No provider calls, token refresh, session identifiers or fingerprints.
export async function publicCollectableAlliances(request,env,now=Date.now()){
  const headers={"Access-Control-Allow-Origin":"*","Cache-Control":"no-store",
    "X-Content-Type-Options":"nosniff"};
  const reply=(body,status=200)=>Response.json(body,{status,headers});
  if(request.method!=="GET")return reply({status:"method-not-allowed"},405);
  if(new URL(request.url).search)return reply({status:"invalid-query"},400);
  try{
    if(!captainConfigReady(env))throw Error("unavailable");
    const bucket=env.CAPTAIN_BUCKET;
    const [keys,losp,guests]=await Promise.all([
      listCaptainSessionKeys(bucket),readApproval(env),readGuestApprovals(env)]);
    if(losp.status==="invalid-registry"||guests.status==="invalid-registry")
      throw Error("invalid-registry");
    const approved=new Map(losp.alliances.map(a=>[a.fingerprint,{name:a.name}]));
    for(const a of guests.alliances)
      if(a.allianceKey&&!approved.has(a.fingerprint))
        approved.set(a.fingerprint,{allianceKey:a.allianceKey});
    const found=new Map();
    for(let i=0;i<keys.length;i+=5){
      await Promise.all(keys.slice(i,i+5).map(async key=>{
        const active=await getCaptainRecord(bucket,env.CAPTAIN_ENCRYPTION_KEY_HEX,key,now);
        if(!active)return;
        const item=await readIndexed(bucket,key);
        if(!item||Date.parse(item.observedAt)>now||
           Date.parse(item.observedAt)<now-7*86400000)
          throw Error("unresolved-active-session");
        if(approved.has(item.fingerprint))
          found.set(item.fingerprint,approved.get(item.fingerprint));
      }));
    }
    return reply({status:"ok",version:1,alliances:[...found.values()]});
  }catch{return reply({status:"unavailable"},503);}
}
