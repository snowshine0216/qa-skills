PR: https://github.com/xuyin_mstr/qa-skills/pull/323
Mode: A
Branch: claude/oracle-recall-refine-gate-003
Base: autodev/oracle-recall-refine-gate-feature
Title: feat(qa-plan-orchestrator,qa-browser-test): Iterates grammar chain (003)

## Ship record
- Base overridden to the feature branch (not `main`).
- Version bumped 0.15.32.5 → 0.15.32.6; CHANGELOG entry added.
- Steps 8+9 review: PASS-WITH-NITS. Round 0 found 1 latent (duplicate-title last-write-wins in per-value proof) + 2 nits → fix round 1 (858f16ea, 96bf3b51) → re-review PASS-WITH-NITS (edba723a). Remaining nit: String.includes substring (accepted trade-off, spec Q5). See items/003-review.md.
- Test gate: qa-plan-orchestrator 197/1579, qa-browser-test 123/1552 green (repo root).
