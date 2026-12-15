// Synchronized counterpart of Keryas777/msf/docs/evenements.js
// (source blob f4dd7a75a2102f49f91ef54d6621a6107e269510).
// Update this module and its parity fixture whenever the public rules change.
const GAME_GROUPS=[
  {key:"phases",label:"Phases",icon:"📋"},
  {key:"command",label:"Poste de commandement",icon:"🛡️"},
  {key:"events",label:"Événements",icon:"⚔️"}
];
const NON_EVENT_TYPES=new Set(["raid","raidSeason","warSeason","strikePass","battlePass","blitz","donation","info"]);
const MAX_TEMPORARY_CAMPAIGN_DAYS=35;
const ONBOARDING_MILESTONES=new Set([
  "first s.t.r.i.k.e.","second s.t.r.i.k.e.","third s.t.r.i.k.e.","s.t.r.i.k.e. back",
  "s.t.r.i.k.e. : premier assaut","deuxieme s.t.r.i.k.e.","s.t.r.i.k.e. : troisieme assaut","coup du s.t.r.i.k.e."
]);
const strip=value=>String(value??"").replace(/<[^>]*>/g,"").replace(/\s+/g," ").trim();
const cleanImage=url=>typeof url==="string"&&/^https:\/\/assets\.marvelstrikeforce\.com\/(?:key_art|imgs)\/[\w.%-]+\.(?:png|jpg|jpeg|webp)$/i.test(url)?url:"";
const eventNameKey=value=>strip(value).normalize("NFD").replace(/[\u0300-\u036f]/g,"")
  .replace(/[’‘]/g,"'").toLocaleLowerCase("fr");
const commandNameKey=value=>strip(value).toLocaleLowerCase("en");
const category=(event,time)=>event.startTime*1000>time?"future":event.endTime*1000<=time?"past":"current";
const secondary=event=>Array.isArray(event.locationHints)&&(event.locationHints.includes("lohub_feeder")||event.locationHints.includes("mercy_orb"));
const hintsOf=event=>Array.isArray(event?.locationHints)?event.locationHints.filter(hint=>typeof hint==="string"):[];
function passFeederIds(events){
  const names=(Array.isArray(events)?events:[]).filter(event=>["battlePass","strikePass"].includes(event?.type))
    .map(event=>strip(event?.name)).filter(Boolean);
  return new Set((Array.isArray(events)?events:[]).filter(event=>hintsOf(event).includes("lohub_feeder")&&
    names.some(name=>strip(event?.name).startsWith(name))).map(event=>String(event.id)));
}

function isCalendarEvent(event){
  if(!event||typeof event!=="object"||NON_EVENT_TYPES.has(event.type))return false;
  if(event.type==="episodic")return event.episodic?.type==="eventCampaign";
  if(event.type==="pickYourPoison")return true;
  if(event.type!=="milestone")return false;
  const name=eventNameKey(event.name);
  if(ONBOARDING_MILESTONES.has(name))return false;
  return !/(?:battle\s*pass|strike\s*pass|s\.t\.r\.i\.k\.e\.\s*pass)/i.test(event.name||"");
}
function calendarTierKey(event){
  const family=eventNameKey(event.name).replace(/\s*:\s*[ivxlcdm]+$/i,"");
  return [event.type,event.startTime,event.endTime,eventNameKey(event.subName),family].join("|");
}
function isTierCollection(event,events){
  if(event.type!=="milestone")return false;
  const key=calendarTierKey(event),family=events.filter(other=>other.type==="milestone"&&calendarTierKey(other)===key);
  return family.length>=3&&family.some(other=>/:\s*[ivxlcdm]+$/i.test(strip(other.name)));
}
function isLegacyTrial(event){
  const brackets=event.pickYourPoison?.brackets;
  if(Array.isArray(brackets)&&brackets.length>1)return true;
  const image=cleanImage(event.cardArt).split("/").pop()||"";
  return /(?:^Scourge_|_Scourge_)/i.test(image)&&!/Breaker/i.test(image);
}
function calendarGroup(event,events){
  const hints=hintsOf(event);
  if(event.type==="milestone"){
    const name=eventNameKey(event.name);
    if(ONBOARDING_MILESTONES.has(name)||/(?:battle\s*pass|strike\s*pass|s\.t\.r\.i\.k\.e\.\s*pass)/i.test(event.name||""))return null;
    if(hints.includes("lohub_wrapper"))return "command";
    if(hints.includes("lohub_feeder"))return null;
    if(hints.length||!strip(event.name)||isTierCollection(event,events))return null;
    return cleanImage(event.cardArt)&&cleanImage(event.popupArt)?"phases":null;
  }
  if(event.type==="pickYourPoison")return cleanImage(event.cardArt)&&!isLegacyTrial(event)?"events":null;
  if(event.type==="episodic"&&event.episodic?.type==="eventCampaign"&&
    Array.isArray(event.episodic.ids)&&event.episodic.ids.length&&
    event.endTime-event.startTime<=MAX_TEMPORARY_CAMPAIGN_DAYS*86400&&strip(event.name))return "events";
  return null;
}
function collapseCurrentEvents(items){
  const tierKeys=new Set(items.filter(event=>event.type==="milestone"&&!secondary(event)&&
    /:\s*[ivxlcdm]+$/i.test(strip(event.name))).map(calendarTierKey));
  const groups=new Map();
  for(const event of items){
    let kind="",key="id:"+event.id;
    if(event.type==="milestone"&&!secondary(event)&&tierKeys.has(calendarTierKey(event))){kind="tiers";key="tiers:"+calendarTierKey(event);}
    else if(event.type==="episodic"&&Array.isArray(event.episodic?.ids)&&event.episodic.ids.length){
      kind="editions";key="campaign:"+JSON.stringify([eventNameKey(event.name),eventNameKey(event.subName),event.episodic.type,[...event.episodic.ids].sort()]);
    }
    let group=groups.get(key);
    if(!group){groups.set(key,{event,kind,variants:[event]});continue;}
    group.variants.push(event);
    if((kind==="tiers"&&!/:\s*[ivxlcdm]+$/i.test(strip(event.name)))||
      (kind==="editions"&&event.startTime>group.event.startTime))group.event=event;
  }
  return [...groups.values()].map(group=>group.variants.length>1?
    {...group.event,calendarVariantKind:group.kind,calendarVariants:group.variants}:group.event);
}
function validSnapshot(data){
  return Array.isArray(data?.events)&&data.events.length>0&&data.events.length<=1000&&
    new Set(data.events.map(event=>event?.id)).size===data.events.length&&
    data.events.every(event=>event&&typeof event.id==="string"&&Number.isFinite(event.startTime)&&
      Number.isFinite(event.endTime)&&event.endTime>event.startTime&&typeof event.type==="string");
}
function foldedCommandCenterFeederIds(events){
  const list=Array.isArray(events)?events:[],folded=new Set();
  for(const wrapper of list.filter(event=>hintsOf(event).includes("lohub_wrapper"))){
    const name=commandNameKey(wrapper.name),start=Number(wrapper.startTime),end=Number(wrapper.endTime);
    if(!name||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)continue;
    for(const feeder of list){
      if(!hintsOf(feeder).includes("lohub_feeder")||String(feeder.id)===String(wrapper.id)||commandNameKey(feeder.name)!==name)continue;
      const feederStart=Number(feeder.startTime),feederEnd=Number(feeder.endTime);
      if(Number.isFinite(feederStart)&&Number.isFinite(feederEnd)&&feederEnd>feederStart&&
        feederStart>=start-3600&&feederEnd<=end+3600)folded.add(String(feeder.id));
    }
  }
  return folded;
}
export function installCalendarSnapshot(data){
  if(!validSnapshot(data))throw new Error("Catalogue d’événements LoSP invalide");
  const events=data.events.filter(event=>isCalendarEvent(event)),allIds=new Set(data.events.map(event=>event.id));
  const selection=data.objectiveEligibility,checked=Date.parse(selection?.observedAt||""),published=Date.parse(data.updatedAt||"");
  const eligible=selection?.source==="scopely-player-level110-reference"&&selection.bracket==="85_and_up"&&
    Array.isArray(selection.eligibleEventIds)&&selection.eligibleEventIds.length>0&&
    selection.eligibleEventIds.every(id=>typeof id==="string"&&allIds.has(id))&&
    new Set(selection.eligibleEventIds).size===selection.eligibleEventIds.length&&
    Number.isFinite(checked)&&Number.isFinite(published)&&Math.abs(checked-published)<10*60000;
  return {events,eligibleEventIds:eligible?new Set(selection.eligibleEventIds):null,updatedAt:data.updatedAt||null,
    pages:data.pages??null,localizationStatus:data.localizationStatus||null};
}
const finite=value=>typeof value==="number"&&Number.isFinite(value)&&value>=0;
function playerCompletion(event){
  const milestones=[event?.milestone,event?.[event?.type],event?.blitz,event?.pickYourPoison].filter(item=>item&&typeof item==="object");
  const brackets=[...(Array.isArray(event?.brackets)?event.brackets:[]),...milestones.flatMap(item=>Array.isArray(item.brackets)?item.brackets:[])];
  const progress=brackets.map(bracket=>bracket?.objective?.progress||bracket?.objective?.contribution)
    .find(value=>value&&typeof value==="object")||null;
  const hasClaims=Array.isArray(progress?.claimableTiers)||Array.isArray(progress?.claimableTiersPremium);
  if((progress?.claimableTiers||[]).length||(progress?.claimableTiersPremium||[]).length)return false;
  let completed=null;
  if(finite(progress?.points)&&finite(progress?.goal)&&progress.goal>0)completed=progress.points>=progress.goal;
  else if(finite(progress?.goalTier)&&finite(progress?.completedTier))completed=progress.completedTier+(finite(progress?.completionOffset)?progress.completionOffset:0)>=progress.goalTier;
  const lines=Array.isArray(event?.milestone?.scoring?.cappedScorings)?event.milestone.scoring.cappedScorings:
    Array.isArray(event?.[event?.type]?.scoring?.cappedScorings)?event[event.type].scoring.cappedScorings:[];
  if(lines.length){
    const lineStates=lines.map(line=>finite(line?.cap)&&line.cap>0&&finite(line?.soFar)?line.soFar>=line.cap:null);
    if(lineStates.every(value=>value===true))completed=true;
    else if(lineStates.some(value=>value===false))completed=false;
    else if(lineStates.some(value=>value===null)&&completed!==false)completed=null;
  }
  return completed===true&&hasClaims?true:completed===false?false:null;
}
export function currentCalendarGroups(events,eligibleEventIds=null,now=Date.now(),filter="current"){
  const list=(Array.isArray(events)?events:[]).filter(isCalendarEvent),foldedFeeders=foldedCommandCenterFeederIds(list);
  const selected=list.filter(event=>{
    const status=category(event,now);
    const matches=filter==="all"||(filter==="upcoming"&&status==="future")||(filter==="past"&&status==="past")||(filter==="current"&&status==="current");
    return matches&&!foldedFeeders.has(String(event.id))&&calendarGroup(event,list)&&
      (!eligibleEventIds||!hintsOf(event).includes("lohub_wrapper")||eligibleEventIds.has(event.id));
  });
  const current=collapseCurrentEvents(selected).map(event=>({...event,calendarStatus:category(event,now),completed:playerCompletion(event)}));
  const rank=event=>GAME_GROUPS.findIndex(group=>group.key===calendarGroup(event,events));
  const title=event=>strip(event.name)||"Événement sans titre";
  current.sort((a,b)=>{
    const groupOrder=rank(a)-rank(b);if(groupOrder)return groupOrder;
    const completedOrder=Number(a.completed===true)-Number(b.completed===true);if(completedOrder)return completedOrder;
    if(calendarGroup(a,events)==="events"){
      const byName=title(a).localeCompare(title(b),"fr",{sensitivity:"base"});if(byName)return byName;
    }
    const timeA=a.calendarStatus==="future"?a.startTime*1000-now:a.endTime*1000-now;
    const timeB=b.calendarStatus==="future"?b.startTime*1000-now:b.endTime*1000-now;
    return timeA-timeB||title(a).localeCompare(title(b),"fr");
  });
  return Object.fromEntries(GAME_GROUPS.map(group=>[group.key,current.filter(event=>calendarGroup(event,events)===group.key)]));
}
export function mergeCalendarEvent(catalogEvent,personalEvent){
  if(!personalEvent)return catalogEvent;
  const merge=(catalog,personal)=>{
    if(!catalog||typeof catalog!=="object"||Array.isArray(catalog)||!personal||typeof personal!=="object"||Array.isArray(personal))return personal??catalog;
    const result={...catalog};
    for(const [key,value] of Object.entries(personal)){
      if(value&&typeof value==="object"&&!Array.isArray(value)&&catalog[key]&&typeof catalog[key]==="object"&&!Array.isArray(catalog[key]))result[key]=merge(catalog[key],value);
      else result[key]=value;
    }
    return result;
  };
  const result=merge(catalogEvent,personalEvent);
  // Calendar membership and presentation metadata remain owned by the LoSP
  // snapshot. Personal responses only enrich progress, scoring, and rewards.
  for(const key of ["id","name","type","startTime","endTime","subName","cardArt","popupArt","hubArt","icon","locationHints"])
    if(Object.hasOwn(catalogEvent,key))result[key]=catalogEvent[key];
  if(catalogEvent.episodic&&result.episodic&&typeof catalogEvent.episodic==="object"&&typeof result.episodic==="object"){
    result.episodic={...result.episodic};
    for(const key of ["type","ids"])if(catalogEvent.episodic[key]!=null)result.episodic[key]=catalogEvent.episodic[key];
  }
  return result;
}
export function enrichCalendarEvents(catalogEvents,personalEvents){
  const personalById=new Map((Array.isArray(personalEvents)?personalEvents:[])
    .filter(event=>event&&event.id!=null).map(event=>[String(event.id),event]));
  return (Array.isArray(catalogEvents)?catalogEvents:[]).map(event=>
    mergeCalendarEvent(event,personalById.get(String(event.id))));
}
export const calendarGroups=GAME_GROUPS;
export const calendarInternals={isCalendarEvent,calendarGroup,collapseCurrentEvents,passFeederIds,playerCompletion,secondary,calendarTierKey,validSnapshot,isLegacyTrial,isTierCollection};
