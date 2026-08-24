# qa-plan-orchestrator harvest clusters

Label: `wayfinder:map`

## Destination

Skill code in `qa-plan-orchestrator` implements the recurring harvest clusters so later `simplified` runs no longer exhibit those defects: worktree `jszip` preflight, ask-once halt at Phase 0 with no inference, executable-steps lint at Dynamic-template-v5 draft with bans kept, Phase 7 honors `needsFuse`, and honest cost rows (one per LLM call, no ghost comprehensive stages, fail-closed Usage or parent-measured on v5/5b).

## Notes

- Domain: [[Dynamic-template-v5]], [[Generator token]] `simplified`, [[Grok inherit]], ADR 0025 ask-once. Use `CONTEXT.md`. Do not infer `feature_type` from a Jira summary. Do not call v5 a "dynamic workflow". Do not say "legacy" for the Current QPO pipeline.
- Consult every session: `CONTEXT.md`, `docs/adr/0025-ask-once-feature-decisions-and-capability-applicability.md`, `docs/adr/0029-dispatch-envelope-and-grok-inherit.md`, `skills/qa-plan-orchestrator/SKILL.md`, `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/`, this map, and the three source files:
  - `output/qa-plan-orchestrator/BCED-5250/runs/20260818T092607Z-4a36467e/improvement_suggestions.md`
  - `output/qa-plan-orchestrator/BCIN-9016/runs/20260818T133723Z-32546e70/improvement_suggestions.md`
  - `output/qa-plan-orchestrator/BCVE-8232/runs/20260819T053939Z-744b751c/improvement_suggestions.md`
- This effort **includes** implementation after the spec tickets. Implement on `wayfinder/qpo-improvement-clusters` from `main`. Do not stack on `wayfinder/qpo-v5-product-replace`. Do not implement on `main`.
- Parent stays orchestrator. Code slices go to an `implementer`. HITL tickets use `/grilling` and `/domain-modeling`.
- Sibling map: [qa-browser-test harvest clusters](../qbt-improvement-clusters/map.md). Do not pull QBT clusters onto this map.

## Decisions so far

- Destination grilling (this charting session, no ticket) — two maps; decisions then ship; recurring significant clusters only; skill code only; move ask-once halt to Phase 0 with no inference; lint executable steps at v5 draft and keep the bans; honor `needsFuse` (fuse vs skip still a ticket); one cost row per LLM call, no ghost `phase4b`, fail-closed Usage or parent-measured; implement on `wayfinder/qpo-improvement-clusters` from `main`.
- [What usage signals do v5/5b Grok inherit children emit today?](issues/01-what-usage-signals-do-v5-inherit-children-emit.md) — no real tokens; receipts identity-only; dual `phase_v5_*` + ablation wall clock; ghost `phase4b` estimate is the only v5-plan bytes in totals. Findings: `research/qpo-v5-inherit-usage-signals`.

## Not yet specified

- Re-sourcing collapse articles so they cannot fuse-lock the feature operational article.
- Whether QPO should stop authoring exclusion / “do not invent” units as browser scenarios (dispatch gate lives on the sibling map).
- Phase 1 / v5 analyze-draft prompt size (full PR patches vs coverage brief + excerpts).
- Double Feature QA Plan header on `qa_plan_final.md`.
- Figma `email_only` live-capture skip.
- Deduplicating the Phase 7 objects-classifier spawn.

## Out of scope

- Inferring `feature_type` from a Jira summary (reopens ADR 0025).
- Allowlisting `SaveToFullJSON` / `hSaveToPartialJSON` / `hSaveExecutionTime` in action steps.
- Stacking this work on `wayfinder/qpo-v5-product-replace`.
- Recurring qa-browser-test clusters (sibling map).
- Provisioning environments.
- Deleting the Current QPO pipeline.
