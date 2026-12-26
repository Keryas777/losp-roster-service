// Offline browser-engine workload model. No network, R2 or Scopely calls.
// Values are local Node measurements, never Cloudflare CPU measurements.
import {readFile} from "node:fs/promises";
import {performance} from "node:perf_hooks";
import {analyzeMilestoneEvent} from "../public/event-planner/lib/event-analysis.js";
import {buildCommandPlanningAnalysis,commandCenterTiersFromDetail} from "../public/event-planner/lib/command-center.js";
import {summarizeSharedPlayableActions} from "../public/event-planner/lib/strategy-model.js";
import {rewardSearchRows} from "../public/event-planner/lib/personal-planning.js";
const data=JSON.parse(await readFile(new URL("../tests/event-planner/fixtures/command-archive-v32.json",import.meta.url)));
const now=1800000000;
const relevant=data.events.filter(e=>e.milestone?.scoring?.cappedScorings?.length);
const events=relevant.map(e=>({...e,startTime:now-3600,endTime:now+86400*12,
  milestone:{...e.milestone,scoring:{...e.milestone.scoring,
    cappedScorings:e.milestone.scoring.cappedScorings.map(r=>({...r,soFar:0}))}}}));
const wrapper={id:"benchmark",name:"Qualification",startTime:now-3600,endTime:now+86400*12,
  milestone:{brackets:[{objective:{progress:{points:10},tiers:{1:{goal:12,rewards:{allOf:[]}}}}}]}};
const tiersById=Object.fromEntries(events.map(e=>[e.id,commandCenterTiersFromDetail(e)]));
function run(){
  const series=events.map(feeder=>({feeder,analysis:analyzeMilestoneEvent({eventEn:feeder,eventFr:feeder,
    characters:[],rosterKnown:false,now})}));
  const analysis=buildCommandPlanningAnalysis({wrapper,series,tiersById,now});
  summarizeSharedPlayableActions([analysis],now);
  rewardSearchRows([analysis],{query:"SC",now});
}
for(let i=0;i<20;i++)run();
const percentile=(v,p)=>v[Math.min(v.length-1,Math.ceil(v.length*p)-1)];
const reports=[];
for(const users of [50,100,300,500,1000]){
  const samples=[],cpu=process.cpuUsage(),start=performance.now();
  for(let i=0;i<users;i++){const t=performance.now();run();samples.push(performance.now()-t);}
  const used=process.cpuUsage(cpu);samples.sort((a,b)=>a-b);
  const round=n=>Math.round(n*1000)/1000;
  reports.push({users,wallMs:round(performance.now()-start),cpuMs:round((used.user+used.system)/1000),
    perUserWallMs:{p50:round(percentile(samples,.5)),p95:round(percentile(samples,.95)),
      p99:round(percentile(samples,.99)),max:round(samples.at(-1))},
    memoryRssMiB:round(process.memoryUsage().rss/1048576),networkCalls:0,r2Reads:0,r2Writes:0,scopelyCalls:0});
}
console.log(JSON.stringify({scope:"Sequential local Node, anonymized historical scoring, no roster, no production load",
  limitations:"Not Cloudflare CPU, memory, concurrency, quotas or authenticated provider latency.",reports},null,2));
