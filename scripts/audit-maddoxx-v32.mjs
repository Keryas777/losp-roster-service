// Qualification only. Input can contain private progress: keep output private.
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
const [input,libRoot,catalogPath]=process.argv.slice(2);
if(!input)throw Error("Usage: node scripts/audit-maddoxx-v32.mjs archive.json [repository-root] [catalog.json]");
const root=resolve(libRoot||".")+"/public/event-planner/lib/";
const {analyzeMilestoneEvent}=await import(root+"event-analysis.js");
const source=JSON.parse(await readFile(input,"utf8"));
const catalog=catalogPath?JSON.parse(await readFile(catalogPath,"utf8")):{};
const rows=[];
for(const event of source.events||[]){
  const raw=event.milestone?.scoring?.cappedScorings||[];
  const analysis=analyzeMilestoneEvent({eventEn:event,eventFr:event,rosterKnown:false,characters:catalog.characters||[],
    traitCatalog:catalog.traits||[],teamAliases:catalog.aliases||[],resourceCatalog:catalog.items||null,now:event.startTime+1});
  const actions=new Map((analysis.actions||[]).map(a=>[a.index,a]));
  const unknown=new Map((analysis.unparsed||[]).filter(a=>a.source==="capped").map(a=>[a.index,a]));
  const objective=event.milestone?.brackets?.find(b=>b.objective)?.objective;
  for(const [index,line] of raw.entries()){
    const action=actions.get(index),unparsed=unknown.get(index);
    const tier=Number.isSafeInteger(line.rewardTier)&&line.rewardTier>0?objective?.tiers?.[line.rewardTier-1]:null;
    const rewards=tier?.rewards?.allOf||tier?.rewards?.anyOf;
    const meta=Array.isArray(rewards)?rewards.filter(r=>r?.item?.id?.startsWith("EVTA_META_")):null;
    const label=(line.methods||[]).map(m=>m.description).join(" / ");
    rows.push({eventId:event.id,eventName:event.name,objectiveId:line.id??line.objectiveId??event.id+":"+index,
      descriptionFr:label,descriptionEn:null,periodType:line.period?.type||line.periodType||null,
      start:event.startTime??null,end:event.endTime??null,resetAt:line.period?.resetAt||line.resetAt||null,
      progress:line.soFar??null,threshold:line.cap??null,phasePoints:meta?.length?meta.reduce((n,r)=>n+(r.quantity||0),0):null,
      directRewards:Array.isArray(rewards)?rewards.filter(r=>!r?.item?.id?.startsWith("EVTA_META_"))
        .map(r=>({id:r?.item?.id||null,quantity:r?.quantity??null})):null,
      rawPresent:true,normalizedPresent:Boolean(action||unparsed),analysisPresent:Boolean(action||unparsed),
      classification:action?.kind||null,status:action?.status||"uninterpreted",
      todo:action?.status==="doable"&&!action.assumedUnknownProgress&&Number.isSafeInteger(action.doablePoints)&&action.doablePoints>0,
      exclusion:unparsed?.reason||action?.reason?.code||
        (action?.status==="done"?"completed":action?.status==="resource"?"resource-cost-unverified":
          action?.status==="unknown"?"progress-or-availability-unverified":action?.status||"duplicate-or-unsupported")});
  }
}
const counts={raw:rows.length,interpreted:rows.filter(r=>r.classification&&r.classification!=="unknown").length,
  uninterpreted:rows.filter(r=>!r.classification).length,analysis:rows.filter(r=>r.analysisPresent).length};
process.stdout.write(JSON.stringify({scope:"Archived list fixtures; no roster or current personal counters. No live calls.",counts,objectives:rows},null,2)+"\n");
