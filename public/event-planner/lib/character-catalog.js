// Resolve display names without treating arbitrary internal IDs as names.
// An ID-shaped nameKey is accepted only when the official game archive also
// attests the same text as the English character name.
export function resolveCharacterNames(catalogCharacter,officialCharacter){
  const id=typeof catalogCharacter?.id==="string"?catalogCharacter.id:"";
  const nameKey=typeof catalogCharacter?.nameKey==="string"?catalogCharacter.nameKey.trim():"";
  const officialName=typeof officialCharacter?.nameEn==="string"?officialCharacter.nameEn.trim():"";
  const nameEn=typeof catalogCharacter?.nameEn==="string"&&catalogCharacter.nameEn.trim()?
    catalogCharacter.nameEn.trim():officialName||null;
  const nameFr=typeof catalogCharacter?.nameFr==="string"&&catalogCharacter.nameFr.trim()?
    catalogCharacter.nameFr.trim():nameKey&&(nameKey!==id||officialName===id)?nameKey:null;
  return {nameEn,nameFr};
}
