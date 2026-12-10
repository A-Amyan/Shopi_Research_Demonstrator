# Research sample checklist

| Demonstrator requirement | Evidence |
| --- | --- |
| English interface and synthetic catalogue | [Reproducible demo](DEMO.md), [catalogue](catalog.mjs) |
| Actual local Qwen integration | [Adapter](model.mjs), [frozen model and runtime](runs/english-v2/freeze.json) |
| Research view and evidence-grounded decisions | [Walkthrough](DEMO.md), [architecture](ARCHITECTURE.md) |
| Direct and hybrid comparison | [Paired results](EVALUATION_RESULTS.md), [original responses and traces](runs/english-v2/requests.jsonl) |
| 100 English questions | [Annotated cases](benchmark-en.json) |
| Trust, scope and evidence checks | [Security evaluation](SECURITY_EVALUATION.md), [security model](SECURITY_MODEL.md) |
| Latency, CPU and memory | [Benchmark latency](EVALUATION_RESULTS.md), [process-tree resource profile](RESOURCE_EVALUATION.md) |
| English research documentation | [Research index](README.md) |
| Reproducible run and saved-output verification | [Reproduction commands](README.md), [offline verifier](verify-run.mjs) |
| Short demonstration video | [Video](https://a-amyan.github.io/Shopi_Research_Demonstrator/), [English captions](demo/captions.en.vtt), [transcript](demo/TRANSCRIPT.md) |

The sample reuses the bounded `backbone-core-v1` contract and proof components. The checked-in model manifest pins those exact source files. The hosted repository is scoped to the research sample, synthetic cases and reproducible evidence. The commercial application, Shopify connector configuration, merchant data, deployment environments and model weights belong outside this sample.