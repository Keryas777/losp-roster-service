// Short-lived account-to-snapshot bindings. Values are keyed HMACs only;
// raw captain session keys and Scopely member IDs never enter these records.
const HEX_SECRET=/^[a-f0-9]{64}$/i;
const HEX_TAG=/^[a-f0-9]{64}$/;
const encoder=new TextEncoder();
const SALT=encoder.encode("LoSP Roster Service account-link v1");
const PURPOSES=new Set(["collector-session","member-id"]);

function fromHex(value){
  return Uint8Array.from(value.match(/../g),part=>parseInt(part,16));
}

export function validAccountLinkTag(value){
  return typeof value==="string"&&HEX_TAG.test(value);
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
