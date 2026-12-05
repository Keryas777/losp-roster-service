// Read-only private projection of COMPLETE approved guest roster snapshots.
// The static WebApp never receives Scopely IDs, tokens, raw R2 keys or other tenants.
import {readGuestApprovals} from "./guest-alliance-approvals.js";
import {readApproval} from "./roster-sync-preflight.js";
import {headers,verifiedDiscord,selectApproved} from "./secure-guest-arena-history.js";
import {accountLinkTagger,validAccountLinkTag} from "./account-link-provenance.js";

const PREFIX="roster-batches/v1/";
const KEY=/^[a-z][a-z0-9-]{1,63}$/;
const FP=/^[a-f0-9]{64}$/;
const RUN=/^[a-f0-9-]{36}$/;
const DAY=86400000;
const MAX_OBJECT=3100000,MAX_RECEIPT=40000,MAX_RESULT=9000000;
const MAX_MEMBERS=40; // Safe R2 read budget per Worker Free invocation, not a Scopely quota.
const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const int=n=>Number.isSafeInteger(n)&&n>=0;
const date=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))?Date.parse(v):NaN;
const key=s=>String(s||"").trim().normalize("NFD")
  .replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
const cleanName=s=>String(s||"").replace(/<#[0-9a-fA-F]{6}>/g,"").trim();
const reply=(req,value,status=200)=>Response.json(value,{status,headers:headers(req)});

function memberBindingsValid(manifest){
  if(manifest.memberBindings===undefined)return true; // legacy snapshot
  if(!Array.isArray(manifest.memberBindings)||
     manifest.memberBindings.length!==manifest.total||
     manifest.memberBindings.length>MAX_MEMBERS)return false;
  const tags=new Set();
  for(let index=0;index<manifest.coMembers;index++){
    const binding=manifest.memberBindings[index];
    if(!obj(binding)||binding.index!==index||!validAccountLinkTag(binding.tag)||
       tags.has(binding.tag))return false;
    tags.add(binding.tag);
  }
  const self=manifest.memberBindings[manifest.coMembers];
  return obj(self)&&self.index==="self"&&validAccountLinkTag(self.tag)&&
    !tags.has(self.tag);
}

async function read(bucket,path,limit){
  const found=await bucket.get(path);
  if(!found)return null;
  if(Number.isSafeInteger(found.size)&&found.size>limit)
    throw Error("oversized-archive");
  const raw=await found.text();
  if(raw.length>limit)throw Error("oversized-archive");
  return JSON.parse(raw);
}
function manifestValid(m,fp,now){
  if(!obj(m)||m.version!==1||m.fingerprint!==fp||
     !RUN.test(m.runId||"")||!FP.test(m.membershipDigest||"")||
     m.includesPersonal!==true||!int(m.coMembers)||
     !int(m.total)||m.total!==m.coMembers+1||m.total<1||
     m.total>MAX_MEMBERS||!int(m.observedMembers)||
     m.observedMembers<m.total||m.observedMembers>100||
     !Number.isFinite(date(m.capturedAt))||
     date(m.capturedAt)>now||date(m.capturedAt)<now-7*DAY||
     !(date(m.expiresAt)>now)||date(m.expiresAt)<=date(m.capturedAt)||
     (m.collectorSessionTag!==undefined&&
       !validAccountLinkTag(m.collectorSessionTag))||!memberBindingsValid(m))
    return false;
  const omitted=m.observedMembers-m.total;
  if(m.coverage===undefined)return omitted===0&&m.notSharedCount===undefined;
  if(m.coverage==="all-members")return omitted===0&&m.notSharedCount===0;
  return m.coverage==="authorized-only"&&omitted>0&&
    int(m.notSharedCount)&&m.notSharedCount===omitted;
}
function isoProjection(raw){
  let isoMax=int(raw.isoMax)?raw.isoMax:null;
  let isoClass=null,isoColor=null;
  if(typeof raw.iso8==="string"){
    const csv=raw.iso8.split(",");
    if(csv.length>=8&&csv.length<=12){
      const candidate=csv[6].trim().toLowerCase();
      const levels=csv.slice(7).map(s=>s.trim());
      if(["striker","fortifier","healer","skirmisher","raider"].includes(candidate)&&
        levels.length&&levels.every(v=>/^\d+$/.test(v)&&int(Number(v)))){
        isoClass=candidate;
        isoMax=Math.max(isoMax??0,...levels.map(Number));
      }
    }
  }else if(obj(raw.iso8)){
    const candidate=String(raw.iso8.activeClass||raw.iso8.class||"").toLowerCase();
    if(["striker","fortifier","healer","skirmisher","raider"].includes(candidate))
      isoClass=candidate;
    const color=String(raw.iso8.matrixColor||"").toLowerCase();
    if(["green","blue","purple","orange"].includes(color))isoColor=color;
  }
  return {isoMax,isoClass,isoColor};
}
function projectCharacter(raw){
  if(!obj(raw)||typeof raw.id!=="string"||
     !/^[A-Za-z0-9:_-]{1,180}$/.test(raw.id)||!int(raw.power))
    throw Error("invalid-character");
  const id=key(raw.id);
  if(!id)throw Error("invalid-character-id");
  const value={power:raw.power};
  for(const [field,candidate] of [
    ["level",raw.level],["gear",raw.gearTier??raw.gear],
    ["yellowStars",raw.activeYellow??raw.yellowStars]
  ])if(int(candidate))value[field]=candidate;
  const reds=raw.activeRed??raw.redStars;
  if(int(reds))value.redStars=Math.min(7,reds);
  const diamonds=raw.activeRed===undefined?raw.diamonds:
    (int(raw.activeRed)?Math.max(0,raw.activeRed-7):null);
  if(int(diamonds))value.diamonds=diamonds;
  const abilities={};
  for(const kind of ["basic","special","ultimate","passive"])
    if(int(raw[kind]))abilities[kind]=raw[kind];
  if(Object.keys(abilities).length)value.abilities=abilities;
  const iso=isoProjection(raw);
  if(iso.isoMax!==null)value.isoMax=iso.isoMax;
  const isoData={};
  if(iso.isoClass)isoData.isoClass=iso.isoClass;
  if(iso.isoColor)isoData.isoColor=iso.isoColor;
  return {id,value,iso:isoData};
}
function projectMember(row,fp,manifest,index,now){
  const self=index==="self";
  if(!obj(row)||row.version!==1||row.allianceFingerprint!==fp||
     row.runId!==manifest.runId||row.memberIndex!==index||
     row.kind!==(self?"private-staged-personal-roster":"private-staged-microbatch")||
     typeof row.name!=="string"||row.name.length>140||
     !key(cleanName(row.name))||
     typeof row.volatileMemberId!=="string"||
     !row.volatileMemberId||row.volatileMemberId.length>256||
     !Array.isArray(row.characters)||row.characters.length<1||
     row.characters.length>800||date(row.expiresAt)!==date(manifest.expiresAt)||
     !Number.isFinite(date(row.capturedAt))||
     date(row.capturedAt)>date(manifest.capturedAt)||
     date(row.capturedAt)>now||date(row.expiresAt)<=now)
    throw Error("invalid-member");
  const chars={},iso={};
  for(const raw of row.characters){
    const c=projectCharacter(raw);
    if(Object.hasOwn(chars,c.id))throw Error("duplicate-character");
    chars[c.id]=c.value;
    if(Object.keys(c.iso).length)iso[c.id]=c.iso;
  }
  return {player:cleanName(row.name),chars,iso,
    // Never include volatileMemberId in any browser response.
    _privateId:row.volatileMemberId};
}

// Owner-only planner projection. It reads exactly the scheduler's self record,
// validates it with the same rules as the alliance projection, and never reads
// another member's roster.
export async function projectPersonalRoster(bucket,fp,now=Date.now(),binding={}){
  if(!bucket?.get||!FP.test(fp||""))return {status:"unavailable"};
  if(!obj(binding))binding={};
  const root=PREFIX+fp+"/";
  let manifest;
  try{manifest=await read(bucket,root+"latest-complete.json",MAX_RECEIPT);}
  catch{return {status:"invalid-manifest"};}
  if(!manifest)return {status:"not-collected"};
  if(!manifestValid(manifest,fp,now))return {status:"no-valid-snapshot"};
  let row;
  try{row=await read(bucket,root+manifest.runId+"/member-self.json",MAX_OBJECT);}
  catch{return {status:"invalid-self-roster"};}
  if(!row)return {status:"self-roster-missing"};
  try{projectMember(row,fp,manifest,"self",now);}
  catch{return {status:"invalid-self-roster"};}
  const manifestTag=manifest.collectorSessionTag||null;

  // Preferred proof: this exact durable OAuth session supplied the self
  // roster during the same completed run. It is independent of the mutable
  // account-selection hint used by the collector.
  let selected=row;
  const directOwner=validAccountLinkTag(binding.sessionTag)&&
    manifestTag===binding.sessionTag;
  if(!directOwner){
    const memberTag=validAccountLinkTag(binding.memberTag)?binding.memberTag:null;
    const secret=typeof binding.secret==="string"?binding.secret:"";
    if(!memberTag)return {status:"account-link"};
    let tagMember;
    try{tagMember=await accountLinkTagger(secret,"member-id");}
    catch{return {status:"account-link"};}
    if(!tagMember)return {status:"account-link"};
    if(manifest.memberBindings){
      const matches=manifest.memberBindings.filter(item=>item.tag===memberTag);
      if(matches.length>1)return {status:"account-link-ambiguous"};
      if(matches.length!==1)return {status:"account-link"};
      const index=matches[0].index;
      if(index==="self")selected=row;
      else{
        try{
          selected=await read(bucket,root+manifest.runId+"/member-"+index+".json",MAX_OBJECT);
          if(!selected)return {status:"invalid-roster-snapshot"};
          projectMember(selected,fp,manifest,index,now);
        }catch{return {status:"invalid-roster-snapshot"};}
      }
      try{
        if(await tagMember(selected.volatileMemberId)!==memberTag)
          return {status:"invalid-roster-snapshot"};
      }catch{return {status:"account-link"};}
    }else{
      // Legacy complete snapshots have no bounded index. Search only their
      // already-consented rows, then fail closed on missing/corrupt or ambiguous data.
      const matches=[];
      try{
        if(await tagMember(row.volatileMemberId)===memberTag)
          matches.push(row);
      }catch{}
      for(let index=0;index<manifest.coMembers;index++){
        let candidate;
        try{
          candidate=await read(bucket,root+manifest.runId+"/member-"+index+".json",MAX_OBJECT);
          if(!candidate)throw Error("missing-member");
          projectMember(candidate,fp,manifest,index,now);
        }catch{return {status:"invalid-roster-snapshot"};}
        try{
          const candidateTag=await tagMember(candidate.volatileMemberId);
          if(candidateTag===memberTag)matches.push(candidate);
        }catch{return {status:"account-link"};}
      }
      if(matches.length>1)return {status:"account-link-ambiguous"};
      if(matches.length!==1)return {status:"account-link"};
      selected=matches[0];
    }
  }
  let current;
  try{current=await read(bucket,root+"latest-complete.json",MAX_RECEIPT);}
  catch{return {status:"snapshot-changed"};}
  if(!manifestValid(current,fp,now)||current.runId!==manifest.runId||
     current.membershipDigest!==manifest.membershipDigest||
     current.capturedAt!==manifest.capturedAt)
    return {status:"snapshot-changed"};
  return {status:"ok",capturedAt:selected.capturedAt,expiresAt:selected.expiresAt,
    asOf:typeof selected.asOf==="string"?selected.asOf:null,
    // Keep only fields consumed by the planner. Neither member IDs, HMACs,
    // names nor collector-session tags cross the Worker boundary.
    characters:selected.characters.map(raw=>{
      const character={id:raw.id,power:raw.power};
      for(const [target,candidate] of [["level",raw.level],
        ["gearTier",raw.gearTier??raw.gear],
        ["activeYellow",raw.activeYellow??raw.yellowStars],
        ["activeRed",raw.activeRed??raw.redStars],
        ["basic",raw.basic],["special",raw.special],
        ["ultimate",raw.ultimate],["passive",raw.passive]])
        if(int(candidate))character[target]=candidate;
      if(typeof raw.iso8==="string")character.iso8=raw.iso8;
      else if(obj(raw.iso8)){
        const iso8={};
        for(const key of ["active","activeClass","class","matrixColor",
          "raider","striker","fortifier","healer","skirmisher"])
          if(typeof raw.iso8[key]==="string"||int(raw.iso8[key]))iso8[key]=raw.iso8[key];
        if(Object.keys(iso8).length)character.iso8=iso8;
      }
      return character;
    })};
}

export async function projectAlliance(bucket,fp,alliance,now){
  const root=PREFIX+fp+"/";
  const m=await read(bucket,root+"latest-complete.json",MAX_RECEIPT);
  if(!m)return {alliance,state:"not-collected",rosters:[]};
  if(!manifestValid(m,fp,now))return {alliance,state:"no-valid-snapshot",rosters:[]};
  const roster=[],ids=new Set(),names=new Set();
  for(let start=0;start<m.total;start+=4){
    const indices=Array.from({length:Math.min(4,m.total-start)},(_,i)=>start+i);
    const members=await Promise.all(indices.map(i=>{
      const index=i===m.coMembers?"self":i;
      const path=root+m.runId+"/member-"+index+".json";
      return read(bucket,path,MAX_OBJECT).then(record=>
        record?projectMember(record,fp,m,index,now):null);
    }));
    for(const p of members){
      if(!p)throw Error("incomplete-roster");
      const name=key(p.player);
      if(names.has(name)||ids.has(p._privateId))
        throw Error("ambiguous-member");
      names.add(name);ids.add(p._privateId);
      const {_privateId,...publicPlayer}=p;
      roster.push({...publicPlayer,alliance});
    }
  }
  // A newer collection must not change the pointer during this projection.
  const final=await read(bucket,root+"latest-complete.json",MAX_RECEIPT);
  if(!manifestValid(final,fp,now)||final.runId!==m.runId||
     final.membershipDigest!==m.membershipDigest||
     final.capturedAt!==m.capturedAt)
    throw Error("snapshot-changed");
  return {alliance,state:"complete",capturedAt:m.capturedAt,rosters:roster};
}

export async function secureGuestRosters(request,env,now=Date.now(),fetchImpl=fetch){
  if(request.method==="OPTIONS")
    return new Response(null,{status:request.headers.get("Origin")===
      "https://keryas777.github.io"?204:403,headers:headers(request)});
  if(request.method!=="GET")
    return reply(request,{status:"method-not-allowed"},405);
  if(request.headers.get("Origin")&&request.headers.get("Origin")!==
      "https://keryas777.github.io")
    return reply(request,{status:"forbidden-origin"},403);
  const params=new URL(request.url).searchParams;
  const keys=[...params.keys()];
  if(keys.length!==1||keys[0]!=="alliance"||
     params.getAll("alliance").length!==1||
     !KEY.test(params.get("alliance")||""))
    return reply(request,{status:"invalid-query"},400);
  if(!Number.isFinite(now)||!env?.CAPTAIN_BUCKET?.get||
     !env?.LOSP_AUTH?.fetch)
    return reply(request,{status:"unavailable"},503);
  const verifiedFetch=fetchImpl===fetch?
    (...args)=>env.LOSP_AUTH.fetch(...args):fetchImpl;
  const auth=await verifiedDiscord(request,verifiedFetch);
  if(auth.status!=="ok")
    return reply(request,{status:auth.status},
      auth.status==="unauthorized"?401:503);
  const alliance=params.get("alliance");
  if(!auth.allowed.has(alliance))
    return reply(request,{status:"forbidden"},403);
  try{
    const [guest,losp]=await Promise.all([
      readGuestApprovals(env),readApproval(env)]);
    const approved=selectApproved(guest,losp,[alliance]);
    if(!approved)return reply(request,
      {status:"alliance-not-bound-or-not-approved"},409);
    const projection=await projectAlliance(env.CAPTAIN_BUCKET,
      approved[0].fingerprint,alliance,now);
    const payload={status:"ok",version:1,kind:"authorized-guest-rosters",
      alliance:projection.alliance,state:projection.state,
      ...(projection.capturedAt?{capturedAt:projection.capturedAt}:{}),
      rosters:projection.rosters};
    if(JSON.stringify(payload).length>MAX_RESULT)
      throw Error("oversized-projection");
    return reply(request,payload);
  }catch{
    return reply(request,{status:"unavailable"},503);
  }
}
