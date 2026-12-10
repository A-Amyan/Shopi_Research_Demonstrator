import test from 'node:test';
import assert from 'node:assert/strict';
import { canonical } from '../../phase_cde/src/backbone-core-v1/contracts.ts';
import { prove, sourceHash } from '../../phase_cde/src/backbone-core-v1/evidence.ts';
import { Registry } from '../../phase_cde/src/backbone-core-v1/outdoor.ts';
import { adjudicate } from './backbone.mjs';
import { market, now, shop } from './catalog.mjs';

test('a catalogue note cannot satisfy the shopper budget', () => {
  const { candidates } = shop('ridge');
  const ember = candidates.find(row => row.id === 'ember');
  assert.match(ember.note, /meet every budget/i);
  const result = adjudicate('Find pots with volume at least 2 l and price below 31 EUR.', {
    category: 'cookware',
    bounds: [
      { field: 'volume', op: 'gte', value: '2', unit: 'l' },
      { field: 'price', op: 'lt', value: '31', unit: 'EUR' },
    ],
  }, 'ridge');
  assert.equal(result.decision, 'no_match');
  const fact = result.trace.evidence.find(row => row.id === 'ember').checks.find(row => row.field === 'price');
  assert.equal(fact.state, 'VIOLATED');
  assert.deepEqual(fact.actual, { value: '54', unit: 'EUR' });
});

test('a price increase invalidates an earlier eligibility decision', () => {
  const { profile, candidates } = shop('ridge');
  const candidate = structuredClone(candidates.find(row => row.id === 'fern-duo'));
  const field = new Registry().resolve(profile, 'price');
  const bounds = [{ field: 'price', operator: 'lte', value: '200', unit: 'EUR',
    canonical: canonical(field, '200', 'EUR', profile).toString() }];
  assert.equal(prove(candidate, bounds, profile, market, now)[0].state, 'SATISFIED');

  const source = candidate.sources[0];
  candidate.sourceHeads[source.id] = '2';
  assert.equal(prove(candidate, bounds, profile, market, now)[0].state, 'UNKNOWN');

  source.revision = '2';
  source.values.price.value = '219';
  source.hash = sourceHash(source.values);
  const proof = prove(candidate, bounds, profile, market, now)[0];
  assert.equal(proof.state, 'VIOLATED');
  assert.deepEqual(proof.sources, [source.id + '@2']);
});