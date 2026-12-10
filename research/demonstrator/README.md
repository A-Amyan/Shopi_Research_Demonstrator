# Shopi · Evidence-grounded AI research demonstrator

Shopi is an English, local shopping assistant prototype for testing whether an independent evidence gate improves the reliability of an LLM recommendation. It compares a direct Qwen answer with the decision produced by the same Qwen model, a typed contract, and the Shopi Backbone. Both arms use the same synthetic catalogue and store scope.

## Run locally

Requires Node.js 24 and Ollama with `qwen3:1.7b` already installed. No dependency installation, API key, account, or hosted endpoint is needed. The model fingerprint used in the test is in [the frozen run manifest](runs/english-v2/freeze.json).

```powershell
pwsh -File research/demonstrator/run-local.ps1 -Mode Demo
```

Open [the local demonstrator](http://127.0.0.1:4378). The launcher starts its own Ollama instance on port 11439 with cloud features disabled and closes the instance when the demo exits. Use the store selector and example questions to inspect scope, input spans, candidate checks, source revisions, and the resulting decision.

```powershell
node --experimental-transform-types --test research/demonstrator/demonstrator.test.mjs research/demonstrator/release-safety.test.mjs phase_cde/test/backbone-core-v1.test.ts
pwsh -File research/demonstrator/run-local.ps1 -Mode Benchmark
node --experimental-transform-types research/demonstrator/verify-run.mjs
node --experimental-transform-types research/demonstrator/audit.mjs
```

The benchmark writes append-only records to `runs/english-reproduction/` and resumes there by skipping completed cases. The offline verification and audit commands check the published run in `runs/english-v2/`. Its original input fingerprints and raw evidence are retained. The [runtime revision record](runs/english-v2/runtime-revision.json) pins the two source files changed by the naming and output-path update.

[Architecture](ARCHITECTURE.md) · [Research questions](RESEARCH_OBJECTIVES.md) · [Security model](SECURITY_MODEL.md) · [Methodology](EVALUATION_METHODOLOGY.md) · [Results](EVALUATION_RESULTS.md) · [Limitations](LIMITATIONS.md) · [Demo walkthrough](DEMO.md)

The commercial Shopify connector and Phase B have separate development and acceptance criteria. This branch is a research prototype for synthetic, single-turn questions.

[Review checklist](COMPLETION.md) · [Security evaluation](SECURITY_EVALUATION.md) · [Resource evaluation](RESOURCE_EVALUATION.md)
