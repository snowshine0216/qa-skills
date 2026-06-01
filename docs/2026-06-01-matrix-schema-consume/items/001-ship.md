PR: https://github.com/xuyin_mstr/qa-skills/pull/240
Mode: A
Branch: claude/matrix-schema-consume-001
Base: autodev/matrix-schema-consume-feature
Title: v0.15.13.0 feat(qa-browser-test): consume sub-object-v1 matrix schema (001)

## Notes
- /ship driven by the orchestrator. Steps 8+9 review captured inline → items/001-review.md (PASS-WITH-NITS; 3 P0 + 6 P1 fixed pre-push, 14 regression tests).
- Version bumped 0.15.12.0 → 0.15.13.0 (feature segment, repo convention; non-breaking, additive behind isSubObjectV1()). CHANGELOG + TODOS updated.
- Tests: qa-browser-test 919 passed. 6 pre-existing fix-script-failure failures noted (out of scope, unchanged by this branch).
