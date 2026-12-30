// Combat descriptions are used only when structured provider conditions are absent.
const clean=s=>String(s||"").replace(/<[^>]*>/g,"").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
  .replace(/[’‘]/g,"'").replace(/\s+/g," ").trim().toLowerCase();
export const combatNameKey=clean;
const modes=[
  ["crucible",/\b(?:cosmic crucible|crucible|epreuve cosmique)\b/],
  ["war",/\b(?:alliance war|war|guerre(?: d'alliances?)?)\b/],
  ["blitz",/\b(?:blitz|choc)\b/],["raid",/\braids?\b/],
  ["dimensionArena",/\b(?:dimensional arena|dimension arena|arene dimensionnelle)\b/],["rta",/\b(?:rta|arene en temps reel)\b/],
  ["arena",/\b(?:arena|arene)\b(?! dimensionnelle| en temps reel)/],["battleworld",/\bbattleworld\b/],
  ["dangerRoom",/\b(?:danger room|salle des dangers)\b/],["countdownGroel",/\b(?:countdown to groel|groel countdown|compte a rebours de groel)\b/],["campaign",/\b(?:campaign|campagne)\b/]
];
const modeRequiresAvailability=mode=>["dimensionArena","dangerRoom","battleworld","countdownGroel"].includes(mode);
const modeUnit=mode=>mode==="countdownGroel"?"activity":null;
// French provider descriptions can be the only available language in archived events.
function frenchCombat(s){
  if(/^terminer une carte d'arene dimensionnelle[.!]?$/.test(s))
    return {kind:'mode',mode:'dimensionArena',modes:['dimensionArena'],requiresAvailability:true,unit:'card'};
  const requirementText=s.match(/\s+(?:au palier d'equipement|a)\s+(\d+)\s*(etoiles? jaunes?)?$/);
  const requirements={};
  const isoRequirement=s.match(/\s+(?:a l'?iso-?8|a iso-?8)\s+p(\d+)\s+niveau\s+(\d+)$/);
  if(isoRequirement){
    requirements.isoTier=Number(isoRequirement[1]);
    requirements.isoLevel=Number(isoRequirement[2]);
    s=s.slice(0,isoRequirement.index);
  }
  if(requirementText){
    requirements[requirementText[2]?"yellowStars":"gearTier"]=Number(requirementText[1]);
    s=s.slice(0,requirementText.index);
  }
  s=s.replace(/^jouer un combat avec /,"combattre avec ");
  const fight=s.match(/^(?:combattre|jouer)\s+(?:en\s+(.+?)\s+)?avec\s+(.+)$/);
  if(fight){
    const mode=fight[1]?modes.find(([,p])=>p.test(fight[1]))?.[0]:"any";
    if(!mode)return null;
    let name=fight[2],all=/^tous (?:les|ces) (?:personnages )?/.test(name);
    name=name.replace(/^tous (?:les|ces) (?:personnages )?/,"").replace(/^des personnages /,"")
      .replace(/^(?:le |la |les |l')/,"").trim();
    const trait=/^(?:des personnages|tous les personnages) /.test(fight[2]);
    return {kind:"fight",mode,modes:[mode],subject:{type:trait?"trait":"named",name,...(all?{all:true}:{})},requirements,
      ...(modeRequiresAvailability(mode)?{requiresAvailability:true}:{}),
      ...(modeUnit(mode)?{unit:modeUnit(mode)}:{unit:"combat"})};
  }
  if(/^defendre dans l'arene dimensionnelle$/.test(s))return {kind:"mode",mode:"dimensionArena",modes:["dimensionArena"],combatRole:"defense",requiresAvailability:true,unit:"defense"};
  if(/^(?:jouer|jouez) (?:au|a la|a l\x27) .+/.test(s)&&!modes.some(([,p])=>p.test(s)))
    return {kind:"activity",requiresAvailability:true,unit:"activity"};
  if(/^(?:combattre|jouer|jouez|combattez)\b/.test(s)){
    const found=modes.filter(([,p])=>p.test(s)).map(([m])=>m);
    if(found.length)return {kind:"mode",mode:found.length===1?found[0]:"multi",modes:found,
      ...(found.some(modeRequiresAvailability)?{requiresAvailability:true}:{}),
      ...(found.length===1?(modeUnit(found[0])?{unit:modeUnit(found[0])}:{unit:/^(?:combattre|combattez)\b/.test(s)?"combat":"activity"}):{})};
  }
  if(/^eliminer des vagues sur battleworld$/.test(s))return {kind:"mode",mode:"battleworld",modes:["battleworld"],unit:"wave",requiresAvailability:true};
  return null;
}
export function parseCombatDescription(text){
  const s=clean(text);
  const composite=s.match(/^(?:complete|finish|clear|terminer|terminez|finir|achever)\s+(?:the|la|le|l')?(.+?)\s+(?:to unlock|pour debloquer)\s+(.+?)\s+(?:and use (?:him|her|them|the character)|et l'utiliser)\s+(?:in (?:a )?battle|to fight|au combat)[.!]?$/);
  if(composite){
    const activity=composite[1].trim().replace(/^(?:the|la|le|l')\s*/,"");
    const characterName=composite[2].trim();
    if(activity&&characterName)return {kind:"fight",mode:"any",modes:["any"],subject:{type:"named",name:characterName},
      unit:"combat",unlockPrerequisite:{activity,characterName}};
  }
  const passage=s.match(/^(?:terminer|terminez|complete|finish)\s+(?:un|une|the|a|an)\s+(?:passage|run|round|stage)\s+(?:dans|in)\s+(.+)$/);
  if(passage){
    const mode=modes.find(([,pattern])=>pattern.test(passage[1]))?.[0];
    if(mode)return {kind:"mode",mode,modes:[mode],requiresAvailability:true,unit:"activity"};
  }
  if(/^complete (?:a|one) dimension arena map[.!]?$/.test(s))
    return {kind:'mode',mode:'dimensionArena',modes:['dimensionArena'],requiresAvailability:true,unit:'card'};
  if(/^defend(?:ing)? in (?:the )?dimensional arena[.!]?$/.test(s))
    return {kind:'mode',mode:'dimensionArena',modes:['dimensionArena'],combatRole:'defense',requiresAvailability:true,unit:'defense'};
  const modePlay=s.match(/^(participate in|play|fight|win) (?:a |one )?(battle|match|game) (?:in|on) (?:the )?(.+?)[.!]?$/);
  if(modePlay){
    const mode=modes.find(([,pattern])=>pattern.test(modePlay[3]))?.[0];
    if(mode)return {kind:'mode',mode,modes:[mode],requiresAvailability:modeRequiresAvailability(mode),
      unit:modePlay[1]==='win'?'victory':'combat',winRequired:modePlay[1]==='win'};
  }
  const directMode=s.match(/^(?:participate in|play|fight) (?:the )?(dimensional arena|danger room|battleworld|countdown to groel)[.!]?$/);
  if(directMode){
    const mode=modes.find(([,pattern])=>pattern.test(directMode[1]))?.[0];
    if(mode)return {kind:'mode',mode,modes:[mode],requiresAvailability:modeRequiresAvailability(mode),
      unit:modeUnit(mode)||'combat'};
  }
  const french=frenchCombat(s);if(french)return french;
  const isoFight=s.match(/^(?:play|fight|battle)\s+with\s+(.+?)\s+at\s+iso-?8\s+(?:p|tier\s*)(\d+)\s+(?:level|lvl)\s*(\d+)[.!]?$/);
  if(isoFight)return {kind:"fight",mode:"any",modes:["any"],
    subject:{type:"named",name:isoFight[1].trim()},requirements:{isoTier:Number(isoFight[2]),isoLevel:Number(isoFight[3])}};
  // Only accept an explicit action and a recognized mode.
  const verb=s.match(/^(?:use|utiliser|utilisez|fight with|battle with|combat avec|combattre avec|win (?:a |the )?battles? with)\s+(.+)$/);
  if(!verb)return null;
  let body=verb[1],mode=modes.find(([,pattern])=>pattern.test(body))?.[0];
  if(!mode)return null;
  const attack=/\b(?:attack|attacks|offense|offence|attaque)\b/.test(body);
  const defense=/\b(?:defense|defending|defence)\b/.test(body);
  const win=/\b(?:win|winning|remporter|gagner)\b/.test(s);
  const split=body.search(/\s+(?:en\s+(?:attaque|defense)|dans\s+(?:l'|la |le )|(?:in|on)\s+(?:attack|defense|offense|offence|defence|cosmic|alliance|war|crucible|blitz|raid|arena|battleworld)|for\s+(?:war|alliance)|to\s+(?:attack|defend))\b/);
  if(split<0)return null;
  let subject=body.slice(0,split).trim();
  const all=/^(?:all(?: of)?(?: the| the members of)?|tous(?: les)?|toutes(?: les)?)\s+/.test(subject);
  subject=subject.replace(/^(?:all(?: of)?(?: the| the members of)?|tous(?: les)?|toutes(?: les)?|the|le|la|les|l')\s*/,"").trim()
    .replace(/\s+(?:together|characters|personnages)$/,"");
  if(!subject)return null;
  return {kind:"fight",mode,modes:[mode],subject:{type:"named",name:subject,all},
    requirements:{},combatRole:attack&&defense?"either":attack?"attack":defense?"defense":null,winRequired:win,
    ...(modeRequiresAvailability(mode)?{requiresAvailability:true}:{}),
    ...(modeUnit(mode)?{unit:modeUnit(mode)}:{})};
}
// Match a localized team name only when all known team members share one trait
// with exactly the same complete membership. Broad traits are excluded.
export function teamAliases(teams,characters,_traits=[]){
  const byId=new Map(characters.map(c=>[c.id,c])), members=new Map();
  for(const c of characters)for(const trait of c.traits||[]){
    if(!members.has(trait))members.set(trait,new Set());
    members.get(trait).add(c.id);
  }
  const aliases=[];
  for(const team of Array.isArray(teams)?teams:[]){
    const ids=[...new Set((team.characters||[]).filter(id=>byId.has(id)))];
    if(ids.length<2||ids.length!==(team.characters||[]).length||!team.team)continue;
    const common=(byId.get(ids[0])?.traits||[]).filter(t=>
      members.get(t)?.size===ids.length&&ids.every(id=>members.get(t).has(id)));
    if(common.length!==1)continue;
    aliases.push({name:team.team,traitId:common[0],characters:ids});
  }
  return aliases;
}
