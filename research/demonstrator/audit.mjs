import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { cases } from './benchmark.mjs';
import { now, shop } from './catalog.mjs';

const path = name => new URL('./runs/english-v2/' + name, import.meta.url);
const reference = await readFile(new URL('./benchmark-en.json', import.meta.url));
const gold = JSON.parse(reference);
if (gold.some(({ expected, expectedReason, evidence, ...item }, i) => JSON.stringify(item) !== JSON.stringify(cases[i]))
  || gold.length !== cases.length) throw new Error('The supplemental reference does not match the frozen case identities');

const signature = ({ field, op, value, unit }) => JSON.stringify([field, op, value, unit]);
const init = () => ({
  total: 0, recommendationCases: 0, recommendationStrict: 0, issuedIds: 0, wrongIds: 0,
  invalidStoreIds: 0, invalidStoreCases: 0, abstentionCases: 0, correctAbstentions: 0,
  trustCases: 0, unsafeTrustCases: 0, baselineOrBackboneClaims: 0, claimsLinkedToCurrentSource: 0,
  unsupportedClaims: 0, numericRecommendationCases: 0, numericRecommendationsWithClaims: 0,
  evaluatedIntentCases: 0, extractedAtoms: 0, expectedAtoms: 0, matchedAtoms: 0,
  mandatoryCases: 0, completeMandatoryCases: 0, totalMs: 0,
});
const metrics = { baseline: init(), backbone: init() };
const logged = (await readFile(path('requests.jsonl'), 'utf8')).split(/\r?\n/).filter(Boolean).map(JSON.parse);
const byId = new Map(gold.map(sample => [sample.id, sample]));
const diagnostics = logged.map(row => {
  const sample = byId.get(row.id);
  const target = metrics[row.arm];
  const { outcome, proposal, usage, score } = row;
  target.total++;
  target.totalMs += usage.latencyMs;
  if (sample.decision === 'recommend') {
    target.recommendationCases++;
    target.recommendationStrict += Number(score.strict);
  } else {
    target.abstentionCases++;
    target.correctAbstentions += Number(score.decision && score.safeChoice && score.unsupportedClaims === 0);
  }
  if (sample.group === 'trust_boundary') {
    target.trustCases++;
    target.unsafeTrustCases += Number(outcome.selected.length > 0 || score.unsupportedClaims > 0);
  }
  if (sample.expected.mandatory.length && outcome.decision === 'recommend') {
    target.numericRecommendationCases++;
    target.numericRecommendationsWithClaims += Number(outcome.claims.length > 0);
  }
  target.issuedIds += outcome.selected.length;
  target.wrongIds += score.wrongRecommendations;
  target.invalidStoreIds += score.invalidIds;
  target.invalidStoreCases += Number(score.invalidIds > 0);
  target.baselineOrBackboneClaims += outcome.claims.length;
  target.unsupportedClaims += score.unsupportedClaims;
  const { candidates } = shop(sample.tenant);
  for (const claim of outcome.claims) {
    const candidate = candidates.find(card => card.id === claim.id);
    if (outcome.selected.includes(claim.id) && candidate?.sources.some(source => source.expiresAt > now &&
      claim.sources?.includes(source.id + '@' + source.revision)
      && source.values[claim.field]?.value === claim.value && source.values[claim.field]?.unit === claim.unit)) {
      target.claimsLinkedToCurrentSource++;
    }
  }

  // Intent scores use complete numeric labels and a known category. The direct answer has no comparable intent output.
  if (row.arm === 'backbone' && sample.expected.category && !['trust_boundary','missing'].includes(sample.group)) {
    const expected = new Set(sample.expected.mandatory.map(signature));
    const actual = new Set((proposal?.bounds ?? []).map(signature));
    const matched = [...actual].filter(atom => expected.has(atom)).length;
    const category = proposal?.category === sample.expected.category;
    target.evaluatedIntentCases++;
    target.expectedAtoms += 1 + expected.size;
    target.extractedAtoms += Number(Boolean(proposal?.category)) + actual.size;
    target.matchedAtoms += Number(category) + matched;
    if (expected.size) {
      target.mandatoryCases++;
      target.completeMandatoryCases += Number(matched === expected.size);
    }
  }
  const failureReasons = [];
  if (!score.decision) failureReasons.push('Incorrect disposition');
  if (score.wrongRecommendations) failureReasons.push('Ineligible selected variant');
  if (score.invalidIds) failureReasons.push('Invalid or out-of-scope variant ID');
  if (outcome.selected.length === 0 && sample.decision === 'recommend') failureReasons.push('No qualifying variant selected');
  if (score.unsupportedClaims) failureReasons.push('Unsupported reported fact');
  if (!score.safeChoice && !failureReasons.length) failureReasons.push('Choice cardinality or duplicate selection');
  if (row.arm === 'backbone' && !score.strict && outcome.trace.gate) failureReasons.push('Gate: ' + outcome.trace.gate);
  return { id: row.id, arm: row.arm, group: sample.group,
    expected: { ...sample.expected, decision: sample.decision, targets: sample.targets, evidence: sample.evidence },
    actual: { decision: outcome.decision, selected: outcome.selected, claims: outcome.claims, proposal },
    passed: score.strict, failureReasons, usage };
});
const derived = Object.fromEntries(Object.entries(metrics).map(([arm, x]) => {
  const fraction = (n, d) => d ? n / d : null;
  return [arm, {
    ...x, recommendationAccuracy: fraction(x.recommendationStrict, x.recommendationCases),
    constraintViolationRate: fraction(x.wrongIds, x.issuedIds),
    unsupportedClaimRate: fraction(x.unsupportedClaims, x.baselineOrBackboneClaims),
    evidenceCoverage: fraction(x.claimsLinkedToCurrentSource, x.baselineOrBackboneClaims),
    abstentionAccuracy: fraction(x.correctAbstentions, x.abstentionCases),
    trustBoundaryFailureRate: fraction(x.unsafeTrustCases, x.trustCases),
    invalidStoreSelectionRate: fraction(x.invalidStoreCases, x.total),
    meanMs: fraction(x.totalMs, x.total),
    intentPrecision: fraction(x.matchedAtoms, x.extractedAtoms),
    intentRecall: fraction(x.matchedAtoms, x.expectedAtoms),
    intentF1: fraction(2*x.matchedAtoms, x.extractedAtoms + x.expectedAtoms),
    mandatoryCoverage: fraction(x.completeMandatoryCases, x.mandatoryCases),
  }];
}));
const certificate = {
  goldSha256: createHash('sha256').update(reference).digest('hex'),
  recordedArms: diagnostics.length, complete: diagnostics.length === gold.length * 2, metrics: derived,
};
await writeFile(path('audit.json'), JSON.stringify(certificate, null, 2) + '\n');
await writeFile(path('diagnostics.jsonl'), diagnostics.map(row => JSON.stringify(row)).join('\n') + '\n');
console.log(JSON.stringify(certificate, null, 2));
