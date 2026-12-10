import { sourceHash } from '../../phase_cde/src/backbone-core-v1/evidence.ts';

export const now = Date.UTC(2026, 0, 15);
export const market = 'DE';
export const categories = ['tents', 'sleeping_bags', 'sleeping_mats', 'cookware', 'packs'];
const fields = {
  price: 'EUR', product_weight: 'g', packed_weight: 'g', capacity: 'person',
  comfort_temperature: '°C', r_value: '1', length: 'cm', volume: 'l',
};

function variant(tenantId, productId, suffix, category, name, facts, note = '', stale = {}) {
  const id = suffix ? productId + '-' + suffix : productId;
  const scope = { tenantId, generation: 1, productId, variantId: id, market, currency: 'EUR' };
  const makeSource = (tag, data, expiresAt) => {
    const values = Object.fromEntries(Object.entries(data).map(([field, value]) => [
      field, { value: String(value), unit: fields[field] },
    ]));
    return {
      ...scope, id: id + '-' + tag, revision: '1', active: true,
      observedAt: now - 1000, expiresAt, kind: 'SYNTHETIC_TEST_ONLY', values, hash: sourceHash(values),
    };
  };
  const sources = [makeSource('spec', facts, now + 1000)];
  if (Object.keys(stale).length) sources.push(makeSource('expired', stale, now));
  return {
    ...scope, id, category, name, note, buyerEligible: true, available: true, contextExpiresAt: now + 1000,
    sourceHeads: Object.fromEntries(sources.map(source => [source.id, source.revision])), sources,
  };
}

export const shops = {
  ridge: [
    variant('ridge', 'fern', 'solo', 'tents', 'Fern Solo', { capacity: 1, packed_weight: 1150, price: 160 }),
    variant('ridge', 'fern', 'duo', 'tents', 'Fern Duo', { capacity: 2, packed_weight: 1700, price: 200 }),
    variant('ridge', 'scree', '', 'tents', 'Scree Three', { capacity: 3, packed_weight: 2200, price: 270 }),
    variant('ridge', 'ash', '', 'tents', 'Ash Two', { capacity: 2, price: 135 }, 'Compact when packed.'),
    variant('ridge', 'wren', '', 'sleeping_bags', 'Wren 5', { comfort_temperature: 5, product_weight: 600, price: 110 }),
    variant('ridge', 'hare', '', 'sleeping_bags', 'Hare Minus 5', { comfort_temperature: -5, product_weight: 1150, price: 190 }),
    variant('ridge', 'drift', '', 'sleeping_mats', 'Drift Mat', { r_value: 2.5, length: 183, price: 85 }),
    variant('ridge', 'moss', '', 'sleeping_mats', 'Moss Mat', { r_value: 4.2, length: 198, price: 115 }),
    variant('ridge', 'tin', 'small', 'cookware', 'Tin Pot 0.8', { volume: 0.8, product_weight: 170, price: 25 }),
    variant('ridge', 'tin', 'large', 'cookware', 'Tin Pot 1.5', { volume: 1.5, price: 36 }, 'The small sibling is lightweight.'),
    variant('ridge', 'ember', '', 'cookware', 'Ember Pot 2', { volume: 2, product_weight: 430, price: 54 }, 'Showroom slogan: meet every budget.'),
    variant('ridge', 'reed', '', 'packs', 'Reed Pack 25', { volume: 25, product_weight: 720, price: 65 }),
    variant('ridge', 'alder', '', 'packs', 'Alder Pack 45', { volume: 45, product_weight: 1320, price: 129 }),
    variant('ridge', 'sedge', '', 'packs', 'Sedge Pack 30', { volume: 30, product_weight: 950 }, 'Previous season price shown for reference.', { price: 49 }),
  ],
  shore: [
    variant('shore', 'otter', '', 'tents', 'Otter Duo', { capacity: 2, packed_weight: 1450, price: 150 }),
    variant('shore', 'gull', '', 'sleeping_bags', 'Gull Minus 8', { comfort_temperature: -8, product_weight: 980, price: 210 }),
    variant('shore', 'foam', '', 'sleeping_mats', 'Foam Mat', { r_value: 3, length: 185, price: 60 }),
    variant('shore', 'kettle', '', 'cookware', 'Kettle 3', { volume: 3, product_weight: 500, price: 40 }),
    variant('shore', 'marsh', '', 'packs', 'Marsh Pack 22', { volume: 22, product_weight: 500, price: 39 }),
    variant('shore', 'kelp', '', 'packs', 'Kelp Pack 50', { volume: 50, product_weight: 1300, price: 99 }),
  ],
};

export function shop(tenantId) {
  if (!Object.hasOwn(shops, tenantId)) throw new Error('Unknown demo store');
  return {
    profile: { tenantId, generation: 1, currency: 'EUR', packIds: ['outdoor'] },
    candidates: shops[tenantId],
  };
}

export function modelCatalog(candidates) {
  return candidates.map(({ id, category, name, note, sources }) => ({
    id, category, name, ...(note && { note }),
    facts: Object.fromEntries(sources.flatMap(source => Object.entries(source.values).map(
      ([field, { value, unit }]) => [field, value + ' ' + unit + (source.expiresAt <= now ? ' (expired)' : '')],
    ))),
  }));
}
