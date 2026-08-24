# What token fields can Grok inherit report into Run-level usage?

Research branch: `research/qbt-grok-usage-fields`  
Ticket: `.scratch/qbt-improvement-clusters/issues/02-what-token-fields-can-grok-inherit-report.md`  
Harvest root: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/`  
Runs: BCED-5250 `20260818T133655Z-48b05b8f`, BCIN-9016 `20260819T054010Z-011416a8`, BCIN-9122 `20260821T040200Z-1157f3eb`, BCVE-8232 `20260820T052031Z-d64ac66c`.

Terms from `CONTEXT.md`: **Run-level usage** is the qa-browser-test token total at run-root `run_usage.json`, aggregated from per-unit sidecars. Nested strategy-test `cost_report.json` stage rows stay v1 timing-only and are not this total. **Grok inherit** means a named child uses the parent session’s model and thinking effort. **Dispatch envelope** is the `dispatch` wrapper on each `SPAWN_MANIFEST:` request.

## Verdict

A Grok inherit child **does not surface token fields today**. The parent-attested dispatch receipt records **runtime + model only** (`runtime: grok`, `model: grok-4.6`). There is **no session-meter artifact** in the Grok spawn contract or on disk. QBT no longer asks executors for a `## Usage` block or `usage.json`. **Run-level usage** is filled by `usageEstimator` as `estimated_chars_div_4` (input/output from prompt+response length, cache columns hardcoded 0, `tool_uses` from scenario `steps_total`) and stamped `model: claude-opus-4-7` from `QA_BROWSER_MODEL_ID ?? 'claude-opus-4-7'` even when the sibling receipt says Grok.

`prompt_not_found` on the first member of `spawn_manifest_exec_batch.json` is **not** a first-commit lookup miss. On BCIN-9016 the first commit of scenario-10/15/20 **did** estimate tokens. A later `commitUnit` pass (after `final_report` failed) re-ran the estimator against the **overwritten** single `spawn_manifest_exec_batch.json` (last wave 25–29 only) and **clobbered** those sidecars to zeros. The dispatch-time prompt sidecar and receipt remain under `attempts/1/`. The smallest seam is: in `estimateUnitUsage` / `writeUsageSidecars`, read that attempt prompt sidecar when the live batch file no longer contains the unit, and stamp `model` from the sibling parent-attested receipt.

## Field table

| Field | Real / estimated / absent | Source |
| --- | --- | --- |
| Receipt `runtime`, `model`, `model_source` | **Real** (parent-attested; child must not author) | `docs/reference/grok-subagent-dispatch.md` steps 3; `docs/adr/0029-dispatch-envelope-and-grok-inherit.md`; `lib/run-trace/agentRegistry.mjs` `validateDispatchReceipt` requires `model_source: "parent_attested_runtime"` and Grok slugs `grok-4.5`/`grok-4.6`. Harvest: 235 receipts across four runs, all `runtime: grok`, `model: grok-4.6`, `model_source: parent_attested_runtime`, `profile_digest: ""`. Token-like keys on receipts: **none**. |
| Session meter (input/output/cache/tool) | **Absent** | Grok spawn contract lists `spawn_subagent({ subagent_type, prompt, description })` plus parent slug; no usage return (`docs/reference/grok-subagent-dispatch.md`). Without a receipt, registry reports `unknown_grok_session` / unmeasurable inherit (`lib/run-trace/agentRegistry.mjs` 184–188). Dispatch-half `llm` rows on BCIN-9016 are `tokens` unmeasurable (`NO_COMPLETION`) and `model_source: unknown_runtime` (`SUBAGENT_RUNTIME` is Copilot/Claude-only; SKILL.md env table). No in-repo reader of a Grok per-call meter. |
| `## Usage` `input_tokens` / `output_tokens` | **Absent on QBT executor**; **contrast-only** on QPO/markdown | QBT: “The subagent is NOT asked to write `usage.json` any more” (`skills/qa-browser-test/SKILL.md` Cost Tracking). `qa-scenario-executor.agent.md` has no Usage section (`model: sonnet` pin is ignored under Grok inherit, ADR 0029). Harvest `result.json` samples: 0 `## Usage`, 0 `<usage>`. QPO companion: `lib/cost-tracker/usageReportingInstruction.mjs` asks for the four token lines and “If a number is not available, record it as 0.” `parseUsageBlock` / `tokensAllZero` treat an all-zero block as failed capture (`lib/cost-tracker/usageParsers.mjs`). Harvest suggester blocks exist (e.g. BCED-5250 `improvement_suggestions.md` ends `tokens_source: estimated_chars_div_4`; cache 0). |
| `cache_read_tokens` / `cache_creation_tokens` | **Absent as measurement** (written 0) | Estimator always returns 0 (`usageEstimator.mjs` 187–188, degraded 143–144). SKILL.md: cache columns “are 0 because they cannot be derived from text.” Four-run usage sidecars: `cache_nonzero == 0`. Map out-of-scope: do not require prompt `cache_read` on Grok inherit children. `USAGE_REPORTING_INSTRUCTION` permits 0 when unavailable — not a meter. |
| `tool_uses` | **Derived, not LLM tool-use** | `deriveToolUses(result)` = `result.steps_total` else `errors.length` else 0 (`usageEstimator.mjs` 122–126). Harvest JSON results carry `steps_total` (e.g. BCIN-9016 scenario-01 `7`). QPO `<usage>` parser can read `tool_uses` (`parseAgentUsageBlock`); QBT executors do not emit that block. |
| `input_tokens` / `output_tokens` on canonical `usage.json` | **Estimated** (`estimated_chars_div_4`) | `estimateTokensFromText` = `ceil(length/4)` (`usageEstimator.mjs` 14–17, 179–194). Prompt text from live `spawn_manifest_exec*` `dispatch.args.task`; output from `dispatch.args.output_file`. Anthropic rule-of-thumb, not a Grok tokenizer. |
| `model` on canonical `usage.json` | **Wrong default**, not receipt | `writeUsageSidecars`: `process.env.QA_BROWSER_MODEL_ID ?? 'claude-opus-4-7'` (`atomicUnitCommit.mjs` 78–80; same default `runStageSubCommands.mjs` 191). Harvest scenario sidecars: almost all `claude-opus-4-7` + `rate_source: model_table`. `MODEL_RATES` has only `claude-opus-4` / `sonnet-4` / `haiku-4` (`usageEstimator.mjs` 7–12); unknown ids use `fallback_opus`. One stray **attempt** sidecar on BCIN-9122 `scenarios/scenario-23/attempts/1/usage.json` has `model: grok-4.6` and `tokens_source: not_reported` (duration only). Aggregator reads canonical `scenarios/*/usage.json`, not `attempts/` (`runUsageAggregator.mjs` `collectJsonSidecars`). Canonical sibling still `claude-opus-4-7` / `estimated_chars_div_4`. |
| `usd_estimate` | **Estimated** against Claude public rates | `estimateUsdCost` + opus fallback. Cost Summary preamble: ±30% Anthropic envelope (`final_report.md` on all four runs). |
| `duration_ms` / `timing_source` | **Real timestamps** (not tokens) | `resolveUsageTiming` from result or meta span (`usageTiming.mjs`). Not a token field. |
| Run-level `run_usage.json` totals | **Estimated/mixed aggregate** | `aggregateRunUsage` sums sidecar input/output/usd/tool_uses/duration (`runUsageAggregator.mjs` 197–265). `totalsFromUsageJson` folds cache into `total_tokens` (134–147) even though cache is always 0 on unit sidecars. Orchestrator markdown captures add `total_tokens` without input/output (`239–243`), which is why BCED-5250 `total_tokens` 741578 ≠ input+output 646029. Nested strategy-test `cost_report.json` is v1 timing-only (`docs/superpowers/specs/2026-04-23-strategy-test-cost-recording-design.md` constraint 3) and is **not** this total (`CONTEXT.md` **Run-level usage**). |

## prompt_not_found mechanism

### Lookup the estimator actually does

`estimateUnitUsage` → `locatePrompt` lists run-dir files `spawn_manifest_exec*.json` and matches **only** `dispatchOf(r).env.QA_BROWSER_UNIT_ID === unitId` (`usageEstimator.mjs` 65–119). It does **not** use `request.scenario_id` (booking ledger does: `manifestRequestUnitId` in `bookingLedger.mjs` 45–50). It does **not** read `attempts/<gen>/result.json.prompt.txt`. Missing match → degraded sidecar `tokens_source: estimator_skipped`, `skip_reason: prompt_not_found`, all counters 0 (`137–163`). `commitUnit` **unconditionally overwrites** `usage.json` with that result (`atomicUnitCommit.mjs` 76–82). Aggregator backfill never overwrites an existing sidecar (`runUsageAggregator.mjs` 142–147) — so a late **commit**, not Stage-8 backfill, is what zeros a previously good file.

Parallel dispatch writes **one** `spawn_manifest_exec_batch.json` and rewrites it every wave (`executionDispatchManifest.mjs` 74; `dispatchBatch.mjs` 380–397: “the parallel batch manifest lives at one fixed path and is REWRITTEN (narrower) by every replay”). Serial path writes durable `spawn_manifest_exec_<id>.json`.

### What the four harvest runs show

**BCIN-9016** is the `prompt_not_found` exhibit (`improvement_suggestions.md` finding 7: scenario-10, 15, 20 = first members of 5-wide waves).

Live `spawn_manifest_exec_batch.json` at harvest is the **last** wave only: `scenario-25`…`scenario-29`, each with `dispatch.env.QA_BROWSER_UNIT_ID` set. Serial `spawn_manifest_exec_scenario-01.json`…`09.json` remain. `batches/booked_attempts.json` is **absent** (SKILL parallel loop, not `dispatch-batch`).

| Unit | First `unit_commit` (trace) | Canonical `usage.json` now | Durable prompt/receipt |
| --- | --- | --- | --- |
| scenario-10 (batch[0] of wave 10–14) | `estimated_chars_div_4` input 7433 / output 3094 | `estimator_skipped` / `prompt_not_found` / 0 | `attempts/1/result.json.prompt.txt` (29889 bytes) + `.dispatch-receipt.json` (`grok-4.6`) |
| scenario-11 (same wave) | `estimated_chars_div_4` 7331 / 4006 | unchanged estimate | same attempt sidecars |
| scenario-15, 20 | first commit estimated | later `prompt_not_found` | attempt prompt + receipt present |
| scenario-25 (batch[0] of **current** file) | estimated; **second** commit still estimated | 7342 input | still in live batch file |

Trace `unit_commit` after `final_report` fail (trace.jsonl ~3334–3448) re-commits **scenario-01…10, then 15, 20, 25** (serial prefix + first member of each 5-wide wave) plus Stage-5 objects. 01–09 still have per-id manifests → estimates survive. 10/15/20 are gone from every `spawn_manifest_exec*.json` → `prompt_not_found` **overwrites** the good sidecar. 25 is still `requests[0]` of the live batch → second commit stays estimated. 11–14/16–19/21–24/26–29 were **not** in that late pass, so their first-commit estimates remain.

Events: 10–14 `scenario_end` within 12ms at `2026-08-19T10:51:21Z`; next wave 15 starts `10:51:40Z`. First commit of 10 is **before** overwrite. The hole is the **late re-commit**, not “batch waves skip the first unit at dispatch.”

**BCED-5250 / BCIN-9122 / BCVE-8232:** canonical `skip_reason: prompt_not_found` count 0 at harvest. BCED still has per-id `spawn_manifest_exec_scenario-03.json`…`33.json`; current batch is `scenario-64`–`65`. BCED late double-commit only `scenario-08`/`09` (serial files still present). All four runs’ receipts are Grok; canonical usage `model` is still `claude-opus-4-7`.

`recordManifestDispatch` already writes the prompt next to `output_file` (`llmTrace.mjs` 70–81, 129–134). Parallel `output_file` is `attempts/<gen>/result.json` (`scenarioRunner.mjs` 332–338). Estimator never consults that sidecar. Trace completion rows even name canonical `scenarios/<id>/result.json.prompt.txt`, which **does not exist** for BCIN-9016 10–29 (only the attempt sidecar does).

## Smallest seam

One change in the commit-time estimator, no child contract, no Grok meter:

1. **Stamp model from the parent-attested receipt** already on disk at `dispatch.args.dispatch_receipt_path` / `${attemptResult}.dispatch-receipt.json` when `model_source === "parent_attested_runtime"`. Keep `QA_BROWSER_MODEL_ID` as fallback. Do not default `claude-opus-4-7` over a `grok-4.6` receipt (`atomicUnitCommit.mjs` `writeUsageSidecars` + `estimateUnitUsage`).
2. **When `locatePrompt` returns `prompt_not_found`, read `attempts/<generation>/result.json.prompt.txt`** (and canonical `result.json` for output chars). Optional extra: match `request.scenario_id` like `manifestRequestUnitId`. Optional guard: do not clobber a prior `estimated_chars_div_4` sidecar with `estimator_skipped`.

That is enough to (a) put the dispatch-receipt model on `usage.json` and (b) keep first-of-wave tokens through a late re-commit after `spawn_manifest_exec_batch.json` overwrite. Unique `spawn_manifest_exec_batch_<n>.json` names (archive B3) are a larger, sufficient-but-not-smallest fix. Re-asking children for `## Usage` / `$QA_BROWSER_USAGE_PATH` is a **larger** seam and, on Grok inherit, still would not yield real `cache_read` / `cache_creation` (instruction allows 0; no meter). `MODEL_RATES` has no Grok row — stamping `grok-4.6` without a rate table would flip `rate_source` to `fallback_opus` unless USD is left unmeasurable.

## What this does not prove

- That `spawn_subagent` returns per-call input/output/cache/tool counts. The repo contract and harvest receipts do not include them. Not vendor blogs.
- That a Grok inherit child can honestly fill `cache_read` / `cache_creation`. Harvest zeros are hardcoded, not measured. Requiring `cache_read` is out of scope on the map.
- Grok USD. `MODEL_RATES` is Claude-only.
- Why the late re-commit selected 01–10, 15, 20, 25 (parent/session behavior after `final_report` fail). No `batches/booked_attempts.json` on BCIN-9016; `commit-batch` is not the harvest path.
- That the **first** `write-meta` of a batch member fails `locatePrompt`. Trace shows the opposite for 10/15/20/25.
- Nested strategy-test per-stage tokens. v1 `cost_report.json` stage rows remain timing-only and are not **Run-level usage**.
- That `qa-scenario-executor` `model: sonnet` ran. Grok inherit + receipts say `grok-4.6`; usage.json’s opus id is the estimator default.
- That the stray BCIN-9122 `attempts/1/usage.json` (`model: grok-4.6`, `not_reported`) is a supported meter. It is not in `collectJsonSidecars`; canonical sidecar is still opus estimates.
