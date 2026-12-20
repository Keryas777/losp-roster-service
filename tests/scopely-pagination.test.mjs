import test from "node:test";
import assert from "node:assert/strict";
import {mergeLivePages,mergeArchivePages} from "../public/scopely-pagination.js";
import {searchExplorer,inventoryResourceRows} from "../public/admin-scopely-explorer.js";

function batch(start,total,size=100,announced=true){
  const pages=[];
  for(let page=start;page<start+2;page++){
    if(announced&&(page-1)*size>=total)break;
    const count=Math.max(0,Math.min(size,total-(page-1)*size));
    pages.push({page,payload:{data:Array.from({length:count},(_,i)=>({
      item:"ITEM_"+((page-1)*size+i),quantity:(page-1)*size+i,
      unknown:{marker:(page-1)*size+i===total-1?"last-only":null}
    })),meta:{page,perPage:size,asOf:"snapshot",...(announced?{perTotal:total}:{})}}});
    if(count<size)break;
  }
  return {pages,bytes:100,completenessReason:"batch-limit-reached"};
}
for(const total of [1,100,400,1424,2000,5000,10000]){
  test("all pages retained for "+total+" rows",()=>{
    let result=null,next=1;
    while(next){
      result=mergeLivePages(result,batch(next,total),next);
      next=result.nextPage;
    }
    assert.equal(result.complete,true);assert.equal(result.rowCount,total);
    assert.equal(result.distinctIdCount,total);assert.equal(result.pageCount,Math.ceil(total/100));
    const found=searchExplorer(new Map([["inventory",{searchData:result}]]),{mode:"text",value:"last-only"});
    assert.equal(found.total,1);
    const rows=inventoryResourceRows([{route:{id:"personal-inventory"},source:"live",data:result}]);
    assert.equal(rows.length,total);assert.equal(rows.at(-1).quantity,total-1);
  });
}
test("unknown total terminates without claiming confirmed completeness",()=>{
  let result=null,next=1;
  while(next){result=mergeLivePages(result,batch(next,250,100,false),next);next=result.nextPage;}
  assert.equal(result.rowCount,250);assert.equal(result.complete,false);
});
test("reject changing snapshots, totals, sizes and missing pages",()=>{
  const first=mergeLivePages(null,batch(1,1424),1);
  for(const key of ["asOf","perTotal","perPage"]){
    const changed=batch(3,1424);changed.pages[0].payload.meta[key]=key==="asOf"?"other":1;
    assert.throws(()=>mergeLivePages(first,changed,3),/snapshot-changed/);
  }
  assert.throws(()=>mergeLivePages(first,batch(4,1424),4),/non-contiguous/);
});
test("archive pages stay in one immutable run and complete only after last page",()=>{
  const source=(start,next)=>({provenance:"private-r2-player-extras",representation:"original-archive",
    runId:"run",retrievedAt:"date",pageCount:3,complete:true,nextArchivePage:next,
    pages:Array.from({length:next?2:1},(_,i)=>({page:start+i,payload:{data:[]}}))});
  const first=mergeArchivePages(null,{sources:[source(1,3)]});
  assert.equal(first.complete,false);
  const last=mergeArchivePages(first,{sources:[source(3,null)]});
  assert.equal(last.complete,true);assert.equal(last.sources[0].pages.length,3);
  assert.throws(()=>mergeArchivePages(first,{sources:[{...source(3,null),runId:"other"}]}),/archive-snapshot-changed/);
});
test("unknown inventory rows are retained and quantities stay unknown",()=>{
  const rows=inventoryResourceRows([{route:{id:"personal-inventory"},source:"live",
    data:{pages:[{payload:{data:[{unexpected:42},{item:"SC",quantity:null},{item:"HC",quantity:0}]}}]}}]);
  assert.equal(rows.length,3);assert.equal(rows[0].original.unexpected,42);
  assert.deepEqual(rows.map(r=>r.quantityState),["unexposed","unknown","zero"]);
});
