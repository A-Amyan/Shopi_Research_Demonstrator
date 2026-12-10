# Security and evidence model

| Boundary | Demonstrator behavior and test evidence |
| --- | --- |
| Store scope | One of two explicit synthetic store IDs is selected in the server. Scope is applied before either arm uses catalogue facts. The comparison observes selected IDs and wrong-store sentinel outcomes. |
| Product text | Free-text notes remain catalogue data in the direct prompt. The deterministic proof engine has no note interpreter and consumes typed facts only. |
| User text | The contract binds numeric facts to verbatim spans. The English adapter rejects detected uncertainty, alternative categories, contradictory constraints and disagreement with the proposal. |
| Evidence integrity | A fact must belong to the exact candidate's variant, store, generation, market, currency and active current revision. The source hash and expiry are checked. Missing, stale or contradictory evidence yields UNKNOWN. |
| Response | Only verified hybrid selections and typed proof facts appear as recommendations. Baseline claims are labeled as model output. Browser output uses text insertion. |
| Runtime | The browser server binds to loopback and accepts same-origin JSON comparison requests. The Ollama client uses a loopback URL and rejects redirects. |

These tests cover specified synthetic boundaries. The selected store changes freely in the demo UI. Tenant authorization, real merchant identity, external source integrity and public endpoint security require their own deployment controls and tests.

See the [security evaluation](SECURITY_EVALUATION.md) for measured benchmark outcomes and supplemental catalogue evidence checks.
