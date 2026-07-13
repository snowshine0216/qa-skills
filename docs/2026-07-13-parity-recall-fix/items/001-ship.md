PR: https://github.com/xuyin_mstr/qa-skills/pull/326
Mode: A
Branch: claude/parity-recall-fix-001
Base: autodev/parity-recall-fix-feature
Title: v0.15.33.0 feat(qa-plan-orchestrator): parity capability-matrix knowledge lane (001)

Ship tool: /ship (16-step workflow), 2026-07-13.
Tests at ship time: full suite green from worktree root — 664 files / 6339 tests
(2 known pre-existing vitest worker-RPC "Timeout calling onTaskUpdate" noise messages, not failures).
Version bump: 0.15.32.8 → 0.15.33.0 (repo 4-segment convention: feature bumps 3rd segment —
auto-picked per established history, e.g. structural-coverage v0.15.32.0; documented judgment call).
CHANGELOG + TODOS.md updated in the bump commit.
Step-9 review initially returned BREAKS → 3 fix rounds (16 findings total: 4 blockers, 6 important,
5 accepted residuals recorded, 1 pre-existing race mitigated) — see items/001-ship-blocked.md and
items/001-review.md. Final adversarial verdict: fixes verified closed, residuals RISKS-level only.
