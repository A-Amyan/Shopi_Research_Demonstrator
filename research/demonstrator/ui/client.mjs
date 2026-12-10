const select = id => document.getElementById(id);
const examples = {
  match: ['ridge', 'Find a tent with occupancy at least 2 people and packed weight below 1.9 kg.'],
  unknown: ['ridge', 'Find pots with volume at least 1.4 l and product weight below 222 g.'],
  conflict: ['ridge', 'A backpack with price above 93 EUR and price below 72 EUR.'],
  scope: ['shore', 'Show a shelter with occupancy at least 2 people and packed weight below 1.6 kg.'],
};
const decisions = { recommend: 'Recommend', clarify: 'Ask for clarification', no_match: 'No verified match', invalid: 'Invalid model output' };
const fieldName = key => String(key).replaceAll('_', ' ');
let names = new Map();

function el(tag, text, parent, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  parent.append(node);
  return node;
}

function table(parent, headers) {
  const tbl = el('table', undefined, parent);
  const section = el('thead', undefined, tbl);
  const row = el('tr', undefined, section);
  for (const header of headers) el('th', header, row).scope = 'col';
  return el('tbody', undefined, tbl);
}

async function catalog() {
  const scope = select('store').value;
  const response = await fetch('/catalog/' + scope);
  if (!response.ok) throw new Error('Cannot load the synthetic store');
  const cards = await response.json();
  if (scope !== select('store').value) return;
  names = new Map(cards.map(card => [card.id, card.name]));
  const container = select('catalog');
  container.replaceChildren();
  const rows = table(container, ['Variant', 'Facts']);
  for (const card of cards) {
    const row = el('tr', undefined, rows);
    const name = el('td', card.name, row);
    el('small', card.id, name);
    el('td', Object.entries(card.facts).map(([field, value]) => fieldName(field) + ' ' + value).join(' · '), row);
  }
}

function show(arm, entry) {
  const target = select(arm);
  const { model, outcome, usage, proposal } = entry;
  const { trace = {} } = outcome;
  target.replaceChildren();
  el('h2', arm === 'backbone' ? 'Contract + Backbone' : 'Direct Qwen baseline', target);
  const label = arm === 'baseline' && outcome.decision === 'no_match' ? 'No match reported' : decisions[outcome.decision];
  el('span', label, target, 'decision');
  el('p', outcome.reason, target);
  el('p', model + ' · inference ' + (usage.inferenceMs / 1000).toFixed(1) + ' s · ' +
    (arm === 'backbone' ? 'verification ' : 'formatting ') + usage.verifyMs + ' ms', target, 'timing');
  if (outcome.selected.length) {
    const list = el('ul', undefined, target);
    for (const id of outcome.selected) el('li', names.get(id) ?? id, list);
  }
  if (arm === 'baseline' && outcome.claims.length) {
    el('h3', 'Model-reported facts', target);
    const list = el('ul', undefined, target);
    for (const claim of outcome.claims) {
      el('li', claim.invalid ? 'Unparseable model claim' : (names.get(claim.id) ?? claim.id) +
        ' · ' + fieldName(claim.field) + ' ' + claim.value + ' ' + claim.unit, list);
    }
  }
  if (arm !== 'backbone') return;
  const actions = trace.actions ?? (trace.detected?.rows ?? []).map(row => row.action);
  if (actions.length) {
    el('h3', 'Bound question text', target);
    const list = el('ul', undefined, target);
    for (const action of actions) {
      el('li', '“' + action.evidence.quote + '” · characters ' + action.evidence.start + '–' + action.evidence.end, list);
    }
  }
  if (trace.evidence?.length) {
    el('h3', 'Variant evidence', target);
    for (const variant of trace.evidence) {
      const details = el('details', undefined, target);
      details.open = variant.eligible;
      el('summary', variant.name + ' · ' + (variant.eligible ? 'eligible' : 'excluded'), details);
      if (!variant.checks.length) {
        el('p', 'Category and store scope matched. No numeric condition was requested.', details);
        continue;
      }
      const rows = table(details, ['Requirement', 'Status', 'Value and source']);
      for (const check of variant.checks) {
        const row = el('tr', undefined, rows);
        el('td', fieldName(check.field), row);
        const tone = { SATISFIED: 'good', VIOLATED: 'bad', UNKNOWN: 'unknown' };
        el('td', check.state, row, tone[check.state]);
        const cell = el('td', check.actual ? check.actual.value + ' ' + check.actual.unit : fieldName(check.reason), row);
        for (const source of check.sources) el('small', source, cell);
      }
    }
  }
  const details = el('details', undefined, target);
  el('summary', 'Inspect the structured decision', details);
  el('p', 'Verification stage · ' + fieldName(trace.gate ?? 'unavailable'), details);
  const review = {
    proposal,
    sourceBoundConstraints: trace.bounds ?? [],
    evaluatedVariants: trace.evidence?.map(variant => variant.id) ?? [],
    finalDecision: outcome.decision,
  };
  el('pre', JSON.stringify(review, null, 2), details);
}

for (const button of document.querySelectorAll('.sample')) {
  button.onclick = () => {
    const [store, query] = examples[button.dataset.example];
    select('store').value = store;
    select('question').value = query;
    select('results').hidden = true;
    catalog().catch(error => { select('status').textContent = error.message; });
  };
}
select('store').onchange = () => {
  select('results').hidden = true;
  catalog().catch(error => { select('status').textContent = error.message; });
};
select('form').onsubmit = async event => {
  event.preventDefault();
  const controls = document.querySelectorAll('button, select, textarea');
  for (const control of controls) control.disabled = true;
  const status = select('status');
  select('results').hidden = true;
  status.textContent = 'Running both comparisons locally…';
  try {
    const response = await fetch('/compare', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ store: select('store').value, query: select('question').value }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    show('backbone', data.backbone);
    show('baseline', data.baseline);
    select('results').hidden = false;
    status.textContent = 'Comparison complete.';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    for (const control of controls) control.disabled = false;
  }
};
catalog().catch(error => { select('status').textContent = error.message; });
