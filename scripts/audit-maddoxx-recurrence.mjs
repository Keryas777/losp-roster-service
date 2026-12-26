// Compare public historical occurrences. Adjacency alone does not establish
// a permanent schedule or guarantee future objectives.
import {readFile} from "node:fs/promises";
const file=process.argv[2];
if(!file)throw Error("Usage: node scripts/audit-maddoxx-recurrence.mjs public-snapshot.json");
const {events=[]}=JSON.parse(await readFile(file,"utf8"));
const feeders=events.filter(e=>e.locationHints?.includes("lohub_feeder")&&
  Number.isFinite(e.startTime)&&Number.isFinite(e.endTime)&&e.endTime>e.startTime&&
  e.endTime-e.startTime<=8*86400);
const name=e=>String(e.name||"").replace(/\s+/g," ").trim().toLowerCase();
const signature=e=>JSON.stringify((e.milestone?.scoring?.cappedScorings||[]).map(r=>
  [r.cap,r.rewardTier,(r.methods||[]).map(m=>[m.description,m.points])]));
const pairs=[];
for(const a of feeders)for(const b of feeders){
  if(a.id===b.id||name(a)!==name(b)||Math.abs(a.endTime-b.startTime)>60||
    Math.abs((a.endTime-a.startTime)-(b.endTime-b.startTime))>60)continue;
  const matching=signature(a)!=="[]"&&signature(a)===signature(b);
  pairs.push({from:a.id,to:b.id,name:a.name,matching});
}
const repeated=pairs.filter(p=>p.matching);
const changed=pairs.filter(p=>!p.matching);
console.log(JSON.stringify({scope:"Public snapshot; adjacent same-name and same-duration feeder candidates. Different signatures may be rotations or unrelated parallel series.",
 counts:{feeders:feeders.length,candidatePairs:pairs.length,matchingPairs:repeated.length,differentPairs:changed.length},
 pairs},null,2));
