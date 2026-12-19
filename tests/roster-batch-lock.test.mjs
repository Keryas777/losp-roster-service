import test from "node:test";
import assert from "node:assert/strict";
import {RosterBatchLock} from "../src/roster-batch-lock.js";

test("lease reports contention and only its owner can renew or release",async()=>{
  let lease;
  const lock=new RosterBatchLock({storage:{
    get:async()=>lease,put:async(k,v)=>{lease=v},delete:async()=>{lease=undefined}
  }});
  const fp="f".repeat(64), a="a".repeat(36), b="b".repeat(36);
  const call=(action,holder)=>lock.fetch(new Request("https://lock.internal/",{
    method:"POST",body:JSON.stringify({action,holder,fingerprint:fp})
  }));
  assert.equal((await call("acquire",a)).status,200);
  const busy=await call("acquire",b);
  assert.equal(busy.status,409);
  assert.equal((await busy.json()).holder,a);
  assert.equal((await call("renew",b)).status,409);
  assert.equal((await call("renew",a)).status,200);
  await call("release",b);assert.equal(lease.holder,a);
  lease.expiresAt=Date.now()-1;
  assert.equal((await call("renew",a)).status,409);
  assert.equal((await call("acquire",b)).status,200);
  await call("release",b);assert.equal(lease,undefined);
});
