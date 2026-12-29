import { readFile } from "node:fs/promises";

const [referencePath, candidatePath, budget] = process.argv.slice(2);
if (!referencePath || !candidatePath || !budget) {
  throw new Error("Usage: node compare-ablation.mjs <reference.json> <candidate.json> <transition-budget>");
}
const [referenceReport, candidateReport] = await Promise.all([
  readFile(referencePath, "utf8").then(JSON.parse),
  readFile(candidatePath, "utf8").then(JSON.parse)
]);
const reference = referenceReport.scenarios?.[0]?.warm;
const candidate = candidateReport.scenarios?.[0]?.warm;
if (!reference || !candidate) throw new Error("Expected one synthetic E benchmark report per file");
const exactFields = [
  "transitionAttempts", "statesExplored", "depthLayers", "upgradesDiscovered",
  "newlyDiscoveredUpgrades", "searchComplete", "truncated", "tiersReached",
  "targetsReached", "selectedSteps", "strategyDigests"
];
for (const field of exactFields) {
  if (JSON.stringify(reference[field]) !== JSON.stringify(candidate[field])) {
    throw new Error("Candidate changed " + field + " at budget " + budget);
  }
}
process.stdout.write(JSON.stringify({
  schema: "maddoxx-v11-roster-signature-ablation-v1",
  scenario: "E",
  transitionBudget: Number(budget),
  exactStrategyOutputs: true,
  referenceMedianMs: reference.wall.medianMs,
  candidateMedianMs: candidate.wall.medianMs,
  speedup: reference.wall.medianMs / candidate.wall.medianMs,
  referenceP95Ms: reference.wall.p95Ms,
  candidateP95Ms: candidate.wall.p95Ms,
  referenceMaxRssBytes: reference.maxRssBytes.medianMs,
  candidateMaxRssBytes: candidate.maxRssBytes.medianMs,
  referenceColdProcessMaxRssBytes: referenceReport.scenarios[0].cold.processMaxRssBytes,
  candidateColdProcessMaxRssBytes: candidateReport.scenarios[0].cold.processMaxRssBytes,
  referenceRetainedHeapBytes: reference.memoryAfterGC.heapUsedBytes.medianMs,
  candidateRetainedHeapBytes: candidate.memoryAfterGC.heapUsedBytes.medianMs,
  referenceRetainedExternalBytes: reference.memoryAfterGC.externalBytes.medianMs,
  candidateRetainedExternalBytes: candidate.memoryAfterGC.externalBytes.medianMs,
  referenceRetainedArrayBuffersBytes: reference.memoryAfterGC.arrayBuffersBytes.medianMs,
  candidateRetainedArrayBuffersBytes: candidate.memoryAfterGC.arrayBuffersBytes.medianMs,
  transitions: candidate.transitionAttempts,
  states: candidate.statesExplored,
  depth: candidate.depthLayers,
  tiers: candidate.tiersReached,
  truncated: candidate.truncated
}, null, 2) + "\n");
