# Baseline cost and time denominators on measured golden-backtest-v1 trials

Question: per measured golden-backtest-v1 attempt (not the BCVE-6124 unscored canary), what token, call-count, and wall-time records exist, and are they comparable to Dynamic-template-v5's estimated usage sidecars?

Scope is the nine `reporting_role: "measured"` attempts in [`reports/preliminary.json`](/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/reports/preliminary.json). Excluded: BCVE-6124 t1/a3 (`unscored_canary`) and t1/a1 (historical canary, absent from `attempts[]`).

Glossary ([`CONTEXT.md`](../../../CONTEXT.md)): Current QPO pipeline, Dynamic-template-v5, Plan-quality score.

Do not treat a printed `0` as a measurement. Several writers emit zeros for missing stages or unused cache counters. Those zeros are labeled below.

## Verdict

There is **no exact runtime token usage** on any measured Current QPO pipeline attempt. No `source: "exact"` sidecar, no `run_usage.json`, and no campaign receipt carries API token counters.

What exists and can be compared to Dynamic-template-v5:

| Quantity | Exists on all 9? | Source class | Comparable to v5? |
| --- | --- | --- | --- |
| Folded LLM call count | yes | exact (trace fold) | yes — same `run_report.metrics.llm_calls_total` |
| Wall clock (`started_at`→`finalized_at`) | yes | exact timestamps | yes — same `run_report.metrics.wall_clock_ms` |
| Per-stage span from `cost_events.jsonl` | yes | exact timestamps | same clock, different stage names |
| Token totals | yes, but estimated | estimated bytes (`chars/4`) plus, on 7/9 attempts, one `## Usage` block | same estimator and sidecar schema; **not** the same coverage |
| Per-call `*.usage.json` | only phase4a | estimated bytes | same schema as v5; v5 writes one sidecar **per call**, Current QPO pipeline writes **one sidecar per attempt** |
| Cache tokens | field present, always 0 | unmeasured (estimator never sees cache) | same hole on v5 |
| Dollar cost | no | missing | missing on v5 too |

The later cost-gate ticket should use `run_report.json` `metrics.{llm_calls_total, wall_clock_ms, llm_tokens_total, llm_tokens_source}` and keep the source badge next to the token total. It must **not** use `cost_report.json` totals: that file invents zeros for unmeasured stages and has no Dynamic-template-v5 counterpart.

## What each file actually records

### `run_report.json` — the comparable rollup

Present on every measured attempt under `trials/<case>/unified/trial-<n>/attempt-<n>/qpo/run_report.json`. Same `report_schema_version: 1` shape as Dynamic-template-v5.

Writers:

- Wall clock: `lib/run-trace/metrics/timingMetrics.mjs` (`started_at` to `finalized_at`; unmeasurable until finalize).
- Stage-time sum: same file, sum of attempt `duration_ms` taken from the **cost-tracker clock**, not from trace timestamps.
- Call count and token rollup: `lib/run-trace/metrics/llmMetrics.mjs`. Tokens are summed only over calls that sourced a count; unmeasured calls are a separate metric, never coerced to zero. `llm_tokens_source` is `estimated`, `reported`, or `mixed`.
- Per-call fold: `lib/run-trace/llm.mjs` `foldLlmRecords` + `classifyTokens`. Completion writer: `skills/qa-plan-orchestrator/scripts/lib/trace/llmTrace.mjs` `recordLlmCompletion`.

`classifyTokens` priority (same function Dynamic-template-v5 uses):

1. `*.usage.json` with `schema_version: 1` and `source` in `{exact, estimated}` and a non-zero counter → that sidecar's source.
2. Else a non-zero `## Usage` markdown block → `token_source: "reported"`.
3. Else `estimateTokensFromText` on output + prompt sidecar (`chars/4`) → `token_source: "estimated"`.
4. An all-zero `## Usage` block is **not** a measurement of zero (`tokensAllZero` in `lib/cost-tracker/usageParsers.mjs`); it falls through to the estimator.

Estimator (`lib/cost-tracker/tokenEstimator.mjs`): `Math.round(text.length / 4)`. It cannot see cache, tools, or the subagent's real context. The writer that invented this badge already documents the BCIN-8194 17.8× undercount (`lib/run-trace/metrics/llmMetrics.mjs`).

### `cost_events.jsonl` — clock only, no tokens

Present on every measured attempt. Kinds observed: `start`, `end`, `nonllm`. Fields: `kind`, `stage`, `attempt`, `timestamp`, optional `lifecycle` / `status` / `error`. **No token fields.**

`nonllm` is a sentinel so phase 0 / 2 / 7 report `tokens_source: "n/a"` instead of `not_reported` (`lib/cost-tracker/recordNonLlmUsage.mjs`). It is not a measurement of zero cost; it is a claim that the phase is not LLM-driven.

Stage `duration_ms` in both `cost_report.json` and `run_report.json` stages is the span between the first `start` and first `end` for that `(stage, attempt)` (`lib/cost-tracker/index.mjs` `aggregateEvents`).

### `trace.jsonl` — dispatch/completion halves

`kind: "llm"` rows are written in pairs (`dispatched` then `completed`). Folded `call_id` count is `llm_calls_total`. Dispatch rows carry `tokens.measurable: false` ("no completion yet"). Completion rows carry the `classifyTokens` result.

`duration_ms` on a folded call is `completed_ts - dispatched_ts`. If a completion has no dispatch half, `duration_ms` is `null` — a hole, not zero. That happens on six BCVE refactor calls (see table).

### `cost_report.json` — do not use as the denominator

Present on Current QPO pipeline attempts only. Dynamic-template-v5 repeat-1 has **no** `cost_report.json` and **no** `run_usage.json`.

`run_usage` is `null` on all nine attempts. Stage tokens come from `collectUsageReportsWithFallback` (`lib/cost-tracker/usageParser.mjs`):

- Non-zero `## Usage` → `block` (none of the stage files used here; the one non-zero block is improvement-suggester, which this aggregator does not attribute as a stage file in the observed totals).
- All-zero `## Usage` then `chars/4` of the **entire output file** as output, plus prompt-sidecar input → `estimated_fallback`.
- No usage block → `estimated`.
- Missing file → `not_reported` with `tokens: {0,0,0,0}`.
- `nonllm` sentinel → `n/a` with the same zero object.

`aggregateEvents` then **adds those zeros into `totals`** and counts `n/a` as a "covered" stage (`tokens_source !== 'not_reported'`). That is the invented-zero path the ticket forbids.

The two token rollups therefore disagree on every attempt (different file set, different estimator target, zeros included or not). Example, BCED-5432 t1/a2:

- `run_report.metrics.llm_tokens_total` = 64,687 in + 37,153 out = 101,840 (`mixed`).
- `cost_report.totals` = 21,945 in + 75,410 out = 97,355, with 4 stages `not_reported` printed as 0.

Phase 4a on that attempt: sidecar / `run_report` call = 9,885 / 626 (`estimated`); `cost_report` stage = 9,885 / 13,971 (`estimated_fallback` of the whole markdown). Same input prompt estimate, different output target.

### `*.usage.json` — sparse on Current QPO pipeline

Every measured attempt has **exactly one** sidecar: `phase4a_output_r1.md.usage.json`. Schema matches Dynamic-template-v5:

```json
{ "schema_version": 1, "source": "estimated", "input_tokens": …, "output_tokens": …, "cache_read_tokens": 0, "cache_creation_tokens": 0 }
```

Current QPO pipeline only *declares* usage sidecars for phase 4a (`skills/qa-plan-orchestrator/scripts/lib/cli/phaseDeclaredIo.mjs`). Other phases may still be classified at completion time from prompt+output bytes, but they do not leave a sidecar. Writer for the sidecar that does exist: `skills/qa-plan-orchestrator/scripts/lib/spawn/usageSidecars.mjs` `ensureUsageSidecar` → same `classifyTokens` / `buildUsageSidecarDocument`.

No sidecar on any measured attempt has `source: "exact"`.

### Campaign receipts — identity, not cost

Checked:

- `verification/*-parent-receipt.json` and `qpo/issued-receipt.json`: runtime / model / `session_started_at` / qpo commit. No tokens, no duration.
- `qpo/child-receipts.json` and `*.dispatch-receipt.json`: `runtime`, `model`, rounded `dispatched_at`. No tokens. `dispatched_at` is not the cost-tracker clock (BCED-5432 t1/a2 spine receipt says `2026-08-15T06:35:00.000Z`; `cost_events.jsonl` opened phase 2.5 at `2026-08-14T22:34:02.137Z`).
- `qpo/workspace-execution-receipt.json`: tree digest only.
- `campaign-state.json`: attempt identity only.
- `qpo-archives/…/child-receipts.json`: same identity shape as live child receipts.

These attest *who ran*, not *what it cost*.

### `## Usage` blocks — mostly zeros; one agent sometimes writes estimates

Most phase outputs carry an all-zero `## Usage` block (example: BCED-5432 t1/a2 `phase4a_output_r1.md`). That is why `cost_report` says `estimated_fallback`.

The phase-7 improvement-suggester is the exception on 7/9 measured attempts: its `## Usage` has non-zero counters, sometimes with `tokens_source: estimated` in the same block (BCED-5432 t1/a2 lines 164–170). `classifyTokens` still badges that call `reported` because it does not read `tokens_source`. Those numbers are **agent-written estimates**, not API usage.

BCVE-6124 t2/a1 and t3/a1 improvement-suggester blocks are all zeros, so those two attempts are `llm_tokens_source: "estimated"` with no `reported` mix-in.

## Per-attempt table

Paths are under `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/trials/<case>/unified/trial-<t>/attempt-<a>/qpo/`.

Token columns are `run_report.metrics.llm_tokens_total.value` unless labeled `cost_report`. `wall_clock_ms` is `run.json` start→finalize. `stage_ms` is the cost-tracker sum (can exceed wall when retries overlap the calendar span). `calls` is folded `llm_calls_total`.

| Attempt | Wall clock | Stage-time sum | Folded LLM calls (token sources) | `run_report` tokens (in / out / total) | Token source badge | `cost_report` tokens (in / out / total) | `cost_report` missing stages | Usage sidecars | Call `duration_ms` holes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| BCED-5432 t1/a2 | 4,634,579 ms (1h 17m 15s) 2026-08-14T22:34:00.291Z → 23:51:14.870Z | 4,633,018 | 13 (12 estimated, 1 reported) | 64,687 / 37,153 / 101,840 | mixed | 21,945 / 75,410 / 97,355 | 4 of 13 rows `not_reported` | 1 estimated (phase4a 9885 / 626) | 0 |
| BCED-5432 t2/a1 | 3,567,789 ms (59m 28s) 2026-08-15T00:05:59.143Z → 01:05:26.932Z | 3,566,192 | 12 (11 estimated, 1 reported) | 67,151 / 36,934 / 104,085 | mixed | 25,310 / 90,296 / 115,606 | 3 | 1 estimated (phase4a 9885 / 626) | 0 |
| BCED-5432 t3/a1 | 3,563,958 ms (59m 24s) 2026-08-15T01:17:11.336Z → 02:16:35.294Z | 3,562,376 | 12 (11 estimated, 1 reported) | 63,779 / 43,514 / 107,293 | mixed | 25,316 / 92,135 / 117,451 | 3 | 1 estimated (phase4a 9885 / 657) | 0 |
| BCFR-4963 t1/a1 | 5,007,508 ms (1h 23m 28s) 2026-08-14T04:51:30.409Z → 06:14:57.917Z | 5,005,997 | 13 (12 estimated, 1 reported) | 77,307 / 37,687 / 114,994 | mixed | 21,706 / 60,420 / 82,126 | 4 | 1 estimated (phase4a 9827 / 420) | 0 |
| BCFR-4963 t2/a1 | 5,996,336 ms (1h 39m 56s) 2026-08-14T07:21:03.412Z → 09:00:59.748Z | 6,528,412 | 15 (14 estimated, 1 reported) | 78,663 / 42,240 / 120,903 | mixed | 25,317 / 76,749 / 102,066 | 4 | 1 estimated (phase4a 9827 / 550) | 0 |
| BCFR-4963 t3/a1 | 7,933,055 ms (2h 12m 13s) 2026-08-14T09:17:31.854Z → 11:29:44.909Z | 8,543,309 | 15 (14 estimated, 1 reported) | 60,952 / 43,817 / 104,769 | mixed | 26,283 / 69,527 / 95,810 | 4 | 1 estimated (phase4a 9827 / 171) | 0 |
| BCVE-6124 t1/a2 | 7,236,250 ms (2h 00m 36s) 2026-08-13T22:05:49.821Z → 2026-08-14T00:06:26.071Z | 7,559,754 | 19 (18 estimated, 1 reported) | 61,039 / 54,905 / 115,944 | mixed | 141,125 total | 6 | 1 estimated (phase4a 9844 / 208) | 3 (phase5a refactor r1/r2/r3; `model_source: declared`, no envelope) |
| BCVE-6124 t2/a1 | 6,744,267 ms (1h 52m 24s) 2026-08-14T00:53:03.692Z → 02:45:27.959Z | 7,538,044 | 19 (19 estimated) | 39,901 / 40,615 / 80,516 | estimated | 138,070 total | 5 | 1 estimated (phase4a 9844 / 119) | 3 (phase5a refactor r1/r2, phase5b refactor r1) |
| BCVE-6124 t3/a1 | 5,024,243 ms (1h 23m 44s) 2026-08-14T03:03:31.443Z → 04:27:15.686Z | 5,700,716 | 16 (16 estimated) | 40,184 / 66,037 / 106,221 | estimated | 165,944 total | 3 | 1 estimated (phase4a 9844 / 119) | 0 |

All nine: `llm_tokens_unmeasured_calls = 0`, `llm_calls_without_output = 0`, `run_usage = null`, `cache_* = 0`, no `source: "exact"`.

`cost_events.jsonl` event counts (start / end / nonllm): 15/15/5, 13/13/5, 13/13/5, 14/14/5, 17/17/5, 16/16/5, 18/18/5, 19/19/5, 16/16/5.

The one `reported` call, when present, is always `phase7::1::improvement-suggester::improvement_suggestions.md`.

## Dynamic-template-v5 sidecar shape (BCIN-8194 repeat-1)

Path: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator-dynamic-template-v5/BCIN-8194/runs/dynamic-template-v5-v5-repeat-1/`.

Writer: `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/usage.mjs` `writeUsageSidecar`. It prefers `runtimeUsage` only when every counter is a finite ≥0 number and at least one is >0 (`source: "exact"`). This run passed no such object, so every sidecar is `classifyTokens` → `source: "estimated"`.

| Artifact | source | in / out |
| --- | --- | --- |
| `coverage_brief.json.usage.json` | estimated | 1,412 / 6,766 |
| `qa_plan_final.md.usage.json` | estimated | 1,019 / 9,871 |
| `review_findings.md.usage.json` | estimated | 237 / 1,666 |
| `qa_plan_refactored.md.usage.json` | estimated | 289 / 10,337 |

`run_report.json` metrics (same keys as Current QPO pipeline):

- `wall_clock_ms`: 1,806,675 (30m 7s; 2026-08-05T10:14:11.922Z → 10:44:18.597Z)
- `stage_time_ms_total`: 1,227,664
- `llm_calls_total`: 4 (analyze, draft, review, refactor) — matches `provenance.experiment.subagent_calls_used`
- `llm_tokens_total`: 2,957 / 28,640 / 31,597
- `llm_tokens_source`: `estimated`
- `llm_tokens_unmeasured_calls`: 0

`cost_events.jsonl`: 6 start + 6 end, no tokens, no `nonllm`. `trace.jsonl`: 8 `llm` rows (4 dispatched + 4 completed). No `cost_report.json`.

These v5 *numbers* are a different case (BCIN-8194) and are not a golden-backtest-v1 baseline. Only the **schema and estimator** are the comparison surface.

## Are they comparable?

**Yes, as estimated-byte denominators with an explicit source badge.** Both arms:

- write the same `schema_version: 1` sidecar when they write one;
- classify tokens with the same `classifyTokens` / `estimateTokensFromText` rules;
- roll up with the same `run_report` metrics (`llm_calls_total`, `llm_tokens_total` + `llm_tokens_source`, `wall_clock_ms`).

**No, as exact cost, and no as a drop-in sidecar-to-sidecar total.**

- Neither arm recorded `source: "exact"` on the inspected runs.
- Current QPO pipeline leaves a sidecar for phase 4a only; summing `*.usage.json` on a golden attempt is one call, not the run.
- `run_report` on Current QPO pipeline is the complete estimated rollup (12–19 calls). That is the object that sits next to v5's 4-call estimated rollup.
- `cost_report.json` is a third, incompatible aggregator (invented zeros, stage-file estimator, no v5 file).
- `token_source: "reported"` on seven golden attempts is still an estimate that the child wrote into markdown. Do not promote it to exact.

## Recommended denominator for ticket 06

Per measured attempt, take from that attempt's `qpo/run_report.json`:

1. **Calls** — `metrics.llm_calls_total.value` (exact).
2. **Wall time** — `metrics.wall_clock_ms.value` (exact). Optionally also `stage_time_ms_total` if retry overlap must be visible; say which one.
3. **Tokens** — `metrics.llm_tokens_total.value` **together with** `metrics.llm_tokens_source.value`. Label the total `estimated` (or `mixed` = estimated + one agent-written `## Usage` block). Never strip the badge.

Do not fill missing cache, missing call durations, or `cost_report` `not_reported` stages with 0. Those are holes.

A Frozen-evidence substitute comparison is then: Dynamic-template-v5 `run_report` metrics vs this table, same estimator, same honesty rules — not a claim about billed tokens.

## Citations

Receipts (primary checkout `output/`):

- `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/reports/preliminary.json` — measured identity list.
- `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/trials/<case>/unified/trial-<n>/attempt-<n>/qpo/{run_report.json,cost_events.jsonl,trace.jsonl,cost_report.json,phase4a_output_r1.md.usage.json}` — per-attempt numbers above.
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator-dynamic-template-v5/BCIN-8194/runs/dynamic-template-v5-v5-repeat-1/{run_report.json,cost_events.jsonl,trace.jsonl,*.usage.json}` — v5 shape.

Writers:

- `lib/run-trace/llm.mjs` — `classifyTokens`, `buildUsageSidecarDocument`, `foldLlmRecords`.
- `lib/run-trace/metrics/llmMetrics.mjs` — token total + source badge + unmeasured-call count.
- `lib/run-trace/metrics/timingMetrics.mjs` — wall clock vs cost-tracker stage sum.
- `lib/cost-tracker/tokenEstimator.mjs` — `chars/4`.
- `lib/cost-tracker/usageParsers.mjs` — `## Usage` parse; zero block is not a measurement.
- `lib/cost-tracker/usageParser.mjs` — `estimated` vs `estimated_fallback`.
- `lib/cost-tracker/index.mjs` — `aggregateEvents` zeros and covered-stage rule.
- `lib/cost-tracker/recordNonLlmUsage.mjs` — `nonllm` sentinel.
- `skills/qa-plan-orchestrator/scripts/lib/trace/llmTrace.mjs` — completion classification.
- `skills/qa-plan-orchestrator/scripts/lib/spawn/usageSidecars.mjs` — Current QPO pipeline sidecar write.
- `skills/qa-plan-orchestrator/scripts/lib/cli/phaseDeclaredIo.mjs` — usage sidecar declared only for phase 4a.
- `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/usage.mjs` — v5 sidecar write (exact only if `runtimeUsage` is non-zero).
