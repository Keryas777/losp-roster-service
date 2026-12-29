import os from "node:os";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { optimizeDynamicStrategicPlan, optimizeStrategicPlan } from "../../public/event-planner/lib/strategy-optimizer.js";

const NOW = 1_800_000_000;
const LIMITS = Object.freeze({ maxStates: 24, maxNodes: Number(process.env.MADDOXX_BENCH_MAX_NODES || 1_200), maxDepth: 32, maxAlternatives: 5 });
const REPEATS = Number(process.env.MADDOXX_BENCH_REPEATS || 9);
const WARMUPS = Number(process.env.MADDOXX_BENCH_WARMUPS || 2);

function eventRow(id, count, { rewards = false } = {}) {
  const tiers = Array.from({ length: count }, (_, index) => ({
    tier: index + 1,
    goal: (index + 1) * 10,
    rewards: rewards && index < count - 1 ? [{ id: "CHAIN_" + (index + 1), quantity: 1 }] : []
  }));
  return {
    id,
    name: id,
    currentPoints: 0,
    currentTier: 0,
    endTime: NOW + 86400,
    tiers,
    claimableTiers: [],
    claimableTiersKnown: true,
    claimMode: "manual"
  };
}

function roster(size) {
  return Array.from({ length: size }, (_, index) => ({
    id: "character-" + index,
    level: 1,
    gearTier: 1,
    activeYellow: 7,
    activeRed: 0,
    abilities: { basic: 1, special: 1, ultimate: 1, passive: 1 },
    iso8: { active: "fortifier", fortifier: 1 },
    gearSlots: [null, null, null, null, null, null]
  }));
}

function upgrade(index, eventCount, resourceCount, points = 10) {
  const gains = {};
  const width = Math.min(eventCount, 1 + (index % Math.min(3, eventCount)));
  for (let offset = 0; offset < width; offset++) {
    gains["event-" + ((index + offset) % eventCount)] = points;
  }
  return {
    id: "upgrade-" + index,
    kind: "upgrade",
    maxUses: 1,
    gains,
    costs: [{ resource: "MAT-" + (index % resourceCount), quantity: 1 + (index % 2) }],
    costsPerUse: [],
    gainRows: [],
    receiptRows: [],
    conflictKey: "character-" + index + "|gearTier|",
    presentation: {
      kind: "upgrade",
      upgradeKind: "gearTier",
      character: { id: "character-" + index, name: "Synthetic " + index },
      from: 1,
      to: 2
    }
  };
}

function makeWideScenario(name, config) {
  const events = Array.from({ length: config.events }, (_, index) =>
    eventRow("event-" + index, config.tiers || 8));
  const options = Array.from({ length: config.options }, (_, index) =>
    upgrade(index, config.events, config.resources));
  const stock = Object.fromEntries(Array.from({ length: config.resources }, (_, index) =>
    ["MAT-" + index, config.stockPerResource || config.options]));
  return {
    name,
    kind: "synthetic-fixed-candidates",
    label: config.label,
    events,
    targets: Object.fromEntries(events.map(event => [event.id, event.tiers.length])),
    stock,
    initialState: { roster: roster(config.roster) },
    discoverOptions: state => options.filter(option => !state.selectedUpgrades.has(option.id)),
    oracleOptions: config.oracle === true ? options : null
  };
}

function makeCascadeScenario(length) {
  const event = eventRow("event-0", length);
  const options = Array.from({ length }, (_, index) => ({
    id: "cascade-upgrade-" + index,
    kind: "upgrade",
    maxUses: 1,
    gains: { "event-0": 10 },
    costs: [{ resource: index === 0 ? "CHAIN_0" : "CHAIN_" + index, quantity: 1 }],
    costsPerUse: [],
    gainRows: [],
    receiptRows: [],
    conflictKey: "cascade-character-" + index + "|gearTier|",
    presentation: {
      kind: "upgrade",
      upgradeKind: "gearTier",
      character: { id: "cascade-character-" + index, name: "Cascade " + index },
      from: 1,
      to: 2
    }
  }));
  event.tiers = Array.from({ length }, (_, index) => ({
    tier: index + 1,
    goal: (index + 1) * 10,
    rewards: index < length - 1 ? [{ id: "CHAIN_" + (index + 1), quantity: 1 }] : []
  }));
  return {
    name: "D",
    kind: "synthetic-dynamic-cascade",
    label: "Cascade profonde, une amélioration révélée après réclamation",
    events: [event],
    targets: { "event-0": length },
    stock: { CHAIN_0: 1 },
    initialState: { roster: roster(length).map((row, index) => ({ ...row, id: "cascade-character-" + index })) },
    discoverOptions: state => options.filter((option, index) =>
      !state.selectedUpgrades.has(option.id) &&
      (index === 0 || (state.receipts["CHAIN_" + index] || 0) > 0)),
    oracleOptions: null,
    expectedNewUpgrades: length - 1
  };
}

const scenarios = [
  makeWideScenario("A", {
    label: "Un événement, cinq améliorations, pas de récompense en cascade",
    events: 1, options: 5, roster: 5, resources: 2, tiers: 4, stockPerResource: 8, oracle: true
  }),
  makeWideScenario("B", {
    label: "Quatre événements simultanés, actions mutualisées, réinvestissements limités",
    events: 4, options: 36, roster: 36, resources: 6, tiers: 10, stockPerResource: 30
  }),
  makeWideScenario("C", {
    label: "Roster synthétique large, six événements et nombreuses améliorations concurrentes",
    events: 6, options: 180, roster: 240, resources: 18, tiers: 16, stockPerResource: 80
  }),
  makeCascadeScenario(13),
  makeWideScenario("E", {
    label: "Cas extrême synthétique, 12 événements, 600 personnages, 650 améliorations",
    events: 12, options: 650, roster: 600, resources: 36, tiers: 24, stockPerResource: 140
  })
];

const selectedScenarioNames = (process.env.MADDOXX_BENCH_SCENARIOS || "")
  .split(",").map(value => value.trim()).filter(Boolean);
const selectedScenarios = selectedScenarioNames.length
  ? scenarios.filter(scenario => selectedScenarioNames.includes(scenario.name))
  : scenarios;
if (selectedScenarioNames.length && selectedScenarios.length !== new Set(selectedScenarioNames).size) {
  throw new Error("Unknown synthetic scenario selection: " + selectedScenarioNames.join(","));
}

function percentile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)];
}

function summarize(values) {
  return {
    n: values.length,
    medianMs: percentile(values, 0.5),
    p95Ms: percentile(values, 0.95),
    maxMs: Math.max(...values),
    samplesMs: values
  };
}

function memorySnapshot() {
  const usage = process.memoryUsage();
  return {
    rssBytes: usage.rss,
    heapUsedBytes: usage.heapUsed,
    heapTotalBytes: usage.heapTotal,
    externalBytes: usage.external,
    arrayBuffersBytes: usage.arrayBuffers
  };
}

function strategyFingerprint(strategy) {
  const projection = {
    selected: strategy.selected,
    costs: strategy.costs,
    receipts: strategy.receipts,
    netCosts: strategy.netCosts,
    events: strategy.events,
    steps: strategy.steps,
    remainingRoster: strategy.remainingRoster,
    remainingInventory: strategy.remainingInventory,
    pendingClaims: strategy.pendingClaims,
    unknownRewards: strategy.unknownRewards,
    strategicScore: strategy.strategicScore,
    simulatedAt: strategy.simulatedAt
  };
  return createHash("sha256").update(JSON.stringify(projection)).digest("hex");
}

function runOne(scenario) {
  let discoveryCalls = 0;
  let candidatesReturned = 0;
  let discoveryMs = 0;
  const before = memorySnapshot();
  const start = performance.now();
  const result = optimizeDynamicStrategicPlan({
    events: scenario.events,
    targets: scenario.targets,
    stock: scenario.stock,
    initialState: scenario.initialState,
    discoverOptions(state) {
      const t0 = performance.now();
      const options = scenario.discoverOptions(state);
      discoveryMs += performance.now() - t0;
      discoveryCalls++;
      candidatesReturned += options.length;
      return options;
    },
    now: NOW,
    criterion: "balanced",
    ...LIMITS
  });
  const wallMs = performance.now() - start;
  const after = memorySnapshot();
  if (typeof global.gc === "function") global.gc();
  const afterGC = memorySnapshot();
  const best = result.strategies?.[0] || null;
  let oracle = null;
  if (scenario.oracleOptions) {
    const exact = optimizeStrategicPlan({
      events: scenario.events,
      targets: scenario.targets,
      stock: scenario.stock,
      options: scenario.oracleOptions,
      now: NOW,
      criterion: "balanced",
      maxStates: 100_000,
      maxNodes: 1_000_000,
      exactCombinations: 1_000_000,
      maxAlternatives: 1
    });
    oracle = {
      searchMode: exact.searchMode,
      searchComplete: exact.searchComplete,
      tiersReached: exact.strategies?.[0]?.tiersReached ?? null,
      targetsReached: exact.strategies?.[0]?.targetsReached ?? null
    };
  }
  return {
    wallMs,
    firstResultMs: wallMs,
    discoveryMs,
    nonDiscoveryMs: Math.max(0, wallMs - discoveryMs),
    discoveryCalls,
    candidatesReturned,
    transitionAttempts: result.nodes ?? null,
    statesExplored: result.statesExplored ?? null,
    depthLayers: result.maxDepth ?? null,
    upgradesDiscovered: result.upgradeCandidatesDiscovered ?? null,
    newlyDiscoveredUpgrades: result.newUpgradesDiscovered ?? null,
    searchComplete: result.searchComplete ?? false,
    truncated: result.truncated ?? false,
    tiersReached: best?.tiersReached ?? null,
    targetsReached: best?.targetsReached ?? null,
    selectedSteps: best?.steps?.length ?? null,
    oracle,
    strategyDigests: (result.strategies || []).map(strategyFingerprint),
    memoryBefore: before,
    memoryAfterSearch: after,
    memoryAfterGC: afterGC,
    gcExposed: typeof global.gc === "function",
    heapDeltaBytes: after.heapUsedBytes - before.heapUsedBytes,
    rssDeltaBytes: after.rssBytes - before.rssBytes,
    processMaxRssBytes: process.resourceUsage().maxRSS * 1024
  };
}

const report = {
  schemaVersion: 2,
  label: "synthetic-only JavaScript dynamic-search run",
  sourceCommit: process.env.GITHUB_SHA || "local-unpinned",
  runtime: {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpus: os.cpus().length,
    cpuModel: os.cpus()[0]?.model || "unknown",
    totalMemoryBytes: os.totalmem()
  },
  limits: LIMITS,
  repeats: REPEATS,
  warmups: WARMUPS,
  personalDataUsed: false,
  scenarios: []
};

if (process.argv[2] === "--single") {
  const scenario = scenarios.find(row => row.name === process.argv[3]);
  if (!scenario) throw new Error("Unknown synthetic scenario: " + process.argv[3]);
  process.stdout.write(JSON.stringify(runOne(scenario)) + "\n");
} else {
for (const scenario of selectedScenarios) {
  const coldStart = performance.now();
  const child = await import("node:child_process").then(({ spawnSync }) => spawnSync(
    process.execPath, [...process.execArgv.filter(flag => flag === "--expose-gc"), new URL(import.meta.url).pathname, "--single", scenario.name],
    { encoding: "utf8", env: process.env, maxBuffer: 8 * 1024 * 1024 }
  ));
  const coldProcessMs = performance.now() - coldStart;
  if (child.status !== 0) throw new Error("Cold-process run failed for " + scenario.name + ": " + child.stderr);
  const cold = JSON.parse(child.stdout.trim().split("\n").at(-1));
  cold.processWallMs = coldProcessMs;
  cold.processStartupAndExitMs = Math.max(0, coldProcessMs - cold.wallMs);
  for (let index = 0; index < WARMUPS; index++) runOne(scenario);
  const rows = Array.from({ length: REPEATS }, () => runOne(scenario));
  const result = {
    id: scenario.name,
    kind: scenario.kind,
    label: scenario.label,
    cold,
    warm: {
      wall: summarize(rows.map(row => row.wallMs)),
      discovery: summarize(rows.map(row => row.discoveryMs)),
      nonDiscovery: summarize(rows.map(row => row.nonDiscoveryMs)),
      transitionAttempts: rows.at(-1)?.transitionAttempts ?? null,
      statesExplored: rows.at(-1)?.statesExplored ?? null,
      depthLayers: rows.at(-1)?.depthLayers ?? null,
      upgradesDiscovered: rows.at(-1)?.upgradesDiscovered ?? null,
      newlyDiscoveredUpgrades: rows.at(-1)?.newlyDiscoveredUpgrades ?? null,
      searchComplete: rows.every(row => row.searchComplete),
      truncated: rows.some(row => row.truncated),
      gcExposed: rows.every(row => row.gcExposed),
      tiersReached: rows.at(-1)?.tiersReached ?? null,
      targetsReached: rows.at(-1)?.targetsReached ?? null,
      selectedSteps: rows.at(-1)?.selectedSteps ?? null,
      oracle: rows.at(-1)?.oracle ?? null,
      heapDeltaBytes: summarize(rows.map(row => row.heapDeltaBytes)),
      rssDeltaBytes: summarize(rows.map(row => row.rssDeltaBytes)),
      memoryAfterGC: {
        rssBytes: summarize(rows.map(row => row.memoryAfterGC.rssBytes)),
        heapUsedBytes: summarize(rows.map(row => row.memoryAfterGC.heapUsedBytes)),
        heapTotalBytes: summarize(rows.map(row => row.memoryAfterGC.heapTotalBytes)),
        externalBytes: summarize(rows.map(row => row.memoryAfterGC.externalBytes)),
        arrayBuffersBytes: summarize(rows.map(row => row.memoryAfterGC.arrayBuffersBytes))
      },
      maxRssBytes: summarize(rows.map(row => row.processMaxRssBytes)),
      strategyDigests: rows.at(-1)?.strategyDigests ?? []
    },
    rawWarmRuns: rows
  };
  report.scenarios.push(result);
  process.stdout.write(JSON.stringify({
    scenario: result.id,
    coldMs: Number(cold.wallMs.toFixed(3)),
    medianMs: Number(result.warm.wall.medianMs.toFixed(3)),
    p95Ms: Number(result.warm.wall.p95Ms.toFixed(3)),
    transitions: result.warm.transitionAttempts,
    transitionsPerSecond: Number((result.warm.transitionAttempts / (result.warm.wall.medianMs / 1000)).toFixed(1)),
    medianDiscoveryCallbackMs: Number(result.warm.discovery.medianMs.toFixed(3)),
    medianNonDiscoveryMs: Number(result.warm.nonDiscovery.medianMs.toFixed(3)),
    medianHeapDeltaAtReturnBytes: result.warm.heapDeltaBytes.medianMs,
    medianRssDeltaAtReturnBytes: result.warm.rssDeltaBytes.medianMs,
    gcExposed: result.warm.gcExposed,
    medianRetainedHeapBytes: result.warm.gcExposed ? result.warm.memoryAfterGC.heapUsedBytes.medianMs : null,
    medianRetainedExternalBytes: result.warm.gcExposed ? result.warm.memoryAfterGC.externalBytes.medianMs : null,
    medianRetainedArrayBuffersBytes: result.warm.gcExposed ? result.warm.memoryAfterGC.arrayBuffersBytes.medianMs : null,
    coldProcessMaxRssBytes: cold.processMaxRssBytes,
    states: result.warm.statesExplored,
    depth: result.warm.depthLayers,
    tiers: result.warm.tiersReached,
    complete: result.warm.searchComplete,
    truncated: result.warm.truncated
  }) + "\n");
}
}

if (process.argv[2] !== "--single") {
const output = process.argv[2] || "artifacts/maddoxx-v10/v34-js-baseline.json";
await import("node:fs/promises").then(async fs => {
  await fs.mkdir(output.slice(0, Math.max(0, output.lastIndexOf("/"))) || ".", { recursive: true });
  await fs.writeFile(output, JSON.stringify(report, null, 2) + "\n");
});
}
