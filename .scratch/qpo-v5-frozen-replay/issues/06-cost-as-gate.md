# Is cost a go/no-go gate or only a diagnostic?

Type: grilling
Status: resolved
Blocked by: 03

## Question

Must Dynamic-template-v5 beat the measured golden-backtest-v1 token and wall-time denominators to go, or is cost reported only after quality clears?

The reason to consider a Frozen-evidence substitute is token and time savings. Quality-similar-but-not-cheaper is a possible outcome. Decide whether that is a no-go, a go-with-caveat, or a number we record without gating.

## Answer

Cost is not a no-go. The Similarity bar remains the only quality go/no-go. After it clears, the Cost bar decides go versus go-with-caveat. A Cost bar miss means savings were not demonstrated and a Frozen-evidence substitute must not be shipped for cost. No token or call blow-up becomes a no-go.

A trial's Cost record is that trial's successful scored attempt's generate `run_report`: exact `llm_calls_total` and `llm_tokens_total` kept with `llm_tokens_source` (`estimated` or `mixed`). Wall (`wall_clock_ms`) is always written beside it and never flips go or the caveat. Retries under the same trial are diagnostic only. Judge and evaluate tokens are outside the Cost record. Do not use `cost_report.json`. A missing or unmeasured generate token total cannot pass and must not be written as 0.

Cheaper means every scored v5 trial on a case is ≤ that case's measured golden-backtest-v1 maximum on **both** calls and estimated tokens. Case maxima from the nine measured attempts:

| Case | Calls max | Estimated-token max |
| --- | ---: | ---: |
| BCVE-6124 | 19 | 115,944 |
| BCFR-4963 | 15 | 120,903 |
| BCED-5432 | 13 | 107,293 |

One not-cheaper case caveats the whole go. If the recorded four-call v5 harness stays pinned, calls will always beat those maxima and tokens will decide in practice; that pin is [May this experiment change the recorded v5 harness?](07-harness-change-policy.md). Plan-quality score rollup of the three trials remains [How does a case score roll up when a case has more than one v5 trial?](10-case-score-aggregation.md).

## Comments

- 2026-08-17: claimed. Grilling opened on whether cost flips this map's go/no-go. Facts from [What cost and time denominators exist on the measured golden-backtest-v1 trials?](03-baseline-cost-denominators.md): nine measured attempts, `run_report` calls 12–19 (exact), wall ~59m–2h 12m (exact, HITL-contaminated), tokens ~80k–121k (`estimated` / `mixed`, never `source: exact`). Do not use `cost_report.json`. Dynamic-template-v5 BCIN-8194 repeat median: 4 calls, ~31m, 31,597 estimated. Similarity bar is already the quality gate; this ticket is cost's role next to it.
- 2026-08-17: Q1 = go-with-caveat (quality-similar-but-not-cheaper is still go; write-up must say savings unproven). Q2 = cheaper is calls + estimated tokens; wall is reported only and never flips go or the caveat. Round 2 asks identity, conjunction, token bar, and one-case vs cohort caveat.
- 2026-08-17: Q3 = scored attempt only. Q4 = both calls and tokens must be not-worse. Q5 = ≤ that case's measured maximum. Q6 = one not-cheaper case caveats the whole go; no cost blow-up becomes no-go. Round 3 asks how three v5 trials roll up into that case check.
- 2026-08-17: Q7 = every scored v5 trial must clear. Operator confirmed the lock (generate-only Cost record; add Cost record, Cost bar, Go-with-caveat). Resolved.
