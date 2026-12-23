// Local qualification only. Input may contain private player progress. Never commit it.
import {readFile} from "node:fs/promises";
import {analyzeMilestoneEvent} from "../public/event-planner/lib/event-analysis.js";
import {classifyObjective} from "../public/event-planner/lib/classify.js";
import {teamAliases} from "../public/event-planner/lib/combat-language.js";
const [input,catalogPath]=process.argv.slice(2);
if(!input||!catalogPath)throw Error("Usage: node scripts/audit-maddoxx-actions.mjs scoring.json catalog.json");
const source=JSON.parse(await readFile(input,"utf8"));
const {characters,traits=[],teams=[],roster=null}=JSON.parse(await readFile(catalogPath,"utf8"));
const aliases=teamAliases(teams,characters,traits),now=Math.floor(Date.now()/1000);
const audit=[];
for(const row of source.events||[]){
  const event={id:row.id,type:"milestone",startTime:row.startTime,endTime:row.endTime,
    milestone:{type:row.type,scoring:row.scoring,brackets:[{objective:{progress:row.progress,tiers:{}}}]}};
  const analysis=analyzeMilestoneEvent({eventEn:event,eventFr:event,characters,traitCatalog:traits,
    teamAliases:aliases,roster:roster||[],rosterKnown:Array.isArray(roster),now});
  const actions=new Map((analysis.actions||[]).map(a=>[a.index,a]));
  const unparsed=new Map((analysis.unparsed||[]).filter(a=>a.source==="capped").map(a=>[a.index,a]));
  for(const [index,line] of (row.scoring?.cappedScorings||[]).entries()){
    const action=actions.get(index),unknown=unparsed.get(index);
    const reason=row.type==="alliance"?"collective-progress-unavailable":row.startTime>now?"not-started":
      row.endTime<=now?"expired":action?.status==="done"?"completed":unknown?.reason||
      action?.reason?.code||(action?.status==="unknown"&&action.remaining===null?"counter-or-cap-missing":
        action?.status==="unknown"&&action.kind==="login"?"reset-window-unverified":action?.status)||"no-scoring-data";
    const included=reason==="doable"&&Number.isSafeInteger(action?.doablePoints)&&action.doablePoints>0;
    audit.push({event:row.name,objective:line.methods?.map(m=>m.description).join(" / "),included,reason});
  }
  for(const line of row.scoring?.methods||[]){
    const kind=classifyObjective(line.description).kind;
    audit.push({event:row.name,objective:line.description,included:false,
      reason:"uncapped-"+kind+"-availability-unverified"});
  }
}
process.stdout.write(JSON.stringify({generatedAt:new Date().toISOString(),rosterKnown:Array.isArray(roster),
  objectives:audit},null,2)+"\n");
