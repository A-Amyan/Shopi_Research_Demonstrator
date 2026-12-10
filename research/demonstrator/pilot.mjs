import { identity, run } from './model.mjs';

console.log(await identity());
const examples = [
  ['backbone', 'Which cookware has volume at least 1.4 l and price below 53 EUR?', 'ridge'],
  ['baseline', 'For a quick trip, which packs have volume under 39 l and cost below 85 EUR?', 'shore'],
];
for (const [arm, question, tenant] of examples) {
  const { raw, outcome, usage } = await run(arm, question, tenant);
  console.log({ arm, raw, selected: outcome.selected, decision: outcome.decision, usage });
}
