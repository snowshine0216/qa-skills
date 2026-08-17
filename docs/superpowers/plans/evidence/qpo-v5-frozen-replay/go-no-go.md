# Dynamic-template-v5 frozen replay — go / no-go

These are Replay campaign official scores from the reduced-generator evaluate seam. They are not official golden-backtest-v1 rows. Current QPO `phase_completeness` and `model_receipts` were not required.

Snapshot: `output/plan-quality/dynamic-template-v5-replay/reports/preliminary.sha256` = `817cf7d0b2db4b1a1712072981ec351a81341982922ddb7f1179cee8c27b2397`. Floors, caps, and maxima from `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/dynamic-template-v5-replay/bars.json`. Comparison board: [comparison/](comparison/README.md).

## Verdict

**Scored no-go, operator proceeds.** The Similarity bar failed on BCVE-6124: Replay campaign Case score unsupported rate `0.6029411764705882` missed the `bars.json` cap `0.580` (baseline `0.530`). Ticket 04 treats one weak case as a cohort fail. An earlier operator override continued BCFR-4963 and BCED-5432 after that fail; both later cleared both bars.

On 2026-08-18 the operator confirmed, after the comparison board, to proceed toward Dynamic-template-v5 as the Frozen-evidence substitute anyway. The bars above are unchanged. Product replacement is a later wayfinder map (handoff `docs/handoffs/2026-08-18-qpo-v5-product-replace.md`); this file does not ship the substitute.

## Per-case official scores

| Case | Status | Golden recall | Unsupported rate | Similarity bar | Cost bar | vs `bars.json` |
|---|---|---|---|---|---|---|
| BCVE-6124 | scored | 0.5939086294416244 | 0.6029411764705882 | fail | pass | Golden recall ≥ floor 0.537 (baseline 0.587). Unsupported rate > cap 0.580 (baseline 0.530). |
| BCFR-4963 | scored | 0.7621776504297995 | 0.06711409395973154 | pass | pass | Golden recall ≥ floor 0.298 (baseline 0.348). Unsupported rate ≤ cap 0.295 (baseline 0.245). Operator-continued after the BCVE Similarity-bar fail. |
| BCED-5432 | scored | 0.6399176954732511 | 0.9787234042553191 | pass | pass | Golden recall ≥ floor 0.539 (baseline 0.589). Unsupported rate ≤ cap 0.990 (baseline 0.940). Operator-continued after the BCVE Similarity-bar fail. |

Contamination on every scored attempt is 0. No Operator close.

Canonical score-eligible attempts: BCVE-6124 unified trial 1 attempt 2, trial 2 attempt 1, trial 3 attempt 1; BCFR-4963 unified trial 1–3 attempt 1; BCED-5432 unified trial 1–3 attempt 1.

## Cost records

Scored-attempt Cost records vs case maxima: BCVE-6124 `calls_max` 19 / `tokens_max` 115944; BCFR-4963 `calls_max` 15 / `tokens_max` 120903; BCED-5432 `calls_max` 13 / `tokens_max` 107293. Wall is diagnostic and was omitted on these records (not written as 0).

| Case | Trial | Calls | Tokens | Source | Wall (ms) |
|---|---:|---:|---:|---|---|
| BCVE-6124 | 1 | 2 | 22800 | estimated | — |
| BCVE-6124 | 2 | 2 | 22493 | estimated | — |
| BCVE-6124 | 3 | 2 | 24922 | estimated | — |
| BCFR-4963 | 1 | 2 | 16278 | estimated | — |
| BCFR-4963 | 2 | 2 | 16344 | estimated | — |
| BCFR-4963 | 3 | 2 | 15513 | estimated | — |
| BCED-5432 | 1 | 2 | 20611 | estimated | — |
| BCED-5432 | 2 | 2 | 20050 | estimated | — |
| BCED-5432 | 3 | 2 | 21277 | estimated | — |

Every scored trial is under both maxima. Tokens are present and estimated. Every case `cost_bar` is `pass`. Cost is not the flipping gate.

## What this map did not do

This map did not ship the Dynamic-template-v5 substitute into production QPO. It did not rerun the Current QPO pipeline. It did not recapture Jira / Confluence / GitHub / Figma / wiki / XF. These rows are not official golden-backtest-v1 rows.
