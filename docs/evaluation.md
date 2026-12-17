# Evaluation

The deterministic smoke test runs with `pnpm exec tsx evaluations/phase3.ts`. It checks one bounded-experiment theme across five fictional histories. It detected the theme for three histories and all emitted evidence IDs existed.

The comparative harness uses five fictional people and forty conversation turns. Held-out answers are read only after predictions are written. Set `PSYCHMAP_EVAL_MODEL_URL` and `PSYCHMAP_EVAL_MODEL` to an OpenAI-compatible endpoint, then run `pnpm exec tsx evaluations/compare.ts OUTPUT.json`. Run `pnpm exec tsx evaluations/score.ts OUTPUT.json` to compute the lexical proxy. Remote endpoints require explicit external inference opt-in.

## Measured local run

The recorded run used qwen2.5:0.5b via Ollama, temperature zero and a 160-token response budget. Results are preserved in phase3-predictions-reviewed.json. Each variant has five predictions.

| Variant | Marker hits | Input tokens | Output tokens | Total latency |
|---|---:|---:|---:|---:|
| A No context | 0/5 | 247 | 329 | 1,933 ms |
| B Original statements | 3/5 | 620 | 336 | 2,261 ms |
| C Generated profile | 3/5 | 694 | 303 | 1,950 ms |
| D Observations | 3/5 | 4,331 | 321 | 2,658 ms |
| E Constructs | 3/5 | 4,957 | 206 | 2,201 ms |
| F Reviewed constructs | 0/5 | 4,955 | 132 | 1,786 ms |

The scorer checks required lexical markers and ignores negation, nuance and correctness. Results are very small and do not establish improved alignment. F performed poorly in this run. Prompt token counts reflect the current verbose JSON representation. Cost was not measured for local inference. Independent qualitative scoring and a larger held-out set are needed before drawing conclusions. No clinical validity is implied.
