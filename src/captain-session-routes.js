import {
  CAPTAIN_PREFIX,CAPTAIN_COOKIE_AGE,newCaptainSessionId,
  captainSessionKey,plannerSessionKey,captainConfigReady,
  validCaptainKey,validDurableGrantKey
} from "./captain-vault.js";
import {hasPlannerDurableScopes} from "./event-planner-scopes.js";
import { collectAllianceRosterSample } from "./roster-collector.js";
import { renderLiveRosterViewer } from "./roster-viewer.js";
import { discoverAlliance, readAllianceCoverage } from "./alliance-coverage.js";
import {registerConnectedAlliance,saveConnectedAlliance,removeConnectedAlliance} from "./connected-alliance-index.js";
import {captureConnectedPersonalRoster} from "./connected-personal-rosters.js";

const ORIGIN="https://losp-roster-service.deliriousfan7.workers.dev";
const COOKIE="__Host-losp_captain_session";
const PLANNER_COOKIE="__Host-losp_planner_session";
const COOKIE_RX=/^[A-Za-z0-9_-]{43}$/;
const attributes="; Path=/; Secure; HttpOnly; SameSite=Lax";
// Sliding cookie: refresh only after a verified, active session. Never extend
// cookies after revocation, invalid_grant or temporary refresh errors.
function renewBrowserCookie(response,id,name=COOKIE){
  const headers=new Headers(response.headers);
  headers.append("Set-Cookie",name+"="+id+"; Max-Age="+CAPTAIN_COOKIE_AGE+attributes);
  return new Response(response.body,{status:response.status,headers});
}
function response(data,status=200){
  return Response.json(data,{status,headers:{
    "Cache-Control":"no-store","Referrer-Policy":"no-referrer",
    "X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex"
  }});
}
function readCookie(request){
  return readCookieNamed(request,COOKIE);
}
function readCookieNamed(request,name){
  const raw=request.headers.get("Cookie") || "";
  const matches=raw.split(";").map(s=>s.trim())
    .filter(s=>s.startsWith(name+"=")).map(s=>s.slice(name.length+1));
  return matches.length===1 && COOKIE_RX.test(matches[0]) ? matches[0] : null;
}
function plannerSession(request){
  const plannerId=readCookieNamed(request,PLANNER_COOKIE);
  if(plannerId)return {id:plannerId,key:plannerSessionKey(plannerId),cookie:PLANNER_COOKIE,type:"planner"};
  const captainId=readCookie(request);
  if(captainId)return {id:captainId,key:captainSessionKey(captainId),cookie:COOKIE,type:"captain"};
  return null;
}
async function coordinate(env,key,action,record){
  if(!captainConfigReady(env) || !validDurableGrantKey(key))throw Error("Durable sessions disabled");
  const id=env.CAPTAIN_REFRESH_COORDINATOR.idFromName(key);
  const stub=env.CAPTAIN_REFRESH_COORDINATOR.get(id);
  const result=await stub.fetch(new Request("https://captain-coordinator.internal/",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action,key,...(record?{record}:{})})
  }));
  if(!result.ok)throw Error("Captain coordinator not available");
  return result.json();
}
// Evidence is additive and session-scoped. A verified OIDC subject identifies
// a provider identity; it does not by itself prove a unique MSF player.
async function saveSubjectEvidence(env,key,tag){
  if(!/^[a-f0-9]{64}$/.test(tag||"")||!validDurableGrantKey(key))return;
  try{
    await env.CAPTAIN_BUCKET.put("oauth-account-links/v1/sessions/"+key.slice(CAPTAIN_PREFIX.length)+".json",
      JSON.stringify({version:1,subjectTag:tag,verifiedAt:new Date().toISOString(),
        evidence:"validated-oidc-issuer-subject",msfIdentity:"unverified"}),
      {httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});
  }catch{/* Identity evidence must not invalidate an OAuth grant. */}
}
export async function savePlannerConsent(res,token,env,request,verifiedSubjectTag=null){
  if(!captainConfigReady(env))throw Error("Planner session storage not available");
  if(typeof token?.scope!=="string"||!hasPlannerDurableScopes(token.scope))
    throw Error("Personal planner scopes were not granted");
  // Replace only a prior planner-only grant. Captain consent remains intact.
  const previous=readCookieNamed(request,PLANNER_COOKIE);
  if(previous){
    const oldKey=await plannerSessionKey(previous);
    const result=await coordinate(env,oldKey,"logout");
    if(result.status!=="disconnected")throw Error("Old planner consent could not be revoked");
  }
  const id=newCaptainSessionId(),key=await plannerSessionKey(id);
  const stored=await coordinate(env,key,"store",{
    accessToken:token.access_token,refreshToken:token.refresh_token,
    expiresIn:token.expires_in,scope:token.scope
  });
  if(stored.status!=="stored")throw Error("Planner grant was not persisted");
  await saveSubjectEvidence(env,key,verifiedSubjectTag);
  const headers=new Headers(res.headers);
  headers.append("Set-Cookie",PLANNER_COOKIE+"="+id+"; Max-Age="+CAPTAIN_COOKIE_AGE+attributes);
  return new Response(res.body,{status:res.status,headers});
}
export async function saveCaptainConsent(res,token,env,request,fetchImpl=null,verifiedSubjectTag=null){
  if(!captainConfigReady(env))throw Error("Captain storage not available");
  // Explicit new consent supersedes the old browser's grant. Revoke before
  // minting the replacement so old credentials cannot keep auto-renewing.
  const previous=readCookie(request);
  if(previous){
    const result=await coordinate(env,await captainSessionKey(previous),"logout");
    if(result.status!=="disconnected")throw Error("Old consent could not be revoked");
    await removeConnectedAlliance(env,await captainSessionKey(previous));
  }
  const id=newCaptainSessionId(),key=await captainSessionKey(id);
  const stored=await coordinate(env,key,"store",{
    accessToken:token.access_token,refreshToken:token.refresh_token,
    expiresIn:token.expires_in,scope:token.scope
  });
  if(stored.status!=="stored")throw Error("Captain grant was not persisted");
  await saveSubjectEvidence(env,key,verifiedSubjectTag);
  // A provider error must not revoke a successfully stored consent.
  // Older sessions are backfilled by the private admin index.
  if(fetchImpl){
    const indexed=await registerConnectedAlliance(env,key,token.access_token,fetchImpl);
    if(indexed&&typeof token.scope==="string"&&
       token.scope.split(/\s+/).includes("m3p.f.pr.ros"))
      await captureConnectedPersonalRoster(env,key,token.access_token,fetchImpl);
  }
  const headers=new Headers(res.headers);
  headers.append("Set-Cookie",COOKIE+"="+id+"; Max-Age="+CAPTAIN_COOKIE_AGE+attributes);
  return new Response(res.body,{status:res.status,headers});
}
export async function handleCaptainSession(request,env){
  if(request.method!=="GET")return response({status:"method-not-allowed"},405);
  if(!captainConfigReady(env))return response({status:"not-configured"},503);
  const id=readCookie(request);
  if(!id)return response({status:"disconnected"});
  try{
    const s=await coordinate(env,await captainSessionKey(id),"status");
    const result=response({status:s.status==="active"?"connected":
      ["absent","revoked","reconnect-required"].includes(s.status)?"disconnected":"temporarily-unavailable"});
    return s.status==="active"?renewBrowserCookie(result,id):result;
  }catch{return response({status:"temporarily-unavailable"},503);}
}
export async function handleEventPlannerSession(request,env){
  if(request.method!=="GET")return response({status:"method-not-allowed"},405);
  if(!captainConfigReady(env))return response({status:"not-configured"},503);
  const session=plannerSession(request);
  if(!session)return response({status:"disconnected"});
  try{
    const s=await coordinate(env,await session.key,"status");
    const result=response({status:s.status==="active"?"connected":
      ["absent","revoked","reconnect-required"].includes(s.status)?"disconnected":"temporarily-unavailable",
      ...(s.status==="active"?{scopes:typeof s.scope==="string"?s.scope.trim().split(/\s+/).filter(Boolean):[]}:{})});
    return s.status==="active"?renewBrowserCookie(result,session.id,session.cookie):result;
  }catch{return response({status:"temporarily-unavailable"},503);}
}
export async function handleCaptainLogout(request,env){
  if(request.method!=="POST")return response({status:"method-not-allowed"},405);
  // SameSite=Lax is insufficient as sole CSRF defense.
  if(request.headers.get("Origin")!==ORIGIN) return response({status:"forbidden"},403);
  if(!captainConfigReady(env))return response({status:"not-configured"},503);
  const plannerId=readCookieNamed(request,PLANNER_COOKIE);
  const id=plannerId||readCookie(request);
  const type=plannerId?"planner":"captain";
  const key=id?(type==="planner"?await plannerSessionKey(id):await captainSessionKey(id)):null;
  if(id){
    try{
      const s=await coordinate(env,key,"logout");
      if(s.status!=="disconnected")return response({status:"temporarily-unavailable"},503);
      if(type==="captain")await removeConnectedAlliance(env,key);
    }catch{return response({status:"temporarily-unavailable"},503);}
  }
  const acceptsHtml=(request.headers.get("Accept")||"").includes("text/html");
  const res=acceptsHtml
    ? new Response(null,{status:303,headers:{
        Location:ORIGIN+(type==="planner"?"/admin/events-planner":"/captain"),"Cache-Control":"no-store",
        "Referrer-Policy":"no-referrer"
      }})
    : response({status:"disconnected"});
  res.headers.append("Set-Cookie",(type==="planner"?PLANNER_COOKIE:COOKIE)+"=; Max-Age=0"+attributes);
  return res;
}

export async function handleCaptainLanding(request,env){
  if(request.method!=="GET")return new Response("Method Not Allowed",{status:405});
  if(!captainConfigReady(env))return response({status:"not-configured"},503);
  const status=await handleCaptainSession(request,env);
  let connected=false,temporary=false;
  if(status.ok){
    const body=await status.json();
    connected=body.status==="connected";
    temporary=body.status==="temporarily-unavailable";
  } else {
    temporary=true;
  }
  const html='<!doctype html><html lang="fr"><head><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta name="referrer" content="no-referrer"><title>Connexion capitaine — LoSP</title>'+
    '<link rel="stylesheet" href="/style.css"></head><body><main>'+
    '<h1>Connexion du capitaine</h1>'+
    (connected?'<p>Autorisation Scopely maintenue automatiquement.</p>'+
      '<p><a href="/captain/rosters">Consulter les rosters partagés</a></p>'+
      '<p><a href="/captain/coverage">Vérifier la couverture de mon alliance</a></p>'+
      '<form method="post" action="/logout"><button type="submit">Révoquer ma connexion LoSP</button></form>':
      temporary ? '<p>Le renouvellement est temporairement indisponible. Votre autorisation n’a pas été supprimée.</p>'+
        '<p><a href="/captain">Réessayer plus tard</a></p>' :
        '<p>Aucune session active dans ce navigateur.</p>'+
        '<p><a href="/login/captain">Autoriser à nouveau LoSP</a></p>')+
    '<p>Aucun jeton OAuth n’est exposé au navigateur.</p></main></body></html>';
  const landing=new Response(html,{headers:{
    "Content-Type":"text/html; charset=utf-8",
    "Cache-Control":"no-store","Referrer-Policy":"no-referrer",
    "X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY",
    "Content-Security-Policy":"default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
  }});
  // Forward only the verified session cookie, never OAuth or authorization data.
  if(connected && readCookie(request)){
    return renewBrowserCookie(landing,readCookie(request));
  }
  return landing;
}
export async function handleCaptainRosters(request,env,fetchImpl=fetch){
  if(request.method!=="GET")return response({status:"method-not-allowed"},405);
  if(!captainConfigReady(env))return response({status:"not-configured"},503);
  const id=readCookie(request);
  if(!id)return Response.redirect(ORIGIN+"/captain",303);
  try{
    const grant=await coordinate(env,await captainSessionKey(id),"access");
    if(grant.status!=="active" || typeof grant.accessToken!=="string"){
      return Response.redirect(ORIGIN+"/captain",303);
    }
    // Always read the CURRENT alliance from the account's own Scopely token.
    // Never reuse members or roster IDs from a former alliance.
    const report=await collectAllianceRosterSample(grant.accessToken,fetchImpl,{
      maxMembers:3,charInfo:true,requireCurrentMembership:true
    });
    if(report.status==="current-membership-unverified"){
      return response({status:"current-alliance-unverified"},403);
    }
    // Temporary Scopely failures must not present old data or force re-consent.
    const rendered=renderLiveRosterViewer(report);
    return renewBrowserCookie(rendered,id);
  }catch{return response({status:"temporarily-unavailable"},503);}
}
// Ephemeral, account-scoped diagnostic. Reads only the current alliance;
// never enumerates other captains or returns provider IDs, tokens or rosters.
export async function handleCaptainCoverage(request,env,fetchImpl=fetch){
  if(request.method!=="GET")return response({status:"method-not-allowed"},405);
  if(!captainConfigReady(env))return response({status:"not-configured"},503);
  const id=readCookie(request);
  if(!id)return Response.redirect(ORIGIN+"/captain",303);
  try{
    const access=await coordinate(env,await captainSessionKey(id),"access");
    if(access.status!=="active" || typeof access.accessToken!=="string"){
      if(["absent","revoked","reconnect-required"].includes(access.status))
        return Response.redirect(ORIGIN+"/captain",303);
      return response({status:"temporarily-unavailable"},503);
    }
    const card=await discoverAlliance(access.accessToken,fetchImpl);
    const coverage=card.ok
      ? await readAllianceCoverage(access.accessToken,fetchImpl,{
        secret:env.CAPTAIN_ENCRYPTION_KEY_HEX,aid:card.aid,
        membershipVersion:card._membershipVersion
      })
      : {ok:false,status:"alliance-unavailable"};
    if(!card.ok || !coverage.ok)
      return response({status:"alliance-unavailable"},503);
    // The existing members read supplies a snapshot-scoped self proof. The
    // raw member ID and composition are never returned or stored.
    try{await saveConnectedAlliance(env,await captainSessionKey(id),{
      ...card,selfMemberId:coverage._selfMemberId,
      memberContextTag:coverage._memberContextTag,
      _membershipVersion:card._membershipVersion
    });}catch{}
    const escapeHtml=value=>String(value).replace(/[&<>"']/g,ch=>
      ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
    const html='<!doctype html><html lang="fr"><head><meta charset="utf-8">'+
      '<meta name="viewport" content="width=device-width,initial-scale=1">'+
      '<meta name="referrer" content="no-referrer">'+
      '<title>Couverture d\'alliance — LoSP</title>'+
      '<link rel="stylesheet" href="/style.css"></head><body><main>'+
      '<h1>Couverture de mon alliance</h1>'+
      '<h2>'+escapeHtml(card.name)+'</h2>'+
      '<p>Membres actuels : <strong>'+coverage.members+'</strong></p>'+
      '<p>Rosters partagés : <strong>'+coverage.shared+'</strong></p>'+
      '<p>Partage non activé : <strong>'+coverage.notShared+'</strong></p>'+
      '<p>Cette lecture est effectuée en direct depuis Scopely. '+
      'Aucun roster n\'est enregistré sur cette page.</p>'+
      '<p><a href="/captain">Retour à l\'espace capitaine</a></p>'+
      '</main></body></html>';
    const result=new Response(html,{headers:{
      "Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store",
      "Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff",
      "X-Robots-Tag":"noindex","X-Frame-Options":"DENY",
      "Content-Security-Policy":"default-src 'none'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'"
    }});
    return renewBrowserCookie(result,id);
  }catch{return response({status:"temporarily-unavailable"},503);}
}
export async function renewCaptainGrants(env){
  if(!captainConfigReady(env))return {status:"disabled",checked:0};
  let cursor,checked=0,failed=0,rotated=0,more=true;
  const oauthObservation={status:"unavailable",reason:"no-natural-renewals",
    successfulRefreshes:0,idTokenPresent:0,idTokenAbsent:0,jwtReadable:0,
    issPresent:0,subPresent:0,unknownFormats:0,unknownAlgorithms:0,
    signatureVerified:0,identityValidated:0,validationFailed:0,validationUnavailable:0,
    algorithms:{RS256:0,PS256:0,ES256:0},observationUnavailable:0};
  // Capped per run; refresh only the encrypted token material, never rosters.
  for(let page=0;page<8 && more;page++){
    const batch=await env.CAPTAIN_BUCKET.list({
      prefix:CAPTAIN_PREFIX,limit:100,...(cursor?{cursor}:{})
    });
    for(const item of batch.objects||[]){
      if(!validDurableGrantKey(item.key))continue;
      checked++;
      try{
        const s=await coordinate(env,item.key,"refresh");
        if(s.status!=="active")failed++;
        if(s.rotated===true && s.status==="active"){
          rotated++;oauthObservation.successfulRefreshes++;
          const observed=s.oauthObservation;
          if(observed?.available!==true)oauthObservation.observationUnavailable++;
          else if(observed.present===false)oauthObservation.idTokenAbsent++;
          else if(observed.present===true){
            oauthObservation.idTokenPresent++;
            if(observed.cryptographicallyVerified===true)oauthObservation.signatureVerified++;
            if(observed.verificationStatus==="verified")oauthObservation.identityValidated++;
            else if(observed.verificationStatus==="invalid")oauthObservation.validationFailed++;
            else oauthObservation.validationUnavailable++;
            if(observed.format==="jwt"){
              oauthObservation.jwtReadable++;
              if(observed.iss)oauthObservation.issPresent++;
              if(observed.sub)oauthObservation.subPresent++;
              if(observed.algorithm&&Object.hasOwn(oauthObservation.algorithms,observed.algorithm))
                oauthObservation.algorithms[observed.algorithm]++;
              if(observed.algorithmUnknown===true)oauthObservation.unknownAlgorithms++;
            }else oauthObservation.unknownFormats++;
          }else oauthObservation.observationUnavailable++;
        }
      }catch{failed++;}
    }
    more=!!batch.truncated && !!batch.cursor;
    cursor=batch.cursor;
  }
  if(oauthObservation.successfulRefreshes>0){oauthObservation.status="available";delete oauthObservation.reason;}
  return {status:failed||more?"partial":"ok",checked,failed,rotated,oauthObservation};
}
