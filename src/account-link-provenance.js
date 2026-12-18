// Short-lived account-to-snapshot bindings. Values are keyed HMACs only;
// raw captain session keys and Scopely member IDs never enter these records.
const HEX_SECRET=/^[a-f0-9]{64}$/i;
const HEX_TAG=/^[a-f0-9]{64}$/;
const encoder=new TextEncoder();
const SALT=encoder.encode("LoSP Roster Service account-link v1");
const PURPOSES=new Set([
  "collector-session","member-context","member-id-v2","oauth-subject-v1"
]);

function fromHex(value){
  return Uint8Array.from(value.match(/../g),part=>parseInt(part,16));
}

export function validAccountLinkTag(value){
  return typeof value==="string"&&HEX_TAG.test(value);
}

export function validMembershipVersion(value){
  return typeof value==="string"&&/^[^:\s]{1,128}$/.test(value);
}

export async function accountLinkTagger(secret,purpose){
  if(typeof secret!=="string"||!HEX_SECRET.test(secret)||
     !PURPOSES.has(purpose))return null;
  const master=await crypto.subtle.importKey("raw",fromHex(secret),"HKDF",false,["deriveKey"]);
  const key=await crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:SALT,
    info:encoder.encode("account-link/"+purpose)},master,
    {name:"HMAC",hash:"SHA-256",length:256},false,["sign"]);
  return async value=>{
    if(typeof value!=="string"||value.length<1||value.length>512)return null;
    const mac=new Uint8Array(await crypto.subtle.sign("HMAC",key,encoder.encode(value)));
    return [...mac].map(byte=>byte.toString(16).padStart(2,"0")).join("");
  };
}

export async function accountLinkTag(secret,purpose,value){
  const tag=await accountLinkTagger(secret,purpose);
  return tag?tag(value):null;
}

// memberId is only meaningful in the exact current alliance membership and
// sharing snapshot. Keep isSelf out so two members querying the same snapshot
// derive the same context; include alliance, provider membership version,
// every member ID, and every rosterShare bit so any relevant change invalidates it.
export async function memberContextTag(secret,aid,membershipVersion,members){
  if(typeof aid!=="string"||!aid||aid.length>128||
     !validMembershipVersion(membershipVersion)||!Array.isArray(members)||
     members.length<1||members.length>100)return null;
  const ids=new Set();
  let selfCount=0;
  const normalized=[];
  for(const member of members){
    if(!member||typeof member.id!=="string"||!member.id||
       member.id.length>256||ids.has(member.id)||
       (member.isSelf!==undefined&&typeof member.isSelf!=="boolean")||
       !member.card||typeof member.card!=="object"||
       Array.isArray(member.card)||typeof member.card.rosterShare!=="boolean")
      return null;
    ids.add(member.id);
    if(member.isSelf===true)selfCount++;
    normalized.push([member.id,member.card.rosterShare]);
  }
  if(selfCount!==1)return null;
  // Use code-unit ordering so independent runtimes derive the same context
  // without locale-sensitive collation.
  normalized.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
  const source=JSON.stringify({version:1,aid,membershipVersion,members:normalized});
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(source)));
  const hex=[...digest].map(byte=>byte.toString(16).padStart(2,"0")).join("");
  return accountLinkTag(secret,"member-context",hex);
}

export async function memberBindingTag(secret,contextTag,memberId){
  if(!validAccountLinkTag(contextTag)||typeof memberId!=="string"||
     !memberId||memberId.length>256)return null;
  return accountLinkTag(secret,"member-id-v2",contextTag+":"+memberId);
}
