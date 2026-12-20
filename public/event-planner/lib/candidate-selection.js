// Cost discovery is bounded. Unknown costs are ranked using structural hints only.
export function selectCostCandidates(rows,{targets={},freeGains={},keyFor,getCost=()=>null,stockFor=()=>null,strategicFor=()=>null,limit=72}={}){
  const byKey=new Map(),eventGaps={};
  for(const row of rows){
    const analysis=row.analysis,id=String(analysis.event.id);
    const tier=analysis.tiers.find(t=>t.tier===Number(targets[id]));
    eventGaps[id]=Math.max(1,(tier?.goal??analysis.event.points)-(analysis.event.points||0)-(freeGains[id]||0));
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
    const items=cost?.status==="known"&&["exact","verified-upper-bound"].includes(cost.costQuality||"exact")&&Array.isArray(cost.costs)?cost.costs:null;
    const unmet=cost?.prerequisite?.status==="unmet";
    let shortage=0,unknown=0,pressure=0;
    c.costVector=items?Object.fromEntries(items.map(item=>[item.itemId,item.quantity])):null;
    for(const item of items||[]){
      const stock=stockFor(item.itemId,c.lever.kind);
      if(!Number.isSafeInteger(stock?.quantity))unknown++;
      else{
        if(stock.quantity<item.quantity)shortage++;
        if(stock.quantity>0)pressure=Math.max(pressure,item.quantity/stock.quantity);
      }
    }
    const gaps=[...c.events].map(([id,gain])=>({gap:eventGaps[id],gain}));
    const nearest=Math.min(...gaps.map(({gap,gain})=>Math.abs(gain-gap)/gap));
    const steps=Math.max(1,Number(c.lever.steps)||c.lever.to-c.lever.from||1);
    c.rank={availability:items?(shortage?3:unknown?1:0):2,shortage,unknown,unmet:Number(unmet),
      nearest,steps,coverage:gaps.length,pressure:items&&!unknown?pressure:Infinity,dimensions:items?.filter(i=>i.quantity>0).length??Infinity};
    c.group=c.lever.kind;
    c.strategicScore=strategicFor(c.lever.character?.id)?.score??null;
  }
  const compareCosts=(a,b)=>{
    if(!a.costVector||!b.costVector)return 0;
    let less=false,more=false;
    for(const id of new Set([...Object.keys(a.costVector),...Object.keys(b.costVector)])){
      if((a.costVector[id]||0)<(b.costVector[id]||0))less=true;
      if((a.costVector[id]||0)>(b.costVector[id]||0))more=true;
    }
    if(less!==more)return less?-1:1;
    return cmp(a.rank.pressure,b.rank.pressure);
  };
  const compare=(a,b,mode)=>{
    const x=a.rank,y=b.rank;
    const fields=mode==="near"?["nearest","availability","unmet","steps","dimensions"]:
      mode==="shared"?["coverage","availability","nearest","unmet","steps"]:["availability","shortage","unknown","unmet","steps","dimensions","nearest"];
    for(const field of fields){
      const order=cmp(x[field],y[field]);if(order)return field==="coverage"?-order:order;
      if(field==="availability"){const costOrder=compareCosts(a,b);if(costOrder)return costOrder;}
    }
    if(Number.isFinite(a.strategicScore)&&Number.isFinite(b.strategicScore)&&a.strategicScore!==b.strategicScore) return b.strategicScore-a.strategicScore;
    return a.key.localeCompare(b.key);
  };
  // Give each upgrade kind a turn, then alternate ranking views within it.
  // This keeps high-scoring gear candidates from excluding levels or ISO.
  const kinds=[...new Set(candidates.map(candidate=>candidate.group))].sort();
  const queues=kinds.flatMap(kind=>["near","cheap","shared"].map(mode=>candidates
    .filter(candidate=>candidate.group===kind).sort((a,b)=>compare(a,b,mode))));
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
