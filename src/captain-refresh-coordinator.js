import {auditCaptainEvent} from "./captain-audit.js";
import {observeRefreshIdToken} from "./oauth-identity-observation.js";
import {
  CAPTAIN_MAX_AGE, validDurableGrantKey, durableGrantScopeValid, getCaptainRecord, putCaptainRecord,
  deleteCaptainRecord
} from "./captain-vault.js";

// One Durable Object per opaque R2 key. The queue serializes all mutations and
// single-use refresh token rotations, including the cron job vs. browser requests.
// OAuth tokens remain only in encrypted R2; the DO may hold short-lived read-throttle timestamps.
const TOKEN_URL="https://hydra-public.prod.m3.scopelypv.com/oauth2/token";
const REVOKE_URL="https://hydra-public.prod.m3.scopelypv.com/oauth2/revoke";
const SOON=15*60000;
function safeResponse(obj,status=200){
  return Response.json(obj,{status,headers:{"Cache-Control":"no-store"}});
}
function isToken(s){return typeof s==="string" && s.length>0 && s.length<=16384;}
function validExpiry(value){return Number.isInteger(value) && value>=60 && value<=30*86400;}
async function refreshFingerprint(token){
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)));
  return Array.from(digest,b=>b.toString(16).padStart(2,"0")).join("");
}
function basicAuth(env){
  const id=env.SCOPELY_CLIENT_ID, secret=env.SCOPELY_CLIENT_SECRET;
  if(typeof id!=="string" || !id || typeof secret!=="string" || !secret) throw Error("OAuth secrets missing");
  return "Basic "+btoa(String.fromCharCode(...new TextEncoder().encode(id+":"+secret)));
}
async function tokenPost(env,url,params,fetchImpl){
  const res=await fetchImpl(url,{
    method:"POST",redirect:"manual",signal:AbortSignal.timeout(12000),
    headers:{Authorization:basicAuth(env),
      "Content-Type":"application/x-www-form-urlencoded",Accept:"application/json"},
    body:new URLSearchParams(params).toString()
  });
  if(res.status>=300 && res.status<400)return {error:"redirect"};
  let data=null;
  try {data=await res.json();}catch{}
  return {res,data};
}
export class CaptainRefreshCoordinator {
  constructor(ctx,env){ this.ctx=ctx;this.env=env;this.queue=Promise.resolve(); }
  async fetch(request,fetchImpl=fetch){
    // Durable Object stub is private to the Worker. The only externally exposed
    // entrypoints are the Worker’s cookie-authenticated /session and /logout.
    if(request.method!=="POST")return safeResponse({status:"forbidden"},405);
    let payload;
    try{payload=await request.json();}catch{return safeResponse({status:"invalid"},400);}
    if(!validDurableGrantKey(payload?.key))return safeResponse({status:"invalid"},400);
    // The queue survives asynchronous I/O interleaving, unlike a bare DO fetch.
    const operation=()=>this.dispatch(payload,fetchImpl);
    const current=this.queue.then(operation,operation);
    this.queue=current.then(()=>undefined,()=>undefined);
    try{return await current;}catch{return safeResponse({status:"unavailable"},503);}
  }
  async dispatch(payload,fetchImpl){
    const {CAPTAIN_BUCKET:bucket,CAPTAIN_ENCRYPTION_KEY_HEX:key}=this.env;
    if(!bucket?.get || !bucket?.put || !bucket?.delete ||
       !/^[a-fA-F0-9]{64}$/.test(key||"")) return safeResponse({status:"unavailable"},503);
    const now=Date.now();
    const offersSlot="scopely-explorer-offers-next-allowed";
    if(payload.action==="reserve-offers-read"||payload.action==="extend-offers-read"){
      if(!this.ctx?.storage?.get||!this.ctx.storage?.put)
        return safeResponse({status:"unavailable"},503);
      if(payload.action==="reserve-offers-read"){
        const existing=await this.ctx.storage.get(offersSlot);
        if(Number.isSafeInteger(existing)&&existing>now)
          return safeResponse({status:"cooldown",nextAllowedAt:existing},429);
        const nextAllowedAt=now+60000;
        await this.ctx.storage.put(offersSlot,nextAllowedAt);
        return safeResponse({status:"reserved",nextAllowedAt});
      }
      if(!Number.isSafeInteger(payload.nextAllowedAt)||payload.nextAllowedAt<=now)
        return safeResponse({status:"invalid"},400);
      const existing=await this.ctx.storage.get(offersSlot);
      if(!Number.isSafeInteger(existing)||existing<=now)
        return safeResponse({status:"reservation-expired"},409);
      const nextAllowedAt=Math.max(existing,payload.nextAllowedAt);
      await this.ctx.storage.put(offersSlot,nextAllowedAt);
      return safeResponse({status:"extended",nextAllowedAt});
    }
    if(payload.action==="cache-access"){
      const record=await getCaptainRecord(bucket,key,payload.key,now);
      if(!record)return safeResponse({status:"absent"});
      if(this.ctx?.storage?.get){
        const pending=await this.ctx.storage.get("pending-refresh-v1");
        if(pending?.fingerprint===await refreshFingerprint(record.refreshToken))
          return safeResponse({status:"reconnect-required",reason:"rotation-uncertain"});
      }
      if(record.accessExpiresAt<=now)return safeResponse({status:"expired"});
      return safeResponse({status:"active",accessExpiresAt:record.accessExpiresAt,scope:record.scope,
        accessToken:record.accessToken});
    }
    if(payload.action==="store"){
      const value=payload.record;
      if(!value || !isToken(value.accessToken) || !isToken(value.refreshToken) ||
        !validExpiry(value.expiresIn) || typeof value.scope!=="string" ||
        !durableGrantScopeValid(payload.key,value.scope))
        return safeResponse({status:"invalid"},400);
      // Refuse to overwrite an unreadable encrypted grant (wrong key/rotation).
      if(await bucket.get(payload.key))
        return safeResponse({status:"exists"},409);
      const record={version:2,createdAt:now,expiresAt:now+CAPTAIN_MAX_AGE,
        accessExpiresAt:now+value.expiresIn*1000,accessToken:value.accessToken,
        refreshToken:value.refreshToken,scope:value.scope,
        observedRotations:0,lastRotatedAt:null};
      await putCaptainRecord(bucket,key,payload.key,record);
      await auditCaptainEvent(this.env,payload.key,"created","stored");
      return safeResponse({status:"stored"});
    }
    const record=await getCaptainRecord(bucket,key,payload.key,now);
    if(payload.action==="logout"){
      if(this.ctx?.storage?.delete)await this.ctx.storage.delete("pending-refresh-v1");
      if(record){
        await deleteCaptainRecord(bucket,payload.key);
        await auditCaptainEvent(this.env,payload.key,"deleted","logout");
      }
      // Revoke after local deletion. A failed provider request cannot restore access.
      if(record){
        try{
          const revoked=await tokenPost(this.env,REVOKE_URL,{
            token:record.refreshToken,token_type_hint:"refresh_token"
          },fetchImpl);
          await auditCaptainEvent(this.env,payload.key,revoked.res?.ok?"revoked":"failed",revoked.res?.ok?"logout":"revoke-error");
        }catch{await auditCaptainEvent(this.env,payload.key,"failed","revoke-error");}
      }
      return safeResponse({status:"disconnected"});
    }
    if(!["status","refresh","access"].includes(payload.action))
      return safeResponse({status:"invalid"},400);
    if(!record)return safeResponse({status:"absent"});
    const storage=this.ctx?.storage;
    const pendingKey="pending-refresh-v1";
    if(storage?.get){
      const pending=await storage.get(pendingKey);
      if(pending){
        const fingerprint=await refreshFingerprint(record.refreshToken);
        if(pending.fingerprint===fingerprint)
          return safeResponse({status:"reconnect-required",reason:"rotation-uncertain"});
        // R2 already contains the replacement, even if clearing the marker failed.
        await storage.delete(pendingKey);
      }
    }
    // Optional fields are absent in grants issued before refresh monitoring.
    const metadata=r=>({
      observedRotations:Number.isSafeInteger(r.observedRotations)?r.observedRotations:null,
      lastRotatedAt:Number.isSafeInteger(r.lastRotatedAt)?r.lastRotatedAt:null
    });
    if(record.accessExpiresAt>now+SOON)
      return safeResponse({status:"active",accessExpiresAt:record.accessExpiresAt,scope:record.scope,
        ...metadata(record),rotated:false,
        ...(payload.action==="access"?{accessToken:record.accessToken}:{})});
    // Record intent before the single-use token is submitted. If execution
    // stops after the provider rotates it, do not replay the old credential.
    if(!storage?.put||!storage?.delete||!storage?.get)
      return safeResponse({status:"retry-later",reason:"storage-unavailable"},503);
    await storage.put(pendingKey,{fingerprint:await refreshFingerprint(record.refreshToken)});
    try {
      const {res,data,error}=await tokenPost(this.env,TOKEN_URL,{
        grant_type:"refresh_token",refresh_token:record.refreshToken
      },fetchImpl);
      if(error || !res){
        await storage.delete(pendingKey);
        await auditCaptainEvent(this.env,payload.key,"failed","provider-error");
        return safeResponse({status:"retry-later"},503);
      }
      if(!res.ok){
        await storage.delete(pendingKey);
        // 473 is a temporary gated refresh response. Preserve the grant and
        // let the normal schedule retry, without an extra gatedRefresh call.
        if(res.status===473){
          await auditCaptainEvent(this.env,payload.key,"failed","gated-refresh");
          return safeResponse({status:"retry-later",reason:"gated-refresh"},503);
        }
        if(data?.error==="invalid_grant"){
          await auditCaptainEvent(this.env,payload.key,"revoked","invalid-grant");
          await deleteCaptainRecord(bucket,payload.key);
          await auditCaptainEvent(this.env,payload.key,"deleted","invalid-grant");
          return safeResponse({status:"revoked"});
        }
        await auditCaptainEvent(this.env,payload.key,"failed","provider-error");
        return safeResponse({status:"retry-later"},503);
      }
      if(!isToken(data?.access_token) || !isToken(data?.refresh_token) ||
        !validExpiry(data?.expires_in) || String(data?.token_type).toLowerCase()!=="bearer"){
        // Provider might have rotated away the prior single-use token.
        // Do not silently keep reporting an unusable authorization.
        await auditCaptainEvent(this.env,payload.key,"failed","invalid-response");
        // The provider may already have consumed the old token. Keep the
        // pending marker and the encrypted record for diagnosis/reconnection.
        return safeResponse({status:"reconnect-required",reason:"invalid-response"});
      }
      const issuedScope=typeof data.scope==="string" ? data.scope : record.scope;
      const scopes=new Set(issuedScope.trim().split(/\s+/));
      if(!durableGrantScopeValid(payload.key,issuedScope)){
        await storage.delete(pendingKey);
        await auditCaptainEvent(this.env,payload.key,"failed","missing-scope");
        await deleteCaptainRecord(bucket,payload.key);
        await auditCaptainEvent(this.env,payload.key,"deleted","missing-scope");
        return safeResponse({status:"reconnect-required"});
      }
      const rotatedRecord={
        version:2,createdAt:now,expiresAt:now+CAPTAIN_MAX_AGE,
        accessExpiresAt:now+data.expires_in*1000,accessToken:data.access_token,
        refreshToken:data.refresh_token,scope:issuedScope,
        observedRotations:Math.min(1000000000,(Number.isSafeInteger(record.observedRotations)
          ?record.observedRotations:0)+1),lastRotatedAt:now
      };
      // Retry the same encrypted replacement on transient R2 failures.
      // Never submit the consumed refresh token to the provider again here.
      let saved=false;
      for(let attempt=0;attempt<3&&!saved;attempt++){
        try{await putCaptainRecord(bucket,key,payload.key,rotatedRecord);saved=true;}catch{}
      }
      if(!saved){
        await auditCaptainEvent(this.env,payload.key,"failed","storage-error");
        return safeResponse({status:"reconnect-required",reason:"rotation-not-persisted"},503);
      }
      await storage.delete(pendingKey);
      await auditCaptainEvent(this.env,payload.key,"renewed","refresh");
      let oauthObservation;
      if(payload.action==="refresh"){
        // Optional OIDC validation is diagnostic only. It runs after the
        // rotated grant is safely stored and can never change refresh success.
        try{oauthObservation=await observeRefreshIdToken(data.id_token,
          this.env.SCOPELY_CLIENT_ID,fetchImpl,Date.now(),data.access_token);}
        catch{oauthObservation={available:false};}
      }
      return safeResponse({status:"active",accessExpiresAt:now+data.expires_in*1000,scope:issuedScope,
        observedRotations:Math.min(1000000000,(Number.isSafeInteger(record.observedRotations)
          ?record.observedRotations:0)+1),lastRotatedAt:now,rotated:true,
        ...(payload.action==="refresh"?{oauthObservation}:{}),
        ...(payload.action==="access"?{accessToken:data.access_token}:{})});
    }catch{
      await auditCaptainEvent(this.env,payload.key,"failed","storage-error");
      return safeResponse({status:"retry-later"},503);
    }
  }
}
