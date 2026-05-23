# PR Review — Item 004: `content_hash` invariant verification + contingent guard

Verdict: PASS

**PR:** https://github.com/xuyin_mstr/qa-skills/pull/216
**Title:** test(strategy-knowledge): lock content_hash invariant via grep evidence + defensive tests (004)
**Reviewer:** /code-review skill (manual diff review via gh CLI — source control connector not available)
**Review date:** 2026-05-22
**Diff scope:** 389 additions, 0 deletions. Zero production code change.

---

## Code Review: PR #216

### Summary

Pure tests-and-docs PR. Zero production source change in `catalogBuilder.mjs` (diff is empty — verified by `git diff autodev/xf-stage-a-cleanup-feature...HEAD`). The PR adds 4 real-corpus invariant tests, 1 additive coercion-contract assertion, a 250-line durable grep evidence artifact, and pipeline artifact docs (`004-drift.md`, `004-review.md`, `004-ship.md`). All 241 tests pass.

### Critical Issues

None.

### Suggestions (nits only)

| # | File | Line | Suggestion | Category | Classification |
|---|------|------|------------|----------|----------------|
| N1 | `catalogBuilder.invariant.test.mjs` | 51 | The comment on the additive assertion (`AC-T-6 (004): coercion contract pinned — raw typo MUST NOT pass through to catalog entry`) is clear and useful, but the `not.toBe` assertion is technically redundant: the preceding `toBe('cross_functional')` already proves the value cannot be `'not_a_real_type'`. Both assertions are semantically correct and the redundancy is intentional (documents intent explicitly), so this is informational-only — no change required. | Maintainability | Informational nit (PASS-WITH-NITS) |
| N2 | `catalogBuilder.invariant.test.mjs` | 37 | The `describe` label includes the skip reason string in the success path (empty string). This means the title when NOT skipped is `catalogBuilder — real-corpus invariants (AC-T-2..5)` with a trailing space from `${skipReason}`. The trailing space does not affect test execution but is a minor cosmetic inconsistency. Easily fixed by conditionally omitting the interpolation: `` `catalogBuilder — real-corpus invariants (AC-T-2..5)${skipReason ? ` — ${skipReason}` : ''}` `` — but current behavior is fully acceptable. | Style | Informational nit (PASS-WITH-NITS) |

### What Looks Good

- **Path resolution via `import.meta.url`:** correct 5-level traversal resolves to repo root regardless of invocation context (`npm test` from repo root vs `cd skills/strategy-knowledge && npm test`). Verified by running the expression — output matches expected repo root.
- **Missing-dir skip path:** `describe.skip` guard on `existsSync(knowledgeDir)` is clean and handles stripped CI clones without false failures. Pattern is idiomatic for vitest.
- **Test separation:** new `catalogBuilder.invariant.test.mjs` file is correctly isolated from the temp-dir fixture tests in `catalogBuilder.test.mjs`. The `.invariant.` infix is operationally meaningful per the spec.
- **AC-T-3 precision:** explicitly limits the `_*.md` scan to `domain/` and `operational/`, skipping `cross_functional/` — the one subdir where the filter is intentionally operating. The in-code comment explains the exemption clearly.
- **AC-T-4 count assertion (`>= 1`):** avoids coupling the test to the current article count (10) so future article additions don't churn this test.
- **AC-T-5 shape assertion (`/^[a-f0-9]{32}$/`):** pins the algorithm shape without pinning the value — the right level of contract.
- **AC-T-6 additive assertion:** the `not.toBe('not_a_real_type')` complements the `toBe('cross_functional')` with explicit intent documentation. Redundant but load-bearing as documentation of the coercion contract.
- **Grep evidence file:** 250 lines, human-readable, cites both source-line references (`catalogBuilder.mjs:30` and `:74`), reproducible commands, clear section headers and interpretation trailers. Satisfies AC-EV-1..4.
- **Zero new dependencies:** `package.json` unchanged.
- **FP discipline:** `const`-only, no mutable globals, no class mutations. Consistent with repo CLAUDE.md.

### Verdict

**Approve.** 0 critical issues, 0 blocking suggestions. Two informational nits (both PASS-WITH-NITS) — neither requires action before merge. The PR is a correct, well-documented, and future-stable tests+docs-only contribution.

---

## Findings classification

- **Critical (P0):** 0
- **Blocking (P1):** 0
- **Informational nits (PASS-WITH-NITS):** 2 (N1, N2)
- **Positive observations:** 9

Overall: **PASS-WITH-NITS** (nits are informational; merge is unblocked).
