# Spec — Item 003: `safeReservoirRetrieve` no longer silently swallows errors

**Run:** 2026-05-22-xf-stage-a-cleanup
**Skill affected:** `qa-plan-orchestrator`
**Source issue:** [#212](https://github.com/xuyin_mstr/qa-skills/issues/212), priority tier 3 ("safeReservoirRetrieve error surfacing")
**Root-cause site:**
- `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` — function `safeReservoirRetrieve` (post-item-002 main: lines ~170-184) AND its `'unavailable'` consumer at `emitEmptyReservoir` (post-item-002: lines ~140-168)

---

## Goal

Stop network timeouts, malformed wiki articles on disk, missing-knowledge-dir, and programming bugs (`TypeError`, `ReferenceError`) from all collapsing into the same `status: 'unavailable'` → "empty reservoir" path. That collapse currently produces an `xf_audit.json` that is byte-identical to "the reservoir exists but had zero matching patterns" — operators cannot tell a real outage apart from a true zero-match.

After this fix:
1. Retrieval failures are **categorized** (`TIMEOUT | PARSE_ERROR | MISSING | PROGRAMMING_ERROR`) with the original error message preserved for diagnostics.
2. `xf_audit.json` gains a `reservoir_status: 'ok' | 'empty' | 'failed'` field plus a `reservoir_failure?: { category, message, source }` populated only on `'failed'`.
3. Failures are surfaced to **stderr** by default (`[phase4.5] reservoir retrieval failed (category=<CATEGORY>): <message>`).
4. The phase **continues** by default (best-effort audit semantics preserved) — operators see the failure but the pipeline does not halt.
5. An explicit opt-in env var `FQPO_XF_RESERVOIR_OPTIONAL=1` preserves the pre-fix degrade-silently behavior (category-less, no stderr warning, `reservoir_status` reported as `'empty'` not `'failed'`).

The fix is purely about **observability**. No new dispatch, no new LLM call, no draft-content change. The auditor's downstream behavior on a failed-retrieval run is identical to its behavior on a true-zero-match run (zero verdicts, "Patterns evaluated: 0" rendered) — operators rely on `xf_audit.json.reservoir_status` to distinguish the two post-hoc.

---

## Acceptance criteria

All criteria are independently verifiable. New tests live in `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reservoirFailure.test.mjs` (new file) plus a pure-function unit test file `skills/qa-plan-orchestrator/scripts/test/xfReservoirCategorize.test.mjs` (new file).

### Error categorization (pure function)

- **AC-CAT-1 (categorizer is a pure function).** A new export `categorizeReservoirFailure(err)` lives in `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` (or, if file grows past 200 LOC, extracted into a sibling module `xfReservoirCategorize.mjs`). Signature: `(err: Error | unknown) => { category: 'TIMEOUT' | 'PARSE_ERROR' | 'MISSING' | 'PROGRAMMING_ERROR', message: string }`. No fs, no env reads, no I/O — deterministic input→output.

- **AC-CAT-2 (TIMEOUT detection).** The categorizer returns `category: 'TIMEOUT'` when ANY of these match:
  - `err.code === 'ETIMEDOUT'`
  - `err.code === 'ECONNRESET'` OR `err.code === 'ECONNABORTED'` (transport-level dropouts are functionally a timeout from the caller's perspective)
  - `err.name === 'AbortError'` (AbortController-driven cancellation)
  - `/timeout/i.test(String(err && err.message))`
  Verified by 4 unit-test cases, one per branch.

- **AC-CAT-3 (PARSE_ERROR detection).** Returns `category: 'PARSE_ERROR'` when `err instanceof SyntaxError` OR `/JSON\.parse|Unexpected token|malformed|invalid YAML|invalid frontmatter/i.test(err.message)`. Covers JSON.parse failures bubbling from `wikiRetrieval.retrieve`, malformed front-matter from a wiki article on disk, and YAML-shape errors. Verified by 3 unit-test cases (synthetic SyntaxError, JSON.parse on `'not-json'`, and a string-match fallback for an Error whose constructor is generic but whose message starts with `'malformed'`).

- **AC-CAT-4 (MISSING detection).** Returns `category: 'MISSING'` when `err.code === 'ENOENT'`. This branch is intentionally narrow — `loadRelevantKnowledge` already handles the "knowledge dir absent at startup" case by returning `{ status: 'unavailable' }` without throwing, so an ENOENT bubbling up from inside `retrieve` indicates a race (catalog deleted mid-run) or a misconfigured article path. Categorized but does NOT block the phase; mid-run filesystem churn is operationally a "go check why the knowledge dir is shifting" signal, not a hard fail.

- **AC-CAT-5 (PROGRAMMING_ERROR detection — explicit branches).** Returns `category: 'PROGRAMMING_ERROR'` when `err instanceof TypeError` OR `err instanceof ReferenceError` OR `err instanceof RangeError`. Three explicit unit-test cases.

- **AC-CAT-6 (PROGRAMMING_ERROR fallback).** Any error that does not match AC-CAT-2..5 also returns `category: 'PROGRAMMING_ERROR'` (it's the catch-all). Includes generic `new Error('something weird')` with no code/name/message hits. Verified by one fallback unit-test case. Rationale: an unclassifiable error is a code path the categorizer's author did not anticipate — that's literally the definition of a programming error from the caller's perspective. Better to surface it loudly than to invent a new category.

- **AC-CAT-7 (message preservation).** The returned `message` field is `String(err && err.message) || String(err) || '<no message>'`. Falsy-message handling: if `err.message` is empty string, fall through to `String(err)`; if `err` itself is `null` or `undefined`, return `'<no message>'`. Verified by 3 unit-test cases (normal message, empty message, null error).

- **AC-CAT-8 (no stack-trace leak).** The categorizer's return value does NOT include `err.stack`, `err.fileName`, or any path-shaped data. Stack traces stay in stderr (where they help debugging) and are NOT serialized into `xf_audit.json` (where they would leak host paths into a committable artifact). Verified by an assertion that `Object.keys(categorizeReservoirFailure(someErr))` is exactly `['category', 'message']`.

### `safeReservoirRetrieve` rewiring

- **AC-SRR-1 (failure path returns full failure record).** `safeReservoirRetrieve(loadRelevantKnowledge, featureKeywordBag)` is rewritten such that its catch block calls `categorizeReservoirFailure(err)` and returns `{ articles: [], rejectedArticles: [], warnings: [`retrieval threw (${categorized.category}): ${categorized.message}`], status: 'failed', failure: { category, message, source: 'retrieve_threw' } }`. The pre-fix shape `{ status: 'unavailable' }` is replaced — `'unavailable'` is renamed to `'failed'` for retrieval-threw cases. (See AC-SRR-3 for the case where `loadRelevantKnowledge` returns `status:'unavailable'` without throwing.)

- **AC-SRR-2 (stderr warning by default).** When the catch block fires AND `FQPO_XF_RESERVOIR_OPTIONAL` is NOT set to `'1'` or `'true'`, `safeReservoirRetrieve` writes one line to `process.stderr`:
  ```
  [phase4.5] reservoir retrieval failed (category=<CATEGORY>): <message>
  ```
  Format is exact (single line, `[phase4.5]` prefix, `category=` literal). The `<message>` is the categorized message (AC-CAT-7), NOT the stack trace. The stack trace is also written to stderr on a second line, prefixed `[phase4.5] stack:`, ONLY when `process.env.DEBUG` is truthy — keeps normal-mode stderr scannable.

- **AC-SRR-3 (lift `unavailable` returns into `'failed'` status).** When `loadRelevantKnowledge` returns `{ status: 'unavailable', warnings: [...] }` WITHOUT throwing, `safeReservoirRetrieve` translates that into `{ articles: [], ..., status: 'failed', failure: { category: 'MISSING', message: warnings[0] || 'knowledge dir unavailable', source: 'retrieval_returned_unavailable' } }`. The `source` field distinguishes the two failure shapes (threw vs returned-unavailable) for post-hoc debugging. The category is `MISSING` because `loadRelevantKnowledge` only returns `'unavailable'` when the knowledge dir or catalog is absent — that maps cleanly to the MISSING category.

- **AC-SRR-4 (success path unchanged).** When `loadRelevantKnowledge` returns `{ status: 'ok' | 'degraded', articles: [...] }`, `safeReservoirRetrieve` returns the result unchanged (it passes through). No `failure` field. `status` is either `'ok'` or whatever the retrieval returned. Verified by an existing-style test asserting the existing empty-but-ok happy path still works.

- **AC-SRR-5 (FQPO_XF_RESERVOIR_OPTIONAL=1 preserves pre-fix degenerate-empty behavior).** When the env var is set to `'1'` or `'true'` AND the retrieval would otherwise produce `status: 'failed'`, `safeReservoirRetrieve` instead returns `{ articles: [], rejectedArticles: [], warnings, status: 'empty' }` — NO `failure` field, NO stderr warning. The downstream `emitEmptyReservoir` consumer treats this exactly like a true zero-match. This preserves pre-fix behavior for operators who run with the knowledge dir intentionally absent (CI bootstrap, fresh-clone smoke tests). Verified by a test case that sets the env var, throws a synthetic TIMEOUT, and asserts (a) no stderr write, (b) `xf_audit.json.reservoir_status === 'empty'`, (c) no `reservoir_failure` key in the JSON.

### `emitEmptyReservoir` consumer changes

- **AC-EMIT-1 (status='ok' path → status:'empty' in audit JSON).** When `reservoirResult.status === 'ok'` AND `articles.length === 0` (a true zero-match), the function writes `xf_audit.json` with `reservoir_status: 'empty'`. The current pre-fix code writes no `reservoir_status` field on this path; the fix adds the explicit field. Operators reading the JSON can now confirm "yes, retrieval ran cleanly, just no matching patterns."

- **AC-EMIT-2 (status='failed' path → status:'failed' + reservoir_failure).** When `reservoirResult.status === 'failed'`, the function writes `xf_audit.json` with `reservoir_status: 'failed'` AND `reservoir_failure: { category, message, source }` populated from `reservoirResult.failure`. The verdicts array is `[]`, `reservoir_size` is `0`, schema_version is `1` — same as the empty path; the only differentiators are the new fields.

- **AC-EMIT-3 (status='degraded' passes through to ok-shape).** `loadRelevantKnowledge` returns `status: 'degraded'` when the catalog is stale but still queryable (articles may be returned). For the empty-array case, `safeReservoirRetrieve` treats degraded the same as ok — `reservoir_status: 'empty'`. The "degraded" signal is already surfaced through `reservoirResult.warnings` and the audit shape doesn't need a fourth value. Documented as a non-goal extension below.

- **AC-EMIT-4 (telemetry summary unaffected).** `xf_audit_summary.json` content is unchanged. The summary records `reservoir_size`, applied/skipped counts, wall-clock — none of which depend on the failure category. The `xf_audit.json` schema delta is the only artifact change.

### Schema delta — `xf_audit.json`

- **AC-SCH-1 (new field `reservoir_status`, required when reservoir_size === 0).** Schema_version stays at `1` (this is an additive, backward-compatible field). Pre-fix consumers ignoring unknown fields continue to work; pre-fix consumers expecting `reservoir_status: 'unavailable'` are updated to `'failed'` per AC-EMIT-2. When `reservoir_size > 0`, `reservoir_status` is `'ok'` (or omitted — see AC-SCH-3 for the choice).

- **AC-SCH-2 (new optional field `reservoir_failure`).** Shape: `{ category: 'TIMEOUT' | 'PARSE_ERROR' | 'MISSING' | 'PROGRAMMING_ERROR', message: string, source: 'retrieve_threw' | 'retrieval_returned_unavailable' }`. Populated ONLY when `reservoir_status === 'failed'`. Absent on `'ok'` and `'empty'` paths. JSON Schema fragment documented in the implementation as a code comment above `emitEmptyReservoir`.

- **AC-SCH-3 (status always present, even on the success path).** `reservoir_status: 'ok'` is written on ALL successful runs, not omitted. Rationale: a consumer reading the JSON should not have to distinguish "field absent → ok" from "field absent → pre-schema-delta artifact" — explicit-always is clearer than implicit-on-success. The `applyXfAudit`/`renderAuditTable` consumers don't read this field today; only the new test assertions and future operator scripts do.

- **AC-SCH-4 (no schema_version bump).** Strictly additive. Adding optional fields does not break consumers reading the existing `feature_key`, `reservoir_size`, `verdicts[]` shape. Bumping to `schema_version: 2` for an additive change would force a needless migration in `validateAuditShape` and downstream readers.

### Env var semantics

- **AC-ENV-1 (FQPO_XF_RESERVOIR_OPTIONAL unset → fail-loud default).** With the env var unset OR set to `''` / `'0'` / `'false'`, retrieval failures produce: stderr warning (AC-SRR-2), `reservoir_status: 'failed'`, populated `reservoir_failure` (AC-EMIT-2). Phase exit code remains 0 (best-effort posture preserved). The phase still writes the draft, advances state, emits the summary.

- **AC-ENV-2 (FQPO_XF_RESERVOIR_OPTIONAL=1 → restore pre-fix silent-degrade).** With the env var set to `'1'` (case-insensitive: also `'true'`), retrieval failures produce: NO stderr warning, `reservoir_status: 'empty'` (NOT `'failed'`), NO `reservoir_failure` key. Phase exits 0 same as today. This is the explicit knob for operators who want pre-fix behavior — e.g. CI environments where the knowledge dir is intentionally absent and the failure noise would pollute logs.

- **AC-ENV-3 (env parsing matches existing FQPO helpers).** Use `String(env.FQPO_XF_RESERVOIR_OPTIONAL || '').toLowerCase()` and check membership in `new Set(['true', '1'])`, mirroring `isXfAuditEnabled()` in `xfAuditEnv.mjs`. A new helper `isReservoirOptional(env = process.env)` in the same file exports the predicate. Pure function. Verified by 4 unit-test cases (`undefined`, `''`, `'1'`, `'TRUE'`).

- **AC-ENV-4 (no CLI flag in this item).** Unlike `FQPO_XF_AUDIT_ENABLED`, this env var does NOT get a sibling `--reservoir-optional` flag on `run.sh`. The use cases (CI bootstrap, fresh-clone smoke) are env-var-shaped, not interactive. If a future item demands a CLI flag, it adds one. Documented as a non-goal.

- **AC-ENV-5 (interaction with `FQPO_XF_AUDIT_ENABLED=false`).** When XF audit is disabled at the top of `runPhase4_5` (the existing short-circuit at line ~41), `safeReservoirRetrieve` is never called — `FQPO_XF_RESERVOIR_OPTIONAL` is irrelevant. The two env vars are orthogonal. Verified by re-running the existing `runPhase4_5.disabled.test.mjs` unchanged after this fix.

### Tests

- **AC-T-1 (categorizer unit tests).** New file `skills/qa-plan-orchestrator/scripts/test/xfReservoirCategorize.test.mjs`. Test cases:
  1. ETIMEDOUT → TIMEOUT
  2. ECONNRESET → TIMEOUT
  3. AbortError → TIMEOUT
  4. message-contains-`timeout` → TIMEOUT
  5. SyntaxError → PARSE_ERROR
  6. JSON.parse error → PARSE_ERROR
  7. `/malformed/` message → PARSE_ERROR
  8. ENOENT → MISSING
  9. TypeError → PROGRAMMING_ERROR
  10. ReferenceError → PROGRAMMING_ERROR
  11. RangeError → PROGRAMMING_ERROR
  12. generic Error (fallback) → PROGRAMMING_ERROR
  13. null error → PROGRAMMING_ERROR with message `'<no message>'`
  14. Error with empty-string message → PROGRAMMING_ERROR with message from `String(err)`
  15. Result has exactly `{ category, message }` keys (no stack leak)

- **AC-T-2 (integration: each category surfaces via xf_audit.json).** New file `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reservoirFailure.test.mjs`. Mock `loadRelevantKnowledge` via `vi.mock('../../../../lib/wiki-retrieval.mjs', () => ({ loadRelevantKnowledge: vi.fn(...) }))` — same pattern as `runPhase4_5.empty.test.mjs`. Test cases (4):
  - TIMEOUT thrower → assert `xf_audit.json.reservoir_status === 'failed'`, `reservoir_failure.category === 'TIMEOUT'`, `reservoir_failure.source === 'retrieve_threw'`, message preserved.
  - PARSE_ERROR thrower (synthetic SyntaxError) → assert category PARSE_ERROR.
  - PROGRAMMING_ERROR thrower (synthetic TypeError) → assert category PROGRAMMING_ERROR.
  - `loadRelevantKnowledge` returns `{ status: 'unavailable', warnings: ['catalog missing'] }` (does NOT throw) → assert `reservoir_status === 'failed'`, `reservoir_failure.category === 'MISSING'`, `reservoir_failure.source === 'retrieval_returned_unavailable'`.

- **AC-T-3 (stderr capture).** Same test file as AC-T-2. Wrap each failure-path test with a `vi.spyOn(process.stderr, 'write')` and assert it was called with a string matching `/^\[phase4\.5\] reservoir retrieval failed \(category=[A-Z_]+\): /`. Verifies AC-SRR-2.

- **AC-T-4 (env-var opt-in restores silent-degrade).** Same test file. Set `process.env.FQPO_XF_RESERVOIR_OPTIONAL = '1'`. Throw a synthetic TypeError from the mocked retriever. Assert:
  - `vi.spyOn(process.stderr, 'write')` was NOT called.
  - `xf_audit.json.reservoir_status === 'empty'` (NOT `'failed'`).
  - `xf_audit.json` has NO `reservoir_failure` key (`'reservoir_failure' in audit === false`).
  - Phase still completes (`PHASE_4_5_COMPLETE` logged, state advances).

- **AC-T-5 (success path adds reservoir_status: 'ok').** A new assertion in `runPhase4_5.reservoirFailure.test.mjs` (or extend `runPhase4_5.empty.test.mjs` — but the empty test asserts `reservoir_status` ABSENT today; the fix changes that, so it's safer to put the assertion in the new file and explicitly update the empty test's expectation). When `loadRelevantKnowledge` returns 0 articles with `status: 'ok'`, assert `xf_audit.json.reservoir_status === 'empty'` (the zero-match-but-clean case).

- **AC-T-6 (env helper unit tests).** Extend `skills/qa-plan-orchestrator/scripts/test/xfAuditEnv.test.mjs` (if it exists; else create) with 4 cases for `isReservoirOptional`: undefined, '', '1', 'TRUE'.

- **AC-T-7 (existing tests stay green).** All tests below pass unchanged OR get a one-line additive expectation update (called out in AC-T-7a):
  - `runPhase4_5.empty.test.mjs` — AC-T-7a: the `xf_audit.json` shape now includes `reservoir_status: 'empty'` on the empty-but-ok path. The existing assertions `expect(audit.reservoir_size).toBe(0)` and `expect(audit.verdicts).toEqual([])` still pass; ADD one new assertion `expect(audit.reservoir_status).toBe('empty')`. No deletions.
  - `runPhase4_5.disabled.test.mjs` — unchanged.
  - `runPhase4_5.corruptAudit.test.mjs` — unchanged.
  - `runPhase4_5.readOptionalFile.test.mjs` — unchanged.
  - `xfAuditTransformer.schema.test.mjs` — unchanged (`validateAuditShape` reads `reservoir_size`, not `reservoir_status`).
  - `xfAuditSummary.test.mjs` — unchanged.
  - All xfReconciliation tests — unchanged (Phase 5b reconciliation doesn't read `reservoir_status`).

### Cross-cutting

- **AC-X-1 (no schema_version bump).** Per AC-SCH-4. Avoids ripple through `validateAuditShape` and consumer-side migration.

- **AC-X-2 (no new dependencies, no new top-level module).** Categorizer either stays in `runPhase4_5.mjs` (currently ~230 LOC, slightly over the 200-LOC soft target but a single file makes the categorizer's call-site relationship obvious) OR extracts to a sibling `lib/xfReservoirCategorize.mjs`. The implementer chooses based on the post-fix LOC count; both are acceptable.

- **AC-X-3 (does NOT touch `lib/wiki-retrieval.mjs`).** That module's `status: 'unavailable'` contract stays — `safeReservoirRetrieve` is the only place that lifts it to `'failed'`. Rationale: `wiki-retrieval.mjs` is shared across `qa-plan-orchestrator` AND `qa-plan-gap-miner`; changing its return shape would force a sibling fix in gap-miner that is out of scope for this item. The lift happens at the consumer.

- **AC-X-4 (preserves existing `applyXfAudit` / `renderAuditTable` contracts).** Neither downstream consumer reads `reservoir_status` or `reservoir_failure`. The audit table renders "Patterns evaluated: 0" on the failed path identically to the empty path — distinguishability lives in `xf_audit.json`, not in the rendered markdown. If a future item wants to surface the failure in the markdown ("Audit unavailable — retrieval failed (TIMEOUT)"), that's a separate scope.

---

## Non-goals

- **NOT changing `runPhase.mjs:1063-1067` outer catch-and-downgrade for `runPhase5bReconciliation`.** That outer wrapper protects a different invariant (Phase 5b reconciliation as a non-fatal best-effort pass) in a different file. The silent-failure-hunter's note from item 002's review re-routed this here, but on inspection the two are orthogonal: (a) the Phase 5b wrapper catches errors from the entire reconciliation pass, not from one retrieval call; (b) reconciliation has no "reservoir" — it operates on already-emitted audit JSON; (c) the categories that apply to retrieval (TIMEOUT / PARSE_ERROR / MISSING / PROGRAMMING_ERROR) do not map cleanly to the failure space of reconciliation (validation errors, draft-write errors, state-write errors). If the outer wrapper deserves its own silent-error fix, that's a future item with its own categorization scheme. Item 003 scopes strictly to `safeReservoirRetrieve` and its immediate consumer `emitEmptyReservoir`.

- **NOT failing the phase on retrieval failure.** The default behavior is to log + emit the failure into `xf_audit.json` and continue. Best-effort audit semantics are preserved; the phase still produces a draft. Rationale: a hard fail would make `FQPO_XF_AUDIT_ENABLED=true` brittle in any environment where the knowledge dir is not perfectly populated — operators would either disable the flag (defeating the audit) or fight bootstrap noise. The visible-but-continuing posture is the correct default for a Stage A audit feature.

- **NOT adding a CLI flag (`--reservoir-optional` or similar).** Per AC-ENV-4, the use case is environmental, not interactive. Adding a CLI flag means a sibling `run.sh` edit + parser test + help-text update, none of which add value.

- **NOT changing `wiki-retrieval.mjs`.** Per AC-X-3, the shared facade's contract stays. Lift happens at the consumer.

- **NOT bumping `schema_version` of `xf_audit.json`.** Per AC-SCH-4. Strictly additive.

- **NOT surfacing the failure in the rendered audit markdown.** The audit table reads "Patterns evaluated: 0" on both empty-clean and failed paths. If a future item wants a distinct rendering for the failed path, it's a separate scope (touches `renderAuditTable.mjs`, downstream consumer tests).

- **NOT serializing the stack trace into `xf_audit.json`.** Per AC-CAT-8. Stacks live in stderr; they would leak host paths into a committable artifact.

- **NOT exhaustive error-cause taxonomy.** The four categories cover the realistic failure space for `loadRelevantKnowledge`. Adding more (e.g. DISK_FULL, PERMISSION_DENIED) is YAGNI — the catch-all PROGRAMMING_ERROR captures unknown cases with the original message preserved, which is enough to debug from.

- **NOT a fault-injection harness.** The tests inject errors via `vi.mock` on the retriever; no kernel-level or fs-level fault injection. The categorizer is a pure function and is exhaustively unit-tested.

- **NOT retroactively fixing already-emitted `xf_audit.json` files.** Pre-fix artifacts with `reservoir_status: 'unavailable'` remain. The fix prevents new ambiguity; existing files are operator-resolved (rerun the phase if a definitive status is needed).

- **NOT changing `xf_audit_summary.json`.** Per AC-EMIT-4. The summary records counts and wall-clock; it does not depend on the failure category.

---

## Constraints

- **Pure-function discipline.** `categorizeReservoirFailure` is pure. No fs, no env, no process — pattern-matches on the error object and returns a plain `{ category, message }`. Unit-testable without mocks.

- **Env var parsing mirrors existing FQPO helpers.** Reuse the `TRUTHY_VALUES = new Set(['true', '1'])` constant and lower-case String coercion from `xfAuditEnv.mjs`. Either extend that file with `isReservoirOptional` or create a parallel file `xfReservoirEnv.mjs`. Recommendation: extend `xfAuditEnv.mjs` — the file is currently 32 LOC, well under the 200-LOC soft target, and the helpers are semantically siblings (both gate XF audit behavior).

- **Stderr write uses `process.stderr.write`, not `console.error`.** `console.error` is also fine but `process.stderr.write` makes the stream explicit and is friendlier to test interception (which captures `process.stderr.write` directly). Match whichever the rest of `runPhase4_5.mjs` already uses (current: `console.log` for info; no stderr writes today). Choice for this item: `process.stderr.write` for the warning line, so the test can `vi.spyOn(process.stderr, 'write')` deterministically.

- **Stderr format is single-line.** No multi-line stack dump in default mode. Stack dump only on `DEBUG=true` and on a second line prefixed `[phase4.5] stack:`. Grep-friendly.

- **Category enum is uppercase snake.** `TIMEOUT`, `PARSE_ERROR`, `MISSING`, `PROGRAMMING_ERROR`. Matches the existing convention in `validateAuditShape` (which uses uppercase verdict values like `'APPLIED'`, `'SKIPPED'`). Lowercase or camelCase would clash with the in-file style.

- **No mutation of the error object.** The categorizer reads `err.code`, `err.name`, `err.message`; it never assigns to `err`. The catch block in `safeReservoirRetrieve` also does not mutate the error. Pure functional discipline preserved.

- **Immutable result.** `safeReservoirRetrieve` returns a fresh object literal on every code path. No `let` accumulator that's mutated through branches.

- **Test convention.** New tests use `mkdtempSync(join(tmpdir(), 'qpo-4_5-failure-'))` + `rmSync(..., { recursive: true, force: true })`, matching the pattern in `runPhase4_5.empty.test.mjs`. No committed fixtures. `vi.mock` for the `wiki-retrieval` boundary. `vi.spyOn(process.stderr, 'write')` for the stderr assertion. Restore `process.env` in `afterEach`.

- **Telemetry epilogue unaffected.** The repo-level telemetry mechanism (per CLAUDE.md) is independent of phase-internal stderr writes.

- **Backward compatibility with item 002's atomic writes.** All `xf_audit.json` writes (including the new `reservoir_status` + `reservoir_failure` fields) flow through `writeJsonAtomic` from item 002. No new write paths introduced.

---

## Open questions resolved during brainstorming

(No live operator in the loop. Recommendations auto-accepted, consistent with item 001/002 style.)

- **OQ-1: What's the exact category enum?** → **`TIMEOUT | PARSE_ERROR | MISSING | PROGRAMMING_ERROR`.** Four buckets that cover the realistic failure space:
  - TIMEOUT — network/wiki lookup timeouts (ETIMEDOUT, AbortError, message regex)
  - PARSE_ERROR — malformed wiki article on disk (SyntaxError, JSON.parse, frontmatter)
  - MISSING — ENOENT from inside `retrieve` OR `loadRelevantKnowledge` returning `'unavailable'` (covers knowledge-dir absent AND mid-run filesystem race)
  - PROGRAMMING_ERROR — TypeError/ReferenceError/RangeError + catch-all
  Considered and rejected: adding NETWORK_ERROR (subsumed by TIMEOUT for caller's purposes), PERMISSION_DENIED (would fire on EACCES from inside retrieve; rare and not actionably distinct from MISSING for operators), DISK_FULL (write-side; the retriever doesn't write).

- **OQ-2: Does the default behavior fail the phase, or just surface the warning?** → **Surface the warning, continue.** Failing the phase would break `FQPO_XF_AUDIT_ENABLED=true` runs in any environment with imperfect knowledge dir state — and the audit is a best-effort enhancement, not a blocking gate. Surfacing-but-continuing matches the existing Phase 5b reconciliation pattern and the `readOptionalFile` semantics (ENOENT-only → null, other errors propagate to be visibly handled).

- **OQ-3: Should the default be "fail loud" via process exit code or "fail visible" via stderr + audit JSON?** → **Fail visible.** Exit code 0 preserved. The phase progress is operator-observable through `xf_audit.json.reservoir_status`; a non-zero exit code would conflate "retrieval failed" with "the orchestrator itself is broken" and might trigger CI alerts that the operator doesn't want. Operators who DO want a non-zero exit can write a one-line `jq` check on `xf_audit.json.reservoir_status` in their CI pipeline.

- **OQ-4: Should the env var be `FQPO_XF_RESERVOIR_OPTIONAL=1` (recommended in MASTER-SPEC) or something else?** → **`FQPO_XF_RESERVOIR_OPTIONAL=1`.** Matches MASTER-SPEC verbatim and the existing `FQPO_XF_*` naming convention.

- **OQ-5: What does FQPO_XF_RESERVOIR_OPTIONAL=1 do exactly?** → **Restore pre-fix silent-degrade.** When set: no stderr warning, `reservoir_status: 'empty'` (not `'failed'`), no `reservoir_failure` key. The downstream behavior (draft written with "Patterns evaluated: 0") is identical to the new default; the env var only suppresses the new visibility, not the underlying flow. This is the simplest contract — operators understand "set this to make it quiet."

- **OQ-6: Should the env var be three-valued (off | warn | fail) instead of two-valued (default | optional)?** → **Two-valued.** A three-valued knob (e.g. FAIL_HARD, default WARN, OPTIONAL silent) is overengineered for the present use cases. If a future operator wants hard-fail, the one-line jq check on the audit JSON is the right place; the orchestrator should not own that policy.

- **OQ-7: What's the xf_audit.json schema delta?** → **Add `reservoir_status: 'ok' | 'empty' | 'failed'` always + `reservoir_failure?: { category, message, source }` only on failed.** The status value `'ok'` is reserved for `articles.length > 0` runs (the success path that already writes an audit). The status value `'empty'` covers both true-zero-match AND env-var-opted-in silent-degrade — they're operationally indistinguishable. The status value `'failed'` is the new visible-failure path. Considered and rejected: adding a `'degraded'` status for stale-catalog cases (already surfaced through warnings and not load-bearing for the consumer); adding a `retrieval_warnings: string[]` field (warnings are already inside `reservoir_failure.message` or NA on success).

- **OQ-8: Does `reservoir_failure` include the stack trace?** → **No.** Per AC-CAT-8. Host-path leak risk + operator readability (the message + category is enough to triage from). Stack only on stderr when `DEBUG=true`.

- **OQ-9: Does the categorizer live in `runPhase4_5.mjs` or its own file?** → **Start inside `runPhase4_5.mjs`; extract only if the file crosses 250 LOC after the fix.** Current file is ~230 LOC post-item-002. The categorizer adds maybe 40 LOC. Extraction is a clean refactor anytime; in-file keeps the categorize-then-emit relationship visible at first read.

- **OQ-10: Should `FQPO_XF_RESERVOIR_OPTIONAL=1` also suppress the warnings array in the retrieval result?** → **Yes for the JSON write path; no for in-memory.** When opted-in, the function returns `status: 'empty'` and `warnings` is whatever the retriever returned (possibly empty, possibly the `[catalog:missing]` warning from `wiki-retrieval`). The audit JSON does not include warnings (it never did), so this is moot for the artifact. The `console.log` summary line in `emitEmptyReservoir` (currently `console.log` with the warning text) stays — it's an info-level breadcrumb, not the failure signal. The new stderr warning is gated on the env var; the existing info log is not.

- **OQ-11: What about errors from `loadRelevantKnowledge` itself (the facade) — e.g. its dynamic `import()` failing?** → **Already handled by the facade.** `loadRelevantKnowledge` returns `{ status: 'unavailable', warnings: [...] }` for the ERR_MODULE_NOT_FOUND case (line ~75 of `wiki-retrieval.mjs`); it rethrows for "other errors (syntax, reference, missing transitive dep) — real bug." A rethrow from the facade lands in `safeReservoirRetrieve`'s catch and gets categorized (likely PROGRAMMING_ERROR for syntax/reference issues, MISSING for the dynamic-import case). No new code needed at the facade.

- **OQ-12: Should the env helper `isReservoirOptional` be exported from `xfAuditEnv.mjs` or `xfReservoirEnv.mjs`?** → **`xfAuditEnv.mjs`.** Existing file is 32 LOC, well under 200-LOC soft target. Sibling helpers (`isXfAuditEnabled`, `isXfAuditDisabledByCli`) make a clean 3rd entry. Splitting for naming purity is premature.

- **OQ-13: Does the rewritten `safeReservoirRetrieve` need to be `async` (it already is) or can it stay sync?** → **Stays async.** The wrapped `loadRelevantKnowledge` IS async (uses dynamic import + delegates to `retrieve` which is async). Categorization is sync, but it runs inside the `await` chain. No signature change.

- **OQ-14: Is `'unavailable'` removed entirely from `safeReservoirRetrieve`'s output, or kept as an internal-only label?** → **Removed entirely.** The fix renames `'unavailable'` to `'failed'` for retrieval-threw and translates the facade's `'unavailable'` return to `'failed'` at the boundary (AC-SRR-3). Consumers downstream see only `'ok' | 'empty' | 'failed'`. Three values is the smallest enum that covers the operator's needs. Documented as a schema delta; pre-fix `'unavailable'` is gone.

- **OQ-15: How do tests inject the synthetic retriever?** → **`vi.mock('../../../../lib/wiki-retrieval.mjs', ...)`.** Same pattern as `runPhase4_5.empty.test.mjs` (already working). Each test sets `loadRelevantKnowledge.mockImplementation(() => Promise.reject(syntheticError))` OR `mockResolvedValue({ status: 'unavailable', warnings: [...] })`. Boundary-only mocking; the rest of `runPhase4_5` runs real.

- **OQ-16: Should the stderr warning include the feature_id?** → **No.** The phase logs `[phase4.5]` as its breadcrumb prefix; the feature_id is already in the surrounding log lines (e.g. `'PHASE_4_5_COMPLETE'` is preceded by feature-keyed task state). Adding the feature_id to the warning makes the line longer with no operational gain.

- **OQ-17: Does this item also need to handle errors from `applyXfAudit` / `validateAuditShape` / `summarizeAudit`?** → **No.** Those are post-retrieval transformations and their failures already propagate cleanly (`PHASE_4_5_INVALID_AUDIT` / `PHASE_4_5_TRANSFORM_FAILED` throws). The silent-swallow bug is specifically in the retrieval catch block; the transformation paths fail loudly by design.

- **OQ-18: Cross-reference to MASTER-SPEC?** → **Yes.** Issue #212 priority tier 3. After this item ships, the corresponding checklist row is closed.

- ~~**OQ-19: Does CONTEXT.md / ADR need an update?** → **No, on both counts.** Three-of-three filter for "reservoir status enum": (a) project-specific? PARTIALLY — `reservoir_status` is project-specific terminology but it's defined in this spec + a code comment, not in narrative prose. (b) collides with another in-repo meaning? NO. (c) future reader would misunderstand? NO — the enum values are self-describing. Per CONTEXT.md format rule, glossary entries are for terms readers might misunderstand because they collide with project-specific meaning; this doesn't. Skip CONTEXT.md.~~
  - ~~ADR three-of-three: (a) hard to reverse? NO — additive JSON fields are one-line removals; env var unset is a no-op; the categorizer is a pure function with no consumers outside `runPhase4_5.mjs`. (b) surprising without context? NO — "categorize errors instead of swallowing them" is an obvious-after-the-fact pattern. (c) real trade-off? PARTIALLY — fail-visible vs fail-loud (resolved OQ-2/3), env-var two-valued vs three-valued (resolved OQ-6). Each is one-line resolvable. Result: 0.5 / 3. No ADR.~~
- **OQ-19 (REVISED — item-003 grill pass).** Both ANSWERS REVERSED on grill review. See RD-11 (CONTEXT.md term `reservoir_status` IS added) and RD-12 (ADR-0006 IS written — about schema_version policy, not about the categorizer). The original answer underweighted (a) the operational meanings of the enum values being non-obvious from the value names alone and (b) the schema_version-stays-at-1-despite-value-rename decision being a real cross-item trade-off worth locking down.

- **OQ-20: Does the outer catch at `runPhase.mjs:1063-1067` get touched in this item?** → **NO, explicit non-goal.** That wrapper catches errors from the entire `runPhase5bReconciliation` call (which has its own internal failure modes — validation, draft-write, audit-write, etc.) and downgrades them to a warning. It protects a different invariant in a different file and its failure space doesn't map to the 4-category enum we chose for retrieval. The silent-failure hunter's note re-routing it here was investigative; the correct conclusion after reading both sites is "these are orthogonal." If the outer wrapper deserves its own silent-error fix, it's a separate item with its own categorization. **Confirmed OUT of scope.**

---

## Sites in scope (exact, post-item-002 line numbers)

| File | Lines | Change |
|------|-------|--------|
| `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` | ~170-184 (function `safeReservoirRetrieve`) | Rewrite catch block to call `categorizeReservoirFailure`; lift `'unavailable'` from facade into `'failed'` with category `MISSING`; gate stderr warning on `FQPO_XF_RESERVOIR_OPTIONAL`. |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` | ~140-168 (function `emitEmptyReservoir`) | Add `reservoir_status` to the audit JSON shape; add `reservoir_failure` when status is `'failed'`. Update the existing `'unavailable'` branch to `'failed'`. |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` | (new code, ~40 LOC) | Add pure function `categorizeReservoirFailure(err)` — exported for unit testability. |
| `skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs` | (new code, ~10 LOC) | Add pure function `isReservoirOptional(env = process.env)` — mirrors `isXfAuditEnabled`. Reuse the existing `TRUTHY_VALUES` constant. |

**Out of scope (explicitly NOT touched):**
- `lib/wiki-retrieval.mjs` — facade contract preserved (per AC-X-3)
- `skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs` — does not read `reservoir_status` (per AC-X-4)
- `skills/qa-plan-orchestrator/scripts/lib/renderXfAuditTable.mjs` — does not read `reservoir_status`; markdown rendering unchanged
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` lines 1063-1067 — outer Phase 5b reconciliation catch (per OQ-20 / Non-goals)
- `skills/qa-plan-orchestrator/scripts/run.sh` — no CLI flag added (per AC-ENV-4)
- All Phase 5b reconciliation files — different invariant
- `xf_audit_summary.json` — unchanged shape (per AC-EMIT-4)

---

## Test plan (summary)

Each AC maps to at least one test assertion in at least one file:

- **Categorizer ACs (AC-CAT-1..8):** New file `skills/qa-plan-orchestrator/scripts/test/xfReservoirCategorize.test.mjs`. 15 unit-test cases (per AC-T-1). Pure-function tests, no mocks.
- **safeReservoirRetrieve ACs (AC-SRR-1..5):** New file `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reservoirFailure.test.mjs`. 4 throw-cases + 1 returned-unavailable case + 1 env-var-opt-in case + 1 success-path case (7 total). Uses `vi.mock` on `wiki-retrieval`, `vi.spyOn` on `process.stderr.write`. Restores `process.env` in `afterEach`.
- **emitEmptyReservoir ACs (AC-EMIT-1..4):** Same file as AC-T-2. Assertions check the on-disk `xf_audit.json` after each test path; `xf_audit_summary.json` checked in one test to confirm no schema change.
- **Schema ACs (AC-SCH-1..4):** Asserted via the JSON shape checks in AC-T-2/T-4/T-5. No separate test file.
- **Env-var ACs (AC-ENV-1..5):** Asserted via the env-var test case in AC-T-4 and the existing `runPhase4_5.disabled.test.mjs` (unchanged) for AC-ENV-5. Pure helper tested in `xfAuditEnv.test.mjs` per AC-T-6.
- **Cross-cutting (AC-T-7):** Run the full vitest suite for the skill after the fix; assert zero regressions. One additive assertion in `runPhase4_5.empty.test.mjs` per AC-T-7a.

---

## Release notes (for the eventual PR)

> `qa-plan-orchestrator` Phase 4.5 now categorizes cross-functional reservoir retrieval failures (`TIMEOUT | PARSE_ERROR | MISSING | PROGRAMMING_ERROR`) and surfaces them via stderr + a new `reservoir_status` field (`'ok' | 'empty' | 'failed'`) and optional `reservoir_failure` object in `xf_audit.json`. Previously, network timeouts, malformed wiki articles, missing knowledge dirs, and programming bugs all collapsed into a `status: 'unavailable'` path indistinguishable from "feature with zero matching patterns" — operators could not tell a real outage from a true zero-match. The phase still completes (best-effort posture preserved) and exit code is unchanged. An opt-in env var `FQPO_XF_RESERVOIR_OPTIONAL=1` restores the pre-fix silent-degrade behavior for environments (e.g. CI bootstrap) that intentionally run without a populated knowledge dir.

---

## Resolved decisions (grill pass — autonomy override, no live operator)

Auto-resolved per the autodev grill directive. Each RD records a question raised during the grill pass and the auto-accepted answer, with cross-references to ACs / OQs above.

- **RD-1 (category enum is closed, not extensible).** Considered: adding an `OTHER` or `UNKNOWN` category for forward-compat. Rejected: the catch-all PROGRAMMING_ERROR already serves that role, and an `OTHER` bucket invites consumers to write code that handles "unknown" cases generically — defeating the purpose of categorization. Closed enum forces the categorizer to grow when a new realistic case appears, which is the right pressure.

- **RD-2 (PARSE_ERROR message-regex is intentionally permissive).** The regex `/JSON\.parse|Unexpected token|malformed|invalid YAML|invalid frontmatter/i` is wider than strict `err instanceof SyntaxError` checks because real-world wiki-article parse failures can bubble through `wikiRetrieval.retrieve` as plain Errors with descriptive messages (yaml-front-matter throws generic Errors). The regex is the fallback for the instanceof check. Verified by AC-CAT-3 test case 7.

- **RD-3 (MISSING is intentionally narrow — only ENOENT).** EACCES (permission denied), EISDIR (path-is-dir), EPERM (operation not permitted) are explicitly NOT mapped to MISSING — they fall through to PROGRAMMING_ERROR. Rationale: those error codes indicate misconfiguration that's NOT "the knowledge dir is empty"; conflating them with MISSING would hide the real diagnosis. The catch-all PROGRAMMING_ERROR surfaces them with the original message, which is the right level of visibility.

- **RD-4 (PROGRAMMING_ERROR catch-all is intentional).** A reader might propose splitting into `LOGIC_ERROR` (TypeError/ReferenceError) vs `UNKNOWN` (generic Error). Rejected — both signal "the categorizer's author did not anticipate this failure mode," which is the same operator response (file a bug). Two buckets for the same operator response adds cognitive load.

- **RD-5 (stderr write — `process.stderr.write` not `console.error`).** Either is fine in production; `process.stderr.write` chosen for test-spy clarity. `vi.spyOn(process.stderr, 'write')` captures every byte; `vi.spyOn(console, 'error')` requires extra setup and can interact with vitest's own console capture. The trivial style choice in `runPhase4_5.mjs` so far is `console.log` for info — this fix adds the first stderr write, so the choice is fresh; pick `process.stderr.write` for test ergonomics.

- **RD-6 (env-var precedence — operator-set vs default).** `FQPO_XF_RESERVOIR_OPTIONAL=1` only AFFECTS retrieval failure paths. It does NOT make the success path silent (success was never noisy). It does NOT disable the audit (that's `FQPO_XF_AUDIT_ENABLED=false`). It does NOT change the exit code (already 0). Single-purpose knob.

- **RD-7 (downstream consumer drift — no `validateAuditShape` change).** Verified `validateAuditShape(auditJson, reservoir)` at `xfAuditTransformer.mjs:42` reads `auditJson.reservoir_size`, `auditJson.feature_key`, `auditJson.verdicts[]`. It does NOT read `reservoir_status` or `reservoir_failure`. Adding the new fields does not trip validation. No change to the validator needed; existing `xfAuditTransformer.schema.test.mjs` stays green.

- **RD-8 (no schema_version bump — additive is additive).** Re-checked: pre-fix `xf_audit.json` shape is `{ schema_version: 1, feature_key, reservoir_size, verdicts[], reservoir_status?: 'unavailable' }`. Post-fix shape is `{ schema_version: 1, feature_key, reservoir_size, verdicts[], reservoir_status: 'ok' | 'empty' | 'failed', reservoir_failure?: {...} }`. The only breaking change is `reservoir_status: 'unavailable'` → `'failed'` — and that field was only emitted on the failure path. Consumers reading the field have a renamed value but no missing field. Acceptable as additive-with-rename within schema_version 1; if a future consumer hard-codes `'unavailable'` (none today; grep confirmed earlier in this brainstorm), the rename is the breaking signal. No `schema_version 2` needed.

- **RD-9 (consumer-side grep — no other place reads `reservoir_status: 'unavailable'`).** Grepped `skills/qa-plan-orchestrator/scripts/`: the only emit site is `runPhase4_5.mjs:151`; the only read sites are the test file expectations (none assert the value `'unavailable'` today — they assert `reservoir_size === 0` instead). No external readers in `lib/` or other skills. The rename is safe within the run boundary.

- **RD-10 (outer Phase 5b catch — confirmed OUT of scope after re-reading).** Re-read `runPhase.mjs:1063-1067`:
  ```js
  try {
    await runPhase5bReconciliation(featureId, runDir, { draftPath, state })
  } catch (err) {
    console.warn(`[phase5b-reconcile] non-fatal error: ${err && err.message ? err.message : err}; proceeding with un-reconciled draft.`)
  }
  ```
  This catches errors from the ENTIRE reconciliation call (audit shape validation, draft writes, state mutations, feedback emission). The 4-category enum we built for retrieval (TIMEOUT/PARSE_ERROR/MISSING/PROGRAMMING_ERROR) does not map cleanly — reconciliation failures are usually `PHASE_5B_INVALID_AUDIT` style validation throws or `writeJsonAtomic` failures. Categorizing them would require a separate enum, a separate emit site (`xf_audit_reconciliation_failure.json`?), and a separate test plan. Best handled in its own item if needed. **Confirmed OUT of scope for item 003; documented in Non-goals.**

### Cross-references back to the spec

- AC-SCH-4 affirmed via RD-8 + RD-9 (additive, no consumer break).
- AC-X-3 affirmed via RD-7 (no `wiki-retrieval` change).
- OQ-20 / Non-goals affirmed via RD-10 (outer Phase 5b catch out of scope).
- AC-CAT-3 affirmed via RD-2 (permissive PARSE_ERROR regex).
- AC-CAT-4 affirmed via RD-3 (narrow MISSING).
- AC-CAT-5/6 affirmed via RD-4 (PROGRAMMING_ERROR catch-all).

---

## Resolved decisions (item-003 grill pass — autonomy override, no live operator)

Second-pass grill applied after the spec landed (commit c8f86cd). Each RD records a question raised during this grill pass and the auto-accepted answer. Where this pass REVERSES a prior decision, the prior OQ/RD line is struck through above.

- **RD-11 (CONTEXT.md term IS added — OQ-19 partially reversed).** Three-of-three CONTEXT.md filter on the `reservoir_status` enum, reapplied carefully:
  - (a) project-specific terminology? **YES** — the field name AND its enum values have project-specific meanings that don't follow English defaults. `'ok'` does NOT mean "no error" (it means "articles.length > 0"). `'empty'` covers BOTH the true-zero-match path AND the `FQPO_XF_RESERVOIR_OPTIONAL=1` silent-degrade path. `'failed'` does NOT mean "exit code non-zero" (the phase still completes; it strictly describes the reservoir).
  - (b) collides with general meaning? **YES** — a future reader who has not read 003-spec.md will assume `'ok'` ↔ "no error" and `'failed'` ↔ "phase failed." Both wrong.
  - (c) future reader misunderstanding likely? **YES** — pinned by the (a)/(b) collisions.
  - Action: added `reservoir_status` AND `Reservoir failure category` entries to `CONTEXT.md` under the "Skills and phases" section, alongside the existing `Reservoir` term. The enum's project-specific meanings (especially the `'empty'` overload) are now glossary-load-bearing.

- **RD-12 (ADR-0006 IS written — about `xf_audit.json` schema_version policy, NOT about the categorizer — OQ-19 partially reversed).** Three-of-three ADR filter, re-applied with the schema_version question separated from the categorizer question:
  - (a) hard to reverse? **YES** for the schema_version policy specifically. Once future items follow "additive-without-bump," reversing means relitigating every schema change in this directory. The categorizer alone is easy to reverse (one-line removal of optional JSON fields) — but the policy that gates whether to bump on additive-vs-value-rename is the load-bearing decision.
  - (b) surprising without context? **YES** — a future reader sees `schema_version: 1` even though `reservoir_status: 'unavailable'` was renamed to `'failed'` and wonders why no bump. The grep-proof of zero external consumers is the answer, and it deserves to be written down.
  - (c) real trade-off? **YES** — schema-stability discipline (always-bump) vs ceremony-for-additive-changes (never-bump-additive). The middle position ("bump on field removal/meaning-change OR known external consumer; don't bump on additive OR value-rename with zero consumers") is what we picked and it's defensible only with the grep evidence captured.
  - Action: wrote `docs/adr/0006-xf-audit-schema-version-policy.md`. Locks the policy for item 003 AND for future items adding fields. Captures the grep-as-gate practice.

- **RD-13 (PROGRAMMING_ERROR vs UNKNOWN — explicit name justification).** Reader proposed: rename PROGRAMMING_ERROR to UNKNOWN to better match "unclassifiable" semantics. Rejected.
  - PROGRAMMING_ERROR is operationally a stronger signal: when an operator reads `reservoir_failure.category === 'PROGRAMMING_ERROR'` in `xf_audit.json`, the implied action is "file a bug against the categorizer or the retriever" — a concrete next step.
  - UNKNOWN signals "categorizer doesn't know" — implied action is unclear (retry? wait?).
  - The bucket includes both KNOWN programming-error types (TypeError/ReferenceError/RangeError — definitely bugs) AND the catch-all (anything not matching the other three categories). Both deserve the same operator response ("investigate as a bug"), so one bucket is correct.
  - Affirms RD-4. AC-CAT-5/6 already specify this; no AC text change. The CONTEXT.md term documents the rejected alternative names so future readers don't relitigate.

- **RD-14 (MISSING — failure vs empty-result distinction sharpened).** Reader noted: `loadRelevantKnowledge` returns `{ status: 'unavailable', warnings: [...] }` WITHOUT throwing when the knowledge dir is absent (`lib/wiki-retrieval.mjs:60-63`). Is that a "failure" or an "empty-result"?
  - Operationally: it's BOTH, depending on the operator's intent. An operator running with `FQPO_XF_AUDIT_ENABLED=true` in a populated environment intends "use the audit" — knowledge dir absent IS a failure (the audit can't run). An operator running with `FQPO_XF_AUDIT_ENABLED=true` in a fresh-clone CI environment intends "smoke-test the orchestrator" — knowledge dir absent IS an empty-result (don't fail my CI).
  - The `FQPO_XF_RESERVOIR_OPTIONAL=1` env var draws the line: opted-out → category MISSING + status `'failed'` (the failure interpretation); opted-in → status `'empty'`, no category (the empty-result interpretation).
  - AC-SRR-3 already encodes this. No AC text change; this RD captures the WHY for future readers.

- **RD-15 (env var precedence — degenerate values).** Reader asked: what if `FQPO_XF_RESERVOIR_OPTIONAL` is set to a degenerate value (`'yes'`, `'on'`, `'maybe'`, `'0'`, `'false'`)? Per AC-ENV-3, `isReservoirOptional` only returns true for `'true'` or `'1'` (case-insensitive). Any other value — including `'yes'`, `'on'`, `'maybe'` (the user-friendly synonyms) — evaluates to `false`, meaning fail-loud is preserved.
  - Auto-accepted: keep AC-ENV-3 as written. The two-value set matches existing `FQPO_XF_*` helpers (`isXfAuditEnabled`); diverging here would be inconsistent.
  - Strengthen AC-T-6 to add explicit unit-test cases for the degenerate values (`'yes'`, `'on'`, `'0'`, `'false'`) — all must return false. This is AC-T-6a below.

- **RD-16 (CRITICAL — pre-fix `'unavailable'` rename: VALUE rename, not property rename — backward-compat impact assessed).** Reader correctly noted: the spec rewrites `reservoir_status: 'unavailable'` to `reservoir_status: 'failed'`. `reservoir_status` is the property name (unchanged); `'unavailable'` is the VALUE being renamed to `'failed'`. This is a public-contract change to `xf_audit.json` (a committable artifact). Investigated:
  - Grep across `skills/`, `lib/`, `docs/` for any code that reads `reservoir_status === 'unavailable'` or compares against the literal `'unavailable'` in the context of `xf_audit.json`: **zero hits.** The only emit site is `runPhase4_5.mjs:151`. No reader.
  - Grep across test files for the literal `'unavailable'` in `xf_audit.json` assertions: zero hits. Tests assert `reservoir_size === 0` and `verdicts.length === 0`, not the status value.
  - The lib/wiki-retrieval.mjs API contract still uses `status: 'unavailable'` internally — that's a SEPARATE contract (between `loadRelevantKnowledge` and its callers, not in any committed artifact). Per AC-X-3, that stays unchanged. The lift from `'unavailable'` (facade in-memory) to `'failed'` (xf_audit.json on disk) happens at the consumer boundary.
  - Decision tree:
    - Option A — bump `schema_version` to 2 (always-bump on contract change). Cost: ripple through `validateAuditShape`, all consumer tests; sets a precedent that every additive change demands a bump.
    - Option B — keep both fields for one release (emit `reservoir_status: 'failed'` AND `reservoir_status_legacy: 'unavailable'`). Cost: two fields to read, more test cases, no real benefit since zero external consumers.
    - Option C — rename outright in `xf_audit.json`, document in release notes + ADR. Cost: one ADR.
  - **Auto-accept Option C.** Zero in-tree readers makes the rename safe; the ADR (RD-12 / ADR-0006) records the policy so future items follow the same evidence-based rule. The release notes (already in the spec) explicitly mention `'unavailable' → 'failed'` so any external consumer (if one materialized) has a single-line migration.
  - Strengthen AC-SRR-1: explicitly state that the in-memory return shape of `safeReservoirRetrieve` is the only thing renaming; lib/wiki-retrieval.mjs's `status: 'unavailable'` (its return contract) stays — the lift happens at line 182's catch-block return.

- **RD-17 (location of `safeReservoirRetrieve` confirmed).** Reader asked: is `safeReservoirRetrieve` in `runPhase4_5.mjs` or in `lib/wiki-retrieval.mjs`? Direct file read confirms: **`runPhase4_5.mjs:170-184`.** The function is private to the skill (not exported), wraps the `lib/wiki-retrieval.mjs:loadRelevantKnowledge` facade, and adds the catch-block-swallow that this item fixes. AC-X-3 ("does NOT touch `lib/wiki-retrieval.mjs`") stands. Plan scope is local to the skill.

- **RD-18 (test cleanup discipline — `afterEach` env restore made explicit AC).** Reader noted: vitest's `process.env` mutation across test files needs `afterEach` cleanup or test order matters. The Constraints section mentions it; promote to AC-T-8.
  - New AC-T-8 (test cleanup discipline): every test that mutates `process.env.FQPO_XF_RESERVOIR_OPTIONAL` (or any other env var) MUST capture `savedEnv = { ...process.env }` in `beforeEach` and restore `process.env = savedEnv` in `afterEach`. Matches the existing pattern in `runPhase4_5.empty.test.mjs:30-39`. Verified by code-review of the new test file; not a runtime assertion.

- **RD-19 (xf_audit.json schema delta cross-checked against `validateAuditShape`).** Re-read `xfAuditTransformer.mjs:validateAuditShape`. Confirmed it reads:
  - `auditJson.schema_version` (compared to 1)
  - `auditJson.feature_key` (compared to feature_id)
  - `auditJson.reservoir_size` (number, compared to reservoir.length)
  - `auditJson.verdicts` (array of {pattern_id, decision, ...})
  - Does NOT read `reservoir_status` or `reservoir_failure`.
  - Adding the new fields does NOT trip validation. Adding `reservoir_status: 'ok'` on the success path (per AC-SCH-3) also does NOT trip — the validator ignores unknown top-level keys.
  - Affirms AC-SCH-4 and RD-7.

- **RD-20 (categorizer location auto-decided — inside `runPhase4_5.mjs`).** Per OQ-9, the categorizer starts inside `runPhase4_5.mjs`. Current LOC count is 229 (`wc -l`). The categorizer adds ~40 LOC + the `safeReservoirRetrieve` rewrite adds ~10 LOC + `emitEmptyReservoir` edits add ~5 LOC. Post-fix LOC ≈ 284, comfortably under the 200-LOC IDEAL but well above the soft target. The decision is: **extract `categorizeReservoirFailure` to a sibling module `skills/qa-plan-orchestrator/scripts/lib/xfReservoirCategorize.mjs`** after all — keeps `runPhase4_5.mjs` under ~250 LOC and the categorizer's pure-function discipline is more visible at the module boundary. Update AC-CAT-1 wording: "lives in a sibling module `xfReservoirCategorize.mjs`" (the "or" clause becomes a hard choice).

### Additions to test plan

- **AC-T-6a (extends AC-T-6).** Add 4 more unit-test cases for `isReservoirOptional`: `'yes'` → false, `'on'` → false, `'0'` → false, `'false'` → false. Total cases now 8.
- **AC-T-8 (NEW — test cleanup discipline).** Per RD-18: every env-mutating test in `runPhase4_5.reservoirFailure.test.mjs` and `xfAuditEnv.test.mjs` captures/restores `process.env` in `beforeEach`/`afterEach`. Code-review only; not a runtime assertion.

### Updates to AC text (item-003 grill pass)

- **AC-CAT-1 (revised, per RD-20).** Replace "(or, if file grows past 200 LOC, extracted into a sibling module `xfReservoirCategorize.mjs`)" with: "lives in a sibling module `skills/qa-plan-orchestrator/scripts/lib/xfReservoirCategorize.mjs`. The extract is required (not optional) because post-fix `runPhase4_5.mjs` would otherwise cross 250 LOC."
- **AC-SRR-1 (clarification, per RD-16).** Append to existing text: "Note: `lib/wiki-retrieval.mjs`'s in-memory return shape `{ status: 'unavailable' }` is unchanged (AC-X-3 / the facade contract is preserved). The rename `'unavailable' → 'failed'` happens only at the `safeReservoirRetrieve` boundary, when writing the value into `xf_audit.json`."
- **AC-ENV-1 (sharpening, per RD-15).** Append: "Degenerate values (`'yes'`, `'on'`, `'maybe'`, `'0'`, `'false'`, empty string) all evaluate to false → fail-loud. Only `'true'` and `'1'` (case-insensitive) opt in. Matches the existing `FQPO_XF_*` helper convention."
- **AC-SCH-4 (cross-ref ADR-0006).** Append: "Policy locked in `docs/adr/0006-xf-audit-schema-version-policy.md` for future items."

### Cross-references to ADR / glossary

- ADR-0006 (`docs/adr/0006-xf-audit-schema-version-policy.md`) locks the schema_version-stays-at-1 rule for this item AND for future XF audit schema changes.
- `CONTEXT.md` entries `reservoir_status` and `Reservoir failure category` document the project-specific meanings of the enum values for future readers.
