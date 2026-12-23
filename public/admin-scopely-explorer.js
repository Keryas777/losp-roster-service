import {mergeLivePages,mergeArchivePages} from "./scopely-pagination.js";
import {resourceDisplayName,groupUniversalResourceIds} from "./msf-universal-reference.js";
import {quantityLabel,resourceCategory,RESOURCE_LABELS,officialResourceImage,normalizeOfficialResource,mergeResourceReferences,resourceIdentification} from "./scopely-resource-types.js";
const $=selector=>document.querySelector(selector);
const state={catalog:[],accounts:[],identifiedPlayers:[],currentSession:null,selected:null,playerRef:null,
  results:new Map(),controller:null,campaign:null,campaignSequence:0,selectionEpoch:0,view:"original",pollTimer:null,loadedPlayers:false,liveAccess:false,
  resourceController:null,archiveController:null,resourceNames:new Map(),referenceCatalog:new Map(),resourceOffset:0};
const UI_CATEGORIES=["Profil","Inventaire et ressources","Roster","Équipes",
  "Événements et progressions","Données d’alliance","Autres données autorisées"];
const SCOPE_LABELS={"m3p.f.pr.pro":"profil","m3p.f.pr.ros":"roster",
  "m3p.f.pr.inv":"inventaire","m3p.f.pr.act":"activité","m3p.f.pr.buy":"offres",
  "m3p.f.ar.pro":"profil d’alliance","m3p.f.ar.ros":"roster partagé",
  "m3p.f.ar.inv":"inventaire d’alliance","m3p.f.ar.act":"activité d’alliance",
  "m3p.f.ar.raid":"raid et Battleworld","m3p.f.ar.war":"guerre"};
const text=value=>value===undefined?"—":typeof value==="string"?value:JSON.stringify(value);
function searchValueText(value,type){
  if(type==="number"&&typeof value==="number"&&Number.isFinite(value))
    return new Intl.NumberFormat("fr-FR",{useGrouping:true,maximumFractionDigits:20})
      .format(value).replace(/[\u00a0\u202f]/g," ");
  return text(value);
}
const node=(tag,content=null,parent=null,cls="")=>{
  const el=document.createElement(tag);if(content!==null)el.textContent=content;
  if(cls)el.className=cls;if(parent)parent.append(el);return el;
};
const own=obj=>obj&&typeof obj==="object"&&!Array.isArray(obj);

function resultBytes(){
  let bytes=0;
  for(const entry of state.results.values())for(const variant of resultVariants(entry))bytes+=variant.memoryBytes||0;
  return bytes;
}
function normalizeNumericInput(value){
  if(typeof value==="number")return Number.isFinite(value)?value:null;
  if(typeof value!=="string")return null;
  let s=value.trim().replace(/[\u00a0\u202f\s]/g,"");if(!s)return null;
  if(!/^[+-]?[\d.,]+$/.test(s))return null;
  const sign=s.startsWith("-")?-1:1;s=s.replace(/^[+-]/,"");
  if(s.includes(",")){
    if((s.match(/,/g)||[]).length!==1)return null;
    s=s.replace(/\./g,"").replace(",",".");
  }else if(/^\d{1,3}(?:\.\d{3})+$/.test(s))s=s.replace(/\./g,"");
  const n=Number(s);return Number.isFinite(n)?sign*n:null;
}
function pathKey(path,key){
  if(typeof key==="number")return path+"["+key+"]";
  return /^[A-Za-z_$][\w$]*$/.test(key)?path+"."+key:path+"["+JSON.stringify(key)+"]";
}
function contextPreview(parent){
  if(parent===undefined)return null;
  if(Array.isArray(parent))return `[Tableau — ${parent.length} éléments]`;
  try{return JSON.stringify(parent).slice(0,1200);}catch{return null;}
}
function searchExplorer(collection,{mode="text",value="",tolerance="1",minimum="",maximum=""}={}){
  const query=String(value||"").trim().toLocaleLowerCase("fr");
  const exact=normalizeNumericInput(value),tol=normalizeNumericInput(tolerance)??0;
  const min=normalizeNumericInput(minimum),max=normalizeNumericInput(maximum),matches=[];
  if(mode==="range"&&min===null&&max===null)return {matches,total:0,truncated:false};
  function visit(v,path,key,parent,endpoint,meta,ancestors){
    
    const keyName=String(key);
    if(mode==="field"&&keyName!=="$"&&keyName.toLocaleLowerCase("fr").includes(query)){
      const isArray=Array.isArray(v),isObj=own(v);
      const displayValue=isArray?`[Tableau — ${v.length} éléments]`:isObj?`[Objet — ${Object.keys(v).length} champs]`:v;
      matches.push({endpoint,category:meta.category||"Autres données autorisées",
        retrievedAt:meta.retrievedAt||null,path,key:keyName,value:displayValue,
        type:isArray?"array":isObj?"object":v===null?"null":typeof v,
        parentContext:contextPreview(parent),ancestors:[...ancestors]});
      
    }
    if(Array.isArray(v)){
      for(let i=0;i<v.length;i++){
        const item=v[i],itemPath=pathKey(path,i);
        const itemAncestors=item&&typeof item==="object"?[...ancestors,itemPath]:ancestors;
        visit(item,itemPath,String(i),v,endpoint,meta,itemAncestors);
      }
      return;
    }
    if(own(v)){
      const childMeta=typeof(v.retrievedAt||v.receivedAt)==="string"?
        {...meta,retrievedAt:v.retrievedAt||v.receivedAt}:meta;
      for(const [k,child] of Object.entries(v)){
        const childPath=pathKey(path,k);
        const nextAncestors=(child&&typeof child==="object")?[...ancestors,childPath]:ancestors;
        visit(child,childPath,k,v,endpoint,childMeta,nextAncestors);
        
      }
      return;
    }
    let found=false;
    if(mode==="item")found=(/^(?:id|item|itemid|item_id|characterid)$/i.test(String(key))&&
      String(v??"").toLocaleLowerCase("fr").includes(query))||
      String(v??"").toLocaleLowerCase("fr")==query;
    else if(mode==="text")found=typeof v==="string"&&v.toLocaleLowerCase("fr").includes(query);
    else if(["exact","approx","range"].includes(mode)){
      const n=normalizeNumericInput(v);
      found=n!==null&&(mode==="exact"?n===exact:mode==="approx"?exact!==null&&Math.abs(n-exact)<=tol:
        (min===null||n>=min)&&(max===null||n<=max));
    }
    if(found)matches.push({endpoint,category:meta.category||"Autres données autorisées",
      retrievedAt:meta.retrievedAt||null,path,key:String(key),value:v,
      type:v===null?"null":typeof v,parentContext:contextPreview(parent),
      ancestors:[...ancestors]});
  }
  let total=0;
  for(const [endpoint,entry] of collection){
    const data=entry.searchData;
    const before=matches.length;visit(data,"$["+JSON.stringify(endpoint)+"]","$",undefined,
      endpoint,{category:entry.category,retrievedAt:entry.retrievedAt},["$["+JSON.stringify(endpoint)+"]"]);
    total+=matches.length-before;
    
  }
  return {matches,total,truncated:false};
}

export function explorerLoadErrorMessage(error,phase="request"){
  const status=Number(error?.status||0);
  if(status===401)return "Authentification administrateur requise (HTTP 401). Vérifie ta session Cloudflare Access.";
  if(status===403)return "Accès administrateur refusé (HTTP 403). Le contrôle d’accès a refusé la requête.";
  if(phase==="render")return "Erreur JavaScript dans l’interface de l’explorateur (ce n’est pas un refus d’authentification) : "+(error?.message||"erreur inconnue");
  return "Chargement impossible : "+(error?.message||"erreur inconnue")+". Vérifie ta connexion administrateur.";
}
export {normalizeNumericInput,searchExplorer,pathKey};
// Read the original inventory rows, retaining duplicates, zero and unknown
// quantities. The source and collection date belong to each individual row.
export function inventoryResourceRows(entries){
  const rows=[];
  for(const entry of entries){
    if(entry.route?.id!=="personal-inventory")continue;
    const sources=entry.source==="cache"?entry.data.sources||[]:[entry.data];
    for(const source of sources)for(const page of source.pages||[]){
      const data=page.payload?.data;if(!Array.isArray(data))continue;
      for(const row of data){
        const item=row?.item,id=typeof item==="string"?item:own(item)?item.id:null;
        const validId=typeof id==="string"&&/^[A-Za-z0-9_-]{1,180}$/.test(id)?id:"";
        const hasQuantity=own(row)&&Object.hasOwn(row,"quantity");
        const quantity=hasQuantity?row.quantity:null;
        const embedded=own(item)?normalizeOfficialResource(item,{source:"inventory-item",
          language:typeof entry.data.params?.lang==="string"&&["fr","en"].includes(entry.data.params.lang)?entry.data.params.lang:null}):null;
        rows.push({id:validId,original:row,quantity,embedded,quantityState:!hasQuantity?"unexposed":quantity===null?"unknown":quantity===0?"zero":"known",source:source.provenance||entry.source,
          endpoint:page.endpoint||entry.route.path,retrievedAt:page.receivedAt||source.retrievedAt||entry.retrievedAt||null,
          itemType:entry.data.itemType||null});
      }
    }
  }
  return rows;
}
function currentResourceRows(){
  return inventoryResourceRows([...state.results.values()].flatMap(resultVariants));
}
function resetResourceView(){
  state.resourceController?.abort();state.archiveController?.abort();state.resourceController=null;state.archiveController=null;state.resourceNames.clear();state.resourceOffset=0;
  const table=$("#resource-table");if(table)table.replaceChildren();
  const status=$("#resource-status");if(status)status.textContent="Charge d’abord un inventaire.";
}
function resourceFor(row){
  const n=state.resourceNames.get(row.id)||{};
  const localized=lang=>n[lang]?.resource|| (n[lang]?.name?
    normalizeOfficialResource({id:row.id,name:n[lang].name},{language:lang,source:n[lang].source}):null);
  const archive=n.archive?.resource||(n.archive?.name?
    normalizeOfficialResource({id:row.id,name:n.archive.name,...n.archive},{source:n.archive.source}):null);
  const ref=mergeResourceReferences(row.embedded,state.referenceCatalog.get(row.id),n.universal?.resource,archive,localized("en"),localized("fr"))||{};
  const cat=resourceCategory(row.id,ref,row.itemType);
  return {...ref,...(ref.category&&ref.category!=="unknown"?{}:cat)};
}
function filteredResourceRows(){
  const q=($("#resource-query")?.value||"").trim().toLocaleLowerCase("fr");
  const rawQty=($("#resource-quantity")?.value||"").trim(),qty=normalizeNumericInput(rawQty);
  const kind=$("#resource-kind")?.value||"",sub=$("#resource-subkind")?.value||"";
  return currentResourceRows().filter(row=>{
    const ref=resourceFor(row);
    const hay=[row.id,row.source,row.endpoint,row.itemType,...Object.values(ref.names||{}),...(ref.characterLabels||[]).flatMap(c=>Object.values(c.names||{}))].join(" ").toLocaleLowerCase("fr");
    return (!kind||ref.category===kind)&&(!sub||ref.subcategory===sub||
      sub==="component"&&ref.roles?.includes("ingredient")||sub==="equipment"&&ref.roles?.includes("equipment"))&&(!q||hay.includes(q))&&
      (!rawQty||qty!==null&&row.quantity!==null&&normalizeNumericInput(row.quantity)===qty);
  });
}
function resourceFilterOptions(rows){
  const kind=$("#resource-kind"),sub=$("#resource-subkind");
  function fill(el,values){
    if(!el)return;
    const previous=el.value,signature=[...values].sort().join("|");
    if(el.dataset.options===signature)return;
    el.dataset.options=signature;el.replaceChildren();
    node("option","Toutes",el).value="";
    for(const value of [...values].sort())node("option",RESOURCE_LABELS[value]||value,el).value=value;
    if(values.has(previous))el.value=previous;
  }
  const categories=new Set(),subs=new Set();
  for(const row of rows){const r=resourceFor(row);categories.add(r.category||"unknown");
    if(!kind?.value||r.category===kind.value){
      subs.add(r.subcategory||"unknown");
      if(r.roles?.includes("ingredient"))subs.add("component");
      if(r.roles?.includes("equipment"))subs.add("equipment");
    }}
  fill(kind,categories);fill(sub,subs);
}
function renderResources(){
  const root=$("#resource-table"),status=$("#resource-status");if(!root||!status)return;
  const all=currentResourceRows();resourceFilterOptions(all);
  const rows=filteredResourceRows();root.replaceChildren();
  const origin=$("#resource-origin"),origins=new Set(all.map(r=>[r.source,r.endpoint,r.retrievedAt].join(" · ")));
  if(origin)origin.textContent=origins.size===1?[...origins][0]:"";
  const page=rows.slice(state.resourceOffset,state.resourceOffset+100);
  const list=node("div",null,root,"resource-list");
  for(const row of page){
    const ref=resourceFor(row),names=ref.names||{},display=resourceDisplayName(ref,row.id),name=display.text||"Identifiant inconnu";
    const detail=node("details",null,list,"resource-entry"),summary=node("summary",null,detail,"resource-summary");
    const image=officialResourceImage(ref.image);
    if(image){const img=node("img",null,summary,"resource-image");img.src=image;img.alt="";img.loading="lazy";img.decoding="async";
      img.addEventListener("error",()=>img.replaceWith(resourcePlaceholder()),{once:true});}
    else summary.append(resourcePlaceholder());
    const title=node("span",null,summary,"resource-title");node("strong",name,title);
    node("small",RESOURCE_LABELS[ref.category]||"Indéterminé",title);
    node("span",quantityLabel(row),summary,"resource-quantity");
    const body=node("div",null,detail,"resource-details");
    const identification=resourceIdentification(ref);
    node("p","Identification · "+identification.status,body);
    if(display.derived)node("p","Libellé dérivé du personnage lié",body);
    if(identification.missing.length)node("p",identification.missing.join(" · "),body);
    for(const [label,value] of [["Identifiant",row.id],["Nom anglais",names.en],["Nom archivé",names.archived],
      ["Sous-catégorie",RESOURCE_LABELS[ref.subcategory]||ref.subcategory],["Identification",ref.basis],
      ["Description",ref.descriptions?.fr||ref.descriptions?.en||ref.descriptions?.archived],
      ["Personnage",ref.characterId||ref.characterIds?.join(", ")],["Palier",ref.tier],["Référence",ref.provenance?.source],
      ["Provenance",origins.size===1?null:[row.source,row.endpoint,row.retrievedAt].filter(Boolean).join(" · ")]])
      if(value!==null&&value!==undefined&&value!=="")node("p",label+" · "+value,body);
    if(ref.roles?.length)node("p","Rôles documentés · "+ref.roles.map(r=>({equipment:"Équipable",ingredient:"Ingrédient",recipe:"Fabrication"}[r]||r)).join(" · "),body);
    if(ref.progressionUses?.length){
      const labels={characterXpCosts:"Entraînement",yellowStarTotalCosts:"Étoiles",
        abilityUpgradeCosts:"Amélioration de capacité",iso8MatrixUpgradeCosts:"Matrice ISO-8",
        iso8AbilityUpgradeCosts:"Capacité ISO-8"};
      node("p","Usages de progression documentés · "+ref.progressionUses.length,body);
      for(const use of ref.progressionUses.slice(0,6)){
        const location=(use.path||[]).slice(0,-1).join(" / ");
        const parts=[labels[use.rule]||use.rule,location,
          use.quantity===undefined?null:"quantité "+use.quantity,
          use.xpReward===undefined?null:use.xpReward+" XP"];
        node("p",parts.filter(Boolean).join(" · "),body);
      }
      if(ref.progressionUses.length>6)node("p","Autres usages disponibles dans le référentiel de progression.",body);
    }
    if(ref.stats&&Object.keys(ref.stats).length)node("p","Statistiques · "+Object.entries(ref.stats).map(([k,v])=>k+" "+v).join(" · "),body);
    if(ref.directCost?.length)node("p","Composants directs · "+ref.directCost.map(c=>c.id+" × "+c.quantity).join(", "),body);
    if(ref.flatCost?.length)node("p","Coût total documenté · "+ref.flatCost.map(c=>c.id+" × "+c.quantity).join(", "),body);
    if(ref.imageCheck?.status==="decoded")node("p","Illustration chargée et décodée lors du contrôle",body);
    if(ref.sources?.localization)node("p","Localisation officielle · "+Object.values(ref.sources.localization).map(v=>v.join(" · ")).join(" / "),body);
    if(ref.identityBasis==="localization-key")node("p","Identité fondée sur une clé de localisation",body);
  }
  status.textContent=rows.length+" lignes · "+(page.length?state.resourceOffset+1:0)+"–"+(state.resourceOffset+page.length)+
    " affichées · "+state.resourceNames.size+" références examinées"+(state.archiveController?" · rapprochement R2 en cours":"");
  $("#resource-next").disabled=state.resourceOffset+100>=rows.length;
  $("#resource-prev").disabled=state.resourceOffset===0;
}
function resourcePlaceholder(){return node("span","—",null,"resource-image resource-placeholder");}
// Archive-only reads. Each request stays within the existing R2 subrequest
// budget. No provider request is made by this automatic enrichment.
async function syncResourceReferences(force=false){
  const ref=state.playerRef,epoch=state.selectionEpoch;if(!ref)return;
  state.archiveController?.abort();
  const controller=new AbortController();state.archiveController=controller;
  const allIds=[...new Set(currentResourceRows().map(r=>r.id).filter(Boolean))];
  const current=()=>state.archiveController===controller&&state.playerRef===ref&&state.selectionEpoch===epoch;
  // Read the shared static catalog in partitioned batches before consulting
  // individual archive records. No player quantities are sent to the catalog.
  if(!force){
    const batches=groupUniversalResourceIds(allIds.filter(id=>!state.resourceNames.get(id)?.universal));
    let cursor=0;
    async function catalogWorker(){
      while(current()){
        const batch=batches[cursor++];if(!batch)return;
        try{
          const response=await api("/admin/api/scopely-explorer/resources",{method:"POST",signal:controller.signal,
            body:JSON.stringify({playerRef:ref,ids:batch,mode:"universal",confirmed:false})});
          if(!current())return;
          for(const item of response.items||[]){
            const names=state.resourceNames.get(item.id)||{};
            names.universal=item;
            if(item.resource?.identityBasis==="archived-game-id"&&!names.archive)
              names.archive={id:item.id,status:"found",resource:item.resource};
            state.resourceNames.set(item.id,names);
          }
          renderResources();
        }catch(error){if(!current())return;}
      }
    }
    await Promise.all(Array.from({length:3},catalogWorker));
    if(!current())return;
  }
  const ids=allIds.filter(id=>force||!state.resourceNames.get(id)?.archive);
  let offset=0,changed=0;
  async function worker(){
    while(current()){
      const batch=ids.slice(offset,offset+8);offset+=8;if(!batch.length)return;
      try{
        const response=await api("/admin/api/scopely-explorer/resources",{method:"POST",signal:controller.signal,
          body:JSON.stringify({playerRef:ref,ids:batch,mode:"archive",confirmed:false})});
        if(!current())return;
        const received=new Set();
        for(const item of response.items||[]){received.add(item.id);const names=state.resourceNames.get(item.id)||{};
          names.archive=item;state.resourceNames.set(item.id,names);
          for(const related of item.resource?.related||[]){
            const previous=state.referenceCatalog.get(related.id);
            state.referenceCatalog.set(related.id,mergeResourceReferences(related,previous));
          }}
        for(const id of batch)if(!received.has(id)){
          const names=state.resourceNames.get(id)||{};names.archive={id,status:"archive-unavailable"};state.resourceNames.set(id,names);
        }
      }catch(error){if(!current())return;
        for(const id of batch){const names=state.resourceNames.get(id)||{};names.archive={id,status:"archive-unavailable"};state.resourceNames.set(id,names);}}
      if(++changed%8===0)renderResources();
    }
  }
  try{await Promise.all(Array.from({length:3},worker));}
  finally{if(current()){
    state.archiveController=null;renderResources();
    if(currentResourceRows().some(r=>!state.resourceNames.get(r.id)?.archive))void syncResourceReferences();
  }}
}
// The reference collector shares a lease with scheduled game collection.
// Retry only lock contention. Provider rate limits remain explicit stops.
export function resourceBusyRetryDelay(attempt,elapsed){
  if(!Number.isSafeInteger(attempt)||attempt<0||!Number.isFinite(elapsed)||elapsed<0||elapsed>=120000)return null;
  return Math.min(12000,2000*2**Math.min(attempt,3),120000-elapsed);
}
function resourceWait(ms,signal){
  return new Promise((resolve,reject)=>{
    if(signal.aborted){reject(new DOMException("Aborted","AbortError"));return;}
    const abort=()=>{clearTimeout(timer);reject(new DOMException("Aborted","AbortError"));};
    const timer=setTimeout(()=>{signal.removeEventListener("abort",abort);resolve();},ms);
    signal.addEventListener("abort",abort,{once:true});
  });
}
async function enrichResources(mode){
  const status=$("#resource-status"),ref=state.playerRef,epoch=state.selectionEpoch;
  if(!ref){status.textContent="Sélectionne un compte autorisé et charge son inventaire.";return;}
  const ids=[...new Set(filteredResourceRows().map(r=>r.id))].filter(id=>{
    const previous=state.resourceNames.get(id)?.[mode];
    return !previous||!["found","not-found","not-indexed"].includes(previous.status);
  });
  if(!ids.length){status.textContent="Aucune référence à rechercher dans les lignes chargées.";return;}
  state.resourceController?.abort();const controller=new AbortController();state.resourceController=controller;
  const current=()=>state.resourceController===controller&&state.playerRef===ref&&state.selectionEpoch===epoch;
  const size=mode==="archive"?8:6;let done=0;
  try{
    for(let i=0;i<ids.length;i+=size){
      if(!current())return;
      let response,attempt=0;const started=Date.now();
      while(current()){
        response=await api("/admin/api/scopely-explorer/resources",{method:"POST",
          signal:controller.signal,body:JSON.stringify({playerRef:ref,ids:ids.slice(i,i+size),mode,confirmed:mode!=="archive"})});
        if(response.status!=="busy")break;
        const delay=resourceBusyRetryDelay(attempt++,Date.now()-started);
        if(delay===null)break;
        status.textContent=`Recherche ${mode} · ${done}/${ids.length} · Collecteur occupé, nouvelle tentative dans ${Math.ceil(delay/1000)} s.`;
        await resourceWait(delay,controller.signal);
      }
      if(!current()||!response)return;
      for(const item of response.items||[]){
        const names=state.resourceNames.get(item.id)||{};
        names[mode]=item;
        for(const lang of ["fr","en"])if(item.localized?.[lang])names[lang]=item.localized[lang];
        state.resourceNames.set(item.id,names);
      }
      done+=(response.items||[]).length;
      status.textContent=`Recherche ${mode} · ${done}/${ids.length} références examinées.`;
      if(response.status!=="complete"){
        status.textContent+=` Arrêt : ${response.status}${response.retryAfter?" · délai Scopely "+response.retryAfter:""}.`;return;
      }
      // Keep requests separate and allow the shared archive lock to release.
      if(mode!=="archive")await new Promise(resolve=>setTimeout(resolve,1000));
    }
    state.resourceOffset=0;renderResources();
  }catch(error){if(current())status.textContent=error.name==="AbortError"?"Recherche arrêtée.":"Recherche interrompue : "+error.message;}
  finally{if(state.resourceController===controller)state.resourceController=null;}
}
function exportOriginal(){
  const data=Object.fromEntries([...state.results].flatMap(([id,entry])=>
    resultVariants(entry).map((variant,i)=>[id+(i?"-"+i:""),originalView(variant)])));
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
  const link=document.createElement("a");link.href=url;link.download="reponses-scopely-privees.json";link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function exportResources(){
  const rows=currentResourceRows();if(!rows.length)return;
  const cell=value=>{let s=value===null||value===undefined?"":String(value);
    if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
  const lines=[["id","nom_fr","nom_en","nom_archive","categorie","sous_categorie","illustration","etat_quantite","quantite","provenance","endpoint","date","itemType","original_json"]];
  for(const r of rows){const ref=resourceFor(r),n=ref.names||{};
    lines.push([r.id,n.fr,n.en,n.archived,ref.category,ref.subcategory,ref.image,r.quantityState,r.quantity,r.source,r.endpoint,r.retrievedAt,r.itemType,JSON.stringify(r.original)]);}
  const url=URL.createObjectURL(new Blob(["\ufeff"+lines.map(row=>row.map(cell).join(";")).join("\r\n")],
    {type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a");link.href=url;link.download="ressources-scopely-privees.csv";link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
if(typeof window!=="undefined")window.ScopelyExplorerInternals={normalizeNumericInput,searchExplorer};

async function api(path,options={}){
  const response=await fetch(path,{credentials:"same-origin",cache:"no-store",...options,
    headers:{...(options.body?{"Content-Type":"application/json"}:{}),...(options.headers||{})}});
  let body={};try{body=await response.json();}catch{}
  if(!response.ok)throw Object.assign(Error(body.reason||body.error||"request-failed"),
    {status:response.status,body});
  return body;
}
function selectedScopes(){return state.selected?.record?.scopes||{};}
function scopeStatus(route){
  if(!route.scope)return {ok:true,label:"scope non précisé par la documentation; validation API"};
  const scopeKeys={"m3p.f.pr.pro":"profile","m3p.f.pr.ros":"roster","m3p.f.pr.inv":"inventory",
    "m3p.f.pr.act":"activity","m3p.f.pr.buy":"offers","m3p.f.ar.pro":"allianceProfile",
    "m3p.f.ar.ros":"sharedRoster","m3p.f.ar.inv":"allianceInventory","m3p.f.ar.act":"allianceActivity",
    "m3p.f.ar.raid":"allianceHistoryRaid","m3p.f.ar.war":"allianceHistoryWar"};
  const scopes=route.scope.split("|");
  const granted=scopes.filter(scope=>selectedScopes()[scopeKeys[scope]||scope]===true);
  return granted.length?{ok:true,label:granted.map(scope=>SCOPE_LABELS[scope]||scope).join(" / ")+
    " autorisé"}:{ok:false,label:"autorisation manquante : "+scopes.join(" ou ")};
}
function routeQueryKey(route,params,target,historyMode,historyId){
  return JSON.stringify([route.id,params,target||"",historyMode||"",historyId||""]);
}
function resultVariants(entry){return entry?.variants|| (entry?[entry]:[]);}
function variantLabel(id,entry){
  const params=entry.data?.params||{};const suffix=params.itemType?` · itemType=${params.itemType}`:
    entry.route?.id==="personal-inventory"?" · tous les types (sans itemType)":
    Object.keys(params).length?" · "+JSON.stringify(params):"";
  const source=entry.source==="cache"?" · cache":" · API";
  const page=entry.queryKey?.endsWith("|one")?" · une page":entry.queryKey?.endsWith("|all")?" · pagination":"";
  return id+suffix+source+page;
}
function targetOptions(route){
  const id=route.id;
  let sourceId=id==="personal-event"?"personal-events":
    id==="player-card-member"||id==="roster-member"||id==="alliance-card-by-id"||id==="alliance-members-by-id"?"alliance-members":
    id==="alliance-history-detail"?"alliance-history":id==="recruiting-recruit"?"recruiting-recruits":null;
  const source=sourceId&&state.results.get(sourceId)?.data;
  const rows=(source?.pages||[]).flatMap(p=>Array.isArray(p.payload?.data)?p.payload.data:[]);
  return rows.map(row=>({id:row?.id,label:row?.name||row?.card?.name||row?.id})).filter(row=>row.id);
}
function paramValue(section,key){
  const input=section.querySelector(`[data-param="${CSS.escape(key)}"]`);return input?input.value:"";
}
function paramsFor(route,section){
  const params={};for(const key of route.params){if(key==="page")continue;
    const value=paramValue(section,key);if(value!=="")params[key]=value;}
  return params;
}
function inputForParam(route,key,container){
  const wrap=node("label",null,container,"param-field");node("span",key,wrap);
  const options=route.parameterOptions?.[key];let input;
  if(Array.isArray(options)){
    input=node("select",null,wrap);input.dataset.param=key;
    for(const option of options){const opt=node("option",null,input);opt.value=option===null?"":String(option);
      opt.textContent=option===null?"Sans filtre":String(option);}
    if(route.defaults?.[key])input.value=route.defaults[key];
  }else{
    input=node("input",null,wrap);input.dataset.param=key;input.type=key.toLowerCase().includes("tcp")||key==="avgTcp"?"number":"text";
    input.autocomplete="off";input.maxLength=key==="search"?120:80;
    if(route.defaults?.[key])input.value=route.defaults[key];
    if(key==="minTcp"||key==="maxTcp"||key==="avgTcp")input.min="0";
  }
}
function renderRoute(route,container){
  const card=node("article",null,container,"endpoint-card");
  const top=node("div",null,card,"endpoint-top");
  const check=node("input",null,top);check.type="checkbox";check.className="route-check";check.dataset.endpoint=route.id;
  check.setAttribute("aria-label","Sélectionner "+route.label);
  const title=node("strong",route.label,top);title.className="endpoint-label";
  node("code",route.path,card,"route-path");
  const archive=state.selected?.record?.archiveAvailability?.[route.id];
  if(archive)node("p",`Archive R2 · ${archive.source} · ${archive.capturedAt||"date inconnue"} · ${archive.count??"nombre inconnu"} entrées · ${archive.complete?"complète":"complétude inconnue"}`,card,"small-note");
  else if(state.selected?.record?.canReadCache)node("p","Aucune archive R2 répertoriée pour cette route. Un cache normalisé peut exister.",card,"small-note");
  const routeMode=typeof route?.mode==="string"?route.mode:"";
  const hasDynamicPath=typeof route?.path==="string"&&route.path.includes("{");
  const modeMissing=hasDynamicPath&&!routeMode;
  const scope=scopeStatus(route);const status=modeMissing?"bloqué : mode de route indisponible":
    route.available?scope.label:
    route.availabilityReason==="route-only-in-manual-not-confirmed-by-current-openapi"?
      "bloqué : route du manuel absente de l’OpenAPI actuel; autorisation à confirmer":
      "bloqué : autorisation du joueur cible ou relation non vérifiable";
  node("p",status,card,"endpoint-access "+(route.available&&scope.ok&&!modeMissing?"available":"unavailable"));
  if(route.validationEndpoint)node("p","Vérification préalable : GET "+route.validationEndpoint+
    " (1 requête supplémentaire).",card,"small-note");
  if(route.refreshPolicy)node("p",route.refreshPolicy,card,"small-note");
  if(route.source!=="openapi-beta-0.2.1")node("p","Route citée dans le manuel du 5 novembre 2026, mais absente de l’OpenAPI Scopely actuel; aucun appel ne sera émis tant que le chemin et son autorisation ne sont pas confirmés.",card,"small-note");
  if(route.id==="personal-inventory")node("p","Sans itemType = réponse globale. En consultation R2, choisir un type affiche son archive filtrée si elle existe.",card,"small-note");
  if(!route.available||!scope.ok||modeMissing)check.disabled=true;
  const params=node("div",null,card,"param-grid");
  for(const key of route.params)if(!["page","perPage"].includes(key))inputForParam(route,key,params);
  if(hasDynamicPath&&!routeMode.startsWith("history-")&&routeMode!=="current-alliance"){
    const targetName=route.path.match(/\{([^}]+)\}/)?.[1]||"targetId";
    const target=node("label",null,params,"param-field");node("span",targetName+" (identifiant issu d’une réponse autorisée)",target);
    const select=node("select",null,target);select.dataset.target="true";
    node("option","Charger une liste autorisée ou choisir un identifiant",select).value="";
    for(const option of targetOptions(route)){const opt=node("option",option.label,select);opt.value=option.id;}
    const free=node("input",null,target);free.type="text";free.dataset.targetFallback="true";free.placeholder="Identifiant exact";free.maxLength=128;
    select.addEventListener("change",()=>{if(select.value)free.value=select.value;});
    free.addEventListener("input",()=>{if([...select.options].some(o=>o.value===free.value))select.value=free.value;else select.value="";});
  }
  if(route.path.includes("{allianceHistoryMode}")){
    const wrap=node("label",null,params,"param-field");node("span","allianceHistoryMode",wrap);
    const select=node("select",null,wrap);select.dataset.special="allianceHistoryMode";
    for(const value of ["raid","war","battleworld"]){const opt=node("option",value,select);opt.value=value;}
    const historyWrap=node("label",null,params,"param-field");node("span","historyId (utilise full avec prudence)",historyWrap);
    const history=node("input",null,historyWrap);history.dataset.special="historyId";history.maxLength=128;
  }
  if(route.paged){const wrap=node("label",null,params,"param-field");node("span","perPage (adaptation automatique si la réponse est trop grande)",wrap);
    const input=node("input",null,wrap);input.type="number";input.min="1";input.step="1";
    input.dataset.param="perPage";input.value="10000";}
  const result=node("div",null,card,"endpoint-status");result.id="endpoint-status-"+route.id;
}
function renderCatalog(){
  const root=$("#endpoint-catalog");root.replaceChildren();const categories=[...new Set([...UI_CATEGORIES,...state.catalog.map(x=>x.category)])];
  const selector=$("#category-select");selector.replaceChildren(node("option","Choisir une catégorie",selector));selector.firstChild.value="";
  for(const category of categories){const options=state.catalog.filter(r=>r.category===category);if(!options.length)continue;
    const option=node("option",category,selector);option.value=category;
    const details=node("details",null,root,"endpoint-category");const summary=node("summary",category,details);
    node("span",` (${options.length} routes GET)`,summary,"category-count");
    const body=node("div",null,details,"endpoint-list");for(const route of options)renderRoute(route,body);
  }
}
function setActions(cache=false,live=false){
  $("#load-cache").disabled=!cache;
  for(const id of ["#collect-selected","#collect-category","#collect-all"])$(id).disabled=!live;
}
function renderPlayers(){
  const select=$("#player-select"),filter=$("#player-filter");select.replaceChildren();
  const subjectNumbers=new Map();
  for(const a of state.accounts)if(a.subjectGroup&&!subjectNumbers.has(a.subjectGroup))subjectNumbers.set(a.subjectGroup,subjectNumbers.size+1);
  const memberNumbers=new Map();
  for(const a of state.accounts)if(a.msfGroup&&!memberNumbers.has(a.msfGroup))memberNumbers.set(a.msfGroup,memberNumbers.size+1);
  state.optionRows=state.accounts.map((account,index)=>({kind:"account",value:"account:"+account.playerRef,
    label:(account.name||"Compte Scopely "+(index+1))+" — "+(account.alliance||"Alliance inconnue")+(account.msfGroup?" · association MSF "+memberNumbers.get(account.msfGroup):account.subjectGroup?" · identité Scopely "+subjectNumbers.get(account.subjectGroup):""),
    search:[account.name,account.alliance].join(" "),account}));
  function fill(){
    const query=filter.value.trim().toLocaleLowerCase("fr"),selected=select.value;select.replaceChildren();
    node("option","Choisir un compte connecté",select).value="";
    for(const row of state.optionRows){if(query&&!row.search.toLocaleLowerCase("fr").includes(query))continue;
      const opt=node("option",row.label,select);opt.value=row.value;if(row.value===selected)opt.selected=true;}
  }
  fill();filter.oninput=fill;
  const ownAccount=state.optionRows.filter(row=>row.account.isCurrentBrowserAccount);
  if(ownAccount.length===1){select.value=ownAccount[0].value;select.dispatchEvent(new Event("change"));}
  const c=state.counts||{};
  $("#player-status").textContent=`${c.connected||0} sessions OAuth enregistrées · ${c.usable||0} accès locaux actifs · ${c.refreshRequired||0} à renouveler · ${c.unavailable||0} indisponibles · ${c.consented||0} consentements explorateur.`+
    (state.registryLimited?" Registre incomplet, limite de lecture atteinte.":"")+" Les accès actifs sont vérifiés localement sans appel Scopely.";
}
function renderPlayerDetails(){
  const root=$("#player-details");root.replaceChildren();setActions();
  if(!state.selected)return;
  const account=state.selected.record;state.playerRef=account.canReadCache?account.playerRef:null;
  state.liveAccess=account.canExploreLive===true;
  const status=({"active":"accès local actif","refresh-required":"renouvellement à vérifier",
    "reconnect-or-unavailable":"reconnexion ou vérification nécessaire"})[account.oauthStatus]||account.oauthStatus;
  node("p",`${account.name||"Compte connecté"} · OAuth : ${status} · consentement explorateur : ${account.explorerConsentStatus==="active"?"accordé":"absent ou expiré"}.`,root);
  node("p",`Dernière archive connue : ${account.lastRetrievedAt||"inconnue"}. Expiration de l’accès : ${account.accessExpiresAt?new Date(account.accessExpiresAt).toLocaleString("fr-FR"):"inconnue"}.`,root);
  if(account.scopes){const list=node("ul",null,root,"scope-list");for(const [name,ok] of Object.entries(account.scopes)){
    const label=({profile:"profil",roster:"roster",inventory:"inventaire",activity:"activité",offers:"offres",
      allianceProfile:"profil d’alliance",sharedRoster:"roster partagé",allianceInventory:"inventaire d’alliance",
      allianceActivity:"activité d’alliance",allianceHistoryRaid:"raid et Battleworld",allianceHistoryWar:"guerre"})[name]||name;
    node("li",`${label}: ${ok?"accordé":"absent"}`,list);}}
  if(account.isCurrentBrowserAccount&&account.canExploreLive){
    node("p","Ton compte OAuth est lié à cette session propriétaire. Aucun consentement supplémentaire n’est nécessaire.",root,"small-note");
  }else if(account.canReadCache&&!account.canExploreLive){
    node("p","Les archives R2 déjà accessibles dans l’administration restent consultables. Pour une collecte directe, le titulaire doit autoriser l’explorateur depuis sa session.",root,"small-note");
    const link=node("a","Ouvrir la gestion du consentement de mon compte",root,"button secondary");link.href="/scopely-explorer-consent.html";link.target="_blank";link.rel="noopener";
  }else if(account.explorerConsentStatus!=="active"){
    node("p","Le titulaire doit autoriser la consultation de son compte dans l’explorateur depuis son propre navigateur. Le consentement au partage du roster ne couvre pas cet usage.",root,"unavailable");
    const link=node("a","Ouvrir la gestion du consentement de mon compte",root,"button secondary");link.href="/scopely-explorer-consent.html";link.target="_blank";link.rel="noopener";
  }else if(!account.canReadCache){
    node("p","La session enregistrée est indisponible. Le titulaire doit reconnecter son compte Scopely.",root,"unavailable");
  }else if(account.oauthStatus==="refresh-required"){
    node("p","Les archives restent consultables. Une exploration explicite tentera de renouveler l’accès OAuth.",root,"small-note");
  }
  setActions(account.canReadCache===true,account.canExploreLive===true);renderCatalog();
  if(account.canReadCache){clearInterval(state.pollTimer);state.pollTimer=setInterval(checkAccess,25000);}
}
async function loadPlayers(){
  $("#load-players").disabled=true;$("#player-status").textContent="Lecture du registre OAuth…";
  let phase="request";
  try{
    state.selectionEpoch++;clearInterval(state.pollTimer);clearResults();state.selected=null;state.playerRef=null;setActions();
    const catalog=await api("/admin/api/scopely-explorer/catalog");state.catalog=catalog.endpoints||[];
    let cursor=null,pages=0,accounts=[],counts={},limited=false;
    do{
      const batch=await api("/admin/api/scopely-explorer/players"+(cursor?"?cursor="+encodeURIComponent(cursor):""));
      accounts.push(...(batch.accounts||[]));for(const [key,value] of Object.entries(batch.counts||{}))counts[key]=(counts[key]||0)+value;
      limited=limited||batch.registryLimited===true;cursor=batch.nextCursor||null;pages++;
    }while(cursor&&pages<2500);
    state.accounts=accounts;state.counts=counts;state.registryLimited=limited||!!cursor;state.loadedPlayers=true;
    phase="render";renderCatalog();renderPlayers();
    if(!accounts.length)$("#player-details").textContent="Aucun compte OAuth durable trouvé. Connecte ton compte depuis le parcours Scopely existant, puis recharge la liste.";
  }catch(error){$("#player-status").textContent=explorerLoadErrorMessage(error,phase);}
  finally{$("#load-players").disabled=false;}
}
function clearResults(){
  state.campaign?.controller.abort();state.campaign=null;
  state.controller?.abort();state.controller=null;state.results.clear();resetResourceView();$("#search-results").replaceChildren();
  $("#search-status").textContent="";$("#global-view").replaceChildren();$("#cancel-collect").disabled=true;
  for(const route of state.catalog){const status=$("#endpoint-status-"+route.id);if(status)status.replaceChildren();}
}
function selectedEntry(value){
  const row=state.optionRows?.find(item=>item.value===value);if(!row)return null;
  return {kind:row.kind,record:row.account};
}
function onPlayerChange(){
  state.selectionEpoch++;clearInterval(state.pollTimer);clearResults();state.playerRef=null;state.liveAccess=false;
  const row=selectedEntry($("#player-select").value);state.selected=row;renderPlayerDetails();
  if(row?.kind==="account")checkAccess();
}
async function checkAccess(){
  const ref=state.playerRef,epoch=state.selectionEpoch;
  if(!ref)return;
  try{
    const result=await api("/admin/api/scopely-explorer/access?playerRef="+encodeURIComponent(ref));
    if(epoch!==state.selectionEpoch||ref!==state.playerRef)return;
    if(["authorized","refresh-required","archive-only"].includes(result.status)){
      state.liveAccess=result.canExploreLive===true;setActions(true,state.liveAccess);return;
    }
    clearResults();state.liveAccess=false;state.playerRef=null;setActions();
    $("#player-status").textContent="Session indisponible. Les réponses en mémoire ont été effacées. Recharge la liste.";
  }catch(error){
    if(epoch!==state.selectionEpoch||ref!==state.playerRef)return;
    clearResults();state.liveAccess=false;state.playerRef=null;setActions();
    clearInterval(state.pollTimer);state.pollTimer=null;
    $("#player-status").textContent="Autorisation expirée ou révoquée. Les réponses en mémoire ont été effacées.";
  }
}

function routeControls(route){
  const card=$("#endpoint-status-"+route.id)?.closest(".endpoint-card");if(!card)return null;
  const target=card.querySelector("[data-target-fallback]")?.value.trim()||card.querySelector("[data-target]")?.value||"";
  const special={};for(const el of card.querySelectorAll("[data-special]"))special[el.dataset.special]=el.value;
  const params=paramsFor(route,card);
  return {params,targetId:target,...special};
}
function endpointCost(route){return (route.paged?($("#single-page").checked?1:2):1)+(route.validationEndpoint?1:0);}
function selectedRoutes(mode){
  if(mode==="selected")return state.catalog.filter(route=>$(".route-check[data-endpoint="+CSS.escape(route.id)+"]")?.checked);
  if(mode==="category")return state.catalog.filter(route=>route.category===$("#category-select").value);
  return state.catalog;
}
function renderEndpointMeta(route,data){
  const status=$("#endpoint-status-"+route.id);if(!status)return;status.replaceChildren();
  const details=node("div",null,status,"result-meta");
  const infos=[`Route: ${data.route||route.path}`,`Paramètres: ${JSON.stringify(data.params||{})}`,
    `HTTP: ${data.httpStatus??"cache"}`,`Récupéré: ${data.retrievedAt||data.receivedAt||"inconnue"}`,
    `Lignes: ${data.rowCount??data.totalRows??"—"}`,`Pages: ${data.pageCount??data.pages?.length??"—"}`,
    `Total annoncé: ${data.totalAnnounced??"inconnu"}`,`Complétude: ${data.completeness|| (data.complete===true?"confirmée":"non confirmée")}`,
    `Taille: ${data.bytes??"—"} octets`,data.reason?`Indisponibilité: ${data.reason}`:""].filter(Boolean);
  for(const line of infos)node("p",line,details);
  if(data.status==="cached"){
    for(const source of data.sources||[]){node("p",source.representation==="normalized-cache"?
      "Cache normalisé seulement : la réponse Scopely originale n’est plus disponible.":
      "Archive R2 d’origine consultée; aucun appel Scopely n’a été déclenché.",details);
      node("p",`Source ${source.endpoint||route.path}; récupéré ${source.retrievedAt||source.receivedAt||"date inconnue"}; pages ${source.pageCount??source.pages?.length??"inconnues"}; total annoncé ${source.totalAnnounced??"inconnu"}; complétude ${source.complete===true?"confirmée":"non confirmée"}.`,details);
      node("p",`Provenance ${source.provenance||"cache personnel"} · ${source.rowCount??"—"} lignes · ${source.bytes??"—"} octets chargés.`,details,"small-note");
      if(source.completeness==="partial")node("p",`Archive partielle · ${source.pageCount} pages disponibles / ${source.expectedPages??"?"} attendues · ${source.percentage?.toFixed(1)??"?"} % · ${source.completenessReason}`,details,"unavailable");
      if(source.originalAvailable===false)node("p","La vue originale est indisponible pour cette source.",details,"unavailable");}
  }
  if(data.refreshPolicy)node("p",data.refreshPolicy,details,"small-note");
  if(data.complete!==true&&data.completeness!=="confirmed"&&data.completenessReason)
    node("p","Complétude non confirmée : "+data.completenessReason,details,"unavailable");
  const stored=state.results.get(route.id);if(stored)renderGlobal();
}
async function runRoutes(routes,source,continueArchive=false){
  const playerRef=state.playerRef,selectionEpoch=state.selectionEpoch;
  if(!playerRef||state.selected?.kind!=="account"){$("#campaign-status").textContent="Choisis un compte connecté ayant autorisé la consultation.";return;}
  if(source==="live"&&!state.liveAccess){$("#campaign-status").textContent="La session Scopely est indisponible; seule la consultation des caches autorisés est possible.";return;}
  const eligible=routes.filter(route=>route.available&&(source==="cache"||scopeStatus(route).ok));
  if(!eligible.length){$("#campaign-status").textContent=source==="cache"?"Aucune route sélectionnée.":"Aucune route sélectionnée n’est accessible avec les consentements actuels.";return;}
  state.campaign?.controller.abort();
  const campaign={id:++state.campaignSequence,playerRef,selectionEpoch,source,controller:new AbortController()};
  state.campaign=campaign;state.controller=campaign.controller;
  const isCurrent=()=>state.campaign===campaign&&state.playerRef===playerRef&&
    state.selectionEpoch===selectionEpoch&&!campaign.controller.signal.aborted;
  $("#cancel-collect").disabled=false;
  const force=$("#force-refresh").checked;
  const plan=eligible.reduce((sum,route)=>sum+(route.paged?($("#single-page").checked?1:2):1)+(route.validationEndpoint?1:0),0);
  $("#campaign-status").textContent=source==="cache"?
    `Consultation du cache de ${eligible.length} endpoints; aucun appel Scopely ne sera effectué.`:
    `Campagne planifiée : ${eligible.length} endpoints, jusqu’à ${plan} requêtes GET par lot. Les routes volumineuses se poursuivent par lots de deux pages.`;
  let done=0;
  try{
    for(const route of eligible){
      if(!isCurrent())break;
      const fields=routeControls(route)||{params:{}};
      const historyScope=fields.allianceHistoryMode==="war"?"allianceHistoryWar":"allianceHistoryRaid";
      if(source==="live"&&route.path.includes("{allianceHistoryMode}")&&!selectedScopes()[historyScope]){
        const status=$("#endpoint-status-"+route.id);if(status)status.textContent=`Scope manquant pour ${fields.allianceHistoryMode}: ${historyScope}.`;
        done++;continue;
      }
      const key=routeQueryKey(route,fields.params,fields.targetId,fields.allianceHistoryMode,fields.historyId)+($("#single-page").checked?"|one":"|all");
      let prior=resultVariants(state.results.get(route.id)).find(item=>item.queryKey===key);
      let archiveRun=continueArchive?prior?.data?.sources?.find(item=>item.nextArchivePage)?.runId:null;
      let archivePage=continueArchive&&source==="cache"?
        prior?.data?.sources?.find(item=>item.nextArchivePage)?.nextArchivePage||1:1;
      if(source==="live"&&!force&&prior?.data?.complete===true){
        done++;$("#campaign-status").textContent=`${done}/${eligible.length} — ${route.label} déjà complet; requête ignorée.`;continue;
      }
      let startPage=source==="live"&&!force&&Number.isSafeInteger(prior?.data?.nextPage)?prior.data.nextPage:1;
      const status=$("#endpoint-status-"+route.id);if(status)status.textContent=source==="cache"?"Lecture du cache…":startPage>1?`Reprise à la page ${startPage}…`:"Requête GET explicite…";
      let retries=0,restarts=0,pageSize=Number(startPage>1?prior?.data?.pages?.[0]?.payload?.meta?.perPage:fields.params?.perPage)||10000;
      let firstBatch=true;
      while(isCurrent()){
      try{
        let data;
        if(source==="cache"){
          data=await api(`/admin/api/scopely-explorer/cache?playerRef=${encodeURIComponent(playerRef)}&endpoint=${encodeURIComponent(route.id)}&archivePage=${archivePage}${route.id==="personal-inventory"&&fields.params.itemType?"&inventoryType="+encodeURIComponent(fields.params.itemType):""}${archiveRun?"&archiveRun="+encodeURIComponent(archiveRun):""}`,{signal:campaign.controller.signal});
        }else{
          data=await api("/admin/api/scopely-explorer/read",{method:"POST",signal:campaign.controller.signal,
            body:JSON.stringify({playerRef,endpoint:route.id,confirmed:true,params:route.paged?{...fields.params,perPage:pageSize}:fields.params,
              pages:$("#single-page").checked?"one":"all",batchPages:2,...(startPage>1?{startPage}:{}),
              ...(fields.targetId?{targetId:fields.targetId}:{}),
              ...(fields.allianceHistoryMode?{allianceHistoryMode:fields.allianceHistoryMode}:{}),
              ...(fields.historyId?{historyId:fields.historyId}:{})})});
        }
        if(!isCurrent())break;
        if(data.status==="unavailable"||data.status==="error")throw Object.assign(Error(data.reason||"data-unavailable"),{status:data.httpStatus||403,body:data});
        if(source==="live"&&["player-consent-revoked-or-expired","session-unavailable","scope-insufficient"].includes(data.reason)){
          clearResults();state.liveAccess=false;state.playerRef=null;
          $("#campaign-status").textContent="Autorisation révoquée ou session expirée. Toutes les réponses de cette session ont été effacées.";
          break;
        }
        let merged=data;
        if(source==="cache"&&data.sources)merged=mergeArchivePages(archivePage>1?prior?.data:null,data);
        if(source==="live"&&route.paged&&!(firstBatch&&$("#single-page").checked)){
          try{merged=mergeLivePages(startPage>1?prior?.data:null,data,startPage);}
          catch(error){
            if(error.message==="snapshot-changed"&&restarts++<2){
              startPage=1;prior=null;firstBatch=true;retries=0;
              if(status)status.textContent="Données modifiées, reprise depuis la première page.";
              continue;
            }
            throw error;
          }
          const effective=merged.pages?.[0]?.payload?.meta?.perPage;
          if(Number.isSafeInteger(effective)&&effective>0)pageSize=effective;
        }
        const memoryBytes=merged.bytes||0;
        const entry={data:merged,route,source,memoryBytes,retrievedAt:merged.retrievedAt||merged.receivedAt||null,
          category:route.category,queryKey:key,searchData:source==="cache"?merged.sources||[]:merged};
        const variants=resultVariants(state.results.get(route.id)).filter(item=>item.queryKey!==key);
        variants.push(entry);entry.variants=variants;state.results.set(route.id,entry);renderEndpointMeta(route,merged);
        prior=entry;firstBatch=false;retries=0;
        const received=source==="cache"?(merged.sources||[]).reduce((n,s)=>n+(s.pages||[]).reduce((a,p)=>a+(Array.isArray(p.payload?.data)?p.payload.data.length:1),0),0):merged.rowCount;
        const total=source==="cache"?(merged.sources||[]).find(s=>s.totalAnnounced!=null)?.totalAnnounced:merged.totalAnnounced;
        if(status)node("p",`${route.label} : ${(received??0).toLocaleString("fr-FR")}${total!=null?" / "+total.toLocaleString("fr-FR"):""} lignes${total>0?" — "+Math.min(100,Math.floor(100*received/total))+" %":""} · ${merged.complete?"complet":merged.nextPage||(merged.sources||[]).some(s=>s.nextArchivePage)?"collecte en cours":"complétude non confirmée"}`,status,"collection-progress");
        if(route.id==="personal-inventory")renderResources();
        // A Worker can return useful pages followed by an upstream failure.
        // Keep those pages and honor the provider's retry instruction before
        // requesting the first missing page.
        if(source==="live"&&data.status==="partial"&&merged.nextPage&&data.reason){
          startPage=merged.nextPage;
          if(["rate-limited","provider-timeout","provider-unavailable","response-too-large"].includes(data.reason)||
            data.reason==="invalid-provider-json"&&data.providerHttpStatus===472){
            throw Object.assign(Error(data.reason),{status:data.providerHttpStatus||502,
              body:{reason:data.reason,httpStatus:data.providerHttpStatus,
                retryAfterSeconds:data.retryAfterSeconds}});
          }
          if(status)node("p","Collecte partielle : "+data.reason,status,"unavailable");
          break;
        }
        if(source==="live"&&!$("#single-page").checked&&merged.nextPage){
          startPage=merged.nextPage;continue;
        }
        if(source==="cache"){
          const next=(merged.sources||[]).find(item=>item.nextArchivePage);
          if(next){archivePage=next.nextArchivePage;archiveRun=next.runId||null;continue;}
        }
        break;
      }catch(error){
        if(!isCurrent())break;
        if(error.status===403&&["player-consent-revoked-or-expired","player-consent-or-session-unavailable","session-unavailable","scope-insufficient"].includes(error.body?.reason)){
          clearResults();state.liveAccess=false;state.playerRef=null;
          $("#campaign-status").textContent="Autorisation révoquée ou session expirée. Toutes les réponses de cette session ont été effacées.";
          break;
        }
        if(source==="live"&&[400,422,472].includes(error.body?.httpStatus)&&pageSize>1){
          startPage=1;prior=null;firstBatch=true;
          pageSize=Math.max(1,Math.floor(pageSize/2));continue;
        }
        if(source==="live"&&(error.body?.reason==="response-too-large"||error.body?.reason==="invalid-provider-json"&&error.body?.httpStatus===472)&&pageSize>1){
          startPage=1;prior=null;firstBatch=true;pageSize=Math.max(1,Math.floor(pageSize/2));continue;
        }
        if(source==="live"&&(error.status===429||["provider-timeout","provider-unavailable"].includes(error.body?.reason))&&
          error.body?.reason!=="offers-refresh-window-active"&&retries<3){
          const header=error.body?.retryAfterSeconds;
          const seconds=header&&/^\d+$/.test(header)?Number(header):header?Math.max(0,(Date.parse(header)-Date.now())/1000):NaN;
          const delay=Number.isFinite(seconds)?seconds*1000:Math.min(8000,1000*2**retries);
          retries++;if(status)status.textContent=`Nouvelle tentative dans ${Math.ceil(delay/1000)} s.`;
          try{await resourceWait(delay,campaign.controller.signal);}catch(waitError){if(campaign.controller.signal.aborted)break;throw waitError;}continue;
        }
        if(error.status===429){if(status)status.textContent=error.body?.reason==="offers-refresh-window-active"?
            `Offres conservées jusqu’au ${error.body.nextAllowedAt||"rafraîchissement Scopely"}; aucune requête répétée.`:
            "Limitation de débit Scopely (HTTP 429). Campagne arrêtée; attendre avant une nouvelle tentative.";
          $("#campaign-status").textContent="Campagne interrompue par la fenêtre de rafraîchissement Scopely ou HTTP 429. Aucune relance automatique.";break;}
        if(error.name==="AbortError"||campaign.controller.signal.aborted)break;
        if(status){status.replaceChildren();const body=error.body||{};
          node("p",`Indisponible : ${body.reason||error.message}${error.status?" (HTTP "+error.status+")":""}`,status);
          if(body.route||body.params)node("p",`Route: ${body.route||route.path}; paramètres: ${JSON.stringify(body.params||fields.params||{})}; récupéré: ${body.receivedAt||"inconnue"}.`,status);
          if(body.message)node("p",body.message,status);}
        break;
      }
      }
      if(!isCurrent())break;
      done++;$("#campaign-status").textContent=`${done}/${eligible.length} — ${route.label}; progression de la campagne.`;
    }
    if(state.campaign===campaign&&state.playerRef===playerRef&&state.selectionEpoch===selectionEpoch){
      if(campaign.controller.signal.aborted)$("#campaign-status").textContent="Campagne annulée. Les réponses déjà chargées restent affichées jusqu’au changement de compte.";
      else if(done>=eligible.length)$("#campaign-status").textContent=`Campagne terminée : ${done}/${eligible.length} routes examinées. Vérifie la complétude de chaque route.`;
    }
  }finally{
    if(state.campaign===campaign){$("#cancel-collect").disabled=true;state.controller=null;state.campaign=null;renderGlobal();renderResources();if(!state.archiveController)void syncResourceReferences();}
  }
}

function originalView(entry){
  if(entry.source==="cache")return {status:entry.data.status,sources:entry.data.sources||[],reason:entry.data.reason};
  return entry.data;
}
function normalizedView(entry){
  const data=entry.data;
  if(entry.source==="cache")return (data.sources||[]).map(source=>source.representation==="normalized-cache"?
    {representation:source.representation,originalAvailable:false,data:source.data}: 
    {representation:source.representation,originalAvailable:true,normalizationStatus:"aucune projection commune",data:null});
  if(data.normalizationStatus==="available")return data.normalized;
  return {status:"no-existing-projection",message:"Aucune représentation normalisée existante pour cet endpoint.",originalAvailable:true};
}
function flattenFields(value,path="$",out=new Map()){
  if(Array.isArray(value)){value.forEach((item,index)=>flattenFields(item,`${path}[${index}]`,out));return out;}
  if(!own(value))return out;
  for(const [key,child] of Object.entries(value)){const p=pathKey(path,key);out.set(p,child);flattenFields(child,p,out);}return out;
}
function comparisonView(entry){
  const raw=entry.data?.pages?.flatMap(page=>Array.isArray(page.payload?.data)?page.payload.data:[])||[];
  const normalized=entry.data?.normalized;
  if(entry.data?.normalizationStatus!=="available"||!Array.isArray(normalized))
    return {status:"no-existing-projection",message:"Cet endpoint n’a pas de projection normalisée partagée par LoSP.",
      originalFields:[...flattenFields(entry.data).keys()],retained:[],transformed:[],ignored:[]};
  const rows=new Map(normalized.map(row=>[String(row?.id),row]));
  const retained=[],transformed=[],ignored=[],recognized=new Set(["id","power","level","gearTier","yellowStars","redStars","activeYellow","activeRed","abilityLevels","gearSlots","iso8"]);
  for(const sourceRow of raw){const output=rows.get(String(sourceRow?.id));
    for(const [key,value] of Object.entries(sourceRow||{})){
      if(!output||!Object.hasOwn(output,key)){ignored.push({id:sourceRow?.id,field:key,value,classification:recognized.has(key)?"non conservé par la projection":"non reconnu ou ignoré par la projection"});continue;}
      const out=output[key];const equal=JSON.stringify(value)===JSON.stringify(out);
      (equal?retained:transformed).push({id:sourceRow?.id,field:key,source:value,normalized:out});
    }
  }
  return {status:"comparison",sourceRows:raw.length,normalizedRows:normalized.length,retained,transformed,ignored,
    note:"Les champs absents de la projection sont signalés pour examen; leur signification métier n’est pas déduite."};
}
function treeNode(key,value,path,parent){
  const holder=node("div",null,parent,"json-node");
  holder.dataset.jsonPath=path;
  if(value!==null&&typeof value==="object"){
    const details=node("details",null,holder,"json-branch");details.dataset.jsonPath=path;
    const summary=node("summary",null,details);const count=Array.isArray(value)?value.length:Object.keys(value).length;
    node("span",`${key}: ${Array.isArray(value)?"tableau":"objet"} (${count})`,summary);
    details.populate=()=>{
      if(details.dataset.loaded)return;details.dataset.loaded="true";
      const childRoot=node("div",null,details,"json-children");
      const entries=Array.isArray(value)?value.map((v,i)=>[i,v]):Object.entries(value);
      for(const [childKey,child] of entries)treeNode(String(childKey),child,pathKey(path,childKey),childRoot);
    };
    details.addEventListener("toggle",()=>{if(details.open)details.populate();});
  }else{
    node("span",key+": ",holder,"json-key");node("code",value===null?"null":String(value),holder,"json-value");
  }
}
function tableView(data,endpoint,host){
  const pageSets=data.pages?[data.pages]:(data.sources||[]).map(source=>source.pages||[]);
  const rows=pageSets.flatMap(pages=>pages.flatMap(page=>Array.isArray(page.payload?.data)?page.payload.data:[]));
  if(!rows.length||!rows.every(own))return;
  const keys=[...new Set(rows.flatMap(row=>Object.keys(row)))].slice(0,16);if(!keys.length)return;
  const wrap=node("details",null,host,"table-disclosure");node("summary","Tableau des lignes",wrap);
  const filter=node("input",null,wrap);filter.type="search";filter.placeholder="Filtrer les lignes du tableau";filter.setAttribute("aria-label","Filtrer les lignes");
  const table=node("table",null,wrap,"data-table");const head=node("thead",null,table),tr=node("tr",null,head);
  let sortKey=null,sortDesc=false;for(const key of keys){const th=node("th",null,tr);const button=node("button",key,th,"table-sort");button.addEventListener("click",()=>{if(sortKey===key)sortDesc=!sortDesc;else{sortKey=key;sortDesc=false;}draw();});}
  const tbody=node("tbody",null,table);
  function draw(){tbody.replaceChildren();let view=rows.filter(row=>!filter.value||JSON.stringify(row).toLocaleLowerCase("fr").includes(filter.value.toLocaleLowerCase("fr")));
    if(sortKey)view.sort((a,b)=>String(a[sortKey]??"").localeCompare(String(b[sortKey]??""),"fr",{numeric:true})*(sortDesc?-1:1));
    const count=Math.min(view.length,200);for(let i=0;i<count;i++){const row=view[i],line=node("tr",null,tbody);
      for(const key of keys)node("td",typeof row[key]==="object"?JSON.stringify(row[key]):String(row[key]??""),line);}
    const existing=wrap.querySelector(".table-count");if(existing)existing.remove();node("p",`${view.length} lignes; ${count} affichées au maximum.`,wrap,"table-count");}
  filter.addEventListener("input",draw);draw();
}
function renderGlobal(){
  const root=$("#global-view");root.replaceChildren();const entries=[...state.results.entries()];
  if(!entries.length){node("p","Aucune réponse chargée.",root);return;}
  for(const [id,latest] of entries)for(const entry of resultVariants(latest)){
    const variant=variantLabel(id,entry),details=node("details",null,root,"global-endpoint");
    details.dataset.jsonPath="$["+JSON.stringify(variant)+"]";
    node("summary",`${variant} · ${entry.source==="cache"?"cache":"API"} · ${entry.category}`,details);
    const content=node("div",null,details,"global-endpoint-content");
    details.populate=()=>{
      if(details.dataset.loaded)return;details.dataset.loaded="true";
      const value=state.view==="original"?originalView(entry):state.view==="normalized"?normalizedView(entry):comparisonView(entry);
      if(state.view==="original"&&entry.source==="live")tableView(value,id,content);
      treeNode("Réponse",value,"$["+JSON.stringify(variant)+"]",content);
    };
    details.addEventListener("toggle",()=>{if(details.open)details.populate();});
  }
}
function showSearch(){
  const mode=$("#search-mode").value,value=$("#search-value").value;
  if(mode!=="range"&&!String(value||"").trim()){$("#search-status").textContent="Saisis une valeur à rechercher.";return;}
  const collection=new Map();for(const [id,latest] of state.results.entries())for(const entry of resultVariants(latest)){
    const label=variantLabel(id,entry);collection.set(label,{...entry,
      searchData:entry.source==="cache"?entry.data.sources||[]:entry.data});}
  const found=searchExplorer(collection,{mode,value,tolerance:$("#search-tolerance").value,
    minimum:$("#search-min").value,maximum:$("#search-max").value});
  const root=$("#search-results");root.replaceChildren();
  let offset=0;
  function drawMatches(){
  root.replaceChildren();
  for(const match of found.matches.slice(offset,offset+100)){const item=node("li",null,root,"search-hit");
    node("strong",match.endpoint+" · "+match.category,item);node("p","Chemin JSON : "+match.path,item,"json-path");
    node("p",`Champ ${match.key}; type ${match.type}; valeur ${searchValueText(match.value,match.type)}`,item);
    if(match.retrievedAt)node("p","Récupéré : "+match.retrievedAt,item);
    if(match.parentContext)node("details",null,item).append(node("summary","Contexte parent"),node("code",match.parentContext));
    const button=node("button","Ouvrir dans l’arborescence JSON",item,"secondary");
    button.addEventListener("click",()=>openSearchPath(match));}
  $("#search-status").textContent=`${found.total} correspondances · ${found.total?offset+1:0}–${Math.min(offset+100,found.total)} affichées. Recherche sur toutes les données chargées.`;
  if(offset>0){const prev=node("button","Précédentes",null,"secondary");root.append(prev);prev.onclick=()=>{offset-=100;drawMatches();};}
  if(offset+100<found.total){const next=node("button","Suivantes",null,"secondary");root.append(next);next.onclick=()=>{offset+=100;drawMatches();};}
  }
  drawMatches();
}
function openSearchPath(match){
  $("[data-view='original']")?.click();const root=$("#global-view");const entry=[...root.querySelectorAll("details[data-json-path]")].find(el=>el.dataset.jsonPath===match.ancestors[0]);
  if(!entry){$("#search-status").textContent="L’arborescence doit être développée manuellement pour cette réponse.";return;}
  for(const path of match.ancestors){
    // The global response wrapper and the JSON tree root share the same path.
    // Open both in two passes so the tree root exists before following children.
    for(let pass=0;pass<2;pass++){
      const details=[...root.querySelectorAll("details[data-json-path]")].filter(el=>el.dataset.jsonPath===path);
      for(const detail of details){detail.open=true;detail.populate?.();}
    }
  }
  const target=[...root.querySelectorAll("[data-json-path]")].find(el=>el.dataset.jsonPath===match.path);
  target?.scrollIntoView({behavior:"smooth",block:"center"});
}
function bind(){
  setActions();
  for(const mode of ["fr","en"])$("#resource-"+mode)?.addEventListener("click",()=>enrichResources(mode));
  $("#resource-archive")?.addEventListener("click",()=>syncResourceReferences(true));
  $("#resource-stop")?.addEventListener("click",()=>{state.resourceController?.abort();state.archiveController?.abort();state.archiveController=null;renderResources();});
  $("#resource-export")?.addEventListener("click",exportResources);
  $("#export-original")?.addEventListener("click",exportOriginal);
  for(const id of ["resource-query","resource-quantity","resource-kind","resource-subkind"])$("#"+id)?.addEventListener("input",()=>{
    state.resourceOffset=0;renderResources();});
  $("#resource-next")?.addEventListener("click",()=>{state.resourceOffset+=100;renderResources();});
  $("#resource-prev")?.addEventListener("click",()=>{state.resourceOffset=Math.max(0,state.resourceOffset-100);renderResources();});
  $("#clear-results")?.addEventListener("click",()=>{clearResults();$("#campaign-status").textContent="Résultats en mémoire effacés.";});
  $("#load-players").addEventListener("click",loadPlayers);
  $("#player-select").addEventListener("change",onPlayerChange);
  $("#collect-selected").addEventListener("click",()=>runRoutes(selectedRoutes("selected"),"live"));
  $("#collect-category").addEventListener("click",()=>runRoutes(selectedRoutes("category"),"live"));
  $("#collect-all").addEventListener("click",()=>runRoutes(selectedRoutes("all"),"live"));
  $("#load-cache").addEventListener("click",()=>runRoutes(selectedRoutes("selected"),"cache"));
  $("#cancel-collect").addEventListener("click",()=>state.controller?.abort());
  $("#search-run").addEventListener("click",showSearch);
  $("#search-value").addEventListener("keydown",event=>{if(event.key==="Enter")showSearch();});
  for(const button of document.querySelectorAll("[data-view]"))button.addEventListener("click",()=>{
    state.view=button.dataset.view;for(const item of document.querySelectorAll("[data-view]"))item.classList.toggle("active",item===button);renderGlobal();});
}
async function init(){
  bind();let phase="request";try{const catalog=await api("/admin/api/scopely-explorer/catalog");state.catalog=catalog.endpoints||[];state.referenceCatalog=new Map((catalog.resourceReferences||[]).map(r=>[r.id,r]));phase="render";renderCatalog();}
  catch(error){$("#campaign-status").textContent=explorerLoadErrorMessage(error,phase);}
  window.addEventListener("pagehide",()=>{state.controller?.abort();state.resourceController?.abort();state.archiveController?.abort();state.resourceNames.clear();state.results.clear();clearInterval(state.pollTimer);});
}
if(typeof document!=="undefined"&&$("#endpoint-catalog"))init();

