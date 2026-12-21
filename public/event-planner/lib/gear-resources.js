// Allocate finished pieces before expanding their verified flat recipes.
// Each resource is charged once. Unknown stock is never treated as zero.
export function gearResourceRoutes(cost,stockFor){
  if(cost?.status!=="known"||!Array.isArray(cost.gearPieces)||!cost.gearPieces.length)return cost;
  const remaining=new Map(),used=[],totals=new Map();
  const add=(id,n)=>{if(n)totals.set(id,(totals.get(id)||0)+n);};
  for(const piece of cost.gearPieces){
    if(!piece?.itemId)return cost;
    const stock=stockFor(piece.itemId);
    if(!remaining.has(piece.itemId))remaining.set(piece.itemId,Number.isSafeInteger(stock?.quantity)?stock.quantity:null);
    const available=remaining.get(piece.itemId);
    if(!Array.isArray(piece.flatCost)){
      add(piece.itemId,1);
    }else if(available!==null&&available>0){
      remaining.set(piece.itemId,available-1);add(piece.itemId,1);used.push(piece.itemId);
    }else{
      for(const row of piece.flatCost){
        if(!row?.itemId||!Number.isSafeInteger(row.quantity)||row.quantity<0)return cost;
        add(row.itemId,row.quantity);
      }
    }
  }
  const costs=[...totals].map(([itemId,quantity])=>({itemId,quantity}));
  const signature=rows=>JSON.stringify([...rows].sort((a,b)=>a.itemId.localeCompare(b.itemId)));
  return {...cost,costs,finishedPiecesUsed:used,
    ...(signature(costs)!==signature(cost.costs||[])?{gearStrategies:{stockCovered:{costs},flat:{costs:cost.costs}}}:{})};
}
