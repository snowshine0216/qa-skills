# What cost and time denominators exist on the measured golden-backtest-v1 trials?

Type: research
Status: resolved
Blocked by:

## Question

Per measured golden-backtest-v1 attempt (not the BCVE-6124 unscored canary), what token, call-count, and wall-time records exist, and are they comparable to Dynamic-template-v5's estimated usage sidecars?

Read `run_report.json`, `cost_events.jsonl`, `trace.jsonl`, and any campaign receipts under `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/trials/`. Report the source of each number (exact runtime usage vs estimated bytes vs missing). Do not invent zeros for unmeasured calls. The later cost-gate ticket needs a real denominator, not a guess.

## Answer

No exact runtime usage exists on the nine measured golden-backtest-v1 attempts. Call counts and wall clocks are exact (`run_report.metrics.llm_calls_total`, `wall_clock_ms`). Token totals are estimated bytes (`chars/4`), sometimes mixed with one agent-written `## Usage` block — never `source: "exact"`. `cost_events.jsonl` is a clock only. `cost_report.json` invents zeros for missing stages and has no Dynamic-template-v5 counterpart. Campaign receipts attest runtime/model, not cost.

Comparable surface to Dynamic-template-v5: same sidecar schema and the same `run_report` metrics/estimator. Not comparable as a sidecar-to-sidecar total (Current QPO pipeline writes only phase4a `*.usage.json`; v5 writes one per call).

Findings: `.scratch/qpo-v5-frozen-replay/research/03-baseline-cost-denominators.md` on branch `research/baseline-cost-denominators` at `3495e2b8c5d8f64a0744d7da5b92dfe2a38005bd`.

## Comments
