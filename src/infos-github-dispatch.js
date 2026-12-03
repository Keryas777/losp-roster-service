// R2-only publication orchestration, independent of Scopely collection.
import {readCollectibleApprovals} from "./guest-alliance-approvals.js";
const root="https://api.github.com/repos/Keryas777/msf/actions/workflows/";
export function publicationSlot(now){
  const d=new Date(now),m=d.getUTCHours()*60+d.getUTCMinutes();
  if(!Number.isFinite(now)||m%5!==0)return null;
  for(const [period,start] of [["am",245],["pm",995]]){
    if(m>=start&&m<start+90)return {period,day:d.toISOString().slice(0,10),start,workflow:"pull-infos-r2.yml"};
    if(m>=start+90&&m<start+180)return {period,day:d.toISOString().slice(0,10),start:start+90,workflow:"publish-guest-joueurs.yml"};
  }
  return null;
}
// Compare actual receipt capture timestamps with the published group checkpoint.
// Missing receipts are collection failures, not evidence of publication success.
export async function verifyInfoPublication(env,slot,now,fetchImpl,headers){
  const approval=await readCollectibleApprovals(env);
  if(approval.status!=="configured")return false;
  const losp=slot.workflow==="pull-infos-r2.yml";
  const group=losp?approval.lospAlliances:approval.guestAlliances;
  const periods=slot.period==="pm"?["reward","pm","am"]:["am"];
  const expected=[];
  for(const a of group){
    for(const period of periods){
      const campaign=slot.day+"-"+period;
      const obj=await env.CAPTAIN_BUCKET.get("roster-batches/v1/"+a.fingerprint+"/campaigns/"+campaign+"-infos.json");
      if(!obj)continue;
      const v=JSON.parse(await obj.text());
      const t=Date.parse(v.capturedAt);
      if(v.version!==1||v.allianceFingerprint!==a.fingerprint||v.campaign!==campaign||
         v.kind!==(period==="reward"?"alliance-infos-reward":"alliance-infos-campaign")||
         !Array.isArray(v.rows)||!v.rows.length||!Number.isFinite(t)||t>now||
         !(Date.parse(v.expiresAt)>now))continue;
      expected.push(t);break;
    }
  }
  if(!expected.length)return false;
  const response=await fetchImpl("https://api.github.com/repos/Keryas777/msf/contents/docs/data/member-data-freshness.json?ref=main",
    {headers:{...headers,Accept:"application/vnd.github.raw+json"},signal:AbortSignal.timeout(10000)});
  if(!response.ok)return false;
  const data=await response.json();
  const published=new Set(Object.values(data.alliances||{}).map(a=>Date.parse(a.infosCapturedAt)));
  return expected.every(t=>published.has(t));
}
export async function dispatchInfoPublication(env,now,fetchImpl=fetch,verify=verifyInfoPublication){
  const slot=publicationSlot(now);
  if(!slot)return {status:"outside-window"};
  if(env?.ROSTER_GITHUB_DISPATCH_ENABLED!=="true")return {status:"disabled"};
  const bucket=env.CAPTAIN_BUCKET,token=env.ROSTER_GITHUB_DISPATCH_TOKEN;
  if(!bucket||!token)return {status:"not-configured"};
  const key="automation/infos-publication/"+slot.day+"/"+slot.period+"/"+slot.workflow+".json";
  const headers={Accept:"application/vnd.github+json","User-Agent":"LoSP-Roster-Service",Authorization:"Bearer "+token,"Content-Type":"application/json","X-GitHub-Api-Version":"2022-11-28"};
  const save=async(status)=>bucket.put(key,JSON.stringify({version:1,status,at:now}),{httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});
  try{
    const obj=await bucket.get(key),prior=obj?JSON.parse(await obj.text()):null;
    
    const since=new Date(Date.parse(slot.day+"T00:00:00Z")+slot.start*60000).toISOString();
    const url=root+slot.workflow;
    const response=await fetchImpl(url+"/runs?branch=main&per_page=30&created="+encodeURIComponent(">="+since),{headers,signal:AbortSignal.timeout(10000)});
    if(!response.ok)return {status:"retry-pending",workflow:slot.workflow,httpStatus:response.status};
    const data=await response.json();
    if(!Array.isArray(data.workflow_runs))return {status:"retry-pending"};
    const runs=data.workflow_runs.filter(r=>Date.parse(r.created_at)>=Date.parse(since));
    if(runs.some(r=>r.status!=="completed"))return {status:"running",workflow:slot.workflow};
    if(runs.some(r=>r.conclusion==="success")&&await verify(env,slot,now,fetchImpl,headers)){
      await save("success");return {status:"success",workflow:slot.workflow};
    }
    if(prior?.status==="dispatched"&&now-prior.at<15*60000)return {status:"waiting",workflow:slot.workflow};
    const body={ref:"main"};
    if(slot.workflow==="pull-infos-r2.yml")body.inputs={date:slot.day,period:"auto"};
    const sent=await fetchImpl(url+"/dispatches",{method:"POST",headers,body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
    if(sent.status!==204)return {status:"retry-pending",workflow:slot.workflow,httpStatus:sent.status};
    await save("dispatched");
    return {status:"dispatched",workflow:slot.workflow};
  }catch{return {status:"retry-pending",workflow:slot.workflow};}
}
