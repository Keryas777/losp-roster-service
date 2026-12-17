// Read-only OAuth identity telemetry. The JWT is never retained, and all trust
// anchors are fixed independently of claims or header-provided key URLs.
const MAX_ID_TOKEN_LENGTH=20000;
const CANDIDATE_ALGORITHMS=new Set(["RS256"]);
const OBSERVED_ALGORITHMS=new Set(["RS256","PS256","ES256"]);
// Trust is anchored to the OAuth origin already configured and used by LoSP,
// not to jku/x5u/iss values read from an unverified token. Discovery is checked
// against these fixed endpoints before any key is accepted.
const OIDC_DISCOVERY_URL="https://hydra-public.prod.m3.scopelypv.com/.well-known/openid-configuration";
const OIDC_ISSUER="https://hydra-public.prod.m3.scopelypv.com/";
const OIDC_AUTHORIZATION_ENDPOINT="https://hydra-public.prod.m3.scopelypv.com/oauth2/auth";
const OIDC_TOKEN_ENDPOINT="https://hydra-public.prod.m3.scopelypv.com/oauth2/token";
const OIDC_JWKS_URL="https://hydra-public.prod.m3.scopelypv.com/.well-known/jwks.json";
const JWKS_CACHE_MS=5*60*1000;
// The provider's public documents can take several seconds to answer from the
// edge. This timeout applies only to the optional verification observation;
// it never changes the OAuth token request or its normal success handling.
const OIDC_SOURCE_TIMEOUT_MS=10000;
let trustedJwksCache=null;
const PROVIDER_AUTH_ERRORS=new Set([
  "access_denied","invalid_scope","invalid_request","unauthorized_client",
  "unsupported_response_type","server_error","temporarily_unavailable",
  "login_required","consent_required","interaction_required",
  "account_selection_required","invalid_request_object","invalid_request_uri",
  "request_not_supported","request_uri_not_supported","registration_not_supported",
  "request_forbidden"
]);
const PROVIDER_DETAIL_CATEGORIES=new Set([
  "not-provided","csrf-cookie-missing","csrf-cookie-invalid","csrf-related",
  "scope-rejected","redirect-uri-rejected","pkce-rejected","client-not-authorized",
  "provider-session","authorization-policy","unclassified"
]);
const OBSERVATION_COOKIE="__Host-losp_oidc_observation";
// Short-lived transaction binding: no captain session or persistent identity
// is created for this experiment.
const SESSION_COOKIE="__Host-losp_oidc_observation_session";
const SESSION_RX=/^[A-Za-z0-9_-]{43}$/;
const encoder=new TextEncoder();
const b64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
const fromB64url=value=>Uint8Array.from(atob(value.replace(/-/g,"+").replace(/_/g,"/")+
  "=".repeat((4-value.length%4)%4)),char=>char.charCodeAt(0));

async function observationKey(env){
  const hex=env?.CAPTAIN_ENCRYPTION_KEY_HEX;
  if(typeof hex!=="string"||!(/^[a-fA-F0-9]{64}$/).test(hex))return null;
  const raw=Uint8Array.from(hex.match(/.{2}/g),byte=>parseInt(byte,16));
  const material=await crypto.subtle.importKey("raw",raw,"HKDF",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",
    salt:encoder.encode("LoSP OAuth observation cookie v1"),
    info:encoder.encode("diagnostics-only" )},material,
    {name:"HMAC",hash:"SHA-256",length:256},false,["sign","verify"]);
}

function decodePart(value){
  if(typeof value!=="string"||value.length>12000||!/^[A-Za-z0-9_-]+$/.test(value))return null;
  try{
    const base64=value.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-value.length%4)%4);
    const binary=atob(base64);
    return JSON.parse(new TextDecoder("utf-8",{fatal:true})
      .decode(Uint8Array.from(binary,char=>char.charCodeAt(0))));
  }catch{return null;}
}

function result({received="no",format="not-applicable",algorithm=null,
  issuerPresent=false,subjectPresent=false,reason="id-token-not-returned"}={}){
  return {source:"oauth-response",idTokenReceived:received,format,
    identityAvailable:subjectPresent?"claims-present-unverified":"no",
    issuerPresent,subjectPresent,
    algorithm:OBSERVED_ALGORITHMS.has(algorithm)?algorithm:null,
    algorithmCandidateAllowed:typeof algorithm==="string"&&CANDIDATE_ALGORITHMS.has(algorithm),
    signingKeys:"not-checked",verificationStatus:"not-attempted",
    cryptographicallyVerified:false,issuerAudienceTimeValid:false,
    stability:"not-verifiable",
    reason};
}

export function observeIdToken(token){
  if(token===undefined||token===null||token==="")return result();
  if(typeof token!=="string"||token.length>MAX_ID_TOKEN_LENGTH)
    return result({received:"yes",format:"malformed",reason:"id-token-format-invalid"});
  const parts=token.split(".");
  if(parts.length!==3||parts.some(part=>!part||part.length>12000||!/^[A-Za-z0-9_-]+$/.test(part)))
    return result({received:"yes",format:"malformed",reason:"id-token-format-invalid"});
  const header=decodePart(parts[0]),claims=decodePart(parts[1]);
  if(!header||!claims||typeof header!=="object"||Array.isArray(header)||
     typeof claims!=="object"||Array.isArray(claims))
    return result({received:"yes",format:"malformed",reason:"id-token-json-invalid"});
  const algorithm=typeof header.alg==="string"?header.alg:null;
  const issuerPresent=typeof claims.iss==="string"&&claims.iss.length>0;
  const subjectPresent=typeof claims.sub==="string"&&claims.sub.length>0;
  const reason=!algorithm||algorithm==="none"?"algorithm-not-acceptable":
    !CANDIDATE_ALGORITHMS.has(algorithm)?"algorithm-not-in-candidate-allowlist":
    !issuerPresent||!subjectPresent?"issuer-or-subject-claim-missing":
    "cryptographic-verification-not-attempted";
  return result({received:"yes",format:"jwt-shaped",algorithm,issuerPresent,
    subjectPresent,reason});
}

function safeVerification(base,{status="unavailable",reason="verification-unavailable",
  signingKeys="unavailable",signatureValid=false,claimsValid=false}={}){
  const identityAvailable=signatureValid&&claimsValid
    ?"claims-cryptographically-verified-not-mapped-to-msf":
      base.identityAvailable==="claims-present-unverified"?"claims-present-unverified":"no";
  return safeOAuthObservation({...base,identityAvailable,signingKeys,
    verificationStatus:status,cryptographicallyVerified:signatureValid,
    issuerAudienceTimeValid:signatureValid&&claimsValid,reason});
}

function decodeSignature(value){
  if(typeof value!=="string"||!value||!/^[A-Za-z0-9_-]+$/.test(value)||value.length>2048)
    return null;
  try{return fromB64url(value);}catch{return null;}
}

function isValidRsaSigningJwk(key){
  if(!key||key.kty!=="RSA"||key.use&&key.use!=="sig"||key.alg&&key.alg!=="RS256"||
     !Array.isArray(key.key_ops)&&key.key_ops!==undefined||
     Array.isArray(key.key_ops)&&!key.key_ops.includes("verify")||
     typeof key.kid!=="string"||! /^[A-Za-z0-9._:-]{1,128}$/.test(key.kid)||
     typeof key.n!=="string"||!/^[A-Za-z0-9_-]+$/.test(key.n)||
     typeof key.e!=="string"||!/^[A-Za-z0-9_-]+$/.test(key.e))return false;
  try{
    const modulus=fromB64url(key.n),exponent=fromB64url(key.e);
    const modulusBits=modulus.length?8*(modulus.length-1)+(32-Math.clz32(modulus[0])):0;
    return modulusBits>=2048&&modulus.length<=1024&&exponent.length>0&&exponent.length<=8;
  }catch{return false;}
}

function safeFetchFailure(error){
  const name=typeof error?.name==="string"?error.name:"";
  const code=typeof error?.cause?.code==="string"?error.cause.code:"";
  if(name==="TimeoutError"||name==="AbortError")return "timeout";
  if(["ENOTFOUND","EAI_AGAIN","ERR_NAME_NOT_RESOLVED"].includes(code))return "dns-error";
  if(["ERR_TLS_CERT_ALTNAME_INVALID","CERT_HAS_EXPIRED","UNABLE_TO_VERIFY_LEAF_SIGNATURE",
    "ERR_SSL_PROTOCOL_ERROR"].includes(code))return "tls-error";
  return "network-error";
}

function sourceFailure(stage,category){
  return Error(`oidc-${stage}-${category}`);
}

async function fetchJson(fetchImpl,url,stage){
  let response;
  try{response=await fetchImpl(url,{method:"GET",redirect:"manual",cache:"no-store",
    headers:{Accept:"application/json"},signal:AbortSignal.timeout(OIDC_SOURCE_TIMEOUT_MS)});}
  catch(error){throw sourceFailure(stage,safeFetchFailure(error));}
  if(!response||!Number.isInteger(response.status))throw sourceFailure(stage,"invalid-response");
  if(response.status>=300&&response.status<400||response.redirected)
    throw sourceFailure(stage,`redirect-${response.status}`);
  if(!response.ok)throw sourceFailure(stage,`http-${response.status}`);
  const contentType=response.headers?.get?.("content-type")||"";
  if(!/application\/json(?:\s*;|$)/i.test(contentType))
    throw sourceFailure(stage,"invalid-content-type");
  let text;
  try{text=await response.text();}catch{throw sourceFailure(stage,"body-read-error");}
  if(typeof text!=="string"||text.length>128*1024)throw sourceFailure(stage,"document-too-large");
  try{return JSON.parse(text);}catch{throw sourceFailure(stage,"invalid-json");}
}

function safeKeySourceReason(error){
  const reason=typeof error?.message==="string"?error.message:"";
  if(reason==="oidc-metadata-mismatch")return "trusted-metadata-mismatch";
  if(reason==="oidc-jwks-invalid"||reason==="oidc-jwks-ambiguous"||
     reason==="oidc-jwks-no-signing-key"||reason==="oidc-source-invalid")
    return "trusted-key-set-invalid";
  const sourceMatch=/^oidc-(discovery|jwks)-(timeout|dns-error|tls-error|network-error|invalid-response|redirect-(?:[0-9]{3})|http-(?:[0-9]{3})|invalid-content-type|body-read-error|document-too-large|invalid-json)$/.exec(reason);
  if(sourceMatch)return `trusted-${sourceMatch[1]}-${sourceMatch[2]}`;
  return "trusted-key-source-unavailable";
}

async function loadTrustedJwks(fetchImpl,now,{force=false}={}){
  if(!force&&trustedJwksCache?.fetchImpl===fetchImpl&&trustedJwksCache.expiresAt>now)
    return trustedJwksCache.keys;
  // Keep the trust sequence ordered: do not contact or consider the key set
  // until the pinned discovery document has passed every endpoint check.
  const metadata=await fetchJson(fetchImpl,OIDC_DISCOVERY_URL,"discovery");
  if(metadata?.issuer!==OIDC_ISSUER||
     metadata?.authorization_endpoint!==OIDC_AUTHORIZATION_ENDPOINT||
     metadata?.token_endpoint!==OIDC_TOKEN_ENDPOINT||
     metadata?.jwks_uri!==OIDC_JWKS_URL||
     !Array.isArray(metadata?.id_token_signing_alg_values_supported)||
     !metadata.id_token_signing_alg_values_supported.includes("RS256")||
     !Array.isArray(metadata?.response_types_supported)||
     !metadata.response_types_supported.includes("code"))
    throw Error("oidc-metadata-mismatch");
  const set=await fetchJson(fetchImpl,OIDC_JWKS_URL,"jwks");
  if(!Array.isArray(set?.keys)||set.keys.length<1||set.keys.length>64)
    throw Error("oidc-jwks-invalid");
  const keys=set.keys.filter(isValidRsaSigningJwk);
  const ids=new Set();
  for(const key of keys){
    if(ids.has(key.kid))throw Error("oidc-jwks-ambiguous");
    ids.add(key.kid);
  }
  if(!keys.length)throw Error("oidc-jwks-no-signing-key");
  trustedJwksCache={fetchImpl,keys,expiresAt:now+JWKS_CACHE_MS};
  return keys;
}

function sourceProbeFailure(error,stage){
  const reason=typeof error?.message==="string"?error.message:"";
  const match=new RegExp(`^oidc-${stage}-(timeout|dns-error|tls-error|network-error|invalid-response|redirect-([0-9]{3})|http-([0-9]{3})|invalid-content-type|body-read-error|document-too-large|invalid-json)$`).exec(reason);
  if(!match)return {status:stage==="discovery"?"invalid-document":"invalid-key-set"};
  const category=match[1];
  return {status:category.startsWith("redirect-")?"redirect":
    category.startsWith("http-")?"http-error":category,
    ...(match[2]||match[3]?{httpStatus:Number(match[2]||match[3])}:{})};
}

// Explicit, read-only admin probe. It fetches only the two fixed public OIDC
// documents, follows no redirects, and returns bounded status indicators only.
export async function probeOIDCKeySources(fetchImpl=fetch,now=Date.now()){
  const run=async(stage,url)=>{
    const started=Date.now();
    try{
      const document=await fetchJson(fetchImpl,url,stage);
      const elapsedMs=Math.max(0,Date.now()-started);
      if(stage==="discovery"){
        const checks={
          issuerMatches:document?.issuer===OIDC_ISSUER,
          authorizationEndpointMatches:document?.authorization_endpoint===OIDC_AUTHORIZATION_ENDPOINT,
          tokenEndpointMatches:document?.token_endpoint===OIDC_TOKEN_ENDPOINT,
          jwksUriMatches:document?.jwks_uri===OIDC_JWKS_URL,
          rs256Supported:Array.isArray(document?.id_token_signing_alg_values_supported)&&
            document.id_token_signing_alg_values_supported.includes("RS256"),
          codeFlowSupported:Array.isArray(document?.response_types_supported)&&
            document.response_types_supported.includes("code")
        };
        return {status:Object.values(checks).every(Boolean)?"compatible":"metadata-mismatch",
          httpStatus:200,elapsedMs,checks};
      }
      const keys=Array.isArray(document?.keys)?document.keys:[];
      const validKeys=keys.filter(isValidRsaSigningJwk);
      const ids=new Set(validKeys.map(key=>key.kid));
      const duplicateKids=ids.size!==validKeys.length;
      const valid=keys.length>0&&keys.length<=64&&validKeys.length>0&&!duplicateKids;
      return {status:valid?"valid":"invalid-key-set",httpStatus:200,elapsedMs,
        keyCount:keys.length,usableRs256KeyCount:validKeys.length,duplicateKids};
    }catch(error){
      return {...sourceProbeFailure(error,stage),elapsedMs:Math.max(0,Date.now()-started)};
    }
  };
  const [discovery,jwks]=await Promise.all([
    run("discovery",OIDC_DISCOVERY_URL),run("jwks",OIDC_JWKS_URL)
  ]);
  return {status:discovery.status==="compatible"&&jwks.status==="valid"?"available":"unavailable",
    checkedAt:new Date(now).toISOString(),timeoutMs:OIDC_SOURCE_TIMEOUT_MS,discovery,jwks};
}

function numericDate(value){return typeof value==="number"&&Number.isFinite(value);}

function validateClaims(claims,clientId,accessToken,code,now){
  if(claims.iss!==OIDC_ISSUER)return "issuer-mismatch";
  if(typeof claims.sub!=="string"||! /^[\x20-\x7e]{1,255}$/.test(claims.sub))return "subject-invalid";
  // LoSP sends no nonce in its authorization request, so a nonce claim cannot
  // be bound to this transaction and is not accepted as validated evidence.
  if(claims.nonce!==undefined)return "unexpected-nonce";
  const audiences=typeof claims.aud==="string"?[claims.aud]:claims.aud;
  if(!Array.isArray(audiences)||!audiences.length||
     !audiences.every(value=>typeof value==="string"&&value.length>0)||
     !audiences.includes(clientId))return "audience-mismatch";
  if(audiences.length>1&&claims.azp!==clientId||
     claims.azp!==undefined&&claims.azp!==clientId)return "authorized-party-mismatch";
  const seconds=Math.floor(now/1000),skew=60;
  if(!numericDate(claims.exp)||!numericDate(claims.iat)||
     claims.exp<=seconds-skew||claims.iat>seconds+skew||claims.exp<=claims.iat||
     claims.nbf!==undefined&&(!numericDate(claims.nbf)||claims.nbf>seconds+skew))
    return "time-invalid";
  // In code flow, at_hash is optional but must be checked when supplied.
  if(claims.at_hash!==undefined){
    if(typeof accessToken!=="string"||!accessToken)return "access-token-hash-unverifiable";
    return "at-hash-check-required";
  }
  // c_hash is not applicable to the code-only response mode used by LoSP.
  if(claims.c_hash!==undefined){
    if(typeof code!=="string"||!code)return "code-hash-unverifiable";
    return "c-hash-check-required";
  }
  return null;
}

async function validateOptionalHashes(claims,accessToken,code){
  for(const [claim,value] of [["at_hash",accessToken],["c_hash",code]]){
    if(claims[claim]===undefined)continue;
    if(typeof claims[claim]!=="string"||typeof value!=="string"||!value)return false;
    const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(value)));
    if(b64url(digest.slice(0,digest.length/2))!==claims[claim])return false;
  }
  return true;
}

// Optional identity validation. All network and crypto errors are reduced to
// fixed statuses; callers must treat failure as observation-only and continue
// the normal OAuth operation.
export async function verifyIdToken(token,clientId,options={}){
  const {fetchImpl=fetch,now=Date.now(),accessToken,code}=options||{};
  const base=observeIdToken(token);
  if(base.idTokenReceived!=="yes")return safeVerification(base,{status:"not-applicable",
    reason:base.reason,signingKeys:"not-checked"});
  if(base.format!=="jwt-shaped")return safeVerification(base,{status:"invalid",
    reason:"id-token-format-invalid",signingKeys:"not-checked"});
  if(base.algorithm!=="RS256"||!base.algorithmCandidateAllowed)
    return safeVerification(base,{status:"invalid",reason:"algorithm-not-allowed",
      signingKeys:"not-checked"});
  if(typeof clientId!=="string"||!clientId.trim())
    return safeVerification(base,{status:"unavailable",reason:"client-id-unavailable",
      signingKeys:"not-checked"});
  try{
    const parts=token.split("."),header=decodePart(parts[0]),claims=decodePart(parts[1]);
    const signature=decodeSignature(parts[2]);
    if(!signature||header.alg!=="RS256"||header.typ!==undefined&&header.typ!=="JWT"||
       header.crit!==undefined&&(!Array.isArray(header.crit)||header.crit.length>0)||
       header.b64===false||header.kid!==undefined&&typeof header.kid!=="string")
      return safeVerification(base,{status:"invalid",reason:"id-token-header-invalid",
        signingKeys:"not-checked"});
    let keys;
    try{keys=await loadTrustedJwks(fetchImpl,now);}catch(error){
      return safeVerification(base,{status:"unavailable",reason:safeKeySourceReason(error),
        signingKeys:"unavailable"});
    }
    let jwk=typeof header.kid==="string"?keys.find(key=>key.kid===header.kid):
      keys.length===1?keys[0]:null;
    if(!jwk&&typeof header.kid==="string"){
      // A key id absent from the cached set may reflect rotation. Fetch once
      // from the same pinned discovery/JWKS URLs; never follow token URLs.
      try{keys=await loadTrustedJwks(fetchImpl,now,{force:true});}
      catch(error){return safeVerification(base,{status:"unavailable",reason:safeKeySourceReason(error),
        signingKeys:"unavailable"});}
      jwk=keys.find(key=>key.kid===header.kid);
    }
    if(!jwk)return safeVerification(base,{status:"unavailable",reason:
      typeof header.kid==="string"?"signing-key-not-found":"signing-key-selection-ambiguous",
      signingKeys:"available"});
    let publicKey;
    try{
      publicKey=await crypto.subtle.importKey("jwk",{
        kty:"RSA",n:jwk.n,e:jwk.e,alg:"RS256",use:"sig",key_ops:["verify"],ext:true
      },{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
    }catch{return safeVerification(base,{status:"unavailable",reason:"signing-key-unusable",
      signingKeys:"available"});}
    let signatureValid=false;
    try{signatureValid=await crypto.subtle.verify({name:"RSASSA-PKCS1-v1_5"},publicKey,
      signature,encoder.encode(parts[0]+"."+parts[1]));}
    catch{return safeVerification(base,{status:"unavailable",reason:"signature-check-unavailable",
      signingKeys:"available"});}
    if(!signatureValid)return safeVerification(base,{status:"invalid",reason:"signature-invalid",
      signingKeys:"available"});
    let claimError=validateClaims(claims,clientId.trim(),accessToken,code,now);
    if(claimError==="at-hash-check-required"||claimError==="c-hash-check-required"){
      const hashesValid=await validateOptionalHashes(claims,accessToken,code);
      claimError=hashesValid?null:(claimError.startsWith("at-")
        ?"access-token-hash-invalid":"code-hash-invalid");
    }
    if(claimError)return safeVerification(base,{status:"invalid",reason:claimError,
      signingKeys:"available",signatureValid});
    if(typeof options.onVerified==="function")await options.onVerified({issuer:claims.iss,subject:claims.sub});
    return safeVerification(base,{status:"verified",reason:"verified",
      signingKeys:"available",signatureValid:true,claimsValid:true});
  }catch{
    return safeVerification(base,{status:"unavailable",reason:"verification-unavailable",
      signingKeys:"unavailable"});
  }
}

export async function observeRefreshIdToken(token,clientId,fetchImpl=fetch,now=Date.now(),accessToken){
  if(token===undefined||token===null||token==="")
    return {available:true,present:false,format:"absent",iss:false,sub:false,
      algorithm:null,verificationStatus:"not-applicable"};
  try{
    const observed=await verifyIdToken(token,clientId,{fetchImpl,now,accessToken});
    return {available:true,present:true,format:observed.format==="jwt-shaped"?"jwt":"unknown",
      iss:observed.issuerPresent,sub:observed.subjectPresent,
      algorithm:OBSERVED_ALGORITHMS.has(observed.algorithm)?observed.algorithm:null,
      algorithmUnknown:!OBSERVED_ALGORITHMS.has(observed.algorithm),
      cryptographicallyVerified:observed.cryptographicallyVerified===true,
      verificationStatus:["verified","invalid","unavailable"].includes(observed.verificationStatus)
        ?observed.verificationStatus:"unavailable"};
  }catch{return {available:false};}
}

// Error descriptions are classified in memory only. Only a fixed category is
// returned; raw provider text is never persisted, logged, or rendered.
function classifyProviderDetail(description,hint){
  const text=[description,hint].filter(value=>typeof value==="string")
    .map(value=>value.slice(0,512)).join(" ").toLowerCase();
  if(!text)return "not-provided";
  if(/csrf/.test(text)){
    if(/(no|missing|absent|not found|could not be decoded).{0,80}csrf|csrf.{0,80}(missing|absent|not found)/.test(text))
      return "csrf-cookie-missing";
    if(/(invalid|mismatch|does not match|could not be decoded|decode).{0,80}csrf|csrf.{0,80}(invalid|mismatch|does not match)/.test(text))
      return "csrf-cookie-invalid";
    return "csrf-related";
  }
  if(/invalid_scope|scope.{0,50}(invalid|not allowed|not permitted|reject)/.test(text))return "scope-rejected";
  if(/redirect_uri|redirect uri|callback uri/.test(text))return "redirect-uri-rejected";
  if(/pkce|code_verifier|code verifier|code challenge/.test(text))return "pkce-rejected";
  if(/client.{0,50}(unauthori[sz]ed|not authorized|not allowed|unknown|invalid)/.test(text))return "client-not-authorized";
  if(/cookie|session|login_verifier/.test(text))return "provider-session";
  if(/forbidden|not allowed|policy|prohibited/.test(text))return "authorization-policy";
  return "unclassified";
}

export function observeProviderAuthorizationError(error,description,hint){
  return safeOAuthObservation({
    source:"authorization-error",idTokenReceived:"not-observed",
    format:"not-applicable",identityAvailable:"no",issuerPresent:false,
    subjectPresent:false,algorithm:null,reason:"provider-error-before-token-exchange",
    providerErrorCategory:typeof error==="string"&&PROVIDER_AUTH_ERRORS.has(error)?error:"other",
    providerDetailCategory:classifyProviderDetail(description,hint)
  });
}

// Only fixed diagnostic fields may cross to the admin page. Claims and tokens
// never enter a response, a log, or storage.
export function safeOAuthObservation(observation){
  if(!observation||typeof observation!=="object")return null;
  const source=["refresh-response","authorization-error"].includes(observation.source)
    ?observation.source:"oauth-response";
  const safe={
    source,
    idTokenReceived:["yes","no","not-observed"].includes(observation.idTokenReceived)
      ?observation.idTokenReceived:"no",
    format:["jwt-shaped","malformed","not-applicable"].includes(observation.format)
      ?observation.format:"malformed",
    identityAvailable:observation.identityAvailable==="claims-present-unverified"
      ?"claims-present-unverified":
        observation.identityAvailable==="claims-cryptographically-verified-not-mapped-to-msf"
          ?"claims-cryptographically-verified-not-mapped-to-msf":"no",
    issuerPresent:observation.issuerPresent===true,
    subjectPresent:observation.subjectPresent===true,
    algorithm:OBSERVED_ALGORITHMS.has(observation.algorithm)?observation.algorithm:null,
    algorithmCandidateAllowed:CANDIDATE_ALGORITHMS.has(observation.algorithm),
    signingKeys:["not-checked","available","unavailable"].includes(observation.signingKeys)
      ?observation.signingKeys:"unavailable",
    verificationStatus:["not-attempted","not-applicable","verified","invalid","unavailable"]
      .includes(observation.verificationStatus)?observation.verificationStatus:"not-attempted",
    cryptographicallyVerified:observation.cryptographicallyVerified===true,
    issuerAudienceTimeValid:observation.cryptographicallyVerified===true&&
      observation.issuerAudienceTimeValid===true,
    stability:"not-verifiable",
    reason:typeof observation.reason==="string"&&/^[a-z0-9-]{1,64}$/.test(observation.reason)
      ?observation.reason:"observation-invalid"
  };
  if(source==="authorization-error"){
    safe.providerErrorCategory=typeof observation.providerErrorCategory==="string"&&
      PROVIDER_AUTH_ERRORS.has(observation.providerErrorCategory)
      ?observation.providerErrorCategory:"other";
    safe.providerDetailCategory=typeof observation.providerDetailCategory==="string"&&
      PROVIDER_DETAIL_CATEGORIES.has(observation.providerDetailCategory)
      ?observation.providerDetailCategory:"unclassified";
  }
  return safe;
}

const REFRESH_OBSERVATION_TTL=24*60*60*1000;
export function preserveFreshOAuthRefreshObservation(raw,now=Date.now()){
  if(!raw||raw.version!==1||raw.status!=="available"||
    typeof raw.observedAt!=="string"||Number.isNaN(Date.parse(raw.observedAt))||
    typeof raw.expiresAt!=="string"||Number.isNaN(Date.parse(raw.expiresAt)))return null;
  const observedAt=Date.parse(raw.observedAt),expiresAt=Date.parse(raw.expiresAt);
  if(observedAt>now+60000||expiresAt<=now||expiresAt<=observedAt||
    expiresAt>observedAt+REFRESH_OBSERVATION_TTL)return null;
  const counts=["successfulRefreshes","idTokenPresent","idTokenAbsent","jwtReadable",
    "issPresent","subPresent","unknownFormats","unknownAlgorithms","observationUnavailable"];
  if(!counts.every(key=>Number.isSafeInteger(raw[key])&&raw[key]>=0)||
    raw.successfulRefreshes===0||
    raw.idTokenPresent+raw.idTokenAbsent+raw.observationUnavailable!==raw.successfulRefreshes||
    raw.jwtReadable+raw.unknownFormats!==raw.idTokenPresent||
    raw.jwtReadable>raw.idTokenPresent||raw.issPresent>raw.jwtReadable||
    raw.subPresent>raw.jwtReadable||raw.unknownFormats>raw.idTokenPresent||
    !raw.algorithms||!["RS256","PS256","ES256"].every(key=>
      Number.isSafeInteger(raw.algorithms[key])&&raw.algorithms[key]>=0)||
    raw.algorithms.RS256+raw.algorithms.PS256+raw.algorithms.ES256+
      raw.unknownAlgorithms>raw.jwtReadable)return null;
  const validationKeys=["signatureVerified","identityValidated","validationFailed","validationUnavailable"];
  const hasValidation=validationKeys.some(key=>raw[key]!==undefined);
  if(hasValidation&&(!validationKeys.every(key=>Number.isSafeInteger(raw[key])&&raw[key]>=0)||
     raw.identityValidated+raw.validationFailed+raw.validationUnavailable!==raw.idTokenPresent||
     raw.signatureVerified<raw.identityValidated||
     raw.signatureVerified>raw.identityValidated+raw.validationFailed))
    return null;
  return {version:1,status:"available",observedAt:raw.observedAt,
    expiresAt:raw.expiresAt,successfulRefreshes:raw.successfulRefreshes,
    idTokenPresent:raw.idTokenPresent,idTokenAbsent:raw.idTokenAbsent,
    jwtReadable:raw.jwtReadable,issPresent:raw.issPresent,subPresent:raw.subPresent,
    unknownFormats:raw.unknownFormats,unknownAlgorithms:raw.unknownAlgorithms,
    observationUnavailable:raw.observationUnavailable,
    ...(hasValidation?{signatureVerified:raw.signatureVerified,identityValidated:raw.identityValidated,
      validationFailed:raw.validationFailed,validationUnavailable:raw.validationUnavailable}:{}),
    algorithms:{RS256:raw.algorithms.RS256,PS256:raw.algorithms.PS256,ES256:raw.algorithms.ES256}};
}

async function sessionTag(key,sessionId){
  if(typeof sessionId!=="string"||!SESSION_RX.test(sessionId))return null;
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC",key,
    encoder.encode("session-binding:"+sessionId))));
}

export async function attachOAuthObservationCookie(response,observation,env,sessionId){
  const safe=safeOAuthObservation(observation),key=await observationKey(env);
  const tag=key?await sessionTag(key,sessionId):null;
  if(!safe||!key||!tag)return response;
  const payload=b64url(encoder.encode(JSON.stringify({issuedAt:Date.now(),sessionTag:tag,observation:safe})));
  const signature=b64url(new Uint8Array(await crypto.subtle.sign("HMAC",key,encoder.encode(payload))));
  const headers=new Headers(response.headers);
  headers.append("Set-Cookie",OBSERVATION_COOKIE+"="+payload+"."+signature+
    "; Max-Age=900; Path=/; Secure; HttpOnly; SameSite=Strict");
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}

export async function readOAuthObservationCookie(request,env){
  const values=(request.headers.get("Cookie")||"").split(";").map(value=>value.trim())
    .filter(value=>value.startsWith(OBSERVATION_COOKIE+"="))
    .map(value=>value.slice(OBSERVATION_COOKIE.length+1));
  if(values.length!==1||!/^[A-Za-z0-9_-]{1,4096}\.[A-Za-z0-9_-]{40,64}$/.test(values[0]))return null;
  const [payload,signature]=values[0].split("."),key=await observationKey(env);
  if(!key)return null;
  try{
    const valid=await crypto.subtle.verify("HMAC",key,fromB64url(signature),encoder.encode(payload));
    if(!valid)return null;
    const decoded=JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    const sessionRows=(request.headers.get("Cookie")||"").split(";").map(value=>value.trim())
      .filter(value=>value.startsWith(SESSION_COOKIE+"="));
    if(sessionRows.length!==1)return null;
    const sessionId=sessionRows[0].slice(SESSION_COOKIE.length+1);
    const tag=await sessionTag(key,sessionId);
    if(!tag||tag!==decoded?.sessionTag)return null;
    if(!Number.isSafeInteger(decoded?.issuedAt)||Date.now()-decoded.issuedAt>900000||
       decoded.issuedAt>Date.now()+60000)return null;
    return safeOAuthObservation(decoded.observation);
  }catch{return null;}
}

export function clearOAuthObservationCookie(response){
  const headers=new Headers(response.headers);
  headers.append("Set-Cookie",OBSERVATION_COOKIE+"=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Strict");
  headers.append("Set-Cookie",SESSION_COOKIE+"=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Lax");
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
