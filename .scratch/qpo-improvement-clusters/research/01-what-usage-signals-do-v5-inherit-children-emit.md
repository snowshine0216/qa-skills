# What usage signals do Dynamic-template-v5 inherit children emit today?

Harvest (primary checkout):

- BCED-5250 `output/qa-plan-orchestrator/BCED-5250/runs/20260818T092607Z-4a36467e`
- BCIN-9016 `output/qa-plan-orchestrator/BCIN-9016/runs/20260818T133723Z-32546e70`
- BCVE-8232 `output/qa-plan-orchestrator/BCVE-8232/runs/20260819T053939Z-744b751c`

All three runs stamp `task.generator: simplified` (Dynamic-template-v5). Receipts are `runtime: "grok"` with `model: "grok-4.6"` and `model_source: "parent_attested_runtime"` — Grok inherit, Dispatch envelope as specified in `docs/reference/grok-subagent-dispatch.md` and ADR 0029.

## Verdict

On Grok inherit, Dynamic-template-v5 analyze/draft children do **not** emit a parseable `## Usage` block, do **not** emit real token counts, and do **not** write duration or tokens onto the parent-attested receipt. They do emit: a Dispatch envelope receipt with `profile_digest: ""`; orchestrator `cost_events.jsonl` open/close for both the production stage (`phase_v5_*`) and the nested ablation stage (`evidence_analysis` / `plan_generation`); a char/4 `.usage.json` sidecar written at `completeAction`; and trace `llm` halves whose completion tokens are those same estimates. `cost_report.json` still shows `tokens_source: not_reported` and all-zero counters on those stages because `buildStageFileMap` never maps the v5 files. Phase5b attempt 1 is `not_reported` even though the prompt appends `USAGE_REPORTING_INSTRUCTION`: the child writes a zero-only `## Usage` block (or omits it), the first cost-map candidate has `estimate: false`, and `drafts/qa_plan_phase5b_r1.md` is absent. The only v5-plan bytes that enter `cost_report.json` totals are a **ghost `phase4b` estimate** from `aliasV5Draft`. Fail-closed Usage parse cannot invent Grok runtime counts; parent-measured duration/tokens would need receipt (or spawn) fields that the Dispatch envelope schema does not carry today.

## Signal table

| Signal | Present / absent / zero | Real count vs zeros vs `not_reported` | Source |
| --- | --- | --- | --- |
| `## Usage` in v5 analyze output (`coverage_brief.json` / `.md`) | **Absent** on all three harvests | Not a count. JSON contract cannot host a markdown Usage section. | Harvest files; `buildAnalyzePrompt` in `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/prompts.mjs` (no `USAGE_REPORTING_INSTRUCTION`) |
| `## Usage` in v5 draft output (`qa_plan_final.md`) | **Absent** on all three harvests | Not a count. Prompt says "Write only the final plan". | Harvest `qa_plan_final.md`; `buildDraftPrompt` in `prompts.mjs` |
| `USAGE_REPORTING_INSTRUCTION` on v5 analyze/draft prompts | **Absent** | N/A | Harvest `analyze.prompt.md`, `draft.prompt.md`, `coverage_brief.json.prompt.txt`, `qa_plan_final.md.prompt.txt`; `prompts.mjs` does not import the instruction |
| `USAGE_REPORTING_INSTRUCTION` on phase5b review prompt | **Present** | Instructs zeros when unknown | Harvest `phase5b_review_output_r1.md.prompt.txt`; `lib/cost-tracker/usageReportingInstruction.mjs` |
| `## Usage` in phase5b review output | **Zero block** on BCED-5250 and BCVE-8232 r1; **absent** on BCIN-9016 r1 and r2 | Zeros are self-report placeholders, not measurements. Parser treats all-zero blocks as failed capture. | Harvest review files; `tokensAllZero` in `lib/cost-tracker/usageParsers.mjs`; `parseUsageCandidate` in `lib/cost-tracker/usageParser.mjs` |
| `## Usage` in phase5b refactor / repair outputs | **Zero block** when the file exists (BCED repair, BCIN r1 repair + r2 refactor, BCVE repair) | Same zeros, not measurements | Harvest `phase5b_refactor_output_r*_*.md` |
| Dispatch receipt fields | **Present** beside analyze, draft, phase5b, and other children | Identity only. No tokens, no duration, no `completed_at`. `profile_digest: ""` is specified, not a bug. | Harvest `*.dispatch-receipt.json`; `docs/reference/grok-subagent-dispatch.md` steps 3 |
| Parent envelope duration (`cost_events.jsonl` open/close) | **Present** | Wall clock of `run_phase` (open → close/fail), not child compute. Nested ablation stages open the **same** interval a few hundred ms later. | Harvest `cost_events.jsonl`; `run.sh` `HOOK open`; `dispatchNext` → `openStage(stageFor(action))` |
| `cost_events.jsonl` `spawn` / `agent_complete` | **Absent** (0 events on all three harvests) | `sumActiveSpawnMs` / `active_ms` never fire | Harvest `cost_events.jsonl`; `lib/cost-tracker/index.mjs` |
| Text-estimate sidecar `.usage.json` next to v5 outputs | **Present**, `source: "estimated"` | Char/4 of prompt + output. Honest as estimate, not billed tokens. **Not** consumed by `cost_report.json` for v5 stages. | Harvest `coverage_brief.json.usage.json`, `qa_plan_final.md.usage.json`; `benchmarks/dynamic-template-v5/lib/usage.mjs` `writeUsageSidecar`; `completeV5Action` never passes `runtimeUsage` |
| Trace `llm` completion tokens for v5 analyze/draft | **Present**, `token_source: "estimated"` | Same sidecar numbers (e.g. BCED analyze 914/5458, draft 521/8451) | Harvest `trace.jsonl`; `classifyTokens` in `lib/run-trace/llm.mjs` |
| Trace `llm` `duration_ms` | **Absent** on raw halves (`null`) | Fold can compute envelope from `ts` of dispatched vs completed, but harvest `cost_report.json` does not use that fold | Harvest `trace.jsonl`; `foldLlmRecords` in `lib/run-trace/llm.mjs` |
| `cost_report.json` `phase_v5_analyze` / `evidence_analysis` | **Present rows**, tokens all 0, `tokens_source: not_reported` | `not_reported` because the stage file map has no v5 paths | Harvest `cost_report.json`; `buildStageFileMap` in `skills/qa-plan-orchestrator/scripts/lib/cost/costHookBridge.mjs` |
| `cost_report.json` `phase_v5_draft` / `plan_generation` | Same | Same | Same |
| `cost_report.json` `phase5b` attempt 1 | Tokens all 0, `tokens_source: not_reported` (all three) | Zero Usage or missing Usage + missing estimator draft | Harvest cost reports; `drafts/qa_plan_phase5b_r1.md` missing (only `.rejected-…`) |
| `cost_report.json` `phase5b` attempt 2 | **Estimated** on BCIN-9016 only (693 / 13503) | Char/4 of r2 draft + prompt sidecar. Not a runtime count. | BCIN-9016 `cost_report.json`; `drafts/qa_plan_phase5b_r2.md` exists |
| `cost_report.json` ghost `phase4b` attempt 1 | **Estimated** output-only, `started_at: null`, `duration_ms: 0` | Char/4 of aliased v5 plan. No phase4b child ran. Output equals the v5 draft sidecar output (BCED 8451, BCIN 10207, BCVE 7835). | Harvest cost reports; `aliasV5Draft.mjs` |
| Dual trace call for one child | **Present** | Ablation record (`evidence_analysis` / `plan_generation`, `runtime: "codex"`, `agent_name: "default"`, `call_id: dynamic-template-v5:*`) plus production record (`phase_v5_*`, Grok receipt, named agent). One inherit child, two llm rows. | Harvest `trace.jsonl`; `armExecution.mjs` `llmRecord` vs `spawnAgents.mjs` `runSingleAgent` |
| `<usage>…</usage>` agent block | **Absent** on inspected v5/5b outputs | N/A | Harvest outputs; `parseAgentUsageBlock` |

## Nested ablation double-open (same wall interval)

`run.sh` opens the production phase, then the v5 wrap opens the ablation stage name:

1. `run_phase phase_v5_analyze` → `node costTrackerHook.mjs open <runDir> phase_v5_analyze 1` (`skills/qa-plan-orchestrator/scripts/run.sh`).
2. `runPhaseV5Generate` → `dispatchV5Spawn` → `dispatchNext` → `openStage(runDir, stageFor('analyze'), …)` which is `evidence_analysis` (`armExecution.mjs`, `runContext.mjs` `stageFor`).
3. On resume, `completeAction` closes `evidence_analysis`; `run.sh` then closes `phase_v5_analyze`. Draft repeats for `phase_v5_draft` / `plan_generation`.

Harvest `cost_events.jsonl` (all three runs, same pattern). BCED-5250:

```
start phase_v5_analyze  2026-08-18T09:52:44.180Z
start evidence_analysis 2026-08-18T09:52:44.410Z
end   evidence_analysis 2026-08-18T09:59:58.492Z
end   phase_v5_analyze  2026-08-18T09:59:58.581Z
start phase_v5_draft    2026-08-18T09:59:58.715Z
start plan_generation   2026-08-18T09:59:58.904Z
end   plan_generation   2026-08-18T10:05:59.911Z
end   phase_v5_draft    2026-08-18T10:06:00.011Z
```

`cost_report.json` therefore lists two stages with ~identical `duration_ms` (BCED analyze 434401 vs 434082; draft 361296 vs 361007). `aggregateEvents` does **not** sum stage durations into `totals.duration_ms` (that field is first-start to last-end of the run), so the double-open inflates a summed-by-stage wall clock, not the headline total. Tokens are not double-counted here because both rows are `not_reported` zeros.

`analyze.manifest.json` is the ablation pending record (`agent: "default"`). `.orch-phase_v5_analyze-analyze-manifest.json` is the Dispatch envelope the parent actually spawns (`agentName: "qa-coverage-mapper"`, `dispatch_receipt_path`). One child, two manifests, two `llm` call_ids.

## Alias / ghost phase4b mechanism

`aliasV5Draft` exists so Phase 4.5 can find a draft (`skills/qa-plan-orchestrator/scripts/lib/generator/aliasV5Draft.mjs`):

- After v5 generate completes, copy `qa_plan_refactored.md` or `qa_plan_final.md` onto `drafts/qa_plan_phase4b_r1.md`.
- `updateLatestDraftMetadata(task, 'drafts/qa_plan_phase4b_r1.md', 'phase4b')` sets `task.phase4b_round = 1` (`draftDiscovery.mjs`).
- Unlink root `qa_plan_final.md` after a matching copy (Phase 7 owns the final). Harvests still have a later Phase-7 `qa_plan_final.md`; the alias file remains.

`buildStageFileMap` always maps Current QPO pipeline rounds, including phase4b, even on Generator token `simplified`. `completedRounds` returns at least `[1]`. Phase4b candidates are:

```
phase4b_output_r1.md   estimate: false  (absent on these harvests)
phase4b_output.md      estimate: false  (absent)
drafts/qa_plan_phase4b_r1.md  estimate: true  (the alias)
```

No `start`/`end` events exist for `phase4b`, so `aggregateEvents` injects a usage-only row: `started_at: null`, `duration_ms: 0`, `tokens_source: estimated`, output ≈ `len(alias)/4`, input 0 (no `drafts/qa_plan_phase4b_r1.md.prompt.txt`). Those output tokens **are** the v5 draft bytes, attributed to a phase that never dispatched `qa-topcategory-drafter`. They are the only v5-plan tokens in `cost_report.json` totals (BCED output 9079 = phase1 596 + phase4_5 32 + ghost phase4b 8451).

`runPhaseV5Generate` calls `aliasIfComplete` only when `expected === 'analyze'` is false and next is `complete` — i.e. after draft (or later) completes (`runPhaseV5Generate.mjs`). Harvest `task.phase4b_attempts: 0` on BCED-5250 confirms no 4b agent loop ran.

## What fail-closed Usage parse would need

Today's parse is already "zeros are not a measurement" (`tokensAllZero`; comment in `lib/run-trace/llm.mjs` and `usageParser.mjs`). It is **not** fail-closed in the wayfinder sense (honest missing vs estimated substitute):

1. `USAGE_REPORTING_INSTRUCTION` **requires** a `## Usage` section and says "If a number is not available, record it as 0." That is fail-open protocol: Grok inherit children obey it with zeros (BCED/BCVE phase5b).
2. `parseUsageBlock` returns a zeros object as a successful parse. `collectUsageReportsWithFallback` then drops it and, if a later candidate has `estimate: true`, publishes `estimated_fallback` (regression test in `lib/cost-tracker/tests/usageParser.test.mjs` for BCIN-7624). Fail-closed would stop at `not_reported` (or a dedicated `unmeasured`) instead of substituting char/4 of a draft.
3. v5 analyze output is JSON. A fail-closed markdown Usage parse cannot attach to `coverage_brief.json` without breaking the typed brief. The existing `.usage.json` sidecar is the only legal host, and `writeUsageSidecar` already refuses all-zero `runtimeUsage` (`usage.mjs` `exactClassification` requires some field `> 0`). Mapping that sidecar from `costHookBridge` would still only surface **estimates** unless a parent writes `source: "exact"`.
4. `costHookBridge.buildStageFileMap` must name v5 analyze/draft artifacts (and must **not** keep mapping the 4b alias as if a Current QPO pipeline 4b child ran). Until that map exists, fail-closed parse never runs on v5 files; the rows stay `not_reported` by omission.
5. Appending `USAGE_REPORTING_INSTRUCTION` to `buildDraftPrompt` would ask the child to write Usage into `qa_plan_final.md`, which the prompt currently forbids ("Write only the final plan") and which would pollute the deliverable. Analyze JSON has the same conflict. Fail-closed Usage for v5 is a sidecar (or parent receipt), not a trailing markdown section.

A parse change alone cannot produce real Grok counts. The instruction, the map, and the inherit runtime all currently point at zeros or estimates.

## What parent-measured duration / tokens would need that does not exist yet

Receipts today, per `docs/reference/grok-subagent-dispatch.md` and harvest files, are exactly:

`schema_version`, `runtime`, `agent_id`, `agent_type`, `model`, `model_source`, `profile_digest`, `dispatched_at`, `output_path`.

Missing, and not in the documented write contract:

- token counters
- `completed_at` / `duration_ms`
- any usage source field
- spawn-pairing events (`spawn` / `agent_complete`) in `cost_events.jsonl`

`completeAction(..., { runtimeUsage })` can persist `source: "exact"` sidecars (`usage.mjs`), but `completeV5Action` calls `completeAction` with `{ requiredFamilies, skipReportRefresh: true }` only (`v5SpawnTranslate.mjs`). No parent passes Grok usage in.

`foldLlmRecords` can derive `duration_ms` from dispatched `ts` vs completed `ts`. That envelope is resume-to-resume wall clock (includes parent wait after `SPAWN_MANIFEST:`), and harvest `cost_report.json` does not read it. `sumActiveSpawnMs` is the intended "agent working window" and has nothing to pair on these runs.

Parent-measured tokens would require the Grok parent to observe inherit-child usage and write it (receipt or sidecar `source: "exact"`) **before** `--resume`. That observation path is not in ADR 0029, not in `grok-subagent-dispatch.md`, and not in the receipt schema. Passing `grok-4.5`/`grok-4.6` only attests identity (`model_source: "parent_attested_runtime"`); it does not measure tokens. Empty `profile_digest` is specified ("Grok has no separate child profile file").

Parent-measured duration would also need a **single** stage key. Nested `phase_v5_*` + ablation `evidence_analysis`/`plan_generation` already double-open the same wall interval; adding a third envelope (receipt `dispatched_at` → completion) without collapsing keys would triple-count.

Phase5b attempt 1 has an extra lifecycle wrinkle: `aggregateEvents` keeps the **first** start and **first** end. BCED-5250 re-opens `phase5b` attempt 1 after the refactor-repair halt; the repair window is dropped from `duration_ms`. That is envelope bookkeeping, not child measurement.

## What this does not prove

- Dollar cost, billed tokens, or Grok API usage. No harvest file contains a vendor usage payload.
- Whether appending `USAGE_REPORTING_INSTRUCTION` to v5 prompts would yield non-zero blocks on Grok inherit. Phase5b already appends it and still emits zeros or omits the section.
- Whether Claude/Copilot/Codex pins would self-report real counts on the same Dynamic-template-v5 prompts. These three harvests are Grok inherit only.
- A correct `cost_report.json` schema for Generator token `simplified` (honest rows, no ghost 4b). That is ticket 02.
- That `run_report.json` `llm_tokens_total` / Cost record badges match `cost_report.json`. None of the three harvests has `run_report.json`; `run.json` has no `metrics` object.
- That char/4 estimates in `.usage.json` are stable across later Phase-7 rewrites of `qa_plan_final.md` (BCED final md is larger than the sidecar's implied byte count; sidecar is timestamped at draft complete).
- Product changes. This file is research only.
