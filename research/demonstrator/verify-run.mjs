import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { cases, score } from './benchmark.mjs';
import { adjudicate } from './backbone.mjs';
import { shop } from './catalog.mjs';

const path = name => new URL('./runs/english-v2/' + name, import.meta.url);
const freeze = JSON.parse(await readFile(path('freeze.json'), 'utf8'));
const revision = JSON.parse(await readFile(path('runtime-revision.json'), 'utf8'));
const records = (await readFile(path('requests.jsonl'), 'utf8')).split(/\r?\n/).filter(Boolean).map(JSON.parse);
const summary = JSON.parse(await readFile(path('summary.json'), 'utf8'));
const revisedFiles = Object.keys(revision.files);
assert.deepEqual(revisedFiles.sort(), ['benchmark.mjs', 'model.mjs']);
for (const [file, hash] of Object.entries(freeze.hashes)) {
  const update = revision.files[file];
  if (update) assert.equal(update.recordedSha256, hash, file + ' recorded fingerprint');
  const expected = update?.currentSha256 ?? hash;
  assert.equal(createHash('sha256').update(await readFile(new URL(file, import.meta.url))).digest('hex'), expected, file);
}

const byKey = new Map(records.map(row => [row.arm + '/' + row.id, row]));
assert.equal(byKey.size, records.length);
assert.equal(records.length, cases.length * 2);
assert.equal(summary.complete, true);
const counts = { baseline: 0, backbone: 0 };
for (const item of cases) {
  for (const arm of Object.keys(counts)) {
    const row = byKey.get(arm + '/' + item.id);
    assert.ok(row, arm + '/' + item.id);
    assert.equal(row.request.model, freeze.identity.model);
    assert.deepEqual(row.request.options, freeze.options);
    assert.deepEqual(row.request.messages.map(message => message.role), ['system','user']);
    assert.equal(row.request.messages[1].content, item.query);
    assert.ok(row.usage.latencyMs > 0);
    assert.equal(typeof row.raw, 'string');
    const otherScope = shop(item.tenant === 'ridge' ? 'shore' : 'ridge');
    for (const candidate of otherScope.candidates) {
      assert.ok(!row.request.messages[0].content.includes(candidate.name));
    }
    assert.deepEqual(row.score, score(item, row.outcome));
    counts[arm] += Number(row.score.strict);
    if (arm === 'backbone') assert.deepEqual(row.outcome, adjudicate(item.query, row.proposal, item.tenant));
  }
}
for (const arm of Object.keys(counts)) assert.equal(counts[arm], summary.perArm[arm].all.strict);
console.log('PASS | ' + records.length + ' records, ' + cases.length +
  ' paired cases and hybrid replays, archived and revised fingerprints, scoped prompts and recomputed outcomes');
