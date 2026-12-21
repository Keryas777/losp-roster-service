import test from "node:test";
import assert from "node:assert/strict";
import { candidates, safeRoute } from "./observe-wallet.mjs";

test("identifies exact currency and quantity pairs", () => {
  const r = candidates({balances:[{id:"SC",amount:123},{item:{id:"HC"},quantity:45}]});
  assert.deepEqual(r.map(x => [x.currency,x.amount]), [["SC",123],["HC",45]]);
});
test("marks rewards and rejects unrelated values", () => {
  const r = candidates({rewards:[{item:{id:"SC"},quantity:100}], unrelated:{id:"SC",amount:"secret"}});
  assert.equal(r.length,1);
  assert.equal(r[0].context,"cost_or_reward_possible");
});
test("removes queries and dynamic path segments and excludes auth", () => {
  assert.equal(safeRoute("https://api.marvelstrikeforce.com/player/v1/wallet/private-id?token=secret"),
    "https://api.marvelstrikeforce.com/player/v1/wallet/:segment");
  assert.equal(safeRoute("https://api.marvelstrikeforce.com/auth/login?code=secret"),null);
  assert.equal(safeRoute("https://example.com/player/v1/wallet"),null);
});
