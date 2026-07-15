Verdict: PASS

Re-review of fix commit `8b0c5422` ("harden coverage firewall + audit boundary test") on branch `autodev/parity-recall-residual-followup`, against the five findings in the original FAIL review. All five are resolved; no fix introduced a new defect. The two blockers were re-verified by direct experiment, not just by reading the diff. Targeted suites and the full package suite are green.

## Test evidence

- Targeted: `npx vitest run test/scopeAudit.test.mjs test/coverageRepair.cli.test.mjs test/coverageRoundLedger.test.mjs` → **3 files / 53 tests pass**.
- Full package: `npx vitest run` in `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2` → **47 files / 465 tests pass** (was 46/457; +1 file `coverageRepair.cli.test.mjs`, +8 tests). The stray `rg: skills/qa-plan-orchestrator/prompts: No such file or directory` stderr line that the old shell-out emitted on every run is now gone — corroborating the no-op shell-out was removed.

## Fixes verified

### Finding 1 (BLOCKER) — firewall boundary test was a silent no-op → RESOLVED
The `rg` shell-out with a bare `catch { output = '' }` is gone. It is replaced by a pure-JS recursive scanner (`test/helpers/forbiddenRefScanner.mjs`) that returns every `path:line` match it finds — never swallows one — plus two guard tests: a **positive control** (injects `scopeAuditValidator` into a temp file and asserts the scanner returns exactly one hit) and a **missing-directory test** (passes `[missingDir, tmpDir]` and asserts the nonexistent dir is skipped without masking the real match). The scanner's `isDirectory()` guard skips nonexistent dirs by returning `false`, so a missing `prompts/` can no longer turn a real match into a false pass.

**Independently reproduced (not inferred):** I planted `skills/qa-plan-orchestrator/scripts/lib/__firewall_probe__.mjs` containing `import scopeAuditValidator from BCIN-8337.scope-audit`, then ran the production-scan test — it **FAILED** with the exact planted `path:line` in the diff (`expect([...]).toEqual([])`). I removed the probe and re-ran — **PASS**, and `git status` shows the working tree clean under `scripts/lib/`. The test can now genuinely fail on a real production import of the audit. The scan pattern is `/BCIN-8337\.scope-audit|scopeAuditValidator/`, correctly requiring the literal `.scope-audit` suffix so ordinary `BCIN-8337` mentions in `knowledge/` don't false-positive (confirmed: the real production scan returns `[]`).

### Finding 2 (BLOCKER) — round-2 `validated:true` was a self-asserted rubber stamp → RESOLVED
`runOpen` no longer stamps `{ path, validated: true }` blindly. It calls a new `validatedTelemetryRef(flags)` that: (a) requires `--spine-ids` when `--telemetry` is given (throws otherwise), (b) reads the actual telemetry file's bytes, (c) runs the real `validateTelemetry(telemetry, { spineDimensionIds })`, and (d) **throws before any context or ledger file is written** if the content is invalid — so `validated: true` is now the *result* of a content check, not a literal. New subprocess regression tests (`test/coverageRepair.cli.test.mjs`, no mocking of the module under test) prove all three legs: a properly sanitized file opens the round with `validated:true`; a file with an extra free-form key (`note`) is rejected (`failed content validation`, exit ≠ 0, **no context file, no second ledger row**); and a file with a non-spine `dimension_id` is likewise rejected fail-closed. I confirmed no regression for round 1: `--telemetry` is absent there so `validatedTelemetryRef` returns null, and a stray `--telemetry` on round 1 still fails closed via `validateTelemetryField`'s "must be null for round 1".

### Finding 3 (LATENT) — ledger retry-idempotence defeated by wall-clock `started_at` → RESOLVED
`canonicalRow` (all 11 keys) is replaced by `roundIdentity`, which compares only the six identity keys `['round','kind','context_path','context_sha256','telemetry_path','telemetry_sha256']` — deliberately excluding `started_at`/`finished_at`/score fields. The retry check is now `roundIdentity(existingOpen) === roundIdentity(row)`; because `round` is inside the identity, this is equivalent to the old same-round check while tolerating a differing wall-clock `started_at`. Two new tests confirm both directions: a retry differing only in `started_at` is a no-op returning the unchanged ledger; a same-round row with a different `context_sha256` (even with a different `started_at`) still throws `LedgerError`. A different-round retry against an open row still throws (identity differs on `round`).

### Finding 4 (NIT) — stale `verdict_counts` comment → RESOLVED
The comment above `trialSummaryRow` in `lib/calibrationDiagnostic.mjs` now correctly states the four counts tally "every expected leaf that has a non-absent file for this trial" and that they "do NOT always sum to expectedLeaves.length" for an absent-file leaf, pointing the reader to `isPartial` as the real aggregate-suppression mechanism. Matches the actual behavior and the existing partial-trial tests. Comment-only change; no logic touched.

### Finding 5 (NIT) — duplicated, weaker atomic writer → RESOLVED
`coverageRepair.mjs` now imports `writeJsonAtomicSync` from `lib/json-io.mjs` (the repo's shared writer) and its local `writeJSONAtomic` is a thin wrapper over it; the hand-rolled temp+rename (which lacked `fsync`) and its now-unused imports (`writeFileSync`, `renameSync`, `mkdirSync`, `randomBytes`, `dirname`) are removed. I verified byte-for-byte output equivalence: the shared writer's `formatJson` emits `${JSON.stringify(value, null, 2)}\n` — identical to the replaced local format — and adds an `fsync` before rename (strictly more durable). No dangling references to the removed imports remain (`node --check` passes). The remaining single-writer-not-CAS concurrency limitation is now documented inline with an explicit reference to the review finding and the design's sequential-rounds rationale — an honest, scoped acknowledgment rather than a silent gap.

## Residual nits

None that rise to actionable. Two observations, both acceptable as-is:
- `validatedTelemetryRef` runs `validateTelemetry` without `expectedTotalCount`, so it does not re-check reconciliation against the 96-leaf golden total at open time. This is fine: schema-exactness, source-spine dimension-id membership, and per-row count consistency (the actual firewall concerns — non-allowlisted keys, non-spine ids, free-form fields) are all enforced; the golden-total cross-check is an evaluator-lane concern the round-2 boundary is not required to duplicate.
- `scanForForbiddenRefs` recursively reads the entire `knowledge/` tree on every test run; negligible cost here (full suite 2.27s) and correctness-preferring over a globbed shell-out.

## Previously verified-correct (unchanged by this fix commit)

The three-trial trust state machine (`calibrationReplay.mjs`), the canonical judge-execution identity (`judgeDispatchReceipt.mjs`), and the four adjudicated "known deviations" (`contract_valid` folding cross-trial equality; calibration-JSON digest over the loaded object minus `key`; `malformed_result_file` folded into the `malformed_verdict` bucket; the diagnostic never mutating a trust field) were traced exhaustively in the first review and found correct. This fix commit does not touch those files, so those conclusions stand.
