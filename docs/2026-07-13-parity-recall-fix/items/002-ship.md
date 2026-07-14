PR: https://github.com/xuyin_mstr/qa-skills/pull/327
Mode: A
Branch: claude/parity-recall-fix-002
Base: autodev/parity-recall-fix-feature
Title: v0.15.33.1 feat(qa-plan-orchestrator): mechanical spine-completeness contract (002)

Ship tool: /ship (16-step workflow), 2026-07-13.
Tests at ship time: full vitest 667 files / 6401 tests, 0 failed; bash suites 75/75 + 13/13.
(One earlier full-suite run had a single flake attributed to the documented pre-existing
[vitest-worker] onTaskUpdate unhandled-error noise; 3 same-code runs fully green.)
Version bump: 0.15.33.0 → 0.15.33.1 (4th segment — same feature family as item 001).
Step-9 review initially BREAKS → 2 fix rounds (10 findings + 1 nit; all fixed or recorded) —
see items/002-ship-blocked.md and items/002-review.md. Final adversarial verdict: CLEAN.
