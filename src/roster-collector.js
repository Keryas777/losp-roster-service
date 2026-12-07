import { API_KEY } from "./player-card.js";
import {memberContextTag} from "./account-link-provenance.js";

// Opt-in, one-shot collection engine. No storage, export or public JSON.
const ROOT = "https://api.marvelstrikeforce.com";
const DEFAULT_PAGE_SIZE = 100;
const MAX_PAGES_PER_MEMBER = 10;
const MAX_CHARACTERS_PER_MEMBER = 800;
const MAX_REQUESTS = 35; // Under the Workers free-tier subrequest budget.
const MAX_RESPONSE_BYTES = 2_000_000;
const MAX_ALLIANCE_MEMBERS = 100;
const MAX_PILOT_MEMBERS = 3;

const object = v => v !== null && typeof v === "object" && !Array.isArray(v);
const validId = v => typeof v === "string" && v.length > 0 && v.length <= 256;
const nonNegativeInt = v => Number.isSafeInteger(v) && v >= 0;

async function membershipDigest(members){
  // A version marker for ONE scan, never a permanent player identity.
  const normalized=members.map(m=>[m.id,m.isSelf===true,m.card?.rosterShare===true])
    .sort((a,b)=>a[0].localeCompare(b[0]));
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(normalized)));
  return [...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,"0")).join("");
}

function statusFor(code) {
  if (code === 401) return "unauthorized";
  if (code === 403) return "forbidden";
  if (code === 429) return "rate-limited";
  if (code === 464) return "no-access";
  if (code === 472) return "response-too-large";
  if ([500, 502, 503, 504, 552, 553].includes(code)) return "service-unavailable";
  return "provider-error";
}

function headerFor(token) {
  return {
    Authorization: "Bearer " + token,
    "x-api-key": API_KEY,
    "User-Agent": "APIClient/1.0 (Server)",
    Accept: "application/json"
  };
}

async function request(path, token, budget, fetchImpl) {
  if (budget.used >= (budget.maxRequests ?? MAX_REQUESTS)) return { status: "request-budget" };
  budget.used++;
  let response;
  try {
    response = await fetchImpl(ROOT + path, {
      method: "GET",
      headers: headerFor(token),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(10000)
    });
  } catch(error) {
    // An exception from OUR scheduler's explicit 24-GET limit is not a
    // network failure. Preserve the cause in private R2 diagnostics.
    if(error instanceof Error&&error.message==="scopely-invocation-limit")
      return {status:"request-budget"};
    return { status: "network-error" };
  }
  // Official conditional GET: 344 UNCHANGED, only useful with a matching cached roster.
  if (response.status === 344) return { status: "unchanged" };
  if (!response.ok) return { status: statusFor(response.status) };
  if ((Number(response.headers.get("content-length")) || 0) > MAX_RESPONSE_BYTES) {
    return { status: "response-too-large" };
  }
  let payload;
  try {
    // JSON must be parsed in memory, never forwarded to browser/logs.
    const body = await response.text();
    if (body.length > MAX_RESPONSE_BYTES) return { status: "response-too-large" };
    payload = JSON.parse(body);
  } catch {
    return { status: "invalid-json" };
  }
  return object(payload) ? { status: "ok", payload } : { status: "invalid-data" };
}

// Scopely OpenAPI: omitting perPage requests all results. Try once before
// pagination, but preserve strict bounds and gracefully fall back on 472/size.
// Scopely's since=meta.asOf can return HTTP 344 for an unchanged roster.
function checkedCache(cache){
  if(!cache||typeof cache.asOf!=="string"||cache.asOf.length<1||cache.asOf.length>512||
     !Array.isArray(cache.chars)||cache.chars.length===0||
     cache.chars.length>MAX_CHARACTERS_PER_MEMBER)return null;
  const seen=new Set();
  for(const c of cache.chars){
    if(!object(c)||!validId(c.id)||seen.has(c.id))return null;
    seen.add(c.id);
  }
  return cache;
}
async function unpagedRoster(memberId,token,budget,fetchImpl,withInfo,cache,personal=false,includeSourcePayload=false){
  const qs="?statsFormat=csv"+(withInfo?"&lang=fr&charInfo=full":"")+
    (cache?"&since="+encodeURIComponent(cache.asOf):"");
  const prefix=personal?"/player/v1/roster":
    "/player/v1/roster/member/"+encodeURIComponent(memberId);
  const r=await request(prefix+qs,token,budget,fetchImpl);
  if(r.status==="unchanged"){
    return cache?{status:"ok",roster:cache.chars,pages:0,
      asOf:cache.asOf,unchanged:true,
      ...(includeSourcePayload?{sourceResponses:[{
        path:prefix+qs,httpStatus:344,payload:null
      }]}:{})}:{status:"invalid-unchanged"};
  }
  if(r.status==="response-too-large")return {status:"fallback"};
  if(r.status!=="ok")return {status:r.status};
  const data=r.payload.data,meta=r.payload.meta;
  if(!Array.isArray(data)||!object(meta))return {status:"invalid-data"};
  // Provider may cap unpaged results: never accept a known partial snapshot.
  if(meta.perTotal!==undefined&&(!nonNegativeInt(meta.perTotal)||
      meta.perTotal!==data.length))return {status:"fallback"};
  // Unpaged responses may use 0 as a sentinel for unlimited pagination.
  // meta.perTotal (when supplied) is the authoritative completeness check.
  if(meta.page!==undefined&&meta.page!==0&&meta.page!==1)
    return {status:"invalid-pagination"};
  if(meta.perPage!==undefined&&!nonNegativeInt(meta.perPage))
    return {status:"invalid-pagination"};
  if(data.length===0||data.length>MAX_CHARACTERS_PER_MEMBER)
    return {status:"invalid-pagination"};
  const ids=new Set();
  for(const c of data){
    if(!object(c)||!validId(c.id))return {status:"invalid-character"};
    if(ids.has(c.id))return {status:"duplicate-character"};
    ids.add(c.id);
  }
  return {status:"ok",roster:data,pages:1,
    asOf:typeof meta.asOf==="string"?meta.asOf:null,unchanged:false,
    ...(includeSourcePayload?{sourceResponses:[{
      path:prefix+qs,httpStatus:200,payload:r.payload
    }]}:{})};
}
async function collectMember(memberId, token, budget, fetchImpl, withInfo = false, options = {}) {
  const cache=checkedCache(options.cached);
  if(options.preferSinglePage===true){
    const quick=await unpagedRoster(memberId,token,budget,fetchImpl,withInfo,cache,
      options.personal===true,options.includeSourcePayload===true);
    if(quick.status!=="fallback")return quick;
  }
  let perPage = options.preferSinglePage===true?200:DEFAULT_PAGE_SIZE;
  let records = [];
  let seenIds = new Set();
  let expectedTotal = null;
  let observedAsOf = null;
  let pages = 0;
  let downsizes = 0;
  let sourceResponses=[];

  for (let page = 1; page <= MAX_PAGES_PER_MEMBER; page++) {
    const path = (options.personal===true?"/player/v1/roster":
      "/player/v1/roster/member/" + encodeURIComponent(memberId)) +
      "?page=" + page + "&perPage=" + perPage + "&statsFormat=csv" +
      (withInfo ? "&lang=fr&charInfo=full" : "");
    const response = await request(path, token, budget, fetchImpl);
    if (response.status === "response-too-large" && downsizes < 3 && perPage > 10) {
      perPage = Math.max(10, Math.floor(perPage / 2));
      records = [];
      seenIds = new Set();
      expectedTotal = null;
      observedAsOf = null;
      pages = 0;
      sourceResponses=[];
      downsizes++;
      page = 0; // restart from first page after changing the page size
      continue;
    }
    if (response.status !== "ok") return { status: response.status };
    const data = response.payload.data;
    const meta = response.payload.meta;
    if (!Array.isArray(data) || !object(meta)) return { status: "invalid-data" };
    if (!data.every(item => object(item) && validId(item.id))) {
      return { status: "invalid-character" };
    }
    if (meta.page !== undefined && meta.page !== page) return { status: "invalid-pagination" };
    if (meta.perPage !== undefined && meta.perPage !== perPage) {
      return { status: "invalid-pagination" };
    }
    if (meta.perTotal !== undefined && !nonNegativeInt(meta.perTotal)) {
      return { status: "invalid-pagination" };
    }
    if (expectedTotal !== null && meta.perTotal !== undefined && meta.perTotal !== expectedTotal) {
      return { status: "changed-during-read" };
    }
    if (expectedTotal === null && meta.perTotal !== undefined) expectedTotal = meta.perTotal;
    if (typeof meta.asOf === "string") {
      if (observedAsOf !== null && observedAsOf !== meta.asOf) {
        return { status: "changed-during-read" };
      }
      observedAsOf = meta.asOf;
    }
    if (data.length > perPage) return { status: "invalid-pagination" };
    for (const item of data) {
      if (seenIds.has(item.id)) return { status: "duplicate-character" };
      seenIds.add(item.id);
      records.push(item);
    }
    pages++;
    if(options.includeSourcePayload===true)
      sourceResponses.push({path,httpStatus:200,payload:response.payload});
    if (records.length > MAX_CHARACTERS_PER_MEMBER ||
        (expectedTotal !== null && records.length > expectedTotal)) {
      return { status: "invalid-pagination" };
    }
    if (expectedTotal !== null && records.length === expectedTotal) {
      return { status: "ok", roster: records, pages, asOf:observedAsOf,unchanged:false,
        ...(options.includeSourcePayload===true?{sourceResponses}:{}) };
    }
    // Without reliable perTotal, the first short/empty page closes pagination.
    if (expectedTotal === null && data.length < perPage) {
      return { status: "ok", roster: records, pages, asOf:observedAsOf,unchanged:false,
        ...(options.includeSourcePayload===true?{sourceResponses}:{}) };
    }
    if (data.length === 0) return { status: "invalid-pagination" };
  }
  return { status: "page-budget" };
}

/**
 * Read only the current OAuth account's personal roster. This deliberately
 * avoids alliance membership, shared-roster scopes, R2, and provenance data.
 */
export async function fetchPersonalRoster(token,fetchImpl=fetch,options={}){
  if(typeof token!=="string"||!token)return {status:"missing-token",requests:0};
  const maxRequests=options.maxRequests??MAX_PAGES_PER_MEMBER;
  if(!Number.isSafeInteger(maxRequests)||maxRequests<1||maxRequests>MAX_PAGES_PER_MEMBER)
    return {status:"request-budget",requests:0};
  const budget={used:0,maxRequests};
  const result=await collectMember("",token,budget,fetchImpl,true,{
    personal:true,preferSinglePage:true
  });
  if(result.status!=="ok")return {status:result.status,requests:budget.used};
  if(!Array.isArray(result.roster)||!result.roster.length)
    return {status:"empty-roster",requests:budget.used};
  return {status:"complete",characters:result.roster,pages:result.pages,
    requests:budget.used,asOf:result.asOf??null};
}

/**
 * Full page-by-page reads for a bounded subset of explicitly shared alliance rosters.
 * Not a background sync. Raw rosters remain internal and must not enter public output.
 * The internal collection supports future private storage only after separate approval.
 */
export async function collectAllianceRosterSample(token, fetchImpl = fetch, options = {}) {
  if (typeof token !== "string" || !token) return { status: "missing-token" };
  const maxMembers = options.maxMembers === undefined ? MAX_PILOT_MEMBERS : options.maxMembers;
  // The private automatic collector may use a larger invocation budget on
  // Workers Paid. Reserve one call for the final membership verification.
  const maxRequests=options.maxRequests===undefined?MAX_REQUESTS:options.maxRequests;
  const withInfo = options.charInfo === true;
  const startIndex=options.startIndex===undefined?0:options.startIndex;
  if (!Number.isInteger(maxMembers) || maxMembers < 1 || maxMembers > MAX_ALLIANCE_MEMBERS ||
      !Number.isInteger(startIndex) || startIndex < 0 || startIndex > MAX_ALLIANCE_MEMBERS ||
      !Number.isInteger(maxRequests) || maxRequests < 3 || maxRequests > 300) {
    return { status: "invalid-configuration" };
  }
  const budget = {used:0,maxRequests:maxRequests-
    (options.requireStableMembership===true?1:0)};
  const response = await request("/player/v1/alliance/members", token, budget, fetchImpl);
  if (response.status !== "ok") return { status: response.status, requests: budget.used };
  const members = response.payload.data;
  if (!Array.isArray(members) || members.length > MAX_ALLIANCE_MEMBERS ||
      !members.every(object)) return { status: "invalid-members", requests: budget.used };

  const seenMembers = new Set();
  const candidates = [];
  const selfMembers=[];
  for (const member of members) {
    if (!validId(member.id) || seenMembers.has(member.id)) {
      return { status: "invalid-members", requests: budget.used };
    }
    seenMembers.add(member.id);
    if(member.isSelf===true)selfMembers.push(member);
    if(member.isSelf!==true){
      // An absent / malformed flag is NOT evidence of a player refusing
      // sharing. Previously this silently counted as "not shared" and could
      // publish a misleading captain-only alliance snapshot.
      if(!object(member.card))
        return {status:"invalid-members",requests:budget.used};
      if(typeof member.card.rosterShare!=="boolean")
        return {status:"sharing-consent-unverified",requests:budget.used};
      if(member.card.rosterShare===true)candidates.push(member);
    }
  }
  // Persistent captain sessions are account-bound, not alliance-bound.
  // Fail closed if Scopely cannot unambiguously identify the authorized
  // player in the CURRENT members list. Legacy one-shot probes are unchanged.
  if(options.requireCurrentMembership === true && selfMembers.length !== 1){
    return {status:"current-membership-unverified",requests:budget.used};
  }
  // Resume indexes must be stable even when Scopely reorders the same members.
  // Keep legacy one-shot's upstream order when no offset/digest was requested.
  if(options.includeMembershipDigest===true||options.startIndex!==undefined)
    candidates.sort((a,b)=>a.id.localeCompare(b.id));
  const selected = candidates.slice(startIndex, startIndex + maxMembers);
  const initialDigest=options.requireStableMembership===true||options.includeMembershipDigest===true||
    options.expectedMembershipDigest!==undefined?
    await membershipDigest(members):null;
  // Before reading ANY character, stop if a prior run's member roster changed.
  if(options.expectedMembershipDigest!==undefined&&
     initialDigest!==options.expectedMembershipDigest)
    return {status:"membership-changed-restart-required",requests:budget.used};
  const rosters = [];
  const summary = {
    memberCount: members.length,
    sharedCount: candidates.length,
    selectedCount: selected.length,
    completedCount: 0,
    characterCount: 0,
    pages: 0,
    unchangedCount: 0
  };
  // Three simultaneous reads fit the Cloudflare Free six-connection limit.
  // All results are ordered by the *original* stable member index, not
  // network completion order; each fetch still consumes the shared GET budget.
  // Only automatic campaigns opt in. A single failure aborts publication.
  const results=new Array(selected.length);
  let nextMember=0,failed=false;
  const runner=async()=>{
    while(!failed){
      const i=nextMember++;
      if(i>=selected.length)return;
      const candidate=selected[i];
      const cached=typeof options.cachedForMember==="function"?
        await options.cachedForMember(candidate,startIndex+i):null;
      const result=await collectMember(candidate.id,token,budget,fetchImpl,withInfo,{
        preferSinglePage:options.preferSinglePage===true,cached,
        includeSourcePayload:options.includeSourcePayload===true
      });
      results[i]={candidate,result};
      if(result.status!=="ok")failed=true;
    }
  };
  const concurrency=options.parallelMembers===true?3:1;
  await Promise.all(Array.from({length:Math.min(concurrency,selected.length)},runner));
  const failure=results.find(item=>item&&item.result.status!=="ok"&&
    item.result.status!=="request-budget");
  if(failure)return {status:failure.result.status,...summary,requests:budget.used};
  const firstUnfinished=results.findIndex(item=>!item||item.result.status!=="ok");
  if(firstUnfinished!==-1&&!options.partialOnBudget)
    return {status:results[firstUnfinished]?.result.status||"incomplete",
      ...summary,requests:budget.used};
  // At a budget boundary keep only the consecutive complete prefix: never
  // skip an index even when concurrent member requests finish out of order.
  if(firstUnfinished===0)
    return {status:"request-budget",...summary,requests:budget.used};
  const accepted=firstUnfinished===-1?results.length:firstUnfinished;
  summary.selectedCount=accepted;
  for(const {candidate,result} of results.slice(0,accepted)){
    rosters.push({memberId:candidate.id,name:candidate.card.name,
      chars:result.roster,asOf:result.asOf,unchanged:result.unchanged===true,
      ...(options.includeSourcePayload===true?{
        sourceResponses:result.sourceResponses
      }:{})});
    summary.completedCount++;
    summary.characterCount+=result.roster.length;
    summary.pages+=result.pages;
    if(result.unchanged===true)summary.unchangedCount++;
  }
  let sourceMembershipAfter=null;
  if(options.requireStableMembership===true){
    // A memberId is volatile when the alliance roster version changes.
    // Re-read membership *after* every collected page and reject changes
    // of roster sharing or membership: no partial records may escape.
    budget.maxRequests=maxRequests; // reserved final verification GET
    const check=await request("/player/v1/alliance/members",token,budget,fetchImpl);
    if(check.status!=="ok")return {status:check.status,requests:budget.used};
    sourceMembershipAfter=check.payload;
    const current=check.payload.data;
    if(!Array.isArray(current)||current.length!==members.length||
       current.filter(m=>m?.isSelf===true).length!==1)
      return {status:"changed-during-read",requests:budget.used};
    const freshById=new Map();
    for(const m of current){
      if(!object(m)||!validId(m.id)||freshById.has(m.id))
        return {status:"changed-during-read",requests:budget.used};
      freshById.set(m.id,m);
    }
    if(members.some(m=>!freshById.has(m.id))||
       selected.some(m=>freshById.get(m.id)?.card?.rosterShare!==true)||
       await membershipDigest(current)!==initialDigest)
      return {status:"changed-during-read",requests:budget.used};
  }
  const result={ status: "complete", ...summary, requests: budget.used, rosters,
    budgetDeferred:accepted<selected.length,
    ...(options.includeMembershipDigest===true?{membershipDigest:initialDigest}:{}),
    ...(options.startIndex!==undefined?{startIndex}:{} ),
    // Include BOTH immutable validated read envelopes only by opt-in.
    // No member roster is collected when consent forbids it.
    ...(options.includeSourcePayload===true?{
      sourceMembershipBefore:response.payload,
      sourceMembershipAfter
    }:{}) };
  if(selfMembers.length===1)
    Object.defineProperty(result,"_selfMemberId",{value:selfMembers[0].id,enumerable:false});
  return result;
}

/**
 * Same paged/unpaged validation as shared rosters, but the OAuth account's
 * PERSONAL endpoint. Only the current isSelf account may be mapped to it.
 * Not a public route. No storage. Missing personal scope fails closed.
 */
export async function collectPersonalRoster(token,fetchImpl=fetch,options={}){
  if(typeof token!=="string"||!token)return {status:"missing-token"};
  const maxRequests=options.maxRequests??MAX_REQUESTS;
  if(!Number.isSafeInteger(maxRequests)||maxRequests<3||maxRequests>300)
    return {status:"request-budget"};
  const budget={used:0,maxRequests:maxRequests-1};
  const first=await request("/player/v1/alliance/members",token,budget,fetchImpl);
  if(first.status!=="ok")return {status:first.status,requests:budget.used};
  const members=first.payload.data;
  if(!Array.isArray(members)||members.length<1||members.length>MAX_ALLIANCE_MEMBERS||
     members.some(x=>!object(x)||!validId(x.id)))
    return {status:"invalid-members",requests:budget.used};
  const self=members.filter(x=>x.isSelf===true);
  if(self.length!==1||!object(self[0].card))
    return {status:"current-membership-unverified",requests:budget.used};
  const ids=new Set(members.map(x=>x.id));
  if(ids.size!==members.length)return {status:"invalid-members",requests:budget.used};
  const digest=await membershipDigest(members);
  if(options.expectedMembershipDigest!==undefined&&
     options.expectedMembershipDigest!==digest)
    return {status:"membership-changed-restart-required",requests:budget.used};
  let contextTag=null;
  const context=options.membershipContext;
  if(context&&typeof context.secret==="string"&&typeof context.aid==="string"&&
     typeof context.membershipVersion==="string"){
    try{contextTag=await memberContextTag(context.secret,context.aid,
      context.membershipVersion,members);}catch{}
  }
  const cacheContextMatches=typeof options.expectedMembershipContextTag==="string"&&
    contextTag===options.expectedMembershipContextTag;
  const c=await collectMember(self[0].id,token,budget,fetchImpl,true,{
    personal:true,preferSinglePage:true,
    cached:cacheContextMatches?options.cached:null,
    includeSourcePayload:options.includeSourcePayload===true
  });
  if(c.status!=="ok")return {status:c.status,requests:budget.used};
  if(!Array.isArray(c.roster)||!c.roster.length)
    return {status:"empty-roster",requests:budget.used};
  budget.maxRequests=maxRequests;
  const last=await request("/player/v1/alliance/members",token,budget,fetchImpl);
  if(last.status!=="ok")return {status:last.status,requests:budget.used};
  if(!Array.isArray(last.payload.data)||await membershipDigest(last.payload.data)!==digest)
    return {status:"changed-during-read",requests:budget.used};
  if(contextTag){
    let afterContext=null;
    try{afterContext=await memberContextTag(context.secret,context.aid,
      context.membershipVersion,last.payload.data);}catch{}
    if(afterContext!==contextTag)
      return {status:"changed-during-read",requests:budget.used};
  }
  const result={status:"complete",memberId:self[0].id,
    name:typeof self[0].card.name==="string"?self[0].card.name:"",
    chars:c.roster,asOf:c.asOf,unchanged:c.unchanged===true,
    membershipDigest:digest,pages:c.pages,requests:budget.used,
    ...(options.includeSourcePayload===true?{
      sourceMembershipBefore:first.payload,sourceMembershipAfter:last.payload,
      sourceResponses:c.sourceResponses
    }:{})};
  // Internal, keyed proof for cache reuse only; never part of API responses.
  if(contextTag)Object.defineProperty(result,"_membershipContextTag",{
    value:contextTag,enumerable:false
  });
  return result;
}

function escapeHtml(x) {
  return String(x).replace(/[&<>"']/g, ch =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

export function renderRosterCollectionSample(report) {
  const nonceBytes = crypto.getRandomValues(new Uint8Array(18));
  const nonce = btoa(String.fromCharCode(...nonceBytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  const ok = report.status === "complete";
  const details = ok
    ? "<h2>Collecte paginée terminée</h2><p>Rosters lus entièrement : <strong>" +
      report.completedCount + "</strong> / " + report.selectedCount +
      ". Personnages reçus : <strong>" + report.characterCount +
      "</strong>. Pages : " + report.pages + ".</p>"
    : "<h2>Collecte interrompue</h2><p>Motif technique : <strong>" +
      escapeHtml(report.status) + "</strong>. Les éventuelles données partielles sont abandonnées.</p>";
  const extra = Number.isSafeInteger(report.memberCount)
    ? "<p>Membres de l’alliance : " + report.memberCount +
      " ; partage activé : " + report.sharedCount +
      " ; maximum prévu pour ce pilote : " + MAX_PILOT_MEMBERS + ".</p>" : "";
  const html = '<!doctype html><html lang="fr"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="referrer" content="no-referrer"><title>Collecte roster — LoSP</title>' +
    '<script nonce="' + nonce + '">try{history.replaceState(null,"","/oauth/status?result=profile-expired")}catch{}</script>' +
    '<style>body{background:#0b1220;color:#f0f5ff;margin:0;font:16px/1.6 system-ui,sans-serif}' +
    'main{max-width:640px;margin:5vh auto;padding:24px}section{border:1px solid #33435e;' +
    'background:#172236;padding:20px;border-radius:14px}p{color:#b8c5d9}' +
    'a{color:#83c5ff}</style></head><body><main><h1>Collecte des rosters partagés</h1>' +
    '<section>' + details + extra +
    '<p>Ce pilote lit au plus trois rosters partagés, sans sauvegarder ni exposer les personnages.' +
    ' Aucune donnée n’est envoyée à la Web-app ou à GitHub.</p>' +
    '<p>Requêtes officielles effectuées : ' + (report.requests || 0) +
    '.</p></section><p><a href="/">Retour à l’accueil</a></p></main></body></html>';
  const headers = new Headers({
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store, no-cache, max-age=0, must-revalidate",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": "default-src 'none'; script-src 'nonce-" + nonce + "'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
  });
  const remove = "; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Lax";
  for (const name of [
    "__Host-losp_oauth_state", "__Host-losp_oauth_verifier",
    "__Host-losp_oauth_collection_test"
  ]) headers.append("Set-Cookie", name + "=" + remove);
  return new Response(html, { status: 200, headers });
}
