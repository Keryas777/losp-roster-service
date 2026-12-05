import test from "node:test";
import assert from "node:assert/strict";
import {captainSessionKey} from "../src/captain-vault.js";
import {ROSTER_APPROVAL_KEY} from "../src/roster-sync-preflight.js";
import {accountLinkTag,memberBindingTag,memberContextTag} from "../src/account-link-provenance.js";
import {readEventPlannerRoster} from "../src/event-planner-roster.js";

const secret="a".repeat(64),fp="b".repeat(64),runId="11111111-2222-4333-8444-555555555555";
const now=Date.now(),capturedAt=new Date(now-60_000).toISOString(),expiresAt=new Date(now+3_600_000).toISOString();
const root=`roster-batches/v1/${fp}/`,allianceId="aid-test";
const ownId="volatile-own-member",collectorId="volatile-collector";
const members=[
  {id:ownId,isSelf:true,card:{rosterShare:false}},
  {id:collectorId,isSelf:false,card:{rosterShare:true}}
];
const object=value=>({size:JSON.stringify(value).length,text:async()=>JSON.stringify(value)});
async function fixture({indexAgeMs=30_000,mutateManifest=false,duplicate=false,missingBindings=false}={}){
  const sessionKey=await captainSessionKey("a".repeat(43));
  const contextTag=await memberContextTag(secret,allianceId,"v1",members);
  const ownTag=await memberBindingTag(secret,contextTag,ownId);
  const collectorTag=await memberBindingTag(secret,contextTag,collectorId);
  const manifest={version:1,fingerprint:fp,runId,membershipDigest:"d".repeat(64),
    membershipVersion:"v1",total:2,coMembers:1,observedMembers:2,includesPersonal:true,
    coverage:"all-members",notSharedCount:0,capturedAt,expiresAt,
    collectorSessionTag:await accountLinkTag(secret,"collector-session",await captainSessionKey("b".repeat(43))),
    memberBindingVersion:2,membershipContextTag:contextTag,
    memberBindings:duplicate?[{index:0,tag:ownTag},{index:"self",tag:ownTag}]:
      [{index:0,tag:ownTag},{index:"self",tag:collectorTag}]};
  if(missingBindings){delete manifest.memberBindingVersion;delete manifest.membershipContextTag;delete manifest.memberBindings;}
  const values=new Map([
    [ROSTER_APPROVAL_KEY,JSON.stringify({version:1,alliances:[{fingerprint:fp,name:"Synthetic"}]})],
    ["roster-batches/v1/connected-alliances/sessions/"+sessionKey.slice("oauth-captains/v1/".length),JSON.stringify({
      version:1,fingerprint:fp,name:"Synthetic",observedAt:capturedAt,memberTag:ownTag,
      memberBindingVersion:2,membershipVersion:"v1",memberObservedAt:new Date(now-indexAgeMs).toISOString()})],
    [root+"latest-complete.json",JSON.stringify(manifest)],
    [root+runId+"/member-0.json",JSON.stringify({version:1,kind:"private-staged-microbatch",
      allianceFingerprint:fp,runId,memberIndex:0,name:"Own row",volatileMemberId:ownId,
      capturedAt,expiresAt,characters:[{id:"OwnCharacter",power:12345,gear:19}]})],
    [root+runId+"/member-self.json",JSON.stringify({version:1,kind:"private-staged-personal-roster",
      allianceFingerprint:fp,runId,memberIndex:"self",name:"Collector row",volatileMemberId:collectorId,
      capturedAt,expiresAt,characters:[{id:"CollectorCharacter",power:54321}]})]
  ]);
  const reads=[];let manifestReads=0;
  const bucket={get:async key=>{
    reads.push(key);
    if(key===root+"latest-complete.json"&&mutateManifest&&++manifestReads===2){
      const newer={...manifest,runId:"22222222-2222-4333-8444-555555555555",capturedAt:new Date(now-10_000).toISOString()};
      return object(newer);
    }
    const raw=values.get(key);return raw===undefined?null:{size:raw.length,text:async()=>raw};
  }};
  return {env:{CAPTAIN_BUCKET:bucket,CAPTAIN_ENCRYPTION_KEY_HEX:secret},sessionKey,reads,ownTag};
}

test("durable non-collector session selects only its exact isSelf-bound member row",async()=>{
  const f=await fixture();
  const result=await readEventPlannerRoster(f.env,f.sessionKey,now);
  assert.equal(result.status,"ok");
  assert.equal(result.characters[0].id,"OwnCharacter");
  assert.equal(result.capturedAt,capturedAt);
  assert.ok(f.reads.includes(root+runId+"/member-0.json"));
  assert.equal(f.reads.includes(root+runId+"/member-self.json"),false);
  assert.doesNotMatch(JSON.stringify(result),/volatile-own-member|memberTag|collectorSessionTag|HMAC/);
});

test("expired, missing, ambiguous or different-version proof fails before reading member data",async()=>{
  for(const options of [
    {indexAgeMs:8*86_400_000},
    {missingBindings:true},
    {duplicate:true}
  ]){
    const f=await fixture(options);
    const result=await readEventPlannerRoster(f.env,f.sessionKey,now);
    assert.notEqual(result.status,"ok");
    assert.equal(f.reads.some(key=>/member-(?:self|\d+)\.json$/.test(key)),false);
  }
  const f=await fixture();
  const indexKey="roster-batches/v1/connected-alliances/sessions/"+f.sessionKey.slice("oauth-captains/v1/".length);
  const index=JSON.parse(await f.env.CAPTAIN_BUCKET.get(indexKey).then(v=>v.text()));
  index.membershipVersion="v2";
  const original=f.env.CAPTAIN_BUCKET.get;
  f.env.CAPTAIN_BUCKET.get=async key=>key===indexKey?object(index):original(key);
  const result=await readEventPlannerRoster(f.env,f.sessionKey,now);
  assert.notEqual(result.status,"ok");
  assert.equal(f.reads.some(key=>/member-(?:self|\d+)\.json$/.test(key)),false);
});

test("snapshot replacement during the selected-row read fails closed",async()=>{
  const f=await fixture({mutateManifest:true});
  const result=await readEventPlannerRoster(f.env,f.sessionKey,now);
  assert.equal(result.status,"unavailable");
  assert.equal(result.stage,"snapshot-changed");
  assert.equal(result.characters,undefined);
});
