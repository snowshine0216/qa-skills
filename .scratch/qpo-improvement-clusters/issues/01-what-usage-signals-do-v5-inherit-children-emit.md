# What usage signals do v5/5b Grok inherit children emit today?

Type: research
Status: resolved
Blocked by:

## Question

Simplified QPO cost reports show `tokens_source: not_reported` on `phase_v5_analyze` / `evidence_analysis`, `phase_v5_draft` / `plan_generation`, and phase5b attempt 1. v5 prompts do not append `USAGE_REPORTING_INSTRUCTION`. `costHookBridge` does not map v5 analyze/draft files. Grok parent-attested receipts use `profile_digest: ""` and Usage blocks of zeros. Nested ablation stages double-open the same wall interval.

What usage signals do Dynamic-template-v5 analyze/draft and phase5b children actually emit today on Grok inherit: `## Usage` in the output file, dispatch receipt fields, parent envelope duration, `cost_events.jsonl` open/close, text estimates? Which of those are real counts versus zeros versus `not_reported`? What would fail-closed Usage parse, and what would parent-measured duration/tokens require that does not exist yet?

Primary sources: `usageReportingInstruction.mjs`, `usageParsers.mjs`, `costHookBridge.mjs`, `aliasV5Draft.mjs`, `v5SpawnTranslate.mjs`, `benchmarks/dynamic-template-v5/lib/prompts.mjs`, `docs/reference/grok-subagent-dispatch.md`, the three harvest `cost_report.json` files. Not vendor blogs.

## Answer

On Grok inherit, Dynamic-template-v5 analyze/draft children do not emit `## Usage`, do not put tokens or duration on the Dispatch envelope receipt (`profile_digest: ""` is specified), and `cost_report.json` keeps `tokens_source: not_reported` because `costHookBridge` never maps those files.

What they do emit: nested `cost_events.jsonl` open/close on the same wall interval (`phase_v5_*` plus ablation `evidence_analysis` / `plan_generation`), and a char/4 `.usage.json` sidecar that the trace records as `estimated` but the cost report ignores. Phase5b attempt 1 is also `not_reported`: the prompt already appends `USAGE_REPORTING_INSTRUCTION`, and the child writes zeros or omits the block. The only v5-plan bytes in cost totals are a ghost `phase4b` estimate from `aliasV5Draft`.

Fail-closed Usage parse cannot invent Grok runtime counts; parent-measured duration/tokens would need receipt or spawn fields the envelope schema does not carry. v5 Usage cannot live in `coverage_brief.json` / `qa_plan_final.md` (JSON contract / “write only the final plan”).

Findings: [01-what-usage-signals-do-v5-inherit-children-emit.md](../research/01-what-usage-signals-do-v5-inherit-children-emit.md) on `research/qpo-v5-inherit-usage-signals` (`1c9d5b14`).

## Comments

- 2026-08-24: charting session dispatched research on throwaway branch `research/qpo-v5-inherit-usage-signals`. Findings land at `.scratch/qpo-improvement-clusters/research/01-what-usage-signals-do-v5-inherit-children-emit.md`.
- 2026-08-24: research returned. Resolved. Unblocks [What does an honest simplified cost_report contain?](02-what-does-an-honest-simplified-cost-report-contain.md).
