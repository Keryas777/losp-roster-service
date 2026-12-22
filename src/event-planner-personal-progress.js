// Scopely omits soFar for unstarted individual capped scores. Apply this
// convention only to complete, authenticated planner responses with a
// personal objective progress object. Keep the upstream payload in storage.
const nonnegative = value => Number.isSafeInteger(value) && value >= 0;

export function withUnstartedPersonalCounters(event) {
  const milestone = event?.milestone;
  const rows = milestone?.scoring?.cappedScorings;
  if (milestone?.type !== "solo" || milestone.isGlobal === true ||
      !Array.isArray(rows) || !Array.isArray(milestone.brackets) ||
      !milestone.brackets.some(b => nonnegative(b?.objective?.progress?.points))) return event;

  const normalized = rows.map(row => {
    if (!row || Object.hasOwn(row, "soFar") || !nonnegative(row.cap) || row.cap === 0 ||
        !Array.isArray(row.methods) || !row.methods.length ||
        !row.methods.every(method => typeof method?.description === "string" &&
          method.description.trim() && nonnegative(method.points) && method.points > 0)) return row;
    return { ...row, soFar: 0, progressInferred: "unstarted" };
  });
  if (normalized.every((row, i) => row === rows[i])) return event;
  return { ...event, milestone: { ...milestone,
    scoring: { ...milestone.scoring, cappedScorings: normalized } } };
}

// The full personal event list is the verified source for this convention.
// Detail responses can omit counters even when the list has a numeric value.
export function plannerPersonalProgressResponse(response) {
  if (response?.status !== "ok" || response.cache?.stale === true) return response;
  if (response.resource === "events" && response.upstream?.totalVerified === true &&
      Array.isArray(response.data) && response.upstream.total === response.data.length) {
    return { ...response, data: response.data.map(withUnstartedPersonalCounters) };
  }
  return response;
}
