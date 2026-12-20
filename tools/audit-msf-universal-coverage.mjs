import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizeUniversalResource, referenceShard } from '../public/msf-universal-reference.js';
import { resourceIdentification } from '../public/scopely-resource-types.js';

const args = process.argv.slice(2);
const option = key => args.includes(key) ? args[args.indexOf(key) + 1] : null;
const inventory = option('--inventory');
const reference = option('--reference') || 'public/msf-reference/v1';
if (!inventory) throw Error('Usage: node tools/audit-msf-universal-coverage.mjs --inventory PRIVATE.jsonl [--reference DIRECTORY]');
const lines = (await fs.readFile(inventory, 'utf8')).trim().split(/\r?\n/).filter(Boolean);
const counts = new Map();
for (const line of lines) {
  const value = JSON.parse(line);
  const rows = typeof value?.[0] === 'string' ? [value] : value;
  if (!Array.isArray(rows)) throw Error('Invalid inventory counts');
  for (const [id, count] of rows) {
    if (!referenceShard(id) || !Number.isSafeInteger(count) || count < 0) throw Error('Invalid inventory count');
    const total = (counts.get(id) || 0) + count;
    if (!Number.isSafeInteger(total)) throw Error('Inventory count overflow');
    counts.set(id, total);
  }
}
const keys = ['matched','official','candidate','archived','named','confirmedNamed','fr','en','both','confirmedFr','confirmedEn','image','decoded','function','properties','recipe','progression','complete','partial','unknown'];
const group = () => ({unique:0, lines:0, ...Object.fromEntries(keys.map(k => [k, {unique:0, lines:0}]))});
const total = group(), categories = {};
const cache = new Map();
const index = JSON.parse(await fs.readFile(path.join(reference, 'progression-index.json'), 'utf8')).uses;
for (const [id, count] of counts) {
  const shard = referenceShard(id);
  if (!cache.has(shard)) cache.set(shard, JSON.parse(await fs.readFile(path.join(reference, 'items-'+shard+'.json'), 'utf8')));
  const raw = cache.get(shard)[id];
  const r = raw ? normalizeUniversalResource(raw) : null;
  const category = r?.category || 'unknown';
  const cat = categories[category] ||= group();
  const status = resourceIdentification(r).status;
  const fr = !!r?.names?.fr, en = !!r?.names?.en;
  const flags = {
    matched:!!r, official:raw?.identityBasis === 'archived-game-id',
    candidate:raw?.identityBasis === 'localization-key', archived:!!r?.names?.archived,
    named:!!(r?.names?.fr || r?.names?.en || r?.names?.archived),
    confirmedNamed:raw?.identityBasis === 'archived-game-id' && !!(r?.names?.fr || r?.names?.en || r?.names?.archived),
    fr, en, both:fr && en, confirmedFr:fr && raw?.identityBasis === 'archived-game-id',
    confirmedEn:en && raw?.identityBasis === 'archived-game-id', image:!!r?.image,
    decoded:r?.imageCheck?.status === 'decoded',
    function:!!(r?.descriptions?.fr || r?.descriptions?.en || r?.descriptions?.archived),
    properties:!!(r?.stats || r?.tier || r?.roles?.length || r?.characterIds?.length),
    recipe:!!r?.directCost?.length, progression:!!index[id]?.length,
    complete:status === 'Identifiée', partial:status === 'Partiellement identifiée',
    unknown:status === 'Inconnue des références'
  };
  for (const target of [total, cat]) {
    target.unique++; target.lines += count;
    for (const key of keys) if (flags[key]) {target[key].unique++; target[key].lines += count;}
  }
}
console.log(JSON.stringify({total, categories}, null, 2));
