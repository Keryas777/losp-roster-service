import {auditCaptainEvent} from "./captain-audit.js";
import {observeRefreshIdToken} from "./oauth-identity-observation.js";
import {
  CAPTAIN_MAX_AGE, validCaptainKey, getCaptainRecord, putCaptainRecord,
  deleteCaptainRecord
} from "./captain-vault.js";

// One Durable Object per opaque R2 key. The queue serializes all mutations and
// single-use refresh token rotations, including the cron job vs. browser requests.
// The DO stores no tokens permanently; its state is held only in encrypted R2.
const TOKEN_URL="https://hydra-public.prod.m3.scopelypv.com/oauth2/token";
const REVOKE_URL="https://hydra-public.prod.m3.scopelypv.com/oauth2/revoke";
const SOON=15*60000;
function safeResponse(obj,status=200){
  return Response.json(obj,{status,headers:{"Cache-Control":"no-store"}});
}
function isToken(s){return typeof s==="string" && s.length>0 && s.length<=16384;}
function validExpiry(value){return Number.isInteger(value) && value>=60 && value<=30*86400;}
function hasPersistentReadScope(scope){
  const scopes=new Set(typeof scope==="string"?scope.split(/\s+/):[]);
  return scopes.has("offline")&&scopes.has("m3p.f.ar.ros");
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
    if(!validCaptainKey(payload?.key))return safeResponse({status:"invalid"},400);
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
    if(payload.action==="store"){
      const value=payload.record;
      if(!value || !isToken(value.accessToken) || !isToken(value.refreshToken) ||
        !validExpiry(value.expiresIn) || typeof value.scope!=="string" ||
        !hasPersistentReadScope(value.scope))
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
    // Optional fields are absent in grants issued before refresh monitoring.
    const metadata=r=>({
      observedRotations:Number.isSafeInteger(r.observedRotations)?r.observedRotations:null,
      lastRotatedAt:Number.isSafeInteger(r.lastRotatedAt)?r.lastRotatedAt:null
    });
    if(record.accessExpiresAt>now+SOON)
      return safeResponse({status:"active",accessExpiresAt:record.accessExpiresAt,scope:record.scope,
        ...metadata(record),rotated:false,
        ...(payload.action==="access"?{accessToken:record.accessToken}:{})});
    try {
      const {res,data,error}=await tokenPost(this.env,TOKEN_URL,{
        grant_type:"refresh_token",refresh_token:record.refreshToken
      },fetchImpl);
      if(error || !res){
        await auditCaptainEvent(this.env,payload.key,"failed","provider-error");
        return safeResponse({status:"retry-later"},503);
      }
      if(!res.ok){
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
        await deleteCaptainRecord(bucket,payload.key);
        await auditCaptainEvent(this.env,payload.key,"deleted","invalid-response");
        return safeResponse({status:"reconnect-required"});
      }
      const issuedScope=typeof data.scope==="string" ? data.scope : record.scope;
      const scopes=new Set(issuedScope.trim().split(/\s+/));
      if(!hasPersistentReadScope(issuedScope)){
        await auditCaptainEvent(this.env,payload.key,"failed","missing-scope");
        await deleteCaptainRecord(bucket,payload.key);
        await auditCaptainEvent(this.env,payload.key,"deleted","missing-scope");
        return safeResponse({status:"reconnect-required"});
      }
      await putCaptainRecord(bucket,key,payload.key,{
        version:2,createdAt:now,expiresAt:now+CAPTAIN_MAX_AGE,
        accessExpiresAt:now+data.expires_in*1000,accessToken:data.access_token,
        refreshToken:data.refresh_token,scope:issuedScope,
        observedRotations:Math.min(1000000000,(Number.isSafeInteger(record.observedRotations)
          ?record.observedRotations:0)+1),lastRotatedAt:now
      });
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
