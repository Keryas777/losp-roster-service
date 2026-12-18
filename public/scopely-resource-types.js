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
