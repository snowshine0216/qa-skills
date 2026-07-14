PR: https://github.com/xuyin_mstr/qa-skills/pull/329
Mode: A
Branch: claude/parity-recall-fix-004
Base: autodev/parity-recall-fix-feature
Title: v0.15.33.3 feat(benchmarks): deterministic oracle credit + split recall (004)

Ship tool: /ship (16-step workflow), 2026-07-13.
Tests at ship time: golden-oracle suite 112/112; full vitest 683 files / 6568 tests 0 failed;
bats 83/83; cleanup 13/13. Version bump: 0.15.33.2 → 0.15.33.3.
Step-9 review: BREAKS → 1 fix round (3 scoring P0s + P1 + 2 hardening notes, all
execution-verified fixed; 1 accepted-by-design with ADR 0022 documentation + orchestrator-applied
honesty clarification on the phase-6 bound). Final adversarial verdict: CLEAN (3 P2 fail-loud
residuals recorded). See items/004-ship-blocked.md + items/004-review.md.
