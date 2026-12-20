// Classification describes the reference, never a personal balance.
// Prefixes are observed conventions and do not establish undocumented semantics.
export function resourceKind(id,reference={},itemType=null){
  const key=String(id||"").toUpperCase();
  if(["SC","HC"].includes(key)||/^ISO8-TIER-\d+(?:-[A-Z0-9]+)*-CURRENCY$/.test(key))
    return {kind:"currency",label:"Monnaie",basis:"identifiant de monnaie"};
  if(/^PERK_BW_/.test(key))return {kind:"mode",label:"Avantage de mode",basis:"préfixe Battleworld présumé"};
  if(/^(FRAME_|PLAYERICON_|COSTUME_)/.test(key))
    return {kind:"cosmetic",label:"Cosmétique",basis:"préfixe observé"};
  if(/^PD_/.test(key)&&reference?.characterId&&reference?.noInv===true&&reference?.noDeco===true)
    return {kind:"cosmetic",label:"Portrait probable",basis:"personnage et indicateurs du catalogue"};
  if(["GEAR","ISOITEM","SHARD","ABILITY_MATERIAL"].includes(itemType))
    return {kind:"progression",label:"Progression",basis:"filtre d’inventaire"};
  if(itemType==="CONSUMABLE")return {kind:"inventory",label:"Objet d’inventaire",basis:"filtre d’inventaire"};
  return {kind:"unknown",label:"Fonction indéterminée",basis:"preuve insuffisante"};
}
export function quantityLabel(row){
  if(row.quantityState==="unexposed")return "Non exposée";
  return row.quantity===null||row.quantity===undefined?"Inconnue":String(row.quantity);
}

// Shared, account-independent description of a game resource. No inventory
// quantity or player identifier belongs in this structure.
const validId=value=>typeof value==="string"&&/^[A-Za-z0-9_-]{1,180}$/.test(value);
const string=value=>typeof value==="string"&&value.length<=12000?value:null;
export function officialResourceImage(value){
  if(typeof value!=="string")return null;
  try{
    const url=new URL(value);
    return url.protocol==="https:"&&url.hostname==="assets.marvelstrikeforce.com"&&
      url.pathname.startsWith("/imgs/")&&!url.username&&!url.password&&!url.search&&!url.hash?url.href:null;
  }catch{return null;}
}
export function resourceCategory(id,item={},itemType=null){
  const key=String(id||"").toUpperCase();
  if(item.isOrb===true)return {category:"orb",subcategory:"orb",basis:"indicateur du catalogue"};
  const known={currency:"currency","iso8-ion":"iso-ion","training-module":"training",energy:"energy"};
  if(known[item.category])return {category:known[item.category],subcategory:item.category,basis:"catalogue LoSP"};
  if(key==="SC"||key==="HC"||/^ISO8-TIER-.*-CURRENCY$/.test(key))
    return {category:"currency",subcategory:key.startsWith("ISO8-")?"ions":"currency",basis:"identifiant documenté"};
  if(/^GEAR_/.test(key)){
    if(item.roles?.includes("equipment"))return {category:"gear",subcategory:"equipment",basis:"emplacement de personnage documenté"};
    if(item.roles?.includes("ingredient"))return {category:"gear",subcategory:"component",basis:"recette documentée"};
    const component=/_MAT(?:_|$)/.test(key);
    return {category:"gear",subcategory:component?"component":Array.isArray(item.directCost)&&item.directCost.length?"crafted":"gear",
      basis:component?"préfixe observé":"identifiant ou composition"};
  }
  if(/^RS_/.test(key))return {category:"red-star",subcategory:"red-star",basis:"préfixe observé"};
  if(/^SHARD_/.test(key))return {category:"shard",subcategory:"character-shard",basis:"préfixe observé"};
  if(/^ISOITEM_/.test(key))return {category:"iso",subcategory:"crystal",basis:"préfixe observé"};
  if(/^ABILITY_/.test(key))return {category:"ability",subcategory:"material",basis:"préfixe observé"};
  if(/^CONSUMABLE_XP/.test(key))return {category:"training",subcategory:"training-module",basis:"préfixe observé"};
  if(/^PD_/.test(key))return {category:"cosmetic",subcategory:"portrait",basis:item.characterId&&item.noInv===true&&item.noDeco===true?"portrait probable":"préfixe à confirmer"};
  if(/^(FRAME_|PLAYERICON_|COSTUME_)/.test(key))return {category:"cosmetic",subcategory:key.split("_")[0].toLowerCase(),basis:"préfixe observé"};
  if(/^PERK_BW_/.test(key))return {category:"mode",subcategory:"battleworld",basis:"préfixe à confirmer"};
  const byType={GEAR:"gear",ISOITEM:"iso",SHARD:"shard",RS:"red-star",ABILITY_MATERIAL:"ability",CONSUMABLE:"inventory",COSTUME:"cosmetic"};
  return {category:byType[itemType]||"unknown",subcategory:"unknown",basis:byType[itemType]?"filtre d’inventaire":"preuve insuffisante"};
}
export const RESOURCE_LABELS=Object.freeze({
  currency:"Monnaie",gear:"Équipement",equipment:"Pièce équipable",component:"Composant",crafted:"Fabrication",
  shard:"Fragments de personnage","red-star":"Étoiles rouges",iso:"ISO-8","iso-ion":"Ions ISO-8",
  ions:"Ions",ability:"Matériaux de capacités",material:"Matériau",training:"Entraînement",
  "training-module":"Module d’entraînement",energy:"Énergie",cosmetic:"Cosmétique",
  portrait:"Portrait probable",frame:"Cadre",playericon:"Icône de joueur",costume:"Costume",
  mode:"Avantage de mode",battleworld:"Battleworld",inventory:"Consommable",unknown:"Indéterminé",crystal:"Cristal",
  orb:"Orbe"
});
function costs(value){
  if(!Array.isArray(value))return null;
  return value.flatMap(row=>{
    const id=typeof row?.item==="string"?row.item:row?.item?.id;
    return validId(id)&&Number.isSafeInteger(row.quantity)&&row.quantity>=0?[{id,quantity:row.quantity}]:[];
  });
}
function publicStats(value){
  if(!value||typeof value!=="object"||Array.isArray(value))return null;
  const entries=Object.entries(value).filter(([key,n])=>/^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(key)&&Number.isFinite(n));
  return entries.length?Object.fromEntries(entries):null;
}
// Only explicitly selected public game fields cross the server/client boundary.
export function normalizeOfficialResource(item,{language=null,source=null,checkedAt=null,sha256=null,itemType=null,includeRelations=true}={}){
  if(!validId(item?.id))return null;
  const category=resourceCategory(item.id,item,itemType);
  const name=string(item.name),description=string(item.description);
  const related=includeRelations?[...(Array.isArray(item.directCost)?item.directCost:[]),
    ...(Array.isArray(item.flatCost)?item.flatCost:[])].flatMap(row=>{
      if(!validId(row?.item?.id))return [];
      const ref=normalizeOfficialResource(row.item,{language,source,checkedAt,sha256,includeRelations:false});
      return ref?[ref]:[];
    }):[];
  return {id:item.id,names:{fr:language==="fr"?name:null,en:language==="en"?name:null,archived:language?null:name},
    descriptions:{fr:language==="fr"?description:null,en:language==="en"?description:null,archived:language?null:description},
    nameSources:{[language||"archived"]:name?source:null},
    image:officialResourceImage(item.icon),art:officialResourceImage(item.fullArt)||officialResourceImage(item.shopArt),
    ...category,characterId:validId(item.characterId)?item.characterId:null,
    tier:Number.isSafeInteger(item.tier)?item.tier:null,
    uniqueType:string(item.uniqueType),stats:publicStats(item.stats),related,
    traits:Array.isArray(item.traits)?item.traits.map(t=>typeof t==="string"?t:t?.id).filter(validId):null,
    noInv:typeof item.noInv==="boolean"?item.noInv:null,noDeco:typeof item.noDeco==="boolean"?item.noDeco:null,
    isOrb:typeof item.isOrb==="boolean"?item.isOrb:null,
    directCost:costs(item.directCost),flatCost:costs(item.flatCost),
    provenance:{source,checkedAt,sha256,language}};
}
export function normalizeLegacyResource(item){
  if(!validId(item?.id))return null;
  const category=resourceCategory(item.id,item);
  return {...normalizeOfficialResource({id:item.id,icon:item.icon}),
    ...category,names:{fr:string(item.names?.fr),en:string(item.names?.en),archived:null},
    nameSources:{fr:item.names?.fr?(item.translationStatus||"catalogue LoSP"):null,
      en:item.names?.en?(item.sourceKind||"catalogue LoSP"):null},
    descriptions:{fr:null,en:string(item.description?.en),archived:null},
    provenance:{source:item.sourceKind||"catalogue LoSP",language:null,translationStatus:item.translationStatus||null}};
}
export function mergeResourceReferences(...references){
  const out=references.filter(Boolean).reduce((a,r)=>{
    const next={...a};
    for(const [key,value] of Object.entries(r)){
      if(["names","descriptions","nameSources"].includes(key)){
        next[key]={...a[key]};
        for(const [lang,v] of Object.entries(value||{}))if(v)next[key][lang]=v;
      }else if(key==="related"&&Array.isArray(value)&&value.length===0&&a.related?.length){
        continue;
      }else if(key==="basis"&&value==="préfixe à confirmer"&&a.basis==="portrait probable"){
        continue;
      }else if(value!==null&&value!==undefined)next[key]=value;
    }
    return next;
  },{});
  return out.id?out:null;
}

// The presence of an identifier or a guessed prefix alone is not a match.
export function resourceIdentification(reference){
  const r=reference||{},names=r.names||{};
  const named=Boolean(names.fr||names.en||names.archived);
  const evidenced=Boolean(named||r.image||r.directCost?.length||r.flatCost?.length||r.characterId||r.characterIds?.length);
  const missing=[];
  if(!names.fr)missing.push("Nom français indisponible");
  if(!names.en)missing.push("Nom anglais non confirmé");
  if(!officialResourceImage(r.image))missing.push("Illustration officielle indisponible");
  const functionKnown=Boolean(r.descriptions?.fr||r.descriptions?.en||r.descriptions?.archived);
  if(!functionKnown)missing.push("Fonction à confirmer");
  return {status:!evidenced?"Inconnue des références":missing.length?"Partiellement identifiée":"Identifiée",missing};
}
