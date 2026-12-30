const PROFILE_FIELDS=Object.freeze([
  "schema","eventCount","rosterRows","fixtureObjectives","workerMode","inputPreparationMs","strategyAnalysisMs","projectionMs",
  "prerequisitePreparationMs","candidateSelectionMs","snapshotBuildMs","workerSetupMs","costRequestsCompleted","costRequestsTotal",
  "dynamicDiscoverCalls","dynamicEventAnalysisMs","maxDynamicEventAnalysisMs",
  "modelBuildMs","maxModelBuildMs","dynamicDiscoverMs","maxDynamicDiscoverMs",
  "eventsReanalyzed","optionsReturned","optimizerMs","renderMs","totalMs",
  "firstResultMs","maxFrameGapMs","frameGapsOver100ms","transitions","statesExplored",
  "truncated","cancelled","workerError","bestDepth","strategyCount","recordedAt"
]);
export function summarizeStrategyProfile(profile){
  const source=profile&&typeof profile==="object"?profile:{},snapshot={};
  for(const key of PROFILE_FIELDS){
    const value=source[key];
    if(value===null||typeof value==="string"||typeof value==="boolean"||
      (typeof value==="number"&&Number.isFinite(value)))snapshot[key]=value;
  }
  return snapshot;
}
