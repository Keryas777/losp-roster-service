// Cost discovery is bounded. Unknown costs are ranked using structural hints only.
export function selectCostCandidates(rows,{targets={},keyFor,getCost=()=>null,stockFor=()=>null,limit=72}={}){
  const byKey=new Map(),eventGaps={};
  for(const row of rows){
    const analysis=row.analysis,id=String(analysis.event.id);
    const tier=analysis.tiers.find(t=>t.tier===Number(targets[id]));
    eventGaps[id]=Math.max(1,(tier?.goal??analysis.event.points)-(analysis.event.points||0));
    for(const lever of analysis.strategyLevers||analysis.levers||[]){
      const key=keyFor(lever);if(!key)continue;
      if(!byKey.has(key))byKey.set(key,{key,lever,events:new Map()});
      const candidate=byKey.get(key);
      const gain=Math.max(0,Number(lever.uncappedPoints)||0)+Math.max(0,Number(lever.unlockedCappedPoints)||0);
      if(gain>0)candidate.events.set(id,Math.max(gain,candidate.events.get(id)||0));
    }
  }
  const candidates=[...byKey.values()].filter(c=>c.events.size);
  const cmp=(a,b)=>a===b?0:a<b?-1:1;
  for(const c of candidates){
    const cost=getCost(c.lever);
    const items=cost?.status==="known"&&Array.isArray(cost.costs)?cost.costs:null;
    const unmet=cost?.prerequisite?.status==="unmet";
    let shortage=0,unknown=0;
    for(const item of items||[]){
      const stock=stockFor(item.itemId,c.lever.kind);
      if(!Number.isSafeInteger(stock?.quantity))unknown++;
      else if(stock.quantity<item.quantity)shortage++;
    }
    const gaps=[...c.events].map(([id,gain])=>({gap:eventGaps[id],gain}));
    const nearest=Math.min(...gaps.map(({gap,gain})=>Math.max(0,gain-gap)/gap));
    const steps=Math.max(1,Number(c.lever.steps)||c.lever.to-c.lever.from||1);
    c.rank={availability:items?(shortage?3:unknown?1:0):2,shortage,unknown,unmet:Number(unmet),
      nearest,steps,coverage:gaps.length,dimensions:items?.filter(i=>i.quantity>0).length??Infinity};
    c.group=c.lever.kind;
  }
  const compare=(a,b,mode)=>{
    const x=a.rank,y=b.rank;
    const fields=mode==="near"?["nearest","availability","unmet","steps","dimensions"]:
      mode==="shared"?["coverage","availability","nearest","unmet","steps"]:["availability","shortage","unknown","unmet","steps","dimensions","nearest"];
    for(const field of fields){const order=cmp(x[field],y[field]);if(order)return field==="coverage"?-order:order;}
    return a.key.localeCompare(b.key);
  };
  // Interleave distinct views so a single kind or a large gain cannot monopolize discovery.
  const queues=["near","cheap","shared"].map(mode=>[...candidates].sort((a,b)=>compare(a,b,mode)));
  const selected=new Set();
  for(let offset=0;selected.size<limit&&selected.size<candidates.length;offset++){
    let added=false;
    for(const queue of queues){
      const candidate=queue[offset];
      if(candidate&&!selected.has(candidate.key)&&selected.size<limit){selected.add(candidate.key);added=true;}
    }
    if(!added&&offset>=candidates.length)break;
  }
  return {keys:[...selected],total:byKey.size,eligible:candidates.length};
}
