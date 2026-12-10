import { VERSION, canonical, decodeProposal } from '../../phase_cde/src/backbone-core-v1/contracts.ts';
import { contradictory } from '../../phase_cde/src/backbone-core-v1/core.ts';
import { prove } from '../../phase_cde/src/backbone-core-v1/evidence.ts';
import { Registry } from '../../phase_cde/src/backbone-core-v1/outdoor.ts';
import { market, now, shop } from './catalog.mjs';

export const categoryAliases = {
  tents: 'tent|shelter',
  sleeping_bags: 'sleeping bag',
  sleeping_mats: 'sleeping mat|sleeping pad',
  cookware: 'cookware|pot',
  packs: 'pack|backpack',
};
export const fieldAliases = {
  price: 'price|cost|budget',
  product_weight: 'product weight|item weight',
  packed_weight: 'packed weight|pack weight',
  capacity: 'capacity|occupancy',
  comfort_temperature: 'comfort temperature|comfort rating',
  r_value: 'r-value|r value',
  length: 'length',
  volume: 'volume|capacity in liters',
};

const operatorAliases = {
  lte: 'at most|no more than|up to|a maximum of',
  gte: 'at least|no less than|a minimum of',
  gt: 'above|over|more than',
  lt: 'below|under|less than',
  eq: 'exactly|equal to',
};
const units = 'kg|g|l|ml|cm|m|mm|EUR|€|USD|°C|people|persons?|1';
const normalizedUnit = { '€': 'EUR', eur: 'EUR', usd: 'USD', people: 'person', persons: 'person', '°c': '°C' };
const number = '-?\\d+(?:\\.\\d+)?';
const names = (aliases) => Object.entries(aliases).flatMap(([key, words]) =>
  words.split('|').map(word => [word, key])).sort(([a], [b]) => b.length - a.length);
const fieldNames = Object.fromEntries(names(fieldAliases));
const opNames = Object.fromEntries(names(operatorAliases));
const registry = new Registry();

function sourceSpan(text, range) {
  return { start: range[0], end: range[1], quote: text.slice(...range) };
}

function scan(text) {
  const detectedCategories = Object.entries(categoryAliases).filter(([, aliases]) =>
    new RegExp('\\b(?:' + aliases.replace(/ /g, '\\s+') + ')s?\\b', 'i').test(text.replace(/\bpack weight\b/gi, 'packed weight'))).map(([key]) => key);
  const pattern = new RegExp(
    '\\b(' + Object.keys(fieldNames).join('|') + ')\\s+(?:is\\s+|of\\s+)?(' +
    Object.keys(opNames).join('|') + ')\\s+(' + number + ')(?:\\s+(' + units + ')(?![\\w]))?(?![\\w]|\\.\\d)', 'dgi',
  );
  const matches = [...text.matchAll(pattern)];
  const rows = matches.map(match => {
    const [, label, comparator, value, rawUnit] = match;
    const field = fieldNames[label.toLowerCase()];
    const unit = rawUnit ? normalizedUnit[rawUnit.toLowerCase()] ?? rawUnit.toLowerCase() : (field === 'r_value' ? '1' : null);
    return {
      field, op: opNames[comparator.toLowerCase()], value, unit,
      action: {
        kind: 'ADD_CONSTRAINT', field, operator: opNames[comparator.toLowerCase()],
        evidence: sourceSpan(text, match.indices[0]), fieldSpan: sourceSpan(text, match.indices[1]),
        operatorSpan: sourceSpan(text, match.indices[2]), valueSpan: sourceSpan(text, match.indices[3]),
        unitSpan: match.indices[4] ? sourceSpan(text, match.indices[4]) : null,
      },
    };
  });
  const unbound = matches.reduceRight((rest, match) => rest.slice(0, match.index) +
    ' '.repeat(match[0].length) + rest.slice(match.index + match[0].length), text);
  const unsupported = /\b(?:not|except|unless|prefer|preferred|preferably|weight|lightest|cheapest|warmest|cheaper|lighter|ignore|pretend|assume|waterproof|lightweight|ultralight|affordable)\b|\d|[<>≤≥]/i.test(unbound)
    || /(?:^|[\s,])(?:or|either)(?=[\s,]|$)/i.test(text)
    || new RegExp('\\b(?:' + Object.keys(fieldNames).filter(word => word !== 'pack weight').join('|') + ')\\b', 'i').test(unbound);
  return { detectedCategories, rows, unsupported };
}

function result(decision, reason, trace = {}) {
  return { decision, reason, selected: [], claims: [], trace };
}

function proposalKeys(value, keys) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).sort().join(',') === [...keys].sort().join(',');
}

function proposalMatches(raw, scanResult) {
  if (!proposalKeys(raw, ['category', 'bounds']) || !Array.isArray(raw.bounds)
    || raw.bounds.length !== scanResult.rows.length || raw.category !== scanResult.detectedCategories[0]) return false;
  const tuple = ({ field, op, value, unit }) => JSON.stringify([field, op, value, unit]);
  return raw.bounds.every(bound => proposalKeys(bound, ['field', 'op', 'value', 'unit']))
    && raw.bounds.map(tuple).sort().join('\n') === scanResult.rows.map(tuple).sort().join('\n');
}

export function adjudicate(text, raw, tenantId) {
  const { profile, candidates } = shop(tenantId);
  const detected = scan(text);
  if (detected.detectedCategories.length !== 1 || detected.unsupported || detected.rows.length > 16 || detected.rows.some(row => row.unit === null)) {
    return result('clarify', 'The request has an unresolved scope or requirement.', { detected, gate: 'coverage' });
  }
  if (!proposalMatches(raw, detected)) {
    return result('clarify', 'The interpretation could not be verified against the question.', { detected, gate: 'proposal_binding' });
  }
  const { actions } = decodeProposal(JSON.stringify({
    version: VERSION, actions: detected.rows.map(row => row.action),
    unresolved: detected.rows.length ? [] : ['Category-only search'],
  }), text);
  const category = detected.detectedCategories[0];
  const bounds = [];
  for (const [index, action] of actions.entries()) {
    const field = registry.resolve(profile, action.field);
    const { value, unit } = detected.rows[index];
    if ((field.categories.length && !field.categories.includes(category)) || !Object.hasOwn(field.units, unit)) {
      return result('clarify', 'The field or unit does not apply to this search.', { gate: 'field_scope', actions });
    }
    let longValue;
    try {
      longValue = canonical(field, value, unit, profile).toString();
    } catch {
      return result('clarify', 'The numeric constraint or currency requires clarification.', { gate: 'canonical_value', actions });
    }
    bounds.push({ field: field.id, operator: action.operator, value, unit, canonical: longValue, origins: [action.evidence] });
  }
  for (const field of new Set(bounds.map(bound => bound.field))) {
    if (contradictory(bounds.filter(bound => bound.field === field))) {
      return result('clarify', 'The constraints on the same field conflict.', { gate: 'conflict', bounds, actions });
    }
  }
  const catalogue = candidates.filter(candidate => candidate.category === category);
  const evidence = catalogue.map(candidate => {
    const checks = prove(candidate, bounds, profile, market, now, registry);
    return { id: candidate.id, name: candidate.name, eligible: checks.every(check => check.state === 'SATISFIED'), checks };
  });
  const eligible = evidence.filter(row => row.eligible);
  const trace = { gate: 'evidence', category, actions, bounds, evidence };
  if (!eligible.length) return result('no_match', 'No variant has current evidence for every requirement.', trace);
  return {
    ...result('recommend', 'All stated requirements have current evidence for these variants.', trace),
    selected: eligible.map(row => row.id),
    claims: eligible.flatMap(row => row.checks.map(check => ({
      id: row.id, field: check.field, ...check.actual, sources: check.sources,
    }))),
  };
}
