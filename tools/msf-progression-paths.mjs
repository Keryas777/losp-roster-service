export const PROGRESSION_TABLES=Object.freeze([
  "playerLevelTotalXp","allianceLevelTotalXp","characterLevelTotalXp","characterXpCosts",
  "yellowStarTotalShards","yellowStarTotalCosts","abilityLevelRequirements","abilityUpgradeCosts",
  "iso8MatrixLevelRequirements","iso8MatrixUpgradeCosts","iso8AbilityUpgradeCosts"
]);
export const PROGRESSION_PATHS=Object.freeze([
  "/game/v1/iso8Abilities",...PROGRESSION_TABLES.map(n=>"/game/v1/upgradeData/"+n)
]);
