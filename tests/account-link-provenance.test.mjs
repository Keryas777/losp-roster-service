import test from "node:test";
import assert from "node:assert/strict";
import {
  accountLinkTag,memberBindingTag,memberContextTag,validAccountLinkTag
} from "../src/account-link-provenance.js";

const secret="ab".repeat(32);
const members=(self="member-a",shareB=true)=>[
  {id:"member-a",isSelf:self==="member-a",card:{rosterShare:false}},
  {id:"member-b",isSelf:self==="member-b",card:{rosterShare:shareB}}
];

test("member binding tags are keyed, deterministic, and purpose separated",async()=>{
  const context=await memberContextTag(secret,"alliance-a","version-1",members());
  const memberA=await memberBindingTag(secret,context,"member-a");
  const memberAAgain=await memberBindingTag(secret,context,"member-a");
  const memberB=await memberBindingTag(secret,context,"member-b");
  const session=await accountLinkTag(secret,"collector-session","opaque-session-key");
  assert.equal(memberA,memberAAgain);
  assert.notEqual(memberA,memberB);
  assert.notEqual(memberA,session);
  assert.equal(validAccountLinkTag(memberA),true);
  assert.doesNotMatch(memberA,/member-a/);
});

test("member proof is identical across sessions for one exact membership view",async()=>{
  const fromA=await memberContextTag(secret,"alliance-a","version-1",members("member-a"));
  const fromB=await memberContextTag(secret,"alliance-a","version-1",members("member-b"));
  assert.equal(fromA,fromB,"isSelf is account-relative and is not part of the shared context");
  assert.equal(await memberBindingTag(secret,fromA,"member-b"),
    await memberBindingTag(secret,fromB,"member-b"));
});

test("member proof accepts Scopely's omitted isSelf on non-self members",async()=>{
  const providerShape=[
    {id:"member-a",isSelf:true,card:{rosterShare:false}},
    {id:"member-b",card:{rosterShare:true}}
  ];
  const explicitFalse=[
    {id:"member-a",isSelf:true,card:{rosterShare:false}},
    {id:"member-b",isSelf:false,card:{rosterShare:true}}
  ];
  const fromProvider=await memberContextTag(secret,"alliance-a","version-1",providerShape);
  const fromExplicitFalse=await memberContextTag(secret,"alliance-a","version-1",explicitFalse);
  assert.ok(validAccountLinkTag(fromProvider));
  assert.equal(fromProvider,fromExplicitFalse,
    "isSelf selects the unique current account; omitted non-self flags do not change the shared context");
});

test("member proof changes when alliance, membership version, composition, or sharing changes",async()=>{
  const baseline=await memberContextTag(secret,"alliance-a","version-1",members());
  const nextMember=await memberContextTag(secret,"alliance-a","version-2",[
    ...members(),{id:"member-c",isSelf:false,card:{rosterShare:true}}
  ]);
  const changedShare=await memberContextTag(secret,"alliance-a","version-1",members("member-a",false));
  const changedAlliance=await memberContextTag(secret,"alliance-b","version-1",members());
  const changedVersion=await memberContextTag(secret,"alliance-a","version-2",members());
  assert.notEqual(baseline,nextMember);
  assert.notEqual(baseline,changedShare);
  assert.notEqual(baseline,changedAlliance);
  assert.notEqual(baseline,changedVersion);
  assert.notEqual(await memberBindingTag(secret,baseline,"member-b"),
    await memberBindingTag(secret,changedVersion,"member-b"));
});

test("invalid contexts, secrets, purposes, and inputs never produce association tags",async()=>{
  const valid=members();
  assert.equal(await memberContextTag(secret,"alliance-a","version-1",[
    ...valid,{...valid[0]}
  ]),null,"duplicate provider IDs are ambiguous");
  assert.equal(await memberContextTag(secret,"alliance-a","version-1",[
    {id:"member-a",isSelf:true,card:{}}
  ]),null,"sharing state must be known");
  assert.equal(await memberContextTag(secret,"alliance-a","version-1",[
    {id:"member-a",isSelf:false,card:{rosterShare:true}}
  ]),null,"exactly one current self member is required");
  assert.equal(await memberContextTag(secret,"alliance-a","version-1",[
    {id:"member-a",isSelf:"true",card:{rosterShare:true}}
  ]),null,"provider self state must be an unambiguous boolean");
  assert.equal(await memberContextTag(secret,"alliance-a","version-1",[
    {id:"member-a",isSelf:true,card:{rosterShare:false}},
    {id:"member-b",isSelf:"false",card:{rosterShare:true}}
  ]),null,"malformed non-self state is rejected");
  assert.equal(await memberBindingTag(secret,"invalid","member-a"),null);
  assert.equal(await accountLinkTag("bad","member-context","context"),null);
  assert.equal(await accountLinkTag(secret,"member-id","member-a"),null,
    "unscoped legacy member tags are not generated");
  assert.equal(await accountLinkTag(secret,"collector-session","x".repeat(513)),null);
  assert.equal(validAccountLinkTag("A".repeat(64)),false);
  assert.equal(validAccountLinkTag("f".repeat(63)),false);
});
