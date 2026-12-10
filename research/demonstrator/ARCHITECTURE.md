# Architecture

```mermaid
flowchart LR
  Q["English shopper question"] --> A["Direct Qwen answer"]
  Q --> B["Qwen intent proposal"]
  C["Scoped synthetic catalogue"] --> A
  B --> D["English coverage audit and typed contract"]
  Q --> D
  D --> E["Backbone · units, conflicts and variant proofs"]
  C --> E
  E --> F["Evidence and outcome templates"]
  A --> G["Paired comparison"]
  F --> G
```

1. The server selects one explicit synthetic store. Both arms use that catalogue slice. The direct arm receives catalogue rows in its prompt and returns a decision, a variant index, and an optional fact. The hybrid arm's Qwen sees the question and field vocabulary. The verified catalogue stays in the deterministic component.
2. The English adapter has a bounded grammar for categories, numerical conditions and units. It cross-checks the model's normalized proposal against the original question. Unexpected, omitted or reordered meanings cannot authorize a different constraint. Source spans are built from the original question and validated by the shared contract.
3. The prototype imports `decodeProposal`, `canonical`, `contradictory`, `Registry`, and `prove` from Shopi's existing `backbone-core-v1`. Its eligibility decisions use the scoped synthetic source records, current revision, fixed evaluation clock, field units and exact variant identity.
4. Every mandatory condition on a variant has a proof state. Eligible variants have no unknown or violated condition. A valid search with zero eligible variants returns no verified match. A recognized conflict, incomplete requirement or proposal disagreement returns clarification.
5. The browser shows the model name, bound text, the predicted result, and per-variant evidence and rejection reasons. The explanation is composed from approved values and source identifiers. Runtime measurements separate local inference from parsing and verification. The system stores structured proposals and results for auditing.

The English prototype does not route through the German dialogue state machine. See [the documented limits](LIMITATIONS.md).
