# Shopi Research Demonstrator

**A standalone research sample for evidence-grounded Outdoor recommendations.** This repository contains the scoped demonstrator and its synthetic test data. The commercial Shopi application is a separate project.

The demo compares direct local Qwen recommendations with product decisions checked by a typed contract and the Shopi Backbone. It shows the original requirement text, per-variant evidence, source revisions, and the reason each candidate qualified or was excluded.

| English benchmark | Direct Qwen | Contract + Backbone |
| --- | ---: | ---: |
| Strict success | 22/100 | **86/100** |
| Unsupported fact rows | 30/35 | **0/58** |
| Mean local response time | 2.33 s | 3.21 s |

The comparison uses 100 synthetic English questions and 200 actual local model responses. The figures describe this fixture and configuration. See the [methodology](research/demonstrator/EVALUATION_METHODOLOGY.md), [results](research/demonstrator/EVALUATION_RESULTS.md), and [limitations](research/demonstrator/LIMITATIONS.md).

## Author and academic contact

**Ayman Amyan** — Project Developer and Lead Researcher.
For academic inquiries, see [Ayman Amyan's public GitHub profile](https://github.com/A-Amyan).

The [copyright and use notice](COPYRIGHT.md) covers the original code and materials in this research sample.

## Review the sample

- [Four-minute video with English narration](https://a-amyan.github.io/Shopi_Research_Demonstrator/) and [transcript](research/demonstrator/demo/TRANSCRIPT.md)
- [Local launch and benchmark replay](research/demonstrator/README.md)
- [Architecture](research/demonstrator/ARCHITECTURE.md) and [research objectives](research/demonstrator/RESEARCH_OBJECTIVES.md)
- [Security and evidence checks](research/demonstrator/SECURITY_EVALUATION.md) and [CPU and memory profile](research/demonstrator/RESOURCE_EVALUATION.md)

[![Preview of the local demonstration](research/demonstrator/demo/preview.png)](research/demonstrator/DEMO.md)