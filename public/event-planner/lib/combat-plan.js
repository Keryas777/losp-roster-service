// Plan de combats partagé entre les phases et les séries du poste de commandement.
// Reprise de backend/services/combat-plan.service.js de Maddoxx, adaptée en module
// navigateur et durcie pour préserver les progressions et récompenses inconnues.
const lineOf = action => ({
  index: action.index,
  label: action.label,
  cap: action.cap,
  progress: action.progress,
  status: action.status,
  premium: action.premium,
  requirements: action.requirements,
});

export function mergeCombatRewards(list) {
  const byId = new Map();
  for (const reward of Array.isArray(list) ? list : []) {
    const key = reward?.id || reward?.name;
    if (!key) continue;
    const current = byId.get(key);
    if (!current) {
      byId.set(key, { ...reward });
      continue;
    }
    current.quantity = Number.isFinite(current.quantity) && Number.isFinite(reward.quantity)
      ? current.quantity + reward.quantity : null;
  }
  return [...byId.values()];
}

const sumPoints = (items, lineValue) => {
  if (typeof lineValue !== "function") return null;
  let total = 0;
  for (const action of items) {
    const points = lineValue(action)?.points;
    if (typeof points !== "number" || !Number.isFinite(points)) return null;
    total += points;
  }
  return total;
};

const rewardsOf = (items, lineValue) => typeof lineValue === "function"
  ? mergeCombatRewards(items.flatMap(action => lineValue(action)?.items || [])) : null;

/**
 * Groups feasible fights and resource spends, groups blocked objectives into
 * unlocks, and keeps unknown objectives visible. `lineValue` supplies the
 * event-specific points/rewards for a completed objective line.
 */
export function buildCombatPlan(analysis, { lineValue = null, isUnparsedDone = () => false } = {}) {
  const actionsByIndex = new Map((analysis?.actions || []).map(action => [action.index, action]));
  const safeLineValue = typeof lineValue === "function" ? lineValue : null;
  const actions = (analysis?.groups || [])
    .filter(group => group.status === "doable" || group.status === "resource")
    .map(group => {
      const members = (group.actions || []).map(index => actionsByIndex.get(index)).filter(Boolean);
      const counted = members.filter(action => action.status === group.status);
      const first = counted[0] || members[0];
      if (!first) return null;
      return {
        key: group.key,
        kind: group.status === "resource" ? "spend" : first.kind,
        mode: group.mode,
        subject: group.character ? "character" : first.subject?.type || null,
        character: group.character || null,
        sourceAction:first,
        title: first.label || group.character?.name,
        fights: group.status === "doable" ? group.fightsLeft : null,
        units: group.status === "resource" ? {
          remaining: Math.max(...counted.map(action => action.remainingUnits ?? action.remaining ?? 0)),
          resourceLabel: first.resourceLabel,
        } : null,
        lines: members.map(lineOf),
        points: sumPoints(counted, safeLineValue),
        rewards: rewardsOf(counted, safeLineValue),
      };
    }).filter(Boolean)
    .sort((a, b) => Number(a.kind === "spend") - Number(b.kind === "spend") ||
      (b.points ?? 0) - (a.points ?? 0) || (b.fights ?? 0) - (a.fights ?? 0));

  const unlocksByKey = new Map();
  for (const action of (analysis?.actions || []).filter(item => item.status === "blocked")) {
    const key = action.character?.id || action.subject?.traitId || `line:${action.index}`;
    if (!unlocksByKey.has(key)) unlocksByKey.set(key, {
      key, character: action.character || null, title: action.character?.name || action.label, lines: [], counted: [],
    });
    const unlock = unlocksByKey.get(key);
    unlock.lines.push({ ...lineOf(action), reason: action.reason });
    unlock.counted.push(action);
  }
  const unlocks = [...unlocksByKey.values()]
    .map(({ counted, ...unlock }) => ({ ...unlock, points: sumPoints(counted, safeLineValue) }))
    .sort((a, b) => (b.points ?? 0) - (a.points ?? 0));

  const unknown = [];
  for (const item of analysis?.unparsed || []) {
    if (item.source !== "capped" || isUnparsedDone(item)) continue;
    unknown.push({ index: item.index, label: item.label, reason: item.reason, premium: item.premium });
  }
  for (const action of (analysis?.actions || []).filter(item => item.status === "unknown")) {
    unknown.push({
      index: action.index,
      label: action.label,
      reason: action.reason?.code || (action.progressState === "unknown" ? "progressUnavailable" : "feasibilityUnavailable"),
      premium: action.premium,
    });
  }

  const open = (analysis?.actions || []).filter(action => action.status !== "done");
  const doable = open.filter(action => action.status === "doable");
  return {
    actions,
    unlocks,
    unknown,
    totals: {
      open: open.length + unknown.filter(item => !(analysis?.actions || []).some(action => action.index === item.index)).length,
      doable: doable.length,
      blocked: open.filter(action => action.status === "blocked").length,
      resource: open.filter(action => action.status === "resource").length,
      unknown: unknown.length,
      fights: actions.filter(action => action.kind === "fight" || action.kind === "mode")
        .reduce((total, action) => total + (action.fights || 0), 0),
      points: sumPoints(doable, safeLineValue),
    },
  };
}
