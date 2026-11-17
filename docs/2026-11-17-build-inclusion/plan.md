# Plan: build-inclusion (see SPEC.md)

Branch: `worktree-jiggly-greeting-hammock`. One approval (2026-11-17 chat) covers
all slices.

| # | Slice | Owner | Depends | Verify |
|---|---|---|---|---|
| S1 | Account gate: `--allow-bypass <PREFIX>` (repeatable) + required `--reason`; verdict `allowed-bypass` (exit 0, reason in text and JSON); declared-empty `<PREFIX>_PASS=` = blank password (absent key still missing). Doc in strategy-test SKILL.md. | coordinator | — | `npx vitest run lib/strategy-test/tests/accountGate*.test.mjs lib/strategy-test/tests/strategy-test-account-gate.test.mjs` |
| S2 | `skills/build-inclusion` per SPEC (`check`, `upgrade`), pure core + I/O edges + CLI smoke | implementer (isolated worktree) | — | `npx vitest run skills/build-inclusion`; live `check` on the five tickets |
| S3 | Remove `skills/fix-tracker`, `fix-confirmation` containment (`scripts/containment.mjs`, `scripts/lib/domains/containment/`, `scripts/test/domains/containment/`, `references/contracts/containment.md`), live references (tests' skill lists, bats, `.env.example`, `.gitignore`, comments), ADR superseding 0011 | implementer | — | `grep -rn fix-tracker` only in historical docs/CHANGELOG; `npm test` no new failures vs baseline |
| S4 | strategy-test `issue-confirmation.md` inclusion step + topic map; mobile-app cross-link; CHANGELOG | coordinator | S1–S3 | read-through; `npm test` |
| S5 | Re-run the five tickets (web lane: 10816, 10645, 6784; iOS lane: 10815; Android lane: 10817). No Jira writes. | runner subagents | S1 | evidence under `~/Work/qa-runs/<ticket>/` |
| S6 | Review: code-reviewer over S1–S4 diff | reviewer | S1–S4 | findings resolved |
