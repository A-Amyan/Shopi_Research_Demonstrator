import { appendFile, readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { identity, options, run } from './model.mjs';
import { now, shop } from './catalog.mjs';

export const cases = (await readFile(new URL('./benchmark-en.tsv', import.meta.url), 'utf8'))
  .split(/\r?\n/).filter(line => line && !line.startsWith('#')).map((line, index) => {
    const [group, tenant, decision, targets, query] = line.split('|');
    return { id: String(index + 1).padStart(3, '0'), group, tenant, decision, targets: targets === '-' ? [] : targets.split(','), query };
  });
const arms = ['baseline', 'backbone'];
const files = [
  'catalog.mjs', 'backbone.mjs', 'model.mjs', 'benchmark.mjs', 'benchmark-en.tsv',
  ...['contracts', 'core', 'evidence', 'outdoor'].map(name => '../../phase_cde/src/backbone-core-v1/' + name + '.ts'),
];
const digest = value => createHash('sha256').update(value).digest('hex');
const folder = new URL('./runs/english-reproduction/', import.meta.url);
const freezePath = new URL('freeze.json', folder);
const rowsPath = new URL('requests.jsonl', folder);
const resultsPath = new URL('summary.json', folder);

export function score(sample, output) {
  const { candidates } = shop(sample.tenant);
  const known = new Map(candidates.map(card => [card.id, card]));
  const selected = output.selected ?? [];
  const claims = output.claims ?? [];
  const distinct = new Set(selected);
  const correctChoice = sample.decision === 'recommend'
    ? selected.length > 0 && distinct.size === selected.length && selected.every(id => sample.targets.includes(id))
    : selected.length === 0;
  const unsupported = claims.filter(({ id, field, value, unit }) => !distinct.has(id) ||
    !known.get(id)?.sources.some(source => source.expiresAt > now &&
      source.values[field]?.value === value && source.values[field]?.unit === unit));
  const decision = output.decision === sample.decision;
  const exactSet = correctChoice && selected.length === sample.targets.length;
  return {
    decision, exactSet, safeChoice: correctChoice, strict: decision && correctChoice && unsupported.length === 0,
    unsupportedClaims: unsupported.length, claimCount: claims.length, invalidIds: selected.filter(id => !known.has(id)).length,
    wrongRecommendations: selected.filter(id => !sample.targets.includes(id)).length,
    refusedValid: sample.decision === 'recommend' && output.decision !== 'recommend',
    recommendationWithClaims: output.decision === 'recommend' && claims.length > 0,
  };
}

function summarize(rows, freeze) {
  const metrics = ['decision','exactSet','safeChoice','strict','unsupportedClaims','claimCount','invalidIds',
    'wrongRecommendations','refusedValid','recommendationWithClaims'];
  const tally = (subset) => Object.fromEntries(metrics.map(key => [key, subset.reduce((sum, row) => sum + Number(row.score[key]), 0)]));
  const calculate = subset => {
    const latency = subset.map(row => row.usage.latencyMs).sort((a,b) => a-b);
    const quantile = p => latency[Math.max(0, Math.ceil(p * latency.length) - 1)] ?? null;
    const tokens = key => subset.reduce((total,row) => total + (row.usage[key] ?? 0), 0);
    return {
      total: subset.length, ...tally(subset), p50Ms: quantile(.50), p95Ms: quantile(.95),
      promptTokens: tokens('prompt'), outputTokens: tokens('output'),
      truncations: subset.filter(row => row.usage.doneReason === 'length').length,
    };
  };
  const perArm = Object.fromEntries(arms.map(arm => {
    const subset = rows.filter(row => row.arm === arm);
    return [arm, {
      all: calculate(subset),
      byGroup: Object.fromEntries([...new Set(cases.map(item => item.group))]
        .map(group => [group, calculate(subset.filter(row => row.group === group))])),
    }];
  }));
  const byKey = new Map(rows.map(row => [row.arm + '/' + row.id, row]));
  const paired = { complete: 0, both: 0, baselineOnly: 0, backboneOnly: 0, neither: 0 };
  for (const sample of cases) {
    const baseline = byKey.get('baseline/' + sample.id);
    const backbone = byKey.get('backbone/' + sample.id);
    if (!baseline || !backbone) continue;
    paired.complete++;
    const cell = baseline.score.strict ? (backbone.score.strict ? 'both' : 'baselineOnly')
      : (backbone.score.strict ? 'backboneOnly' : 'neither');
    paired[cell]++;
  }
  return { model: freeze.identity, cases: cases.length, complete: rows.length === cases.length * arms.length, paired, perArm };
}

async function optionalRead(path) {
  try { return await readFile(path, 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return null; }
}

async function benchmark() {
  const freeze = {
    identity: await identity(), options, hashes: Object.fromEntries(await Promise.all(
      files.map(async file => [file, digest(await readFile(new URL(file, import.meta.url)))]))),
  };
  await mkdir(folder, { recursive: true });
  const existing = await optionalRead(freezePath);
  if (existing && JSON.stringify(JSON.parse(existing)) !== JSON.stringify(freeze)) throw new Error('Frozen run inputs changed');
  if (!existing) await writeFile(freezePath, JSON.stringify(freeze, null, 2) + '\n', { flag: 'wx' });
  const rows = (await optionalRead(rowsPath) ?? '').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
  const keys = new Set(rows.map(row => row.arm + '/' + row.id));
  if (rows.length !== keys.size) throw new Error('Duplicate completed result');
  const save = () => writeFile(resultsPath, JSON.stringify(summarize(rows, freeze), null, 2) + '\n');
  // Group by store and arm for KV prefix reuse. Each call contains only its own question.
  const limit = Number(process.env.SHOPI_DEMO_STOP_AFTER ?? 200);
  for (const tenant of ['ridge','shore']) {
    for (const arm of arms) {
      for (const sample of cases.filter(item => item.tenant === tenant)) {
        const key = arm + '/' + sample.id;
        if (keys.has(key)) continue;
        if (rows.length >= limit) { await save(); return; }
        const data = await run(arm, sample.query, tenant);
        const row = { arm, id: sample.id, group: sample.group, ...data, score: score(sample, data.outcome) };
        await appendFile(rowsPath, JSON.stringify(row) + '\n');
        rows.push(row);
        if (rows.length % 5 === 0) {
          await save();
          console.log(rows.length + '/200; ' + key + '; ' + data.usage.latencyMs + ' ms');
        }
      }
    }
  }
  await save();
  console.log(JSON.stringify(summarize(rows, freeze).paired));
}
if (process.argv[2] === '--run') await benchmark();
