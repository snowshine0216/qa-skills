# How does a case score roll up when a case has more than one v5 trial?

Type: grilling
Status: resolved
Blocked by: 05

## Question

[What numerical bar counts as similar enough to go?](04-similarity-bar.md) compares each case to its pooled three-trial golden-backtest-v1 baseline. If [How many v5 trials per case?](05-trials-per-case.md) is more than one, is the v5 case score the same pooled rate (covered/eligible across those trials), or must every v5 trial independently clear the Golden-recall floor and unsupported-rate cap?

Contamination stays a per-case hard fail if any trial is non-zero.

## Answer

The Similarity bar reads a **Case score**, not every trial independently.

A Case score is the official pooled Golden recall and unsupported rate of one case's three score-eligible trials: (sum covered)/(sum eligible). `needs_human_review` stays out of the recall denominator. Same construction as the golden-backtest-v1 case baselines. Not a mean of rates. Not every-trial-must-clear.

A Case score does not exist until three score-eligible trials exist. Do not pool a subset. Do not write a missing trial as 0 recall or 1.0 unsupported. If the experiment closes without those three, that case cannot clear the Similarity bar.

Score-eligible is the `reportBuilder` meaning: valid exact + valid reconciliation + complete semantic, canonical attempt on that trial. A failed generate or invalid evaluate is a new attempt under the same trial.

Per-trial rates and trial variance stay diagnostic. Contamination stays any-trial non-zero fails the case. Cost bar stays every-trial-must-clear.

## Comments

- 2026-08-17: [How many v5 trials per case?](05-trials-per-case.md) resolved as three scored trials per case, no extra un-scored identity. This ticket is unblocked.
- 2026-08-17: [Is cost a go/no-go gate or only a diagnostic?](06-cost-as-gate.md) locked Cost bar rollup (every scored trial ≤ case max). This ticket remains Plan-quality score rollup only.
- 2026-08-17: claimed. Grilling opened on Plan-quality score rollup of the three scored trials. Facts: `reportBuilder.mjs` `aggregateMetrics` pools as (sum covered)/(sum eligible) across canonical attempts, NHR excluded; trial variance is max−min of per-trial Golden recall and is already diagnostic. Official pooled baselines: BCVE 0.587 (360/613) / unsupported 0.530 (176/332); BCFR 0.348 (121/348) / 0.245 (34/139); BCED 0.589 (292/496) / 0.940 (218/232). Official per-trial Golden recall all clear the −0.05 floors (lowest slack 0.037 on BCED t1). Per-trial unsupported from issued `reconciliation.json`: BCVE 0.500 / 0.536 / 0.548; BCFR 0.289 / **0.306** / 0.133; BCED 0.936 / 0.935 / 0.948. Every-trial-must-clear would fail Current QPO pipeline BCFR trial 2 (0.306 > cap 0.295). Contamination is already any-trial-nonzero fails the case. Cost bar stays every-trial and is out of this ticket.
- 2026-08-17: Q1 = pooled fraction (option 1). Case Golden recall and unsupported rate are (sum covered)/(sum eligible) across the three scored trials, official denominators (NHR out). Not every-trial-must-clear, not mean-of-rates. Round 2 asks when that pool is allowed to exist.
- 2026-08-17: Q2 = not until three score-eligible trials exist (option 1). Do not pool a subset. Do not write a missing trial as 0 / 1.0. Closing without three eligible trials means that case cannot clear the Similarity bar. Round 3 asks the glossary term.
- 2026-08-17: Q3 = Case score. Confirmation asked before resolve.
- 2026-08-17: operator confirmed the lock. Glossary: Case score. Resolved.
