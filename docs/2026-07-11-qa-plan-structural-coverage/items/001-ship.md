PR: https://github.com/xuyin_mstr/qa-skills/pull/317
Mode: A
Branch: claude/qa-plan-structural-coverage-001
Base: spec/qa-plan-orchestrator-structural-coverage
Title: feat(qa-plan-orchestrator): structural coverage, dedup, and refine pipeline (001)

Ship tool: /ship (16-step workflow, completed 2026-07-12)
Version bump: 0.15.31.14 → 0.15.32.0 (feature ship, 3rd-segment per repo convention)
CHANGELOG: v0.15.32.0 section added. TODOS.md: live golden-oracle acceptance followup tracked.
Tests at ship: full repo npm test green except 2 pre-existing xfCorpusHealth failures (base-branch corpus data, stash-verified); bats 75/75; cleanup 13/13.
Ship-phase fix commits: 2ec6bed8 (step-8 P0+3×P1), da4dc098 (step-9 2×P0+P1).
