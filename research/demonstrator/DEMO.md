# Demonstration walkthrough

[Narrated video (4:09)](https://a-amyan.github.io/Shopi_Research_Demonstrator/) · [English captions](demo/captions.en.vtt) · [Transcript](demo/TRANSCRIPT.md)

[Screenshot of the live local comparison](runs/demo-desktop.png)

1. Launch the local demo and choose Ridge Outdoor. Describe how Qwen proposes what the buyer means and what the independent verifier receives.
2. Run **Multiple requirements**. Inspect the bound phrase, each accepted condition and the source revision. Expand Ash Two to see why a missing packed weight cannot fulfill the weight condition.
3. Run **Missing variant evidence**. Expand the larger Tin Pot. The lighter sibling has its own source. The large variant's weight remains UNKNOWN.
4. Run **Conflicting constraints**. Inspect the verification stage and the decision to ask for clarification. Compare the direct model's response.
5. Run **Different store scope**, then switch to Ridge and repeat the same question. Inspect the scoped catalog and how the evidence changes.
6. Close with the paired benchmark summary and the reliability versus coverage trade-off. Show the complete data and freeze manifest so the comparison can be reproduced.

The model can disagree with the example interpretation on a given installation. The hybrid panel then displays the proposal gate and its decision. The exact-variant, stale-price, conflict and positive bound examples are also covered by local automated tests.
