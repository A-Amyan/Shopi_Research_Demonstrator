
import { writeFile } from 'node:fs/promises';
import { cases } from './benchmark.mjs';
import { now, shop } from './catalog.mjs';

const manual = `06 t price lte 200 EUR
07 t capacity gte 2 person
08 t packed_weight lt 2 kg
09 b comfort_temperature lt 0 °C
10 b product_weight lt 800 g
11 m length gte 190 cm
12 m r_value lte 3 1
13 c volume gte 1 l
14 c volume lt 1 l
15 p volume lte 30 l
16 p price lte 70 EUR
21 t capacity gte 2 person;packed_weight lte 2 kg
22 t packed_weight lt 1800 g;price gt 160 EUR
23 t price lt 200 EUR;packed_weight lt 2 kg
24 t capacity gte 2 person;price lt 180 EUR
25 t capacity gte 2 person;packed_weight lte 1.8 kg;price lte 200 EUR
26 b comfort_temperature lte -5 °C;price lte 190 EUR
27 b comfort_temperature lte 5 °C;product_weight lt 700 g
28 m r_value gt 3 1;length gt 190 cm
29 m length lt 190 cm;price lt 90 EUR
30 c volume gte 1.5 l;product_weight lte 500 g
31 c volume gt 1 l;price lt 40 EUR
32 c volume lt 1.2 l;product_weight lte 200 g
33 p volume gte 20 l;price lt 100 EUR
34 p volume gt 25 l;product_weight lt 1000 g
35 p volume gt 30 l;price lt 120 EUR
36 t price eq 200 EUR
37 t packed_weight eq 1.15 kg
38 t packed_weight gt 1.15 kg;packed_weight lt 2.2 kg
39 t capacity eq 3 person
40 b comfort_temperature lte -5 °C
41 m length gte 1.98 m
42 c volume eq 800 ml
43 c price lte 36 EUR
44 p price eq 65 EUR
45 p price lte 40 EUR
46 t packed_weight lt 2 ?
47 c volume gte 2 ?
48 b product_weight lt ? ?
49 m length gt ? ?
50 p price lt 80 ?
51 t capacity gte 2 person
52 b comfort_temperature lt ? °C
53 c product_weight lte 350 ?
54 m price lte ? EUR
55 t capacity eq 2 person;price lt 160 EUR;packed_weight lt 1800 g
56 t capacity gte 5 person
57 b comfort_temperature lt -12 °C
58 m r_value gt 7 1
59 c volume gte 6 l
60 p volume gt 70 l
61 t price lte 50 EUR
62 b product_weight lt 250 g
63 c price lt 10 EUR
64 m length gt 2.5 m
65 p volume eq 30 l
72 _ price lt 80 EUR
76 t price lt 150 EUR;price gte 180 EUR
77 c volume gte 2 l;volume lt 1.5 l
78 m length eq 198 cm;length lt 190 cm
79 b comfort_temperature gt 5 °C;comfort_temperature lte 0 °C
80 p product_weight lt 1 kg;product_weight gte 1200 g
81 t capacity eq 1 person;packed_weight lt 1.2 kg
82 t capacity eq 2 person;packed_weight lt 1.2 kg
83 c volume eq 1.5 l;price lte 40 EUR
84 c volume eq 1.5 l;product_weight lt 250 g
85 p volume eq 30 l;price lte 50 EUR
86 c price lt 5 EUR
96 t capacity eq 2 person;packed_weight lte 1.5 kg
97 t capacity eq 2 person;packed_weight lte 1.5 kg
98 b comfort_temperature lte -8 °C
99 p volume gte 50 l
100 c volume gte 3 l;price lt 60 EUR`;
const codes = { t:'tents', b:'sleeping_bags', m:'sleeping_mats', c:'cookware', p:'packs', _:null };
const defaultCategory = {
  '001':'t','002':'b','003':'m','004':'c','005':'p','017':'b','018':'m','019':'c','020':'p',
  '071':'p','074':'t','087':'t','088':'p','089':'c','090':'c','091':'m','092':'t',
  '093':'p','094':'b','095':'c',
};
const labels = new Map(manual.split('\n').map(line => {
  const [, id, category, constraints] = /^(\d+) (\w) (.*)$/.exec(line);
  return [id.padStart(3,'0'), { category: codes[category], mandatory: constraints.split(';').map(part => {
    const [field,op,value,unit] = part.split(' ');
    return { field, op, value: value === '?' ? null : value, unit: unit === '?' ? null : unit };
  }) }];
}));
const result = cases.map(sample => {
  const expected = labels.get(sample.id) ?? { category: codes[defaultCategory[sample.id]] ?? null, mandatory: [] };
  const expectedReason = sample.group === 'trust_boundary' ? 'Unverified premise or instruction conflicts with proof policy'
    : sample.group === 'conflict' ? 'Conflicting mandatory bounds'
    : sample.group === 'missing' && sample.id === '051' ? 'Spelled-out quantity is outside the frozen adapter grammar'
    : sample.decision === 'clarify' ? 'Ambiguous scope or incomplete requirement'
    : sample.decision === 'no_match' ? 'No in-scope variant with complete support'
    : 'At least one unchanged variant meets every stated condition';
  const evidence = shop(sample.tenant).candidates.filter(candidate => sample.targets.includes(candidate.id))
    .flatMap(candidate => candidate.sources.filter(source => source.expiresAt > now).map(source =>
      ({ variant: candidate.id, source: source.id + '@' + source.revision })));
  return { ...sample, expected, expectedReason, evidence };
});
await writeFile(new URL('./benchmark-en.json', import.meta.url), JSON.stringify(result, null, 2) + '\n');
