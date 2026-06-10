PR: https://github.com/xuyin_mstr/qa-skills/pull/263
Mode: A
Branch: claude/qa-browser-sessions-scheduler-001
Base: autodev/qa-browser-sessions-scheduler-feature
Title: feat(qa-browser-test): Phase 1 sessions + scheduler + executor wiring + live adapter (Plan C) (001)

## Ship summary
- Tool: `/ship` (orchestrator-driven, autodev override: base = feature branch, not main).
- Full vitest suite green at push: 493 files, 4917 tests (Node 22). No regressions to the 4854 baseline (+63 Plan C tests).
- Version bumped: VERSION 0.15.15.0 → 0.15.16.0; CHANGELOG.md + TODOS.md updated.
- Steps 8+9 review captured inline → items/001-review.md (initial FAIL: 1 latent + 2 nits; latent + 1 nit fixed pre-push in commit 5b026bce; 1 nit accepted-by-spec → Verdict: PASS-WITH-NITS).
- Review fixes committed: 5b026bce (thread parallel flag + drop non-error console signals); release metadata 5dde5ad4.
