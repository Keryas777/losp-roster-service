import {strategicEconomicScore} from "./strategic-relevance.js";

// Evaluate every discovered candidate before reducing the combination search.
// Queues retain different resource and strategic trade-offs without converting
// resources into one another.
export function selectCostCandidates(rows,{targets={},freeGains={},keyFor,getCost=()=>null,
  stockFor=()=>null,strategicFor=()=>null,limit=72,economicCoefficient=5}={}){
  const byKey=new Map(),gaps={};
  for(const row of rows){
    const analysis=row.analysis,id=String(analysis.event.id);
    const tier=analysis.tiers.find(t=>t.tier===Number(targets[id]));
    gaps[id]=Math.max(1,(tier?.goal??analysis.event.points)-(analysis.event.points||0)-(freeGains[id]||0));
    for(const lever of analysis.strategyLevers||analysis.levers||[]){
      const key=keyFor(lever);
      const gain=Math.max(0,Number(lever.uncappedPoints)||0)+Math.max(0,Number(lever.unlockedCappedPoints)||0);
      if(!key||!gain)continue;
      if(!byKey.has(key))byKey.set(key,{key,lever,events:new Map()});
      const c=byKey.get(key);
      c.events.set(id,Math.max(gain,c.events.get(id)||0));
    }
  }
  const candidates=[...byKey.values()];
  for(const c of candidates){
    const cost=getCost(c.lever);
    const items=cost?.status==="known"&&["exact","verified-upper-bound"].includes(cost.costQuality||"exact")&&
      Array.isArray(cost.costs)?cost.costs:null;
    let shortage=0,unknown=0,pressure=0;
    for(const item of items||[]){
      const stock=stockFor(item.itemId,c.lever.kind);
      if(!Number.isSafeInteger(stock?.quantity)||stock.quantity<0)unknown++;
      else if(stock.quantity<item.quantity)shortage++;
      else if(stock.quantity>0)pressure=Math.max(pressure,item.quantity/stock.quantity);
    }
    const strategic=strategicFor(c.lever.character?.id)?.score;
    c.score=items&&!unknown&&!shortage&&pressure>0
      ?strategicEconomicScore(Number.isFinite(strategic)?strategic:0,pressure,1,economicCoefficient):null;
    c.availability=!items?2:shortage?3:unknown?1:0;
    c.pressure=items&&!unknown&&!shortage?pressure:Infinity;
    c.unmet=Number(cost?.prerequisite?.status==="unmet");
    c.nearest=Math.min(...[...c.events].map(([id,gain])=>Math.abs(gain-gaps[id])/gaps[id]));
    c.group=c.lever.kind;
  }
  const cmp=(a,b)=>a===b?0:a<b?-1:1;
  const byScore=(a,b)=>cmp(b.score??-Infinity,a.score??-Infinity);
  const modes=[
    (a,b)=>cmp(a.availability,b.availability)||byScore(a,b)||cmp(a.pressure,b.pressure),
    (a,b)=>cmp(a.availability,b.availability)||cmp(a.pressure,b.pressure)||byScore(a,b),
    (a,b)=>cmp(a.nearest,b.nearest)||cmp(a.availability,b.availability)||byScore(a,b),
    (a,b)=>cmp(b.events.size,a.events.size)||cmp(a.availability,b.availability)||byScore(a,b)
  ];
  const kinds=[...new Set(candidates.map(c=>c.group))].sort();
  const queues=kinds.flatMap(kind=>modes.map(compare=>candidates.filter(c=>c.group===kind)
    .sort((a,b)=>compare(a,b)||cmp(a.unmet,b.unmet)||a.key.localeCompare(b.key))));
  const selected=new Set();
  for(let i=0;selected.size<limit&&selected.size<candidates.length;i++){
    for(const queue of queues){
      const c=queue[i];
      if(c&&selected.size<limit)selected.add(c.key);
    }
    if(i>=candidates.length)break;
  }
  return {keys:[...selected],total:byKey.size,eligible:candidates.length,evaluated:candidates.length};
}
