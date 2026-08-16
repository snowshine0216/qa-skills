# Task 6 report — Stage 2 repository-gate repair

## Outcome

Repaired only the Stage 2 repository-gate regressions. Ordinary phase 3/4a/4b/5a/5b/6 prompts again match the committed byte snapshots, the edited QPO modules and functions are below their ratchet limits, and the trace baseline records the intentional frozen phase-adapter emitter.

## RED

The initial focused command was:

```text
npx vitest run skills/qa-plan-orchestrator/scripts/test/phaseDescriptions/phaseDescriptions.byteIdentical.test.mjs test-support/tests/qpoRatchetCloseBatch.test.mjs test-support/tests/qpoRatchetGate.test.mjs test-support/tests/traceRatchetGate.test.mjs
```

It failed with exactly 11 tests:

- six byte-identical snapshots showed one extra blank line before `- Return the written artifact paths`;
- five new oversized modules and three new oversized functions were reported, producing five unassigned violations;
- the trace baseline was missing the intentional `frozenEvidence/phaseAdapters.mjs` emitter.

No snapshots, QPO assignments, or QPO size baselines were updated.

## GREEN

- Focused prompt regression: 23/23 passed across the byte-identical, phase-task, and phase-agent tests.
- Focused refactor behavior: 138/138 passed across phase 0, prompt construction, spawn, workflow-state round trip, and XF reservoir resolution.
- QPO ratchets: 29/29 passed across `qpoRatchetCloseBatch` and `qpoRatchetGate`, including real-tree subprocess checks.
- Trace ratchet: updated only through `npm run ratchet:trace -- --update`; the command reported one resolved entry, and `traceRatchetGate` passed 7/7.
- Stage 2 A1: 8 files, 52/52 tests passed.
- Stage 2 A2: 72 files, 623/623 tests passed.
- `git diff --check`: passed.

## Files

- `skills/qa-plan-orchestrator/scripts/lib/phase0/runPhase0.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/phase0/phase0BacktestProviders.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/phase0/wikiKnowledgeRetrieval.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phaseTaskPrompt.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/frozenSupplementalPrompt.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phaseAgentBuilders.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/spawn/runSpawnPhase.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/workflowState/runStateIO.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/xfAudit/resolveXfReservoir.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/xfAudit/xfReservoirRetrieval.mjs`
- `test-support/trace-ratchet/baseline.json`
- `.superpowers/sdd/2026-08-08-qpo-frozen-evidence-backtest/task-6-report.md`

## Commit

This report is committed with `fix(qpo): repair Stage 2 repository gates`.

## Concerns

None. The extraction preserves the existing public imports, normal/frozen behavior suites pass, and the trace baseline delta contains only the reviewed phase-adapter emitter.

## Fix round 1 — frozen supplemental prompt spacing

Review found that the normal-mode blank-line fix also collapsed the established frozen-mode separators. Added exact assertions at the supplemental helper, ordinary phase-task builder, and review-agent builder boundaries.

RED: the two focused prompt files failed 3 tests because the helper returned one leading newline and no trailing newline, yielding no blank line before the frozen block or before `Return…`.

GREEN:

- focused helper/task/review plus normal byte snapshots: 25/25 passed;
- full prompt-drafting and frozen-evidence suites: 45 files, 391/391 passed;
- QPO close-batch/gate and trace ratchets: 36/36 passed;
- `git diff --check`: passed.

The helper now emits exactly two leading newlines and one trailing newline. Interpolation therefore preserves one blank line on each side only when frozen supplemental instructions exist; an absent block remains the empty string, so ordinary snapshots are unchanged.

Fix-round commit: `fix(qpo): preserve frozen prompt spacing`.
