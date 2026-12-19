// UTC windows are fixed by the collection policy. Publication retries are
// independent and must never spend a provider request.
export function collectionRetry(outcome,now,campaign){
  const terminal=new Set(["alliance-not-approved","approved-alliance-unavailable",
    "unauthorized","forbidden","missing-token","current-membership-unverified"]);
  if(terminal.has(outcome))return {status:"action-required",retryAt:null};
  const match=/^(\d{4}-\d{2}-\d{2})-(am|pm)$/.exec(campaign||"");
  if(!match||!Number.isFinite(now))return {status:"invalid",retryAt:null};
  const end=Date.parse(match[1]+(match[2]==="am"?"T04:00:00Z":"T16:00:00Z"));
  const retry=now+(outcome==="rate-limited"?60:20)*60000;
  if(!Number.isFinite(end))return {status:"invalid",retryAt:null};
  return retry>=end?{status:"window-closed",retryAt:null}:
    {status:"retry-scheduled",retryAt:new Date(retry).toISOString()};
}
