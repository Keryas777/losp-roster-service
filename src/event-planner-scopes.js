export const PLANNER_REQUIRED_SCOPES=Object.freeze([
  "m3p.f.pr.act","m3p.f.pr.ros"
]);
export const PLANNER_OPTIONAL_SCOPES=Object.freeze(["m3p.f.pr.inv"]);
export const PLANNER_PERSONAL_SCOPES=Object.freeze([
  ...PLANNER_REQUIRED_SCOPES,...PLANNER_OPTIONAL_SCOPES
]);
export const PLANNER_DURABLE_SCOPES=Object.freeze([
  "openid","offline",...PLANNER_PERSONAL_SCOPES
]);
export const PLANNER_SCOPE_STRING=PLANNER_DURABLE_SCOPES.join(" ");

export function hasPlannerPersonalScopes(scope){
  const granted=new Set(typeof scope==="string"?scope.trim().split(/\s+/):[]);
  return PLANNER_PERSONAL_SCOPES.every(value=>granted.has(value));
}

export function hasPlannerRequiredScopes(scope){
  const granted=new Set(typeof scope==="string"?scope.trim().split(/\s+/):[]);
  return PLANNER_REQUIRED_SCOPES.every(value=>granted.has(value));
}

export function hasPlannerDurableScopes(scope){
  const granted=new Set(typeof scope==="string"?scope.trim().split(/\s+/):[]);
  return granted.has("offline")&&hasPlannerRequiredScopes(scope);
}
