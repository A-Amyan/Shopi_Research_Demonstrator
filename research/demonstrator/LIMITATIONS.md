# Limitations

- A research fixture with 20 fictional variants in two store scopes. Some evidence is missing or expired by design. Product fields and supported English range expressions are deliberately narrow.
- Standalone English questions. Conversation state, learned ranking, soft preference ordering, full German processing and Shopify integration are outside this prototype.
- The grammar checks supported numeric clauses. Arbitrary natural-language realizations, near synonyms and unsupported product features may be omitted or referred for clarification. One test treats a spelled-out quantity as requiring clarification under the declared prototype grammar.
- Direct and hybrid prompts serve different roles. Only the direct LLM receives the catalog in context, while the hybrid's verifier receives the same structured catalog. The arms differ in retrieval and response policy as well as deterministic verification.
- Baseline is asked to select one variant. Shopi can return all proven variants. The primary metric accepts any eligible nonempty selection, while exact-set completeness is shown separately.
- The scorer checks the literal fact and unit pair. Values expressed through equivalent unit conversions in baseline output can be flagged even when semantically equivalent.
- Stress and store examples use synthetic data. Zero observed adverse events would be a finite-fixture observation rather than a security guarantee.
- One local quantized model and one host with sequential requests. Latency and process footprints depend on hardware, warm state, KV cache, runtime, prompt length and model settings.
- The gold annotations were written for this demonstration, with separate smoke questions used for execution checks. External review and blind holdout generalization are distinct work.
