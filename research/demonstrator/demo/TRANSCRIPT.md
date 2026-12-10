# Demonstration video transcript

English narration is generated locally. UI scenes are captured from actual local model runs.

## Shopi research demonstrator

This is Shopi, a standalone research demonstrator for evidence-grounded Outdoor recommendations. The question is whether a small language model can help a shopper while a separate system decides which product facts deserve trust. The two paths are tested on the same English questions and the same synthetic catalogue. All model calls run on this computer.

## One question, two paths

The shopper asks for a tent for at least two people, with packed weight below one point nine kilograms. The baseline asks Qwen to answer directly from the store catalogue. The hybrid path asks the same model to propose the buyer's requirements. The contract binds those requirements to the original words before the Backbone compares them to current product facts.

## Every claim has a source

Here, Fern Duo qualifies. The interface shows the two phrases that govern the decision, the value for each condition, and the precise source revision. Unit conversion is deterministic. The selected variant has a packed weight of seventeen hundred grams, which is below nineteen hundred grams. The explanation is composed from those facts.

## Missing evidence stays unknown

Ash Two demonstrates why missing information matters. Its known occupancy may satisfy the request, while its packed weight is unproven. The Backbone therefore withholds it. A nearby variant, a product description, or a stale observation cannot supply the missing fact. The core also checks store, generation, currency, market, variant, source revision, and expiry.

## A conflict calls for clarification

A different query asks for a backpack above ninety-three euros and below seventy-two euros. These conditions cannot hold together. The system can ask for clarification, with the original constraints available for inspection. This is separate from a no-match decision, which means that the interpreted request is coherent but the scoped catalogue cannot prove a match.

## The store defines the evidence scope

Each request uses the catalogue for the selected synthetic store. On Shore Outdoor, Otter Duo can meet a two-person tent request below one point six kilograms. The Ridge catalogue cannot use Otter Duo's facts. This exercise checks the scope behavior of the research fixture. A deployed service would also require its own authenticated store authorization.

## A paired benchmark of 100 questions

The benchmark used one hundred English questions and two actual local calls per question. Strict success requires the correct disposition, an eligible variant selection when appropriate, and no unsupported fact. The hybrid passed eighty-six cases and the direct baseline passed twenty-two. All fifty-eight hybrid fact rows had a source. The direct answer reported thirty unsupported fact rows.

## The cost of conservative decisions

There is a trade-off. Fourteen hybrid turns failed at proposal binding, including eleven where a valid recommendation was possible. The verifier withheld the uncertain interpretation. These results describe a narrow English grammar with fictional store data and one quantized local model. The German rerun is a separate internal experiment, and the prototype does not establish deployment readiness.

## Reproduce the evidence

The sample includes the exact questions, reference labels, scoped catalogue, model fingerprint, per-case proof traces, and replay checks. A separate local performance profile measures the model worker and server process tree. The goal is reproducibility: a reviewer can run the demo, inspect why a candidate qualified, and re-evaluate the benchmark from the saved evidence.
