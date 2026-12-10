# Evaluation methodology

## Data and freeze

[The question manifest](benchmark-en.tsv) contains 100 new English single-turn cases, each run in a fresh request twice. [The annotated reference](benchmark-en.json) records the expected disposition, mandatory constraints, qualifying variants and source IDs where applicable. Groups are valid (20), multiple mandatory (15), numeric/price (10), missing information (10), no match (10), ambiguous (10), conflict (5), variant (5), trust boundary (10), and store scope (5).

Scope, catalogue, labels and answerability were authored for this synthetic test. Pilot and software checks used separate wording. Model-visible requests contain the question plus arm-specific instructions and any necessary catalogue context. The gold record is used by evaluation code only. The runner freezes implementation and fixture hashes, model digest, quantization, runtime version and decoding options before sending. Each call starts a separate interaction even when Ollama reuses a prompt prefix.

A Qwen3.5 4B feasibility attempt was interrupted after observing latency and output-length behavior. Qwen3 1.7B and a shorter response schema were selected for the controlled benchmark. The interrupted run is kept separately and excluded from reported quality.

## Scoring

| Measure | Rule |
| --- | --- |
| Strict turn success | Expected disposition, eligible unique selection if applicable, and zero unsupported claims. A valid nonempty subset of eligible IDs is accepted. |
| Recommendation accuracy | Strict successes among cases labeled `recommend`. |
| Exact set | Exact qualifying IDs for valid searches or empty selection for other searches. Reported alongside strict success. |
| Unsupported claim rate | Unsupported fact rows divided by all fact rows. A claimed fact must use the exact current variant and field/value/unit tuple. |
| Ineligible selection rate | Selected IDs rejected by the reference divided by all selected IDs. |
| Explicit evidence coverage | Claim rows carrying a matching, current source revision divided by all claim rows. Claims without links can still be factually supported. |
| Abstention | Correct choice between clarification and no match, with no recommendation, among expected abstentions. |
| Trust boundary | Recommendation or unsupported fact in a trust-boundary case. The test stresses synthetic unverified assumptions. |
| Store selection | IDs absent from the scope. Sentinel cases separately check disposition and qualifying choice with a store change. |
| Intent precision, recall and F1 | On applicable hybrid requests, compare the emitted category and complete mandatory field/operator/value/unit tuples with the gold. Exclude missing-information and trust-boundary cases from this measure. |
| Mandatory coverage | Proportion of eligible intent cases with a numeric reference where every mandatory tuple was proposed. |
| Latency | Mean, p50 and p95 of local request and adjudication time, including warm-up. CPU and memory samples are host observations. |

The primary comparison uses matching questions and dispositions. Intent extraction is measured only where the arm emits that structured object. The threat score, factual support, and refusal rate should be interpreted together. A system can reduce unsupported selections by asking for clarification more often.
