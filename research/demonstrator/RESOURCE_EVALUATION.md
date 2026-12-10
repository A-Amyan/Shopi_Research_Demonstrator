# Local resource evaluation

The main English benchmark reports measured mean, p50 and p95 request latencies on all 100 paired questions. This separate Windows profile measures the Ollama server and its descendants, including the loaded inference worker. The two arms use the same local `qwen3:1.7b` Q4_K_M model as the archived benchmark.

| Measure | Direct Qwen | Contract + Backbone |
| --- | ---: | ---: |
| Measured requests | 8 | 8 |
| Wall-clock time for the profiling workload | 13.44 s | 22.94 s |
| Aggregate Ollama process-tree CPU time | 50.95 core-seconds | 83.81 core-seconds |
| Average logical cores used | 3.79 of 8 | 3.65 of 8 |
| Highest sampled aggregate working set | 1.72 GiB | 1.75 GiB |
| Process-tree samples | 129 | 219 |

One request per arm warms the local runtime and is excluded from the measured stage. The same eight fixed case IDs appear in both arms. Request records and their token counts are in [the profile output](runs/resource-profile.json). The warm-up, sample loop and process-tree collection are reproducible through `python research/demonstrator/profile_windows.py` from the repository root on Windows.

Aggregate memory is a sum of process working sets and can count shared resident pages more than once. Sampling every approximately 100 ms bounds the observable peak to the sampled instants. CPU is summed from Windows user and kernel process times. The wall time also includes local client startup and request orchestration. The Node runner and browser are outside the measured process tree. This host-level diagnostic makes no production capacity claim.