import { cases } from './benchmark.mjs';
import { identity, run } from './model.mjs';

const arm = process.argv[2];
if (!['baseline', 'backbone'].includes(arm)) throw new Error('Select one profile arm.');
const mode = process.argv[3];
const ids = mode === 'warmup' ? ['025'] : ['008', '025', '040', '055', '077', '084', '097', '099'];
console.log(JSON.stringify({ kind: 'identity', ...await identity() }));
for (const id of ids) {
  const sample = cases.find(item => item.id === id);
  const { usage } = await run(arm, sample.query, sample.tenant);
  console.log(JSON.stringify({ kind: 'request', id, ...usage }));
}