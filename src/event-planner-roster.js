// Resolve only the connected captain's own latest scheduled R2 roster.
// No Scopely request, new collection, or persistent write occurs here.
import {CAPTAIN_PREFIX,validCaptainKey} from "./captain-vault.js";
import {readCollectibleApprovals} from "./guest-alliance-approvals.js";
import {projectPersonalRoster} from "./secure-guest-rosters.js";
import {
  accountLinkTag,validAccountLinkTag,validMembershipVersion
} from "./account-link-provenance.js";

const INDEX_PREFIX="roster-batches/v1/connected-alliances/sessions/";
const HEX=/^[a-f0-9]{64}$/;
const MAX_LINK_BYTES=1024;

async function readJson(bucket,key,max=MAX_LINK_BYTES){
  const object=await bucket.get(key);
  if(!object)return null;
  if(Number.isSafeInteger(object.size)&&object.size>max)throw Error("oversized");
  const raw=await object.text();
  if(raw.length>max)throw Error("oversized");
  return JSON.parse(raw);
}

export async function readEventPlannerRoster(env,sessionKey,now=Date.now()){
  const bucket=env?.CAPTAIN_BUCKET;
  if(!validCaptainKey(sessionKey))return {status:"unavailable",stage:"session-key"};
  if(!bucket?.get)return {status:"unavailable",stage:"storage"};
  const sessionHash=sessionKey.slice(CAPTAIN_PREFIX.length);
  let link;
  try{link=await readJson(bucket,INDEX_PREFIX+sessionHash);}
  catch{return {status:"unavailable",stage:"session-alliance-index"};}
  if(!link)return {status:"unavailable",stage:"session-alliance-index"};
  if(link.version!==1||!HEX.test(link.fingerprint||"")||
     typeof link.name!=="string"||link.name.length>90||
     !Number.isFinite(Date.parse(link.observedAt))||Date.parse(link.observedAt)>now)
    return {status:"unavailable",stage:"session-alliance-index"};

  let approvals;
  try{approvals=await readCollectibleApprovals(env);}
  catch{return {status:"unavailable",stage:"approval-registry"};}
  if(approvals.status==="invalid-registry")
    return {status:"unavailable",stage:"approval-registry"};
  if(!approvals.alliances.some(item=>item.fingerprint===link.fingerprint))
    return {status:"unavailable",stage:"alliance-not-approved"};

  let sessionTag=null;
  try{sessionTag=await accountLinkTag(env.CAPTAIN_ENCRYPTION_KEY_HEX,
    "collector-session",sessionKey);}catch{}
  const memberObservedAt=Date.parse(link.memberObservedAt);
  const memberTag=link.memberBindingVersion===2&&
    validMembershipVersion(link.membershipVersion)&&
    validAccountLinkTag(link.memberTag)&&
    Number.isFinite(memberObservedAt)&&memberObservedAt<=now&&
    memberObservedAt>=now-7*86400000?link.memberTag:null;
  const snapshot=await projectPersonalRoster(bucket,link.fingerprint,now,{
    sessionTag,memberTag,secret:env.CAPTAIN_ENCRYPTION_KEY_HEX,
    membershipVersion:link.membershipVersion
  });
  if(snapshot.status!=="ok")return {status:"unavailable",stage:snapshot.status};
  return {...snapshot,allianceObservedAt:link.observedAt};
}
