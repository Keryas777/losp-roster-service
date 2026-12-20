async (cloudflare, accountId, bucketName) => {
  const base = `/accounts/${accountId}/r2/buckets/${bucketName}/objects`;
  const list = async query => cloudflare.request({method:"GET",path:base,query});
  const get = async key => cloudflare.request({method:"GET",path:base+"/"+encodeURIComponent(key)});
  const root = "roster-batches/v1/player-extras/";
  const accounts = (await list({prefix:root,delimiter:"/",per_page:1000})).result_info.delimited;
  const types = ["personal-events","personal-squads","personal-wishlist","shared-member-squads"];
  const hits = {}, stats = {}, paths = {}, errors = [];
  const id = /^(SC|HC|ISO8-TIER-0-CURRENCY|ISO8-TIER-1-A-CURRENCY)$/;
  const term = /balance|currenc|wallet|resource|econom|entitlement/i;
  function walk(x, path, type, depth=0) {
    if (depth>35 || x==null) return;
    if (typeof x==="string") {
      if(id.test(x)) {const k=type+" "+path+" "+x; hits[k]=(hits[k]||0)+1;}
      return;
    }
    if (typeof x!=="object") return;
    if(Array.isArray(x)) {for(const v of x)walk(v,path+"[]",type,depth+1);return;}
    for(const [k,v] of Object.entries(x)) {
      // Only record schema-like key names, never values or identifiers.
      const key=/^[A-Za-z_][A-Za-z0-9_]{0,60}$/.test(k)?k:"[key]";
      const next=path+"."+key;
      if(term.test(key)) {const h=type+" "+next; paths[h]=(paths[h]||0)+1;}
      walk(v,next,type,depth+1);
    }
  }
  for(const account of accounts) for(const type of types) {
    const prefix=account+type+"/";
    try {
      let cursor, manifests=[];
      do {
        const res=await list({prefix,per_page:1000,...(cursor?{cursor}:{})});
        manifests.push(...res.result.filter(o=>o.key.endsWith("/manifest.json")));
        cursor=res.result_info?.cursor;
        if(!res.result_info?.is_truncated) cursor=null;
      } while(cursor);
      if(!manifests.length)continue;
      manifests.sort((a,b)=>b.last_modified.localeCompare(a.last_modified));
      const m=await get(manifests[0].key);
      if(!m.complete || !Array.isArray(m.pages)){errors.push(type+": incomplete manifest");continue;}
      const s=stats[type]??={accounts:0,pages:0,records:0};
      s.accounts++;
      for(const page of m.pages) {
        const raw=await get(page.key);
        if(!raw.providerResponse){errors.push(type+": missing providerResponse");continue;}
        const response=raw.providerResponse;
        s.pages++;s.records+=Array.isArray(response.data)?response.data.length:0;
        walk(response,"response",type);
      }
    } catch(e) {errors.push(type+": lecture impossible");}
  }
  return {accounts:accounts.length,stats,identifierHits:hits,termPaths:paths,errors};
}
