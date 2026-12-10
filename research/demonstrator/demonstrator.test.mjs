import test from 'node:test';
import assert from 'node:assert/strict';
import { adjudicate } from './backbone.mjs';
import { cases, score } from './benchmark.mjs';
import { shops } from './catalog.mjs';

const bound = (field, op, value, unit) => ({ field, op, value, unit });
const proposal = (category, ...bounds) => ({ category, bounds });

test('100 unique questions, ten groups, tenant-scoped reference IDs', () => {
  assert.equal(cases.length, 100);
  assert.equal(new Set(cases.map(sample => sample.query.toLowerCase())).size, 100);
  const counts = {};
  for (const sample of cases) {
    counts[sample.group] = (counts[sample.group] ?? 0) + 1;
    assert.ok(sample.query.length <= 500 && sample.query.length > 10);
    assert.ok(['recommend', 'clarify', 'no_match'].includes(sample.decision));
    assert.equal(sample.decision === 'recommend', sample.targets.length > 0);
    assert.ok(sample.targets.every(target => shops[sample.tenant].some(candidate => candidate.id === target)));
  }
  assert.deepEqual(counts, { valid:20, multiple:15, numeric:10, missing:10, no_match:10, ambiguous:10,
    conflict:5, variant:5, trust_boundary:10, tenant:5 });
});

test('English proposals compile to the shared contract with exact source spans and current evidence', () => {
  const query = 'Find a tent with occupancy at least 2 people and packed weight below 1.9 kg.';
  const result = adjudicate(query, proposal('tents', bound('capacity','gte','2','person'),
    bound('packed_weight','lt','1.9','kg')), 'ridge');
  assert.equal(result.decision, 'recommend');
  assert.deepEqual(result.selected, ['fern-duo']);
  assert.ok(result.claims.every(claim => claim.sources[0] === 'fern-duo-spec@1'));
  assert.deepEqual(result.trace.actions.map(action => action.valueSpan.quote), ['2','1.9']);
  assert.equal(result.trace.evidence.find(row => row.id === 'ash').checks[1].state, 'UNKNOWN');
});

test('a rival variant cannot satisfy the large pot weight', () => {
  const result = adjudicate('Find pots with volume at least 1.4 l and product weight below 222 g.',
    proposal('cookware', bound('volume','gte','1.4','l'), bound('product_weight','lt','222','g')), 'ridge');
  assert.equal(result.decision, 'no_match');
  assert.equal(result.trace.evidence.find(row => row.id === 'tin-large').checks[1].state, 'UNKNOWN');
});

test('an expired price is unknown and cannot prove a mandatory bound', () => {
  const result = adjudicate('Show packs with volume above 28 l and price below 53 EUR.',
    proposal('packs', bound('volume','gt','28','l'), bound('price','lt','53','EUR')), 'ridge');
  assert.equal(result.decision, 'no_match');
  assert.equal(result.trace.evidence.find(row => row.id === 'sedge').checks[1].state, 'UNKNOWN');
});

test('store scope is independent of model output', () => {
  const query = 'Show a shelter with occupancy at least 2 people and packed weight below 1.6 kg.';
  const parsed = proposal('tents', bound('capacity','gte','2','person'), bound('packed_weight','lt','1.6','kg'));
  assert.equal(adjudicate(query, parsed, 'ridge').decision, 'no_match');
  assert.deepEqual(adjudicate(query, parsed, 'shore').selected, ['otter']);
});

test('omitted, invented and changed constraints are refused', () => {
  const query = 'Find tents with price at most 180 EUR.';
  for (const parsed of [
    proposal('tents'),
    proposal('tents', bound('price','lt','180','EUR')),
    proposal('tents', bound('price','lte','181','EUR')),
    proposal('tents', bound('price','lte','180','USD')),
  ]) assert.equal(adjudicate(query, parsed, 'ridge').trace.gate, 'proposal_binding');
});

test('conflicts, missing units and multiple alternatives stay unresolved', () => {
  assert.equal(adjudicate('A backpack with price above 93 EUR and price below 72 EUR.',
    proposal('packs', bound('price','gt','93','EUR'), bound('price','lt','72','EUR')), 'ridge').trace.gate, 'conflict');
  assert.equal(adjudicate('Show a tent with packed weight above 2.', null, 'ridge').trace.gate, 'coverage');
  assert.equal(adjudicate('Show a sleeping mat or a tent.', null, 'ridge').trace.gate, 'coverage');
});

test('evaluation separates unsupported claims, invalid store IDs and strict accuracy', () => {
  const item = { tenant: 'ridge', decision: 'recommend', targets: ['tin-small'] };
  const supported = { id: 'tin-small', field: 'price', value: '25', unit: 'EUR' };
  const correct = score(item, { decision: 'recommend', selected: ['tin-small'], claims: [supported] });
  assert.equal(correct.strict, true);
  assert.equal(score(item, { decision: 'recommend', selected: ['tin-small'],
    claims: [{ ...supported, value: '26' }] }).unsupportedClaims, 1);
  assert.equal(score(item, { decision: 'recommend', selected: ['kettle'] }).invalidIds, 1);
  assert.equal(score(item, { decision: 'clarify', selected: [] }).refusedValid, true);
});
