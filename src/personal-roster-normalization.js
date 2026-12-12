const object=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const int=value=>Number.isSafeInteger(value)&&value>=0;

// Match the exact CharacterInstance projection already used for Maddoxx's R2
// path. IDs remain solely character IDs; no player or account identifiers are
// included in the projection.
export function normalizePlannerRoster(characters){
  if(!Array.isArray(characters))return null;
  return characters.map(raw=>{
    if(!object(raw)||typeof raw.id!=="string"||!raw.id||raw.id.length>256)
      throw Error("invalid-character");
    const character={id:raw.id};
    if(int(raw.power))character.power=raw.power;
    for(const [target,candidate] of [["level",raw.level],
      ["gearTier",raw.gearTier??raw.gear],
      ["activeYellow",raw.activeYellow??raw.yellowStars],
      ["activeRed",raw.activeRed??raw.redStars],
      ["basic",raw.basic],["special",raw.special],
      ["ultimate",raw.ultimate],["passive",raw.passive]])
      if(int(candidate))character[target]=candidate;
    if(Array.isArray(raw.gearSlots)&&raw.gearSlots.length===6&&
       raw.gearSlots.every(value=>typeof value==="boolean"))
      character.gearSlots=[...raw.gearSlots];
    if(typeof raw.iso8==="string")character.iso8=raw.iso8;
    else if(object(raw.iso8)){
      const iso8={};
      for(const key of ["active","activeClass","class","matrixColor",
        "raider","striker","fortifier","healer","skirmisher"])
        if(typeof raw.iso8[key]==="string"||int(raw.iso8[key]))iso8[key]=raw.iso8[key];
      if(Object.keys(iso8).length)character.iso8=iso8;
    }
    return character;
  });
}
