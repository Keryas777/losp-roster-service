// Allocate finished pieces and verified intermediate recipes before raw materials.
// A flat recipe is an alternative representation, never an additional charge.
export function gearResourceRoutes(cost,stockFor,referenceFor=()=>null){
  if(cost?.status!=="known"||!Array.isArray(cost.gearPieces)||!cost.gearPieces.length)return cost;
  let remaining=new Map(),totals=new Map(),used=[];
  const add=(id,n)=>{if(n)totals.set(id,(totals.get(id)||0)+n);};
  const validRows=rows=>Array.isArray(rows)&&rows.every(row=>typeof row?.id==="string"&&Number.isSafeInteger(row.quantity)&&row.quantity>=0);
  function allocate(id,quantity,flat,path=new Set()){
    if(!quantity)return true;
    if(path.has(id))return false;
    const stock=stockFor(id);
    if(!remaining.has(id))remaining.set(id,Number.isSafeInteger(stock?.quantity)&&stock.quantity>=0?stock.quantity:null);
    const available=remaining.get(id);
    if(available!==null&&available>0){
      const take=Math.min(available,quantity);
      remaining.set(id,available-take);add(id,take);used.push(id);quantity-=take;
    }
    if(!quantity)return true;
    const direct=referenceFor(id)?.directCost;
    if(validRows(direct)&&direct.length&&path.size<8){
      const snapshot=[new Map(remaining),new Map(totals),[...used]],next=new Set(path);next.add(id);
      let ok=true;
      for(const row of direct){
        const n=row.quantity*quantity,childFlat=referenceFor(row.id)?.flatCost;
        const fallback=Array.isArray(childFlat)?childFlat.map(part=>({itemId:part.id,quantity:part.quantity})):undefined;
        if(!Number.isSafeInteger(n)||!allocate(row.id,n,fallback,next)){ok=false;break;}
      }
      if(ok)return true;
      [remaining,totals,used]=snapshot;
    }
    if(flat===null){add(id,quantity);return true;}
    if(!Array.isArray(flat)||flat.some(row=>typeof row?.itemId!=="string"||!Number.isSafeInteger(row.quantity)||row.quantity<0))return false;
    for(const row of flat){
      const n=row.quantity*quantity;if(!Number.isSafeInteger(n))return false;
      add(row.itemId,n);
    }
    return true;
  }
  for(const piece of cost.gearPieces){
    if(!piece?.itemId||!allocate(piece.itemId,1,piece.flatCost))return cost;
  }
  const costs=[...totals].map(([itemId,quantity])=>({itemId,quantity}));
  const signature=rows=>JSON.stringify([...rows].sort((a,b)=>a.itemId.localeCompare(b.itemId)));
  return {...cost,costs,finishedPiecesUsed:used,
    ...(signature(costs)!==signature(cost.costs||[])?{gearStrategies:{stockCovered:{costs},flat:{costs:cost.costs}}}:{})};
}
