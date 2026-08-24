# What Run-level usage contract replaces opus estimates?

Type: grilling
Status: resolved
Blocked by: 02

## Question

This map keeps the 2026-04-23 v1 rule: nested strategy-test `cost_report.json` stage rows stay timing-only. Parent `run_usage.json` stays the QBT token total. The improvement-suggester must read that total (and the Cost Summary), not the nested blob of zeros.

Given the findings in [What token fields can Grok inherit report into Run-level usage?](02-what-token-fields-can-grok-inherit-report.md), what is the operator-facing contract?

Resolve: which fields on per-unit `usage.json` are required; how `model` is taken from the dispatch receipt; what happens on `prompt_not_found` for the first member of a batch; whether a remaining `not_reported` / all-zero sidecar fails the run or only the suggester input; how `improvement-suggester` selects its cost source. Do not fill nested strategy-test stage rows from `run_usage.json`.

## Answer

One estimator, honest labels, no Grok meter, no nested stage tokens.

**Token source.** Per-unit and orchestrator LLM spawns (dep-classifier, planner, review, summarizer, suggester) use `estimated_chars_div_4` (prompt + response length / 4). Cache columns stay 0. `tool_uses` is `steps_total`, else `errors.length`, else 0. Duration is real timestamps. Do not re-ask children for `## Usage` / `usage.json`. Do not fold a markdown `## Usage` total that lacks input/output into `run_usage` totals.

**Per-unit sidecar fields.** Required: `agent`, unit id (`scenario_id` / `object_name`), `input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_creation_tokens`, `tool_uses`, `duration_ms`, `model`, `tokens_source`, `rate_source`. `skip_reason` only when skipped. `usd_estimate` only when the receipt model has a `MODEL_RATES` row — omit the key when unmeasurable; never write `0` as if the turn were free.

**Model.** Stamp from the parent-attested receipt (`dispatch.args.dispatch_receipt_path` or `${attemptResult}.dispatch-receipt.json`) when `model_source === "parent_attested_runtime"`. `QA_BROWSER_MODEL_ID` only if that receipt is absent. Never default `claude-opus-4-7` over a `grok-4.6` receipt.

**USD.** Unmeasurable when the receipt model has no rate row (`rate_source: unmeasurable`, `usd_estimate` omitted). Cost Summary USD column is `n/a`. Run-level `usd_estimate` sums only units that have a rate (Claude still uses the table). Do not `fallback_opus` under a Grok `model`. Do not treat xAI list prices as a Grok Build bill.

**`prompt_not_found`.** When live `spawn_manifest_exec*.json` miss the unit, estimate from `attempts/<generation>/result.json.prompt.txt` and that attempt’s `result.json` (canonical result if the attempt file is gone). A later successful estimate may overwrite `estimator_skipped` or an older estimate. Never clobber a prior `estimated_chars_div_4` with `estimator_skipped`. Do not rename the batch file in this ticket.

**Holes.** Product run never fails on usage. Scenario/object status is unchanged. A lookup miss does **not** write a zero sidecar — leave `usage.json` absent so the key is `missing_keys` (except reuse `not_applicable`, which is genuine zero cost). Cost Summary says the token total is a lower bound when any dispatched LLM unit is missing. `coverage_status` / `tokens_source` stay reporting fields. Pilot annotation may still require complete coverage; that is not the run exit.

**Dispatch-gate units** (from [What matrix status does the dispatch gate assign?](05-what-matrix-status-does-the-dispatch-gate-assign.md)): excluded from expected keys **and** Stage 8 backfill. No `usage.json`, not `estimated_backfill`, not `missing_keys`.

**Stage 8.** One estimator — the same `estimateUnitUsage` (attempt prompt + receipt model). Drop `estimated_backfill`. If the estimate still skips, leave the sidecar absent.

**Suggester.** Token source is run-root `run_usage.json` plus `final_report.md` Cost Summary. Nested strategy-test `cost_report.json` is **timing only**. Drop the mandatory “flag any `not_reported` stage” rule. Drop the suggester’s required `## Usage` block. Do not pass `run_usage` into `strategy-test-cost aggregate --run-usage`. Remaining dispatched units in `missing_keys` may be flagged as infra.

**Nested strategy-test stage rows** stay v1 timing-only. They are not [[Run-level usage]].

This ticket does not implement the contract.

## Comments

- 2026-08-24: claimed. Grilling opened on the Run-level usage contract. Facts already locked from destination + [What token fields can Grok inherit report into Run-level usage?](02-what-token-fields-can-grok-inherit-report.md): nested strategy-test stage rows stay v1 timing-only; parent `run_usage.json` is the QBT token total; Grok inherit has no child meter; do not copy `run_usage` onto nested rows; do not require `cache_read`. Dispatch-gate units (from [What matrix status does the dispatch gate assign?](05-what-matrix-status-does-the-dispatch-gate-assign.md)) write result+meta with no estimator prompt and do not enter `missing_keys`.
- 2026-08-24: Round 1 agreed. Token source is `estimated_chars_div_4` (not fail-closed zeros, not child `## Usage`). `model` from parent-attested receipt; `QA_BROWSER_MODEL_ID` only if that receipt is absent; never default `claude-opus-4-7` over `grok-4.6`. `prompt_not_found` falls back to `attempts/<generation>/result.json.prompt.txt`; never clobber a prior `estimated_chars_div_4` with `estimator_skipped`; no batch-file rename. Remaining holes do not fail the product run; Cost Summary calls the total a lower bound. Dispatch-gate units are excluded from expected keys and Stage 8 backfill — no `usage.json`, not `estimated_backfill`, not `missing_keys`. Suggester tokens come from `run_usage.json` + Cost Summary; nested `cost_report.json` is timing-only; drop the mandatory `not_reported`-stage flag; do not copy `run_usage` onto nested rows.
- 2026-08-24: Round 2 agreed. USD unmeasurable without a rate row (`n/a`, not `fallback_opus` under Grok). Orchestrator spawns use the same estimator; markdown `## Usage` totals without I/O are not folded in; drop the suggester `## Usage` requirement. One estimator; drop `estimated_backfill`; a skip leaves the sidecar absent (`missing_keys`) except reuse `not_applicable`. Operator confirmed the lock. Resolved.
