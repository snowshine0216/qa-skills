# MASTER-SPEC — qa-plan-orchestrator E2E findings (QPO-1…QPO-16)

**Mode:** backlog
**Source backlog:** `docs/superpowers/backlog/2026-05-20-qa-plan-orchestrator-e2e-findings.md`
**Feature branch:** `autodev/qpo-backlog-fixes-feature` (synthetic — base branch `main` is protected)
**Goal:** make a future BCED-4819 run land at `PHASE_7_COMPLETE` without manual draft edits.

## Item decomposition rationale

The backlog has 16 QPO findings clustered tightly by file and contract. Treating each QPO as a separate autodev item would create 16 PRs that all churn the same handful of files — most of those PRs would conflict with each other and the meaningful unit of review is the *contract change*, not the bullet. Items below group QPOs that share files or share a single semantic change and ship as a coherent unit.

Every QPO is IN-scope (the user's directive is "fix all the problems"). SKIPPED.md is intentionally empty.

## Items (IN-scope)

| ID  | Title                                       | QPOs covered                | Primary files                                                                                                                                                                              |
| --- | ------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 001 | Phase 4a prompt + contract clarifications   | QPO-1, 2, 3, 4, 5           | `phaseDescriptions/phase4a.mjs`, `references/phase4a-contract.md`, `references/journey-synthesis-contract.md` (new), `qaPlanValidators.mjs` (self-check stripper + camelCase doc)          |
| 002 | Phase 4b canonical layers + fixture whitelist | QPO-7, 8                  | `phaseDescriptions/phase4b.mjs`, `references/phase4b-contract.md`, `qaPlanValidators.mjs` (fixture-name allowlist)                                                                          |
| 003 | Journey-synthesis validator grouped errors  | QPO-6                       | `qaPlanValidators.mjs` (row-grouped diagnostics with "did you mean?" suggestions)                                                                                                          |
| 004 | Phase 5a rubric overhaul + tiering          | QPO-9, 10, 11, 12, 16       | `references/review-rubric-phase5a.md`, `phaseDescriptions/phase5a.mjs`, `qaPlanValidators.mjs` (audit row granularity, column rename, checklist tokens, findings table, round-tiered blockers) |
| 005 | Orchestrator retry loop + halt UX           | QPO-13, 14                  | `scripts/lib/runPhase.mjs`, `phaseDescriptions/phase4a.mjs`, `phase4b.mjs` (validator-failure retry harness + standardized HALT_REASON output)                                              |
| 006 | qa-refactor subagent                        | QPO-15                      | `.github/agents/qa-refactor.agent.md`, `.claude/agents/qa-refactor.agent.md`, `scripts/lib/runPhase.mjs`, `SKILL.md` (loop documentation)                                                   |

## OUT-of-scope items

None. SKIPPED.md is empty.

## Acceptance contract for the backlog

The run is considered "complete" when:

1. All 16 QPOs are addressed in the 6 items above with the fixes described in the source backlog.
2. The qa-plan-orchestrator vitest suite (`npm test` in `skills/qa-plan-orchestrator/`) is green after each item lands.
3. A fresh end-to-end qa-plan-orchestrator run for BCED-4819 reaches `PHASE_7_COMPLETE` without any operator draft edits (the user's downstream goal — verified in the autodev caller's follow-up step, NOT inside an autodev item).

## Phase notes

- Items are ordered by the "Suggested fix order" in the source backlog: 1 unblocks 2/4, 2 and 4 unblock 5, 5 enables 6.
- Items 001-004 are pure logic / prompt changes — vitest is the only verification surface. `gstack-qa` is not applicable (no webapp); QA phase reduces to a vitest run + adversarial sanity check.
- Items 005 and 006 add orchestrator behavior — QA needs to spawn-and-observe a dry-run or unit-test the retry path.
