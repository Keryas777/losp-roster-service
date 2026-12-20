// Merge contiguous pages without mixing provider snapshots. Batches bound Worker
// execution only. The caller follows nextPage until the provider terminates.
export function mergeLivePages(previous,batch,startPage){
  const pages=batch.pages||[], old=previous?.pages||[];
  if(!pages.length)throw Error("empty-batch");
  const expected=old.length+1;
  if(startPage!==expected||pages.some((p,i)=>p.page!==startPage+i))
    throw Error("non-contiguous-pages");
  if(["data-changed-during-pagination","inconsistent-total","inconsistent-page-number",
      "inconsistent-page-size","inconsistent-hashes"].includes(batch.completenessReason))
    throw Error("snapshot-changed");
  const all=[...old,...pages];
  let total=null,asOf=null,hashes=null,size=null,count=0,allHaveAsOf=true;
  const ids=new Set();let duplicates=0;
  for(const p of all){
    const data=p.payload?.data,meta=p.payload?.meta||{};
    if(!Array.isArray(data))throw Error("invalid-paged-response-shape");
    if(meta.page!==undefined&&Number(meta.page)!==p.page)throw Error("snapshot-changed");
    if(meta.asOf){if(asOf!==null&&asOf!==meta.asOf)throw Error("snapshot-changed");asOf=meta.asOf;}
    else allHaveAsOf=false;
    if(meta.hashes){const h=JSON.stringify(Object.entries(meta.hashes).sort(([a],[b])=>a.localeCompare(b)));
      if(hashes!==null&&hashes!==h)throw Error("snapshot-changed");hashes=h;}
    if(Number.isSafeInteger(meta.perPage)&&meta.perPage>0){
      if(size!==null&&size!==meta.perPage)throw Error("snapshot-changed");size=meta.perPage;
    }
    const announced=meta.perTotal??meta.total;
    if(Number.isSafeInteger(announced)&&announced>=0){
      if(total!==null&&total!==announced)throw Error("snapshot-changed");total=announced;
    }
    count+=data.length;
    for(const row of data){
      const id=row?.item?.id??row?.item??row?.id;
      if(typeof id==="string"){if(ids.has(id))duplicates++;else ids.add(id);}
    }
  }
  if(total!==null&&count>total)throw Error("snapshot-changed");
  const complete=total!==null&&count===total&&!batch.completenessReason?.includes("changed")&&batch.completenessReason!=="since-filter-is-differential";
  const terminal=pages[pages.length-1].payload.data.length===0||batch.completenessReason==="since-filter-is-differential"&&!batch.nextPage;
  const nextPage=complete||terminal?undefined:all.length+1;
  return {...batch,pages:all,pageCount:all.length,rowCount:count,totalAnnounced:total,
    asOf,temporalConsistency:allHaveAsOf&&asOf?"matching-asOf":"unverified",
    duplicateIdCount:duplicates,distinctIdCount:ids.size,complete,
    completeness:complete?"confirmed":"unconfirmed",
    completenessReason:complete?"announced-total-confirmed":terminal?
      (total===null?"provider-total-not-announced-empty-terminator":"announced-total-not-reached"):
      batch.completenessReason,
    nextPage,bytes:(previous?.bytes||0)+(batch.bytes||0),
    pageSizes:[...(previous?.pageSizes||[]),...(batch.pageSizes||[])],
    normalized:Array.isArray(previous?.normalized)&&Array.isArray(batch.normalized)?
      [...previous.normalized,...batch.normalized]:batch.normalized??previous?.normalized};
}
export function mergeArchivePages(previous,batch){
  const sources=(batch.sources||[]).map(current=>{
    const old=(previous?.sources||[]).find(s=>s.provenance===current.provenance&&
      s.representation===current.representation&&s.itemType===current.itemType);
    if(!current.pages)return current;
    if(old&&(old.runId!==current.runId||old.retrievedAt!==current.retrievedAt||
      old.pageCount!==current.pageCount))throw Error("archive-snapshot-changed");
    const pages=[...(old?.pages||[]),...current.pages];
    if(pages.some((p,i)=>p.page!==i+1))throw Error("non-contiguous-archive-page");
    return {...current,pages,archiveComplete:current.complete===true,
      complete:current.complete===true&&!current.nextArchivePage,
      bytes:(old?.bytes||0)+(current.bytes||0)};
  });
  return {...batch,sources,complete:sources.length>0&&sources.every(s=>s.complete===true)};
}
