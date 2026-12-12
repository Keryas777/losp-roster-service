import { analyzeMilestoneEvent } from "./event-analysis.js";
import { isCommandCenterFeeder, isCommandCenterWrapper } from "./command-center.js";

const cleanName = event => String(event?.name || event?.id || "Événement").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

export function assessUpgradeFeasibility({ kind, characterId, isoClass = null, from, to, costs = null, stockFor = () => null } = {}) {
  if (!["gearTier","iso"].includes(kind)) return "unknown";
  const key=kind==="iso"?`${characterId}|iso|${isoClass}|${from}|${to}`:`${characterId}|${from}|${to}`;
  const cost = costs?.get?.(key);
  if (cost?.status !== "known" || !Array.isArray(cost.costs)) return "unknown";
  // The archived ISO endpoint covers combat-class ranks only; crystal tiers,
  // matrix fusion and per-character prerequisites are separate cost families.
  if(kind==="iso"&&cost.costScope!=="complete-iso-upgrade")return "unknown";
  if (!cost.costs.length) return kind==="iso"?"available":"unknown";
  let short = false;
  for (const item of cost.costs) {
    if (typeof item?.itemId !== "string" || !Number.isSafeInteger(item.quantity) || item.quantity < 0) return "unknown";
    const stock = stockFor(item.itemId,kind);
    if (!stock || !Number.isSafeInteger(stock.quantity) || stock.quantity < 0) return "unknown";
    if (stock.quantity < item.quantity) short = true;
  }
  // CharacterInstance roster data exposes the overall gear tier, not the six
  // equipped slots. A stock shortfall against a full recipe cannot reveal the
  // remaining cost, because some pieces may already be installed.
  if(short&&kind==="gearTier")return "unknown";
  return short ? "short" : "available";
}

// Compare already-loaded active event scoring data against the current roster. This is a local projection:
// it makes no requests, does not persist personal data, and never treats theoretical upgrades as affordable.
export function sharedUpgradeRecommendations({ events = [], roster = [], rosterKnown = true, characters = [], now = Math.floor(Date.now() / 1000), priority = "points", costs = null, stockFor = () => null, isoClassFor = () => null } = {}) {
  const analyses = [];
  for (const pair of events) {
    const event = pair?.en;
    const start = Number(event?.startTime), end = Number(event?.endTime);
    if (!event?.milestone || !Number.isFinite(start) || !Number.isFinite(end) || start > now || end <= now ||
        isCommandCenterWrapper(event) || isCommandCenterFeeder(event)) continue;
    const analysis = analyzeMilestoneEvent({
      eventEn: event,
      eventFr: pair.fr || event,
      roster,
      rosterKnown,
      characters,
      now,
    });
    if (analysis.supported && analysis.levers.length) analyses.push({ event, analysis });
  }

  const candidates = new Map();
  for (const { analysis } of analyses) {
    for (const lever of analysis.levers) {
      const key = `${lever.character.id}|${lever.kind}|${lever.from}`;
      if (!candidates.has(key)) candidates.set(key, { character: lever.character, kind: lever.kind, from: lever.from, targets: new Map() });
      const group = candidates.get(key);
      group.targets.set(lever.to, true);
    }
  }

  const recommendations = [];
  for (const group of candidates.values()) {
    const targetValues = [...group.targets.keys()].sort((a, b) => a - b);
    for (const target of targetValues) {
      const eventGains = [];
      for (const { event, analysis } of analyses) {
        const matching = analysis.levers.filter(lever => lever.character.id === group.character.id && lever.kind === group.kind &&
          lever.from === group.from && lever.to <= target).sort((a, b) => b.to - a.to || b.gain - a.gain)[0];
        if (matching?.gain > 0) eventGains.push({ id: String(event.id), name: cleanName(event), points: matching.gain, threshold: matching.to });
      }
      if (eventGains.length < 2) continue;
      recommendations.push({
        character: group.character,
        kind: group.kind,
        from: group.from,
        to: target,
        feasibility: assessUpgradeFeasibility({ kind: group.kind, characterId: group.character.id, isoClass:isoClassFor(group.character.id), from: group.from, to: target, costs, stockFor }),
        steps: target - group.from,
        points: eventGains.reduce((total, item) => total + item.points, 0),
        eventCount: eventGains.length,
        eventGains,
        costStatus: "unknown",
      });
    }
  }
  const rank=(a,b)=>priority==="feasible"?({available:0,unknown:1,short:2}[a.feasibility]-{available:0,unknown:1,short:2}[b.feasibility])||b.points-a.points||b.eventCount-a.eventCount||a.steps-b.steps:
    priority==="steps"?a.steps-b.steps||b.points-a.points||b.eventCount-a.eventCount:
    priority==="efficiency"?(b.points/Math.max(1,b.steps))-(a.points/Math.max(1,a.steps))||b.points-a.points||a.steps-b.steps:
    b.points-a.points||b.eventCount-a.eventCount||a.steps-b.steps;
  return recommendations.sort((a, b) => rank(a,b) ||
    String(a.character.name).localeCompare(String(b.character.name))).slice(0, 10);
}
