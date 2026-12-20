// Character facts come from the shared Codex chronology and current team recommendations.
const modes = new Map([
  ["raid","raid"],["raids","raid"],["guerre","war"],["war","war"],
  ["battleworld","battleworld"],["epreuve cosmique","crucible"],["epreuve","crucible"],["crucible","crucible"],
  ["arene","arena"],["arena","arena"],["arene dimensionnelle","dimensionArena"],
  ["dimension arena","dimensionArena"]
]);
const fold=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const nowDate=()=>new Date().toISOString().slice(0,10);
const monthPattern=/^(\d{4})-(0[1-9]|1[0-2])$/;
const dayPattern=/^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export function strategicAgeMonths(record,now=new Date()){
  if(!record||!monthPattern.test(record.month||"")||!Number.isFinite(+now))return null;
  const [year,month]=record.month.split("-").map(Number);
  const delta=(now.getUTCFullYear()-year)*12+now.getUTCMonth()+1-month;
  if(delta<0)return null;
  if(!dayPattern.test(record.date||"")||!record.date.startsWith(record.month))return delta;
  const [y,m,d]=record.date.split("-").map(Number);
  const date=new Date(Date.UTC(y,m-1,d));
  if(date.getUTCMonth()!==m-1||date.getUTCDate()!==d||date>now)return null;
  const anniversary=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),
    Math.min(d,new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,0)).getUTCDate())));
  const previous=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,
    Math.min(d,new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),0)).getUTCDate())));
  const next=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,
    Math.min(d,new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+2,0)).getUTCDate())));
  const [whole,start,end]=now>=anniversary?[delta,anniversary,next]:[delta-1,previous,anniversary];
  return Math.max(0,whole+(+now-start)/(end-start));
}

export function buildStrategicProfiles(history,teams,policy,capabilities=null,replacements=null){
  const profiles=new Map(),dates=new Map();
  const addDate=(id,row,kind)=>{
    if(typeof id!=="string"||!monthPattern.test(row?.month||""))return;
    const value={month:row.month,...(dayPattern.test(row.date||"")?{date:row.date}:{}),
      kind,observed:Boolean(row.observedAt||/observed|observation/.test(row.dateConfidence||"")||row.confidence==="automated_observation")};
    const old=dates.get(id);
    if(!old||kind==="rework"&&old.kind!=="rework"||kind===old.kind&&
      (value.month>old.month||value.month===old.month&&(value.date||"")>(old.date||"")))dates.set(id,value);
  };
  for(const year of Object.values(history?.years||{})){
    for(const row of year.individualReleases||[])addDate(row.characterId,row,"release");
    for(const row of year.individualReworks||[])addDate(row.characterId,row,"rework");
    for(const event of year.teamEvents||[]){
      for(const row of event.characterReleases||[])addDate(row.characterId,row,"release");
      for(const row of event.reworks||[])addDate(row.characterId,row,"rework");
    }
  }
  for(const row of teams?.items||[]){
    const mode=modes.get(fold(row.mode));
    if(row.active!==true||!mode||!Object.hasOwn(policy?.modeCoefficients||{},mode))continue;
    for(const id of new Set([...(row.fixed_characters||[]),...(row.core_characters||[])])){
      if(typeof id!=="string"||!id)continue;
      if(!profiles.has(id))profiles.set(id,{date:dates.get(id)||null,modes:[]});
      const p=profiles.get(id);
      if(!p.modes.some(item=>item.mode===mode&&item.team===row.team_name))
        p.modes.push({mode,team:row.team_name});
    }
  }
  // Current Codex mechanics provide a fallback signal when no current team is documented.
  for(const [id,labels] of Object.entries(capabilities?.characters||{})){
    if(profiles.has(id)||!Array.isArray(labels))continue;
    const explicit=[...new Set(labels.map(label=>modes.get(fold(label))).filter(Boolean))];
    if(explicit.length)profiles.set(id,{date:dates.get(id)||null,modes:explicit.map(mode=>({mode,source:"codex"}))});
  }
  // Scoped rotations do not establish obsolescence in every raid or mode.
  for(const row of [...(replacements?.modeReplacements||[]),
    ...Object.values(history?.years||{}).flatMap(year=>year.modeReplacements||[])]){
    if(row.evidence!=="official"||!row.sourceIds?.length||!row.teamName)continue;
    const mode=modes.get(fold(row.mode));
    if(!mode)continue;
    for(const [id,profile] of profiles){
      if(row.characterIds&&!row.characterIds.includes(id))continue;
      if(row.scopeId){
        profile.scopedReplacements ||= [];
        profile.scopedReplacements.push({...row,mode});
      }else if(!row.effectiveDate||row.effectiveDate<=nowDate()){
        profile.modes=profile.modes.filter(item=>item.mode!==mode||item.team!==row.teamName);
      }
    }
  }
  return profiles;
}

export function strategicRelevance(profile,policy,now=new Date(),contexts={}){
  const age=strategicAgeMonths(profile?.date,now);
  if(age===null||!profile?.modes?.length||profile?.date?.observed)
    return {score:null,reason:null,mode:null,age,observed:Boolean(profile?.date?.observed)};
  const duration=policy?.strategicMonths;
  if(!(duration>0))return {score:null,reason:null,mode:null,age};
  const candidates=profile.modes.filter(row=>Number.isFinite(policy.modeCoefficients?.[row.mode])&&
    !(profile.scopedReplacements||[]).some(replacement=>replacement.mode===row.mode&&
      replacement.teamName===row.team&&contexts[row.mode]===replacement.scopeId&&
      (!replacement.effectiveDate||replacement.effectiveDate<=now.toISOString().slice(0,10))))
    .map(row=>({...row,score:policy.modeCoefficients[row.mode]*Math.max(0,1-age/duration)}))
    .sort((a,b)=>b.score-a.score||a.mode.localeCompare(b.mode));
  if(!candidates.length)return {score:null,reason:null,mode:null,age};
  const best=candidates[0],labels={raid:"Raid",war:"Guerre",battleworld:"Battleworld",
    crucible:"Épreuve cosmique",arena:"Arène",dimensionArena:"Arène dimensionnelle"};
  const reason=best.score===0?null:profile.date.kind==="rework"?"Personnage récemment retravaillé":
    best.source==="codex"?"Capacité liée au mode "+labels[best.mode]:"Personnage récent de "+labels[best.mode];
  return {score:best.score,mode:best.mode,age,reason,precision:profile.date.date?"day":"month",observed:profile.date.observed};
}

export function resourcePressure(costs,stock){
  let pressure=0;
  const totals=new Map();
  for(const item of costs||[]){
    if(!item?.resource||!Number.isSafeInteger(item.quantity)||item.quantity<0)return null;
    totals.set(item.resource,(totals.get(item.resource)||0)+item.quantity);
  }
  for(const [id,quantity] of totals){
    if(!quantity)continue;
    const available=stock?.[id];
    if(!Number.isSafeInteger(available)||available<=0)return null;
    pressure=Math.max(pressure,quantity/available);
  }
  return pressure;
}

export function strategicEconomicScore(strategic,pressure,reference,coefficient=5){
  if(!Number.isFinite(strategic)||!Number.isFinite(pressure)||pressure<=0||
    !Number.isFinite(reference)||reference<=0||!Number.isFinite(coefficient))return null;
  return strategic+coefficient*Math.log2(reference/pressure);
}
