// Read-only audit. Archive inputs and detailed output can contain private data.
// No network access. The catalog is the same shape as the planner's local data.
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
const [catalogFile,...files]=process.argv.slice(2);
if(!catalogFile||!files.length)throw Error("Usage: node scripts/audit-maddoxx-archives.mjs catalog.json archive.json [...]");
const root=resolve(process.env.PLANNER_ROOT||".","public/event-planner/lib");
const load=async file=>import(pathToFileURL(resolve(root,file)).href);
const {analyzeMilestoneEvent}=await load("event-analysis.js");
const {teamAliases}=await load("combat-language.js");
const {classifyObjective}=await load("classify.js");
const {createSubjectResolver}=await load("subjects.js");
const read=async f=>JSON.parse(await readFile(f,"utf8"));
const catalog=await read(catalogFile),characters=catalog.characters||[],traits=catalog.traits||[];
const aliases=teamAliases(catalog.teams||[],characters,traits);
const resolveSubject=createSubjectResolver({characters,traits,aliases,traitIds:[...new Set(characters.flatMap(c=>c.traits||[]))]});
const counts={archives:0,eventInstances:0,uniqueEvents:0,uniqueRows:0,interpreted:0,uninterpreted:0,
  analysisVisible:0,duplicateRows:0,rowsWithRewardStructure:0,rowsWithoutRewardStructure:0,eventsWithoutScoring:0};
const unique=new Map(),eventIds=new Set();
for(const file of files){
 const archive=await read(resolve(file)); counts.archives++;
 for(const event of archive.events||[]){
  counts.eventInstances++;eventIds.add(event.id);
  const scoring=event.milestone?.scoring||{},capped=scoring.cappedScorings||[],methods=scoring.methods||[];
  const result=analyzeMilestoneEvent({eventEn:event,eventFr:event,rosterKnown:false,characters,traitCatalog:traits,
    teamAliases:aliases,resourceCatalog:catalog.items||[],now:event.startTime+1});
  if(!result.supported)counts.eventsWithoutScoring++;
  const actions=new Map((result.actions||[]).map(a=>[a.index,a]));
  const unknown=new Map((result.unparsed||[]).map(a=>[a.source+":"+a.index,a]));
  const signatures=new Set();
  const classify=description=>{
    const parsed=classifyObjective(description);
    if(parsed.kind==="unknown")return {kind:null,reason:parsed.reasonCode};
    if(parsed.kind==="fight"){
      const subject=resolveSubject(parsed.subject);
      if(subject.type==="unknown")return {kind:null,reason:subject.reasonCode};
    }
    return {kind:parsed.kind,reason:null};
  };
  const objective=event.milestone?.brackets?.find(b=>b.objective)?.objective;
  const add=(source,index,description,extra)=>{
    const row={eventId:event.id,eventName:event.name,startTime:event.startTime??null,endTime:event.endTime??null,
      source,index,description,...extra};
    const key=JSON.stringify([event.id,source,index,description]);
    if(!unique.has(key))unique.set(key,row);
    else if(!unique.get(key).classification&&row.classification)unique.set(key,row);
  };
  for(const [index,line] of capped.entries()){
   const signature=JSON.stringify([line.id??line.scoringId??line.key??line.objectiveId,line.rewardTier,line.soFar,
     line.cap,line.target,line.method,line.methods?.map(m=>[m.description,m.points])]);
   if(signatures.has(signature)){counts.duplicateRows++;continue;}signatures.add(signature);
   const description=(line.methods||[]).map(m=>m.description||"").join(" / ");
   const semantic=classify(description),action=actions.get(index),unparsed=unknown.get("capped:"+index);
   // A recognized earning source is distinct from an actionable combat.
   const classification=semantic.kind;
   const tier=Number.isSafeInteger(line.rewardTier)&&line.rewardTier>0?objective?.tiers?.[String(line.rewardTier-1)]:null;
   const rewardSet=tier?.rewards?.allOf||tier?.rewards?.anyOf;
   const rewards=Array.isArray(rewardSet)?rewardSet.map(r=>({id:r?.item?.id??null,
     quantity:r?.quantity??null,hasIcon:Boolean(r?.item?.icon),
     catalogMatch:Boolean((catalog.items||[]).find(i=>i.id===r?.item?.id)),
     catalogIcon:Boolean((catalog.items||[]).find(i=>i.id===r?.item?.id)?.icon)})):null;
   add("capped",index,description,{classification,reason:semantic.reason||unparsed?.reason||null,
     analysisVisible:Boolean(action||unparsed),rewardTier:line.rewardTier??null,cap:line.cap??null,rewards});
  }
  for(const [index,method] of methods.entries()){
   const description=method.description||"",semantic=classify(description);
   add("uncapped",index,description,{classification:semantic.kind,reason:semantic.reason,
     analysisVisible:Boolean(result.supported),rewards:null});
  }
 }
}
const objectives=[...unique.values()];
counts.uniqueEvents=eventIds.size;counts.uniqueRows=objectives.length;
counts.interpreted=objectives.filter(r=>r.classification).length;
counts.uninterpreted=counts.uniqueRows-counts.interpreted;
counts.analysisVisible=objectives.filter(r=>r.analysisVisible).length;
counts.rowsWithRewardStructure=objectives.filter(r=>r.rewards!==null).length;
counts.rowsWithoutRewardStructure=objectives.filter(r=>r.source==="capped"&&r.rewards===null).length;
console.log(JSON.stringify({scope:"Archived snapshots; unique event/source/index/description. Not a current account view.",
 limitations:"Catalog omits live character-name enrichment; archived list tiers may be partial. Keep detailed output private.",
 counts,objectives},null,2));
