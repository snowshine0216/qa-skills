# What numerical bar counts as similar enough to go?

Type: grilling
Status: resolved
Blocked by:

## Question

What Plan-quality score deltas versus the existing golden-backtest-v1 campaign metrics count as a go for a Frozen-evidence substitute?

The current measured campaign sits at Golden recall 0.53, P0 recall 0, P1 recall 0.74, post-cutoff defect recall 0.16, unsupported rate 0.61, contamination 0, judge disagreement 54, trial variance 0.27. Decide which of those are gates, whether the bar is campaign-aggregate or per case, and how close "similar" must be (match-or-better, a fixed delta, or a human judgment band). Cost is a separate ticket.

## Answer

Go only if every case clears all three gates against its own pooled golden-backtest-v1 baseline:

- Contamination = 0 (no slack).
- Golden recall ≥ case baseline − 0.05 → BCVE-6124 ≥ 0.537, BCFR-4963 ≥ 0.298, BCED-5432 ≥ 0.539.
- Unsupported rate ≤ case baseline + 0.05 → BCVE-6124 ≤ 0.580, BCFR-4963 ≤ 0.295, BCED-5432 ≤ 0.990.

One weak case fails the cohort. P0, P1, post-cutoff defect recall, judge disagreement, and trial variance are diagnostic. Cost is [Is cost a go/no-go gate or only a diagnostic?](06-cost-as-gate.md). How multiple v5 trials roll up into a case score waits on [How many v5 trials per case?](05-trials-per-case.md).

## Comments
