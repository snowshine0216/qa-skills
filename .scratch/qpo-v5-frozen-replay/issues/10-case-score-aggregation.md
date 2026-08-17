# How does a case score roll up when a case has more than one v5 trial?

Type: grilling
Status: open
Blocked by: 05

## Question

[What numerical bar counts as similar enough to go?](04-similarity-bar.md) compares each case to its pooled three-trial golden-backtest-v1 baseline. If [How many v5 trials per case?](05-trials-per-case.md) is more than one, is the v5 case score the same pooled rate (covered/eligible across those trials), or must every v5 trial independently clear the Golden-recall floor and unsupported-rate cap?

Contamination stays a per-case hard fail if any trial is non-zero.

## Comments

- 2026-08-17: [How many v5 trials per case?](05-trials-per-case.md) resolved as three scored trials per case, no extra un-scored identity. This ticket is unblocked.
- 2026-08-17: [Is cost a go/no-go gate or only a diagnostic?](06-cost-as-gate.md) locked Cost bar rollup (every scored trial ≤ case max). This ticket remains Plan-quality score rollup only.
