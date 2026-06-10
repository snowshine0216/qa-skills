# 001-spec (inferred from plan)

Goal: Build the pure detection + product-defect core for qa-browser-test's C3 error channel — normalized error-signal identity, product-defect schema/validator, deterministic fingerprint + evidence redaction, cross-channel dedup, expected-failure allowlist, intermittency classification, and a JSONL store — as pure, unit-tested ESM modules with no browser or parallelism dependency.

Acceptance criteria:
  - Full module suite is green: `npx vitest run` over the five new test files passes (25 tests across `errorSignal`, `productDefect`, `defectFingerprint`, `errorChannel`, `productDefectStore`).
  - `signalKey` collapses console + network reports of the same `url`+`status` to one key, normalizes query-string order and trailing slashes, distinguishes different statuses on the same url, and keys console-only errors by normalized message (Task 1: 4 tests PASS).
  - `validateProductDefect` enforces required fields, the severity enum, and a non-empty fingerprint, defaults `triage_state` to `new`, rejects an invalid explicit `triage_state`, and exposes `SEVERITIES`/`TRIAGE_STATES` (Task 2: 6 tests PASS).
  - `computeFingerprint` is deterministic, ignores signal `ts`, varies with `operation`, and incorporates `invId` when present; `redactEvidence` strips password query params, internal lab hostnames (→ `[REDACTED_HOST]`), and bearer/session tokens while leaving benign text unchanged (Task 3: 8 tests PASS).
  - `dedupeSignals` collapses cross-channel duplicates into one representative (earliest `ts`), tallying `occurrences` and the set of `channels`; `applyAllowlist` suppresses only per-entry-scoped matches with an auditable `suppressed` log (matched rule + raw signal) and keeps unknown signals (Task 4: 4 tests PASS).
  - `classifyIntermittency` marks an all-attempts failure `stable` with confidence 1, marks a partial failure an intermittent candidate with the correct confidence ratio (retained, not dropped), and returns `[]` when no attempt produced a signal (Task 5: errorChannel suite 7 tests PASS).
  - `appendDefect` validates before writing (throws and writes nothing on an invalid record), creates the file/dir as needed; `readDefects` returns `[]` for a missing file and round-trips appended JSONL records with `triage_state` defaulted (Task 6: 3 tests PASS).
  - Each of the six tasks is committed with its plan-specified commit message; no unfinished `- [ ]` steps remain.

Constraints: Base branch `main` is protected — land via feature-branch PR, never a direct main merge (no opt-in given). All modules pure except `productDefectStore.mjs` (the single I/O edge); Node 22+ ESM (`.mjs`), vitest, `node:crypto` + `node:fs/promises` only — no external deps. Scope stops at the detection boundary: no browser, no parallelism, no executor wiring (those are sibling Plans B/C/D).
