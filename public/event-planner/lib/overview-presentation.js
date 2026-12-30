// Presentation helpers for the event list and analysis. All costs here are gross.
const nonnegative=n=>Number.isSafeInteger(n)&&n>=0;

export function overviewCostRows(cost,{shardItemId=null,stockFor=()=>null}={}){
  if(cost?.status!=="known"||!Array.isArray(cost.costs))return [];
  const totals=new Map();
  for(const row of cost.costs){
    if(typeof row?.itemId!=="string"||!nonnegative(row.quantity))continue;
    totals.set(row.itemId,(totals.get(row.itemId)||0)+row.quantity);
  }
  // The range in the server response is the full cost from the current rank.
  // Never reuse the already netted planning cost as a gross requirement.
  if(cost.kind==="yellowStars"&&nonnegative(cost.shardRange?.maximum)){
    const id=shardItemId||cost.yellowStarShardItemId||null;
    totals.set(id,(totals.get(id)||0)+cost.shardRange.maximum);
  }
  return [...totals].filter(([,n])=>n>0).map(([id,required])=>{
    const stock=id?stockFor(id):null,held=nonnegative(stock?.quantity)?stock.quantity:null;
    return {id,required,held,missing:held===null?null:Math.max(0,required-held),
      status:held===null?"unknown":held>=required?"covered":"missing"};
  }).sort((a,b)=>a.id==="SC"?-1:b.id==="SC"?1:0);
}

export function overviewFeasibility(rows,{quality="exact"}={}){
  if(!rows.length)return "unknown";
  if(rows.some(row=>row.status==="missing")&&quality!=="verified-upper-bound")return "resource";
  if(rows.some(row=>row.status==="unknown")||quality==="verified-upper-bound")return "unknown";
  return "doable";
}

export function overviewCategory(action,feasibility=null){
  if(action.status==="done")return "done";
  if(feasibility==="resource")return "resource";
  if(feasibility==="doable")return "doable";
  const facts=(action.requirementDetails||[]).flatMap(group=>group.facts||[group]);
  if(facts.some(f=>f.status==="unmet"))return "upgrade";
  if(action.status==="resource")return "resource";
  if(action.status==="doable")return "doable";
  if(action.status==="blocked")return "upgrade";
  return "unknown";
}

export function frenchOverviewFields(catalog,personal){
  const result={};
  for(const key of ["name","subName","details","description","popupDetails"]){
    const value=personal?.[key];
    if(typeof value==="string"&&value.trim())result[key]=value;
    else if(typeof catalog?.[key]==="string"&&catalog[key].trim())result[key]=catalog[key];
  }
  return result;
}

// Keep the official wording. Only whitespace and list markup are changed.
export function descriptionBlocks(value){
  const text=String(value??"").replace(/<br\s*\/?\s*>/gi,"\n")
    .replace(/<\/(?:p|div|li)>/gi,"\n").replace(/<li(?:\s[^>]*)?>/gi,"\n- ")
    .replace(/<[^>]*>/g,"").replace(/\r\n?/g,"\n")
    .replace(/&(?:amp|nbsp|quot|apos|lt|gt|#\d+|#x[\da-f]+);/gi,entity=>{
      const named={"&amp;":"&","&nbsp;":" ","&quot;":'"',"&apos;":"'","&lt;":"<","&gt;":">"};
      if(named[entity.toLowerCase()])return named[entity.toLowerCase()];
      const hex=/^&#x/i.test(entity),n=parseInt(entity.slice(hex?3:2,-1),hex?16:10);
      return n>0&&n<=0x10ffff?String.fromCodePoint(n):entity;
    });
  const lines=[];
  for(const raw of text.split("\n")){
    // Inline separators are treated as bullets only after a colon or when
    // several separators establish a list. Hyphenated names stay intact.
    const count=(raw.match(/\s[-–•]\s+/g)||[]).length;
    const expanded=count>1||/:\s*[-–•]\s+/.test(raw)?raw.replace(/\s+([-–•])\s+/g,"\n$1 "):raw;
    for(const part of expanded.split("\n")){
      const line=part.trim();if(!line){if(lines.at(-1)?.kind!=="break")lines.push({kind:"break"});continue;}
      const bullet=line.match(/^[-–•]\s+(.+)$/);
      const content=bullet?bullet[1]:line;
      const topic=/^(?:récompenses?|rewards?|récompenses?\s*:)/i.test(content)?"rewards":
        /^(?:classement|leaderboard|ranking)/i.test(content)?"ranking":"progress";
      lines.push({kind:bullet?"bullet":"paragraph",text:content,topic});
    }
  }
  while(lines[0]?.kind==="break")lines.shift();
  while(lines.at(-1)?.kind==="break")lines.pop();
  return lines;
}

// The summary and the reward preview must use the same validated target.
export function overviewTargetTier(analysis, selectedTier=null){
  const score=analysis?.event?.points, tiers=analysis?.tiers||[];
  if(!Number.isSafeInteger(score))return null;
  const next=tiers.filter(t=>Number.isFinite(t.goal)&&t.goal>score).sort((a,b)=>a.goal-b.goal);
  return (selectedTier!=null?next.find(t=>t.tier===Number(selectedTier)):null)||next[0]||null;
}

export function isoRequirementLabel(have,need){
  if(!nonnegative(need))return "ISO-8 à vérifier";
  const label=value=>value===0?"Aucun ISO-8":`P${Math.ceil(value/5)} niveau ${((value-1)%5)+1}`;
  const target=label(need);
  if(!nonnegative(have))return `ISO-8 actuel à vérifier · ${target} requis`;
  if(have>=need)return `Condition remplie · ${target} minimum`;
  return `${label(have)} → ${target}`;
}

export function gearRequirementLabel(have,need){
  if(!nonnegative(need))return "Palier d’équipement à vérifier";
  if(!nonnegative(have))return `G? · G${need} requis`;
  if(have>=need)return `Condition remplie · G${have} actuel · G${need} requis`;
  return `G${have} → G${need}`;
}

export function overviewFreeWithoutCounter(action){
  return action?.status==="unknown"&&action.progressState==="unknown"&&
    action.eligibilityState==="eligible"&&["fight","mode","free"].includes(action.kind);
}

// Progress is measured against the next unearned threshold, independently of
// the planning target. Keep the full numeric projection when the bar fills.
export function overviewProgress(analysis,gain){
  const score=analysis?.event?.points;
  const known=nonnegative(score)&&["available","estimated"].includes(analysis.event.progressState);
  const target=known?overviewTargetTier(analysis):null;
  const current=known?(analysis.tiers||[]).filter(t=>Number.isFinite(t.goal)&&t.goal<=score)
    .sort((a,b)=>a.goal-b.goal).at(-1)||null:null;
  const projected=known&&nonnegative(gain)?score+gain:null;
  if(!target||target.goal<=0||projected===null)return {known,target,current,projected,segments:null,missing:null};
  const acquired=Math.min(100,score/target.goal*100);
  const free=Math.min(100-acquired,gain/target.goal*100);
  return {known,target,current,projected,segments:[acquired,free,100-acquired-free],missing:Math.max(0,target.goal-projected)};
}
