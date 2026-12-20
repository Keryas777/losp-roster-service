#!/usr/bin/env node
// Apply only verified, account-independent item recipes to the shared shards.
// Re-run after build-msf-universal-reference.py. No network access is made.
import fs from "node:fs/promises";
import path from "node:path";
import {referenceShard} from "../public/msf-universal-reference.js";

const [evidencePath, directory] = process.argv.slice(2);
if (!evidencePath || !directory)
  throw Error("Usage: node tools/apply-msf-item-recipes.mjs EVIDENCE.json REFERENCE_DIR");
const evidence = JSON.parse(await fs.readFile(evidencePath, "utf8"));
if (evidence.schemaVersion !== 1 || !evidence.records) throw Error("Invalid evidence");
const shards = new Map(), changed = new Set();
const valid = id => typeof id === "string" && referenceShard(id) !== null;
const sha = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
async function shard(id) {
  const name = "items-" + referenceShard(id) + ".json";
  if (!shards.has(name))
    shards.set(name, JSON.parse(await fs.readFile(path.join(directory, name), "utf8")));
  return [name, shards.get(name)];
}
function role(record, value, name) {
  const roles = new Set(record.roles || []);
  if (!roles.has(value)) {
    roles.add(value); record.roles = [...roles].sort(); changed.add(name);
  }
}
function sorted(value) {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.keys(value).sort().map(k => [k, sorted(value[k])]));
  return value;
}
for (const [id, entry] of Object.entries(evidence.records)) {
  const {item, source} = entry;
  if (!valid(id) || item?.id !== id || source?.path !== "/game/v1/items/" + id ||
      !sha(source.sha256) || !sha(source.semanticHash) ||
      !Number.isFinite(Date.parse(source.checkedAt))) throw Error("Invalid source: " + id);
  if (!item.directCost?.length) continue;
  const [name, records] = await shard(id);
  const record = records[id];
  if (!record) throw Error("Unknown item: " + id);
  const cost = [];
  for (const row of item.directCost) {
    if (!valid(row?.item?.id) || !Number.isSafeInteger(row.quantity) || row.quantity < 0)
      throw Error("Invalid cost: " + id);
    const childId = row.item.id;
    const [childName, children] = await shard(childId);
    if (!children[childId]) throw Error("Unknown ingredient: " + childId);
    if (childId.startsWith("GEAR_")) role(children[childId], "ingredient", childName);
    cost.push([childId, row.quantity]);
  }
  cost.sort((a,b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]);
  if (record.directCost && JSON.stringify(record.directCost) !== JSON.stringify(cost))
    throw Error("Conflicting recipe: " + id);
  if (!record.directCost) { record.directCost = cost; changed.add(name); }
  record.sources ||= {};
  if (!record.sources.itemRecipe) {
    record.sources.itemRecipe = source; record.identityBasis = "archived-game-id"; changed.add(name);
  } else if (JSON.stringify(sorted(record.sources.itemRecipe)) !== JSON.stringify(sorted(source))) {
    throw Error("Conflicting source: " + id);
  }
  if (id.startsWith("GEAR_")) role(record, "recipe", name);
}
for (const name of changed)
  await fs.writeFile(path.join(directory, name), JSON.stringify(sorted(shards.get(name))) + "\n");
console.log(JSON.stringify({updatedPartitions: changed.size}));
