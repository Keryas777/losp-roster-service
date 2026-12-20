import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const root = new URL('../', import.meta.url);

test('coverage distinguishes localized names, counts lines and emits aggregates only', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'msf-coverage-'));
  try {
    const file = path.join(dir, 'counts.jsonl');
    await fs.writeFile(file, JSON.stringify([['GEAR_GREEN_BIO_MAT_B2', 2], ['GEAR_GREEN_BIO_MAT_B2', 3], ['NOT_A_GAME_ID', 1]]));
    const result = spawnSync(process.execPath, ['tools/audit-msf-universal-coverage.mjs', '--inventory', file], {cwd:root, encoding:'utf8'});
    assert.equal(result.status, 0, result.stderr);
    const {total} = JSON.parse(result.stdout);
    assert.equal(total.unique, 2);
    assert.equal(total.lines, 6);
    assert.deepEqual(total.confirmedFr, {unique:1, lines:5});
    assert.deepEqual(total.unknown, {unique:1, lines:1});
    assert.ok(!result.stdout.includes('GEAR_GREEN_BIO_MAT_B2'));
    await fs.writeFile(file, JSON.stringify([['SC', -1]]));
    assert.notEqual(spawnSync(process.execPath, ['tools/audit-msf-universal-coverage.mjs', '--inventory', file], {cwd:root, encoding:'utf8'}).status, 0);
  } finally { await fs.rm(dir, {recursive:true, force:true}); }
});
