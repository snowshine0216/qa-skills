PR: https://github.com/xuyin_mstr/qa-skills/pull/328
Mode: A
Branch: claude/parity-recall-fix-003
Base: autodev/parity-recall-fix-feature
Title: v0.15.33.2 feat(qa-plan-orchestrator): generate-all-then-compress pipeline inversion (003)

Ship tool: /ship (16-step workflow), 2026-07-13.
Tests at ship time: full vitest 681 files / 6514 tests 0 failed; bash 83/83; flag-off byte-identity
snapshot 17/17 green. (Known pre-existing [vitest-worker] onTaskUpdate noise tolerated.)
Version bump: 0.15.33.1 → 0.15.33.2.
Step-9 review initially BREAKS → 2 fix rounds (17 findings total: 4 P0 + 5 P1 + 2 P2 round 1;
3 P1 + 1 P2 + 2 notes round 2; 2 accepted-by-design). Final adversarial verdict: CLEAN
(2 P2 residuals recorded). See items/003-ship-blocked.md + items/003-review.md.
