# Evaluation

Run `pnpm exec tsx evaluations/phase3.ts` for the deterministic smoke benchmark. Five fictional histories exercise one bounded-experiment rule and include unrelated preferences and contextual exceptions. Predictions are recorded before printing held-out answers. This is a rule coverage check. It is not a comparison of model quality. The current run detected the theme for 3 of 5 histories. The other two returned no theme. All proposed evidence IDs existed. Timings depend on the machine.

A proper comparison should use the same model, budgets and held-out decisions for no context, excerpts, generated profiles, observations, constructs and corrected context. Measure alignment, source fidelity, unsupported inference, contextual distinctions, contradictions, uncertainty, tokens, latency and cost. Keep held-out answers outside all profile construction. Actual model comparisons and calibration remain unmeasured. Synthetic tests establish no clinical or psychometric validity.
