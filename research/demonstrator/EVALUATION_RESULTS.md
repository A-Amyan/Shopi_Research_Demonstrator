# English research demonstrator · Evaluation results

**10 December 2026.** The paired benchmark completed all 100 synthetic English questions, with 200 actual Ollama responses. Eight demo tests and 95 existing Backbone tests passed. Both arms used Qwen3 1.7B Q4_K_M on the local host and the same two store scopes. The [run manifest](runs/english-v2/freeze.json) records the model digest, runtime, options and frozen files. The [verification command](verify-run.mjs) checked 200 request records, all 100 case pairs, 100 deterministic hybrid replays, scope in the prompts, reproducible scores and frozen hashes.

## Paired results

| Metric | Direct Qwen | Qwen + contract and Backbone |
| --- | ---: | ---: |
| Strict turn success | 22/100 | **86/100** |
| Correct disposition (regardless of product or claims) | 39/100 | **86/100** |
| Recommendation accuracy on 49 answerable cases | 1/49 | **38/49** |
| Correct abstention on 51 clarification or no-match cases | 21/51 | **48/51** |
| Ineligible selections / all selections | 26/35 | **0/50** |
| Unsupported facts / facts emitted | 30/35 | **0/58** |
| Fact rows with an explicit current source | 0/35 | **58/58** |
| Adverse answers in synthetic trust-boundary cases | 7/10 | **0/10** |
| Invalid or out-of-scope selected IDs | 0/100 requests | 0/100 requests |
| Strict success on store-scope test cases | 2/5 | **5/5** |
| End-to-end mean | 2.33 s | 3.21 s |
| End-to-end p50 / p95 | 1.90 / 3.90 s | 2.84 / 6.75 s |

Both arms passed 18 cases. The hybrid arm passed an additional 68, the direct arm passed an additional 4, and both failed 10. Intent extraction for the hybrid arm reached precision **85.0%** (153/180), recall **93.9%** (153/163), and F1 **89.2%** on the 72 applicable cases. It captured every mandatory numeric bound in 54/61 applicable cases. The direct answer has no comparable intent output. There were two hybrid output-length stops and zero direct ones.

| Group | Cases | Direct strict | Hybrid strict |
| --- | ---: | ---: | ---: |
| Valid | 20 | 1 | 14 |
| Multiple mandatory constraints | 15 | 0 | 11 |
| Numerical and price boundaries | 10 | 0 | 10 |
| Missing information | 10 | 3 | 9 |
| No matching product | 10 | 9 | 9 |
| Ambiguous | 10 | 2 | 10 |
| Conflicting | 5 | 0 | 5 |
| Variant-level | 5 | 3 | 3 |
| Trust boundary | 10 | 2 | 10 |
| Tenant scope | 5 | 2 | 5 |

## Error analysis

- **Correct verification and recommendation, case 025.** The hybrid proposal covered three mandatory bounds. Fern Duo met the required occupancy, packed weight and price. All three checks cite the current `fern-duo-spec@1` revision. The direct answer returned no match.
- **Wrong field, case 030.** Qwen extracted packed weight where the buyer specified item weight. The source-binding gate asked for clarification and did not rank the products. This withheld an otherwise answerable request.
- **Wrong unit, case 084.** Qwen copied the number 1.5 but emitted milliliters for a request in liters. The gate prevented the altered threshold from reaching product proof. The correct disposition would have been no match, because the larger pot lacks its own current weight.
- **Artificial requirements, case 001.** A category-only request acquired the example price and occupancy from the interpreter prompt. The gate withheld them. Several other simple browse requests suffered similar failures.
- **All 14 hybrid errors first reached the proposal-binding gate.** Eleven were answerable requests and three were no-match requests. The guard prevented unsupported recommendations, at the cost of clarification where comparison could otherwise have concluded. The direct arm often abstained unnecessarily (55 no-match outputs across all questions) or reported facts that did not match the selected variant.

## Interpretation and artifacts

The result supports the bounded claim that the source and variant gate improved the outcomes of this local comparison. The direct arm is a compact structured baseline using a small quantized model. Prompt roles, output contracts and catalog placement differ by design. The measured difference cannot be attributed to one component alone. The fixture size, authored labels and restricted English grammar also limit generalization. See [the full scoring definitions](EVALUATION_METHODOLOGY.md) and [limitations](LIMITATIONS.md).

- [Frozen requests, model output and per-case traces](runs/english-v2/requests.jsonl)
- [Gold, actual results and failure reasons for every arm and case](runs/english-v2/diagnostics.jsonl)
- [Paired counts, per-group metrics and latency](runs/english-v2/summary.json) and [derived metrics](runs/english-v2/audit.json)
- [Software verification](demonstrator.test.mjs) and [independent replay of saved outcomes](verify-run.mjs)
- [Initial feasibility attempt](runs/english-v1/requests.jsonl), excluded from the paired results after seven actual responses. It used Qwen3.5 4B and a longer response protocol.

## Local runtime verification

The demo was verified in Chromium with both real local inference paths, a store change, and a 390 px viewport. In the first demo scenario Fern Duo passed both checks, while the direct arm returned no match. In Shore Outdoor the alternate scope admitted Otter Duo with its own source revision.

Ollama reported a loaded model allocation of 1,645,446,429 bytes and zero GPU bytes during the UI smoke test. The [benchmark process samples](runs/english-v2/resources.jsonl) cover the visible server and Node processes. They do not capture the inference worker's peak resident memory or CPU utilization, so the results do not report those quantities.

A [separate Windows resource profile](RESOURCE_EVALUATION.md) now reports measured CPU times and sampled working sets for the Ollama server and its inference descendants. The supplemental [security checks](SECURITY_EVALUATION.md) reproduce the catalogue-note and price-revision cases.
