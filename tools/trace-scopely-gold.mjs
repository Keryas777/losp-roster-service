#!/usr/bin/env node
// Offline public-definition trace. Run from a checkout of this branch.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createUniversalReferenceReader, referenceShard } from "../public/msf-universal-reference.js";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");
const json = async path => JSON.parse(await read(path));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const evidence = await json("tools/data/scopely-gold-trace-20261221.json");
const catalog = await json("public/event-planner/data/msf-resource-catalog.json");
const shard = referenceShard("SC");
const records = await json("public/msf-reference/v1/items-" + shard + ".json");
const ref = records.SC;
const legacy = catalog.items.find(item => item.id === "SC");
const item = evidence.item.response.data;
const reader = createUniversalReferenceReader(async name => {
  // The reverse progression index is irrelevant to image resolution.
  if (name === "progression-index.json") return Response.json({});
  return new Response(await read("public/msf-reference/v1/" + name));
});
const normalized = await reader.resource("SC");
const cost = evidence.yellowStarCosts.data["6"][0];
const reward = evidence.darkDimensionReward.data.reward;
assert.equal(evidence.item.path, "/game/v1/items/SC");
assert.equal(legacy.icon, null);
assert.equal(item.id, "SC");
assert.equal(ref.image, item.icon);
assert.equal(normalized.image, item.icon);
assert.equal(cost.item.id, "SC");
assert.equal(cost.item.icon, item.icon);
assert.equal(reward.item.id, "SC");
assert.equal(reward.item.icon, item.icon);
assert.equal(Object.hasOwn(item, "quantity"), false);
assert.equal(Object.hasOwn(item, "balance"), false);
const ui = await read("public/event-planner/app.js");
const endpoint = await read("src/event-planner-item-references.js");
assert.match(ui, /state\.itemReferences\.get\(item\.itemId\)\?\.icon/);
assert.match(endpoint, /icon:ref\.image\|\|null/);
const result = {
  id: item.id, shard, url: normalized.image,
  legacyIcon: legacy.icon, evidencePath: evidence.item.path,
  costPath: evidence.yellowStarCosts.path,
  rewardPath: evidence.darkDimensionReward.path,
  personalBalance: null
};
if (process.argv[2]) {
  const bytes = await readFile(process.argv[2]);
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  assert.equal(sha256(bytes), ref.imageCheck.sha256);
  assert.equal(width, ref.imageCheck.width);
  assert.equal(height, ref.imageCheck.height);
  result.image = { width, height, sha256: sha256(bytes) };
}
console.log(JSON.stringify(result, null, 2));
