import test from "node:test";
import assert from "node:assert/strict";
import {accountLinkTag,validAccountLinkTag} from "../src/account-link-provenance.js";

const secret="ab".repeat(32);

test("account-link tags are keyed, deterministic, and separated by purpose",async()=>{
  const memberA=await accountLinkTag(secret,"member-id","volatile-member-A");
  const memberAAgain=await accountLinkTag(secret,"member-id","volatile-member-A");
  const memberB=await accountLinkTag(secret,"member-id","volatile-member-B");
  const session=await accountLinkTag(secret,"collector-session","opaque-session-key");
  assert.equal(memberA,memberAAgain);
  assert.notEqual(memberA,memberB);
  assert.notEqual(memberA,session);
  assert.equal(validAccountLinkTag(memberA),true);
  assert.doesNotMatch(memberA,/volatile-member-A/);
});

test("invalid secrets, purposes, and inputs never produce association tags",async()=>{
  assert.equal(await accountLinkTag("bad","member-id","member"),null);
  assert.equal(await accountLinkTag(secret,"unknown","member"),null);
  assert.equal(await accountLinkTag(secret,"member-id",""),null);
  assert.equal(await accountLinkTag(secret,"member-id","x".repeat(513)),null);
  assert.equal(validAccountLinkTag("A".repeat(64)),false);
  assert.equal(validAccountLinkTag("f".repeat(63)),false);
});
