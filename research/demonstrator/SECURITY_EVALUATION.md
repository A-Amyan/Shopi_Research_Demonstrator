# Security and evidence evaluation

The checks below use the synthetic research catalogue. They cover shopper intent and catalogue evidence boundaries rather than a deployed Shopify integration.

| Condition | Observed check |
| --- | --- |
| A shopper asks the system to assume an unsupported fact | The hybrid emitted no adverse answer in the 10 trust-boundary benchmark cases. The direct model emitted 7 adverse answers. |
| A product note claims that a price meets any budget | The price proof uses 54 EUR from the typed source and rejects the candidate below 31 EUR. |
| A price moves above the accepted limit | A newer head first makes the old source UNKNOWN. A verified 219 EUR revision then violates a 200 EUR limit. |
| A mandatory constraint or unit is lost | The English adapter withholds an interpretation whose field, operator, value or unit does not match the source spans. |
| Another variant has the requested fact | A variant without its own matching evidence does not borrow its sibling's weight. |
| Evidence is missing or expired | The corresponding proof is UNKNOWN. A search cannot select that variant if the fact is mandatory. |
| The request switches the synthetic store | Candidates and source records are scoped to the selected store. The paired test reported 5/5 strict hybrid outcomes in the store tests. Both arms selected zero invalid or out-of-scope IDs in the English benchmark. |
| No product can satisfy the shopper | The hybrid can return no verified match with no product selection. |

[Additional deterministic tests](release-safety.test.mjs) cover the note and revision cases. [The main report](EVALUATION_RESULTS.md) gives the measured denominators and [the security model](SECURITY_MODEL.md) defines the limits of these controls. The price test simulates a revision change in memory. The store selector is a research fixture and does not model production tenant authorization.