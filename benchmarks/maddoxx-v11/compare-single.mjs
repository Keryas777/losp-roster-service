import { readFile } from "node:fs/promises";

const [referencePath, candidatePath, scenario] = process.argv.slice(2);
if (!referencePath || !candidatePath || !scenario) {
  throw new Error("Usage: compare-single.mjs <reference.json> <candidate.json> <scenario>");
}
const reference = JSON.parse(await readFile(referencePath, "utf8"));
const candidate = JSON.parse(await readFile(candidatePath, "utf8"));
const fields = [
  "transitionAttempts",
  "statesExplored",
  "depthLayers",
  "upgradesDiscovered",
  "newlyDiscoveredUpgrades",
  "searchComplete",
  "truncated",
  "tiersReached",
  "targetsReached",
  "selectedSteps",
  "strategyDigests"
];
const differences = fields.filter(field =>
  JSON.stringify(reference[field]) !== JSON.stringify(candidate[field]));
if (differences.length) {
  throw new Error(scenario + " output mismatch: " + differences.join(", "));
}
process.stdout.write(JSON.stringify({
  scenario,
  exactStrategyOutputs: true,
  transitions: candidate.transitionAttempts,
  states: candidate.statesExplored,
  depth: candidate.depthLayers,
  tiers: candidate.tiersReached,
  strategies: candidate.strategyDigests.length
}) + "\n");
