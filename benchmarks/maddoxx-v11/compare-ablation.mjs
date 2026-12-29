import { readFile } from "node:fs/promises";

const [oldPath, nextPath, budget] = process.argv.slice(2);
if (!oldPath || !nextPath || !budget) {
  throw new Error("Usage: node compare-ablation.mjs <pre-cow.json> <post-cow.json> <transition-budget>");
}
const [before, after] = await Promise.all([
  readFile(oldPath, "utf8").then(JSON.parse),
  readFile(nextPath, "utf8").then(JSON.parse)
]);
const oldRun = before.scenarios?.[0]?.warm;
const newRun = after.scenarios?.[0]?.warm;
if (!oldRun || !newRun) throw new Error("Expected one synthetic E benchmark report per file");
const exactFields = ["transitionAttempts", "statesExplored", "depthLayers", "tiersReached", "targetsReached", "truncated"];
for (const field of exactFields) {
  if (JSON.stringify(oldRun[field]) !== JSON.stringify(newRun[field])) {
    throw new Error("Copy-on-write changed " + field + " at budget " + budget);
  }
}
if (JSON.stringify(oldRun.strategyDigests) !== JSON.stringify(newRun.strategyDigests)) {
  throw new Error("Copy-on-write changed returned strategy fingerprints at budget " + budget);
}
process.stdout.write(JSON.stringify({
  schema: "maddoxx-v11-copy-on-write-ablation-v1",
  scenario: "E",
  transitionBudget: Number(budget),
  equalQualityFingerprint: true,
  oldMedianMs: oldRun.wall.medianMs,
  copyOnWriteMedianMs: newRun.wall.medianMs,
  speedFactor: oldRun.wall.medianMs / newRun.wall.medianMs,
  oldP95Ms: oldRun.wall.p95Ms,
  copyOnWriteP95Ms: newRun.wall.p95Ms,
  oldMaxRssBytes: oldRun.maxRssBytes.medianMs,
  copyOnWriteMaxRssBytes: newRun.maxRssBytes.medianMs,
  oldColdProcessMaxRssBytes: before.scenarios[0].cold.processMaxRssBytes,
  copyOnWriteColdProcessMaxRssBytes: after.scenarios[0].cold.processMaxRssBytes,
  oldRetainedHeapBytes: oldRun.memoryAfterGC.heapUsedBytes.medianMs,
  copyOnWriteRetainedHeapBytes: newRun.memoryAfterGC.heapUsedBytes.medianMs,
  oldRetainedExternalBytes: oldRun.memoryAfterGC.externalBytes.medianMs,
  copyOnWriteRetainedExternalBytes: newRun.memoryAfterGC.externalBytes.medianMs,
  oldRetainedArrayBuffersBytes: oldRun.memoryAfterGC.arrayBuffersBytes.medianMs,
  copyOnWriteRetainedArrayBuffersBytes: newRun.memoryAfterGC.arrayBuffersBytes.medianMs,
  transitions: newRun.transitionAttempts,
  states: newRun.statesExplored,
  depth: newRun.depthLayers,
  tiers: newRun.tiersReached,
  truncated: newRun.truncated
}, null, 2) + "\n");
