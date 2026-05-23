# Spec — Item 002: Atomic writes for source-of-truth JSON and Markdown artifacts

**Run:** 2026-05-22-xf-stage-a-cleanup
**Skills affected:** `qa-plan-orchestrator` AND `qa-plan-gap-miner`
**Source issue:** [#212](https://github.com/xuyin_mstr/qa-skills/issues/212), priority tier 2 ("atomic writes" bullet under both skills)
**Root-cause sites:**
- `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` — `writeFile` calls at the JSON + draft write sites (post-item-001 main: lines 123, 128, 152, 157, 159)
- `skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs` — `writeFile` calls at lines 76, 79, 80 AND the `ctx.state.task.latest_draft_path` mutation at line 88
- `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs` — `writeFileSync` calls at lines 102, 152, 166 (current main, post-item-001)

---

## Goal

Stop a crash, SIGKILL, disk-full, or power-loss midway through a write from leaving a **partially-written** `xf_audit.json`, `xf_audit_summary.json`, draft `.md`, knowledge-base article, or `summary.md` on disk. After this fix, any in-flight write either lands fully (target file has new bytes) or doesn't land at all (target file has previous bytes, or no file). Never a half-written file. As a separate-but-bundled correctness fix, the Phase 5b reconciliation pass must complete **all** artifact writes before mutating `ctx.state.task.latest_draft_path` — so a failure midway never leaves state pointing at a `_reconciled.md` whose backing `xf_audit.json` is pre-reconciliation.

The semantic guarantee is **atomic replacement**: temp file in the same directory as the target, written + fsynced, then `rename` to the target. POSIX `rename(2)` is atomic for files within the same filesystem; the same-directory invariant ensures we never cross filesystem boundaries. The fix is purely defensive — under normal operation behavior is unchanged.

---

## Acceptance criteria

All criteria are independently verifiable. New helper tests live in `lib/tests/json-io.test.mjs`; site-integration tests extend existing files under each skill's `scripts/test/`.

### Helper module (shared)

- **AC-H-1 (writeJsonAtomic strengthened with fsync).** The existing `writeJsonAtomic(path, value)` export in `lib/json-io.mjs` keeps its async signature but adds the missing fsync step. Order: `mkdir -p dirname` → open temp file at `${path}.${process.pid}.${nonce}.tmp` (same directory as target, NOT `/tmp` or `os.tmpdir()`) → `writeFile(tmp, body)` → `open(tmp, 'r+')` + `fsync(fd)` + `close(fd)` → `rename(tmp, path)`. Failure handling: `try { ... } finally { if tmp still exists, best-effort unlink(tmp); swallow the unlink error }`. The original error from the failing step (write/fsync/rename) propagates unchanged. Signature compatibility: existing callers see no behavior change other than added durability.

- **AC-H-2 (writeFileAtomic — new async helper).** Add `writeFileAtomic(path, content, encoding = 'utf8')` to `lib/json-io.mjs`. Same temp-file-in-same-dir + fsync + rename sequence as AC-H-1, but accepts arbitrary string content rather than a JSON-serializable object. The `content` argument is the exact byte sequence written (no trailing-newline injection — caller controls that). Failure cleanup identical to AC-H-1.

- **AC-H-3 (sync variants for sync callers).** Add `writeJsonAtomicSync(path, value)` and `writeFileAtomicSync(path, content, encoding = 'utf8')` to `lib/json-io.mjs`. Implementation mirrors AC-H-1/AC-H-2 using `fs.mkdirSync`, `fs.writeFileSync`, `fs.openSync` + `fs.fsyncSync` + `fs.closeSync`, `fs.renameSync`. Try/finally with best-effort `fs.unlinkSync` cleanup. The sync variants exist specifically for `applyGapFindingsToFs.mjs`, which is sync top-to-bottom — converting it to async ripples through its CLI entry and its tests for no real benefit.

- **AC-H-4 (no stray temp file on success).** After any of the four helpers returns normally, the only file at the target's parent directory matching `${basename(path)}.*.tmp` is zero (i.e. the temp file was renamed away). Verified by `readdirSync(dirname(path))` in the unit test.

- **AC-H-5 (no stray temp file on failure — best-effort).** If the write or fsync throws (simulated by writing into a read-only directory or via a `vi.spyOn` on `fs.writeFile` that throws), the helper rethrows the original error; if the temp file was created, the finally block calls `unlink` on it. The test asserts (a) the original error is rethrown, (b) the directory contains zero `*.tmp.*` files after the call. If unlink itself fails the helper does NOT mask the original error. **Sharpened test recipe (per grill RD-4):** the test uses `mkdtempSync(join(tmpdir(),'json-io-fail-'))` + pre-creates the target with `OLD` bytes + `vi.spyOn(fsPromises,'writeFile').mockRejectedValueOnce(new Error('synthetic ENOSPC'))` and asserts (a) helper rejects with the synthetic error, (b) `readFileSync(target,'utf8') === 'OLD'` (target unchanged — atomicity proven), (c) `readdirSync(dir).filter(p => p.includes('.tmp.')).length === 0`. The sync variant uses `mockImplementationOnce(() => { throw new Error('synthetic ENOSPC') })` on `fs.writeFileSync`. This is strictly stronger than "spy on rename" because it exercises the partial-write-then-throw path that an ENOSPC mid-write would actually take.

- **AC-H-6 (target replacement, not append).** When the target file already exists with content `OLD`, calling the helper with content `NEW` results in the target containing exactly `NEW` (byte-equal) after the call, not `OLDNEW` or any concatenation. Verified by pre-creating the target and asserting `readFileSync(path)` after the helper.

- **AC-H-7 (same-directory temp file).** The temp file path produced by all four helpers is in `dirname(targetPath)`, NOT in `os.tmpdir()` or `process.cwd()`. Verified by stubbing `fs.rename`/`fs.renameSync` to capture the source path and asserting `dirname(source) === dirname(target)`.

### qa-plan-orchestrator/runPhase4_5.mjs writes

- **AC-P45-1 (xf_audit.json — empty-reservoir branch).** The `writeFile(join(runDir, 'xf_audit.json'), ...)` at line 152 of `runPhase4_5.mjs` is replaced with `writeJsonAtomic(join(runDir, 'xf_audit.json'), auditJson)`. The on-disk content is byte-identical to the pre-fix output (two-space pretty-print + trailing newline) — verified by `runPhase4_5.empty.test.mjs` which already asserts the file content.

- **AC-P45-2 (xf_audit_summary.json writes).** Both `writeFile` calls writing `xf_audit_summary.json` (lines 128 and 159) are replaced with `writeJsonAtomic`. Pretty-print + trailing-newline shape preserved.

- **AC-P45-3 (draft .md writes).** Both `writeFile` calls writing `qa_plan_phase4_5_r${round}.md` (lines 123 and 157) are replaced with `writeFileAtomic`. The `mkdir(join(runDir, 'drafts'), { recursive: true })` calls immediately before each write stay — `writeFileAtomic`'s own `mkdir` call is idempotent and the existing line is harmless redundancy that aids readability.

- **AC-P45-4 (no stray temp files in runDir).** A new integration test in `runPhase4_5.empty.test.mjs` (or sibling) asserts `readdirSync(runDir, { recursive: true }).filter(p => p.includes('.tmp.')).length === 0` after a successful run.

### qa-plan-orchestrator/runPhase5bReconciliation.mjs writes

- **AC-P5B-1 (_reconciled.md write).** The `writeFile(reconciledDraftPath, reconciledDraftContent, 'utf8')` at line 76 is replaced with `writeFileAtomic(reconciledDraftPath, reconciledDraftContent)`.

- **AC-P5B-2 (xf_audit.json overwrite).** The `writeFile(auditPath, JSON.stringify(reconciliation.reconciledAuditJson, null, 2) + '\n', 'utf8')` at line 79 is replaced with `writeJsonAtomic(auditPath, reconciliation.reconciledAuditJson)`. Output bytes are identical (same pretty-print + trailing-newline).

- **AC-P5B-3 (xf_audit_summary.json overwrite).** The `writeFile(summaryPath, JSON.stringify(updatedSummary, null, 2) + '\n', 'utf8')` at line 80 is replaced with `writeJsonAtomic(summaryPath, updatedSummary)`.

- **AC-P5B-4 (state mutation sequencing — orthogonal to atomicity).** The `ctx.state.task.latest_draft_path = reconciledDraftPath` assignment currently at line 88 moves to AFTER all three atomic writes (lines 76, 79, 80) have completed successfully AND after `emitFeedbackRows` returns. Concretely: the assignment becomes the **last** statement before the final `console.log` and `return`. If any of the three artifact writes throws, the state mutation never executes — `ctx.state` is unchanged and the caller's `saveState` (which runs in `postValidatePhase5b`) sees the pre-reconciliation `latest_draft_path`. Verified by `runPhase5bReconciliation.integration.test.mjs` (new test case): spy on `writeJsonAtomic` such that the second invocation (the `xf_audit_summary.json` write) throws; assert `ctx.state.task.latest_draft_path` equals the value it held before `runPhase5bReconciliation` was called. **Note:** the `_reconciled.md` may already be on disk at the moment the audit-summary write fails — that's acceptable. The invariant we protect is "state never points at a draft whose backing audit JSON is stale," not "no orphan reconciled draft on disk." A subsequent operator-driven `--resume` will re-execute the reconciliation cleanly because Phase 5b is reentrant by design (item 001 of this run hardened the resume path; Phase 5b's reconciliation logic is already idempotent per AC-REC-idempotent tests).

- **AC-P5B-5 (no stray temp files in runDir).** Integration test asserts no `*.tmp.*` files in `runDir` after a successful reconciliation run.

- **AC-P5B-6 (append-only JSONL feedback rows — explicitly OUT of scope).** The `appendFile(path, lines.join('\n') + '\n', 'utf8')` call at line 109 of `emitFeedbackRows` is NOT converted. Append-only writes have different atomicity semantics (each line is independently meaningful; partial-line writes are detectable by the existing `JSON.parse` try/catch in `loadSeenPatternIds`); shoehorning them into temp-file-rename would require a read-modify-write that defeats the streaming append. Documented as a non-goal in the Non-goals section below; cross-referenced from there.

### qa-plan-gap-miner/applyGapFindingsToFs.mjs writes

- **AC-GM-1 (write_new — new knowledge-base articles).** The `writeFileSync(absPath, w.content)` call at line 102 is replaced with `writeFileAtomicSync(absPath, w.content)`. The pre-write `mkdirSync(dirname(absPath), { recursive: true })` stays.

- **AC-GM-2 (append_source_evidence — article rewrite after dedup).** The `writeFileSync(absPath, serialize(updatedFm, body))` call at line 152 (the append-success branch surviving item 001's dedup gate) is replaced with `writeFileAtomicSync(absPath, serialize(updatedFm, body))`. Item 001's dedup logic stays intact — atomicity wraps only the actual write path, not the dedup decision.

- **AC-GM-3 (summary.md write).** The `writeFileSync(join(paths.runDir, 'summary.md'), summary)` call at line 166 is replaced with `writeFileAtomicSync(join(paths.runDir, 'summary.md'), summary)`.

- **AC-GM-4 (no stray temp files in repoRoot OR runDir).** A new integration test (in `applyGapFindingsToFs.test.mjs`, the file item 001 just landed) asserts `readdirSync(repoRoot, { recursive: true }).filter(p => p.includes('.tmp.')).length === 0` after a run that exercises all three write paths (one write_new + one append + the always-on summary).

### Cross-cutting

- **AC-X-1 (item 005 cross-reference).** MASTER-SPEC item 005 sub-bullet (a) names `runPhase5bReconciliation.mjs:87-89` (state-mutation sequencing) as covered by this item via AC-P5B-4. After this item ships, item 005 sub-bullet (a) is closed by reference and does NOT require a separate fix in item 005's PR.

- **AC-X-2 (existing tests stay green).** All test files listed below pass unchanged after the fix. No test is modified or deleted; the only test edits are *additions* to assert new invariants (AC-P45-4, AC-P5B-4, AC-P5B-5, AC-GM-4):
  - `lib/tests/json-io.test.mjs` (existing `writeJsonAtomic` cases stay; new cases added for fsync + sync + writeFileAtomic + temp-cleanup-on-failure)
  - `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs`
  - `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.corruptAudit.test.mjs`
  - `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.disabled.test.mjs`
  - `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.readOptionalFile.test.mjs`
  - `skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.integration.test.mjs`
  - `skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.noAudit.test.mjs`
  - `skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.disabled.test.mjs`
  - `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs` (item 001's file)
  - `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.boundary.test.mjs`
  - `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.dissent.test.mjs`

- **AC-X-3 (no new dependencies).** Implementation uses only `node:fs` / `node:fs/promises` / `node:path` / `node:crypto` (for the nonce — `randomBytes(8).toString('hex')` is acceptable, OR `Math.random().toString(36).slice(2)` to match the existing helper; either is fine). No new packages.

---

## Non-goals

- **NOT converting `saveState()` writes** in `workflowState.mjs`. The state JSON has its own path discipline and a separate corruption story (handled by `loadStateOrThrow`); rolling it into this item conflates two independent risk surfaces. If a separate item flags `saveState` as also non-atomic, that's a future item — not this one.

- **NOT converting `appendFile`-shape writes.** Specifically `emitFeedbackRows` at `runPhase5bReconciliation.mjs:109` (`xf_audit_feedback.jsonl`) stays an append. Atomic-replacement semantics are wrong for streaming append-only logs. See AC-P5B-6.

- **NOT cleaning up stray temp files on next run.** If a process is SIGKILLed between temp-write and rename, the leftover `${target}.${pid}.${nonce}.tmp` file is left for OS housekeeping or operator-driven `find -name '*.tmp.*' -delete`. Adding a cleanup pass on the next run would require reasoning about concurrent runs (don't delete another live run's temp file), filesystem-walk ordering, and false-positive detection of legitimate `.tmp.` filenames — all out of scope. The atomic-replacement guarantee is intact regardless: the *target* file is never half-written.

- **NOT making fsync optional.** No env var, no flag. fsync IS the durability guarantee; making it bypassable defeats the fix.

- **NOT introducing a new module (`lib/util/atomicWrite.mjs` or `lib/atomic-write/index.mjs`).** The four helpers live in `lib/json-io.mjs` next to the existing `writeJsonAtomic`. Splitting one cohesive helper family across two files for naming purity adds cognitive load with no semantic gain; the module is still primarily JSON I/O, and `writeFileAtomic` is the close-relative escape hatch for string content. If `lib/json-io.mjs` later grows past ~200 lines (CLAUDE.md threshold), splitting it is a separate refactor.

- **NOT introducing async variants of `applyGapFindingsToFs`.** Item 001 kept it sync; item 002 keeps it sync. The sync helpers in AC-H-3 exist specifically so this stays true. Promoting it to async is a larger refactor with its own ripple effects (CLI entry, test files, return-shape) that should not piggyback on a durability fix.

- **NOT retro-cleaning previously corrupted artifacts.** Articles or audit JSONs that were truncated by a pre-fix crash remain truncated until the next run rewrites them. No backfill pass. The fix prevents new corruption; surviving corruption is operator-resolved.

- **NOT atomic-writing the per-write `mkdir` operations.** `mkdir(... { recursive: true })` is already idempotent; the atomicity story is about file content, not directory structure.

- **NOT a crash-mid-write simulation in tests.** A full power-loss reproduction requires either a userspace fs shim or kernel-level fault injection — both wildly disproportionate to the unit-test value. The test value is captured by AC-H-5 (write throws, no stray temp) and AC-P5B-4 (write throws, state unchanged). The "rename is atomic per POSIX" claim is platform machinery — we don't re-test the OS.

---

## Constraints

- **Same-directory temp file.** All four helpers create the temp file in `dirname(targetPath)`. NOT `os.tmpdir()`. NOT `process.cwd()`. Rationale: `rename(2)` is only atomic within a single filesystem; crossing a mount boundary (which `os.tmpdir()` often does, especially on macOS where `/tmp` is a separate filesystem from the user's home) silently degrades to copy-then-unlink, which is NOT atomic. The same-dir invariant is load-bearing for the AC-H-1 guarantee.

- **Temp filename shape.** `${target}.${process.pid}.${nonce}.tmp` where `nonce` is `Math.random().toString(36).slice(2)`. The PID disambiguates concurrent runs (each gets its own temp), the nonce disambiguates within a process. Both are belt-and-suspenders; `process.pid` alone would suffice for our single-threaded JS runtime, but the nonce costs nothing and removes a footgun for future worker-thread or `fork()` callers.

- **fsync semantics.** Open the temp file via `fs.open(tmp, 'r+')` after the write, fsync the fd, close. Do NOT fsync the parent directory — that's a stronger guarantee (durable directory entry across crash) that adds complexity (parent-dir fd lifecycle) for limited benefit on our workloads. If a future item flags directory-entry durability as needed, that's its own AC.

- **Failure cleanup must not mask the original error.** The try/finally pattern (refined per grill RD-3 to handle partial-write-then-throw):
  ```js
  let tmpMayExist = false
  try {
    tmpMayExist = true  // set BEFORE write: a partial write that throws still leaves bytes on disk
    await writeFile(tmp, body)
    const fd = await open(tmp, 'r+')
    try { await fd.sync() } finally { await fd.close() }
    await rename(tmp, target)
    tmpMayExist = false  // rename succeeded; tmp no longer exists at the temp path
  } finally {
    if (tmpMayExist) {
      try { await unlink(tmp) } catch { /* best-effort; ENOENT and EPERM both swallowed */ }
    }
  }
  ```
  The `tmpMayExist` flag is set BEFORE `writeFile` (not after) so a partial-write that throws mid-stream still triggers the cleanup attempt. The `catch {}` block specifically swallows ENOENT (no bytes ever hit disk) AND EPERM/EBUSY (race with another process) so the original write/fsync/rename error always wins. Unlike a stat-then-unlink, there is no TOCTOU race.

  ~~The `tmpCreated` flag avoids a stat-then-unlink race and ensures unlink only runs when a temp file actually exists at the temp path.~~ (Superseded by `tmpMayExist` semantics above — see RD-3.)

- **Sync helpers mirror async helpers byte-for-byte.** Whatever bytes `writeJsonAtomic` writes, `writeJsonAtomicSync` writes the same bytes for the same input. This is enforced by sharing the same `JSON.stringify(value, null, 2) + '\n'` formatter helper — extract a private `formatJson(value)` function in the module rather than duplicate the literal.

- **Helper module location.** `lib/json-io.mjs`. The four helpers are exported alongside the existing `readJson`, `writeJson`, `writeJsonAtomic`, `fileExists`, `nowIso`. No file split. The module name remains `json-io` even though `writeFileAtomic` handles arbitrary strings; "json + file io" is a defensible read of the name, and an upstream renames are not in scope.

- **Pure-function discipline.** The atomic helpers are at the I/O edge (they ARE the I/O); no purification is sensible. The private `formatJson` extraction (string-formatter) IS a pure function and can be unit-tested independently if useful.

- **No mutation of arguments.** None of the four helpers mutates `value`, `content`, or `path`. The temp path is a fresh string each call.

- **State-mutation sequencing is enforced by code shape, not lock.** AC-P5B-4 is "move the assignment to the end of the function." No mutex, no two-phase commit. The single-threaded JS runtime makes ordering trivially observable: if any of the awaits before the assignment throws, the assignment never runs.

- **Test convention.** New tests follow the `mkdtempSync(join(tmpdir(), '<prefix>-'))` + `rmSync(..., { recursive: true, force: true })` pattern established by item 001's test file. No fixtures committed to disk for atomicity tests — every test creates its own temp dir.

- **Telemetry epilogue.** Not affected by this item. The skill telemetry mechanism (per CLAUDE.md) runs independent of file writes.

---

## Open questions resolved during brainstorming

(No live operator in the loop. Recommendations auto-accepted, consistent with item 001's pattern. The brainstorm phase grilled each decision against the source code and the item 001 spec format.)

- **OQ-1: Where does the shared helper live — `lib/util/atomicWrite.mjs`, `lib/atomic-write/index.mjs`, or extend `lib/json-io.mjs`?** → **Extend `lib/json-io.mjs`.** That module already exports `writeJsonAtomic` (async, no fsync); adding the three siblings (`writeFileAtomic`, `writeJsonAtomicSync`, `writeFileAtomicSync`) keeps the helper family colocated. Splitting into a new module would force callers to remember "json helpers here, file helpers there" with no real boundary justification — `writeFileAtomic` is just `writeJsonAtomic` minus the `JSON.stringify` step. The module is still under 200 LOC even after the additions; CLAUDE.md's split-when-large threshold is not triggered.

- **OQ-2: One helper accepting arbitrary string content, or two helpers (JSON vs file)?** → **Both, paired.** `writeJsonAtomic` serializes via `JSON.stringify(value, null, 2) + '\n'`; `writeFileAtomic` writes the caller's bytes verbatim. The non-JSON write sites (`_reconciled.md`, `summary.md`, draft `.md`, knowledge-base article `.md`) need verbatim writes; forcing them through a `writeJsonAtomic`-shaped API would either require a "raw" sentinel value or a separate `passthrough: true` flag — both worse than just having two named exports. The MASTER-SPEC line "one helper that handles arbitrary string content is enough" is technically true (any caller could pre-stringify and call the file helper) but the JSON-shape variant is heavily used in the orchestrator and dropping the convenience would mean repeating the format-literal at every call site — exactly the kind of duplication that caused the original `lib/json-io.mjs` helper to exist.

- **OQ-3: Async-only, or also sync variants?** → **Both.** `applyGapFindingsToFs.mjs` is sync top-to-bottom (`readFileSync`, `writeFileSync`, `mkdirSync`, `readdirSync`, `existsSync`) and converting it to async would ripple through its CLI entry and four test files. The sync variants of the helper exist specifically so item 002 stays a localized swap (`writeFileSync(...)` → `writeFileAtomicSync(...)`) at the gap-miner sites. The orchestrator's `writeFile` calls become `await writeJsonAtomic(...)` / `await writeFileAtomic(...)` because the function is already async.

- **OQ-4: Is fsync optional (env-var-controlled)?** → **No.** The whole point of the fix is durability past power-loss; an env var to disable fsync is an attractive nuisance. Performance cost is one fsync per write — small in absolute terms (single-digit ms on modern SSDs) and the write paths in scope run at most a handful of times per QPO/gap-miner run. Premature optimization.

- **OQ-5: fsync the parent directory too?** → **No.** That guarantees the directory entry survives a crash (file truly exists by name after reboot). The complexity is non-trivial (open-dir-as-readonly-fd handle lifecycle, Windows incompatibility) and our threat model is "process crashes mid-write" not "OS crashes during fsync." If a future item demands directory-entry durability, that's its own AC.

- **OQ-6: Cleanup on failure — try/finally vs orphan-tolerated?** → **try/finally with best-effort unlink.** If we never clean up, every transient ENOSPC or EPERM leaves a temp file behind for the lifetime of the runDir, polluting later `readdirSync` calls and confusing operators investigating the failure. The unlink in finally is best-effort: if it itself fails, the original error wins and the temp file is left for OS housekeeping. The `tmpCreated` flag (see Constraints) avoids a stat race.

- **OQ-7: Crash semantics — process killed AFTER temp write but BEFORE rename?** → **Leaves a stray temp file; target file is untouched (the "atomic" guarantee).** Acceptable. The stray temp file is NOT cleaned up by the next run — out of scope per Non-goals. Operators can `find <runDir> -name '*.tmp.*' -delete` if it bothers them. The important invariant — target file never half-written — holds.

- **OQ-8: State-mutation sequencing in `runPhase5bReconciliation` — separate AC or fold into atomicity ACs?** → **Separate AC (AC-P5B-4).** They protect orthogonal invariants: atomicity protects "each individual file is fully-written or absent"; sequencing protects "state.latest_draft_path always points at a draft whose backing audit JSON is at the same generation." Folding them risks a future reader concluding that atomic writes already give sequencing guarantees (they don't — atomic writes commute individually, but the cross-file invariant requires explicit ordering of the writes vs the state assignment). AC-P5B-4 names the invariant and the test that verifies it; future readers see the orthogonality clearly.

- **OQ-9: In-scope vs out-of-scope writes — every write in those files, or just source-of-truth artifacts?** → **Source-of-truth artifacts only.** Specifically the JSON + markdown writes listed in the Sites section above. Out-of-scope: state JSON (`saveState`, separate corruption story), `appendFile` for `xf_audit_feedback.jsonl` (append-only, atomicity semantics don't apply — see AC-P5B-6), console logging. Listing both lists explicitly in the spec prevents an over-eager implementation from converting the JSONL append and breaking the loadSeenPatternIds semantics.

- **OQ-10: How do we deterministically prove atomicity in unit tests, given that a full crash-mid-write reproduction needs kernel-level fault injection?** → **Two-pronged: helper unit tests + site integration tests.** (a) Helper unit tests cover the "no stray temp on success" (AC-H-4), "no stray temp on failure with original error preserved" (AC-H-5), "same-dir temp" (AC-H-7), and "target replaced, not appended" (AC-H-6) invariants — these are the mechanical correctness pieces. (b) Site integration tests assert "no `*.tmp.*` files anywhere under runDir after a successful run" (AC-P45-4, AC-P5B-5, AC-GM-4) plus the sequencing test in AC-P5B-4. We do NOT simulate a kernel crash; `rename(2)` atomicity is OS machinery we trust. The test pyramid catches integration regressions; the OS catches crash-time correctness.

- **OQ-11: Do we need a CONTEXT.md term or ADR for "atomic write" / "state-mutation sequencing"?** → **No, on both counts.** Atomic write is a well-known concept (not project-specific glossary material); CONTEXT.md exists for terms readers might misunderstand because they collide with project-specific meaning. State-mutation sequencing is a one-line implementation invariant called out in AC-P5B-4 with a verifying test — ADR-shaped (architectural shape) would be overkill. Three-of-three test (hard-to-reverse / surprising / trade-off): all three are NO. Skip.

- **OQ-12: What's the failure mode if `crypto.randomBytes` is unavailable in some restricted environment?** → **Not a concern.** Node 22+ ships `crypto` and `Math.random()` is the fallback option already used by the existing `writeJsonAtomic`. The implementation uses `Math.random().toString(36).slice(2)` for parity with the existing helper — no `crypto` dependency added.

- **OQ-13: Multiple concurrent processes writing the same target — is the helper safe?** → **Yes, atomically — last writer wins.** Process A writes `target.A.aaa.tmp` + renames to `target`. Concurrently process B writes `target.B.bbb.tmp` + renames to `target`. Both renames are atomic individually; the second one replaces the first. There's no corruption; there's a last-writer-wins semantic that callers must already understand for ANY write to a shared path. Not a regression from the current `writeFile` behavior. The PID + nonce in the temp name guarantees A and B never collide on the *temp* file (which IS a corruption risk under the OLD nonce-less scheme — another silent improvement from this item).

- **OQ-14: Should `applyGapFindingsToFs.mjs`'s top-level `readFileSync(findingsPath, 'utf8')` at line 78 also be wrapped?** → **No.** It's a read, not a write. Out of scope by definition.

- **OQ-15: Should the existing `writeJsonAtomic` test cases in `lib/tests/json-io.test.mjs` be expanded, or replaced?** → **Expanded.** Item 001's pattern: keep existing test cases (they cover the existing behavior — round-trip, no-stray-tmp-on-success, parent-dir-creation), add new cases for fsync verification, sync variants, writeFileAtomic, the new AC-H-5/AC-H-6/AC-H-7 invariants. No existing tests are deleted or modified.

- **OQ-16: Cross-reference with item 005 sub-bullet (a) — does item 005 need a callback note here?** → **Yes, AC-X-1 names it explicitly.** When item 005 ships, its PR description references AC-P5B-4 of item 002 as the source of the fix for sub-bullet (a), and item 005's spec drops that sub-bullet from its acceptance set. No code work in item 005 for that sub-bullet.

---

## Sites in scope (exact, post-item-001 line numbers)

| File | Line | Current call | Replacement |
|------|------|--------------|-------------|
| `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` | 123 | `writeFile(draftOutPath, transformed.appendsToDraft[0].content, 'utf8')` | `writeFileAtomic(draftOutPath, transformed.appendsToDraft[0].content)` |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` | 128 | `writeFile(join(runDir, 'xf_audit_summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8')` | `writeJsonAtomic(join(runDir, 'xf_audit_summary.json'), summary)` |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` | 152 | `writeFile(join(runDir, 'xf_audit.json'), JSON.stringify(auditJson, null, 2) + '\n', 'utf8')` | `writeJsonAtomic(join(runDir, 'xf_audit.json'), auditJson)` |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` | 157 | `writeFile(draftOutPath, transformed.appendsToDraft[0].content, 'utf8')` | `writeFileAtomic(draftOutPath, transformed.appendsToDraft[0].content)` |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` | 159 | `writeFile(join(runDir, 'xf_audit_summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8')` | `writeJsonAtomic(join(runDir, 'xf_audit_summary.json'), summary)` |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs` | 76 | `writeFile(reconciledDraftPath, reconciledDraftContent, 'utf8')` | `writeFileAtomic(reconciledDraftPath, reconciledDraftContent)` |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs` | 79 | `writeFile(auditPath, JSON.stringify(reconciliation.reconciledAuditJson, null, 2) + '\n', 'utf8')` | `writeJsonAtomic(auditPath, reconciliation.reconciledAuditJson)` |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs` | 80 | `writeFile(summaryPath, JSON.stringify(updatedSummary, null, 2) + '\n', 'utf8')` | `writeJsonAtomic(summaryPath, updatedSummary)` |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs` | 88 (state) | `ctx.state.task.latest_draft_path = reconciledDraftPath` | **Move to AFTER lines 76/79/80 succeed AND after emitFeedbackRows returns** |
| `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs` | 102 | `writeFileSync(absPath, w.content)` | `writeFileAtomicSync(absPath, w.content)` |
| `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs` | 152 | `writeFileSync(absPath, serialize(updatedFm, body))` | `writeFileAtomicSync(absPath, serialize(updatedFm, body))` |
| `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs` | 166 | `writeFileSync(join(paths.runDir, 'summary.md'), summary)` | `writeFileAtomicSync(join(paths.runDir, 'summary.md'), summary)` |

**Out of scope (explicitly NOT converted):**
- `runPhase4_5.mjs`: `await saveState(state)` calls at lines 43, 135, 164 (state JSON has its own discipline, separate item if needed)
- `runPhase4_5.mjs`: `await mkdir(...)` calls (already idempotent)
- `runPhase5bReconciliation.mjs:109`: `appendFile(path, lines.join('\n') + '\n', 'utf8')` (append-only JSONL, see AC-P5B-6)
- `runPhase5bReconciliation.mjs:103`: `await mkdir(outputDir, ...)` (mkdir, not a write)
- `applyGapFindingsToFs.mjs:101`: `mkdirSync(dirname(absPath), ...)` (mkdir)
- All `console.log` / `console.warn` / `console.error` calls (telemetry, not file writes)
- All `*.test.mjs` files (test fixtures, no atomicity story)

---

## Test plan (summary)

Each AC maps to at least one assertion in at least one test file:

- **Helper ACs (AC-H-1..7):** New cases in `lib/tests/json-io.test.mjs`. Use `mkdtempSync`, real fs, spy on `fs.rename` / `fs.writeFile` where needed to inject errors (mock only the boundary, not the helper).
- **runPhase4_5 ACs (AC-P45-1..4):** Extend the existing `runPhase4_5.empty.test.mjs` and add a "no stray tmp" assertion via `readdirSync(runDir, { recursive: true })`. The existing byte-content assertions cover AC-P45-1/2/3 without modification.
- **runPhase5b ACs (AC-P5B-1..5):** Extend `runPhase5bReconciliation.integration.test.mjs`. AC-P5B-4 specifically: spy `writeJsonAtomic` to throw on its second invocation; assert `ctx.state.task.latest_draft_path` unchanged.
- **gap-miner ACs (AC-GM-1..4):** Extend `applyGapFindingsToFs.test.mjs` (item 001's file). The setup helper there already produces a repo skeleton; add one test that runs a write_new + append + summary path, then asserts `readdirSync(repoRoot, { recursive: true }).filter(p => p.includes('.tmp.'))` is empty.
- **Cross-cutting:** No extra test file. AC-X-2 is enforced by running the full suites under both skills (`npm test` from repo root) and observing zero regressions.

---

## Release notes (for the eventual PR)

> Source-of-truth JSON and Markdown artifacts in `qa-plan-orchestrator` (Phase 4.5 audit, Phase 5b reconciliation) and `qa-plan-gap-miner` (knowledge-base article writes, run summary) now write atomically: temp file in the same directory, fsynced, then renamed onto the target. A crash, SIGKILL, ENOSPC, or power-loss during a write can no longer leave a half-written file on disk — the target either has the new bytes or the previous bytes, never partial bytes. Phase 5b additionally completes all artifact writes before mutating `ctx.state.task.latest_draft_path`, so a failure mid-reconciliation never leaves task state pointing at a `_reconciled.md` whose backing `xf_audit.json` is at an older generation. No public API or behavior change under normal operation; this is purely a durability strengthening.

---

## Resolved decisions (grill pass — autonomy override, no live operator)

Auto-resolved per the autodev grill directive. Each RD records a question raised during the grill pass and the auto-accepted answer, with cross-references to ACs / OQs above.

- **RD-1 (existing `writeJsonAtomic` contract preserved).** Verified line-by-line against `lib/json-io.mjs` HEAD:
  - Signature: `async function writeJsonAtomic(path, value)` — UNCHANGED.
  - Output bytes: `JSON.stringify(value, null, 2) + '\n'` — UNCHANGED (extracted into a private `formatJson` helper per Constraints; both async and sync variants share it).
  - Temp name shape: `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp` — UNCHANGED.
  - mkdir-parent semantics: `await mkdir(dirname(path), { recursive: true })` — UNCHANGED.
  - Added behavior: fsync between writeFile and rename; try/finally with best-effort unlink. Pure strengthening; no caller sees a behavior change other than added durability.
  - Existing callers verified (6 sites in `skills/qa-browser-test/scripts/lib/`: `atomicUnitCommit.mjs` ×3, `objectsManifest.mjs`, `reconciler.mjs`, `runStageSubCommands.mjs` ×2). No call-site changes required.

- **RD-2 (sync helpers stay; documented as gap-miner pragma, future-deprecation candidate).** AC-H-3 confirmed. The sync variants exist exclusively because `applyGapFindingsToFs.mjs` is sync top-to-bottom and converting it to async ripples through its CLI entry + 4 test files for no real benefit. **Future-item note (NOT in scope for item 002):** if/when gap-miner promotes to async (CLI entry + tests), the sync variants in `lib/json-io.mjs` should be re-evaluated. Code comment on the sync exports: `// Sync variants exist for the gap-miner write path (sync top-to-bottom). Prefer async variants for new callers.`

- **RD-3 (try/finally semantics tightened to handle partial-write-then-throw).** The Constraints section was using a `tmpCreated = true` flag set AFTER `writeFile` succeeds. That's wrong: if `writeFile` partially writes to disk and THEN throws (e.g. ENOSPC mid-stream), the `tmpCreated` flag is never set and the finally block leaves a partial-write temp file behind. Renamed to `tmpMayExist`, set BEFORE the writeFile call. The unlink's `catch {}` swallows ENOENT (no bytes ever hit disk) so the no-partial-write case still has no leftover. Updated code block in Constraints section.

- **RD-4 (test recipe sharpened — write into mkdtempSync + mock fs.writeFile, NOT spy on fs.rename).** AC-H-5 updated. The new recipe asserts THREE invariants in one test: (a) original error rethrown, (b) target file unchanged from pre-call content, (c) no `*.tmp.*` files in the dir. This exercises the partial-write-then-throw path that an ENOSPC would actually take in production. Mocking `fs.rename` only would miss the partial-write cleanup case entirely.

- **RD-5 (AC-P5B-4 sequencing — no other state mutations in scope).** Verified by reading `runPhase5bReconciliation.mjs` lines 22–93 end-to-end: the ONLY mutation of `ctx.state.*` in the function is the single line `ctx.state.task.latest_draft_path = reconciledDraftPath` at line 88. Function does NOT call `saveState`; the caller (`postValidatePhase5b`) does. All other local bindings (`priorAuditJson`, `priorSummary`, `updatedSummary`, `transformed`, `reconciliation`) are function-scoped, not `ctx.state` mutations. Moving the single mutation to AFTER lines 76/79/80 + `emitFeedbackRows` is exhaustive — no other line needs to move.

- **RD-6 (parent-directory fsync default = OFF; explicitly NOT added in item 002).** Trade-off analyzed:
  - Cost: opens a second fd on `dirname(target)` + fsyncs it. Roughly doubles the syscall count per atomic write.
  - Benefit: makes the rename itself durable across an OS crash or power loss (the directory entry survives reboot, not just the inode).
  - Threat model: this fix targets "process crash mid-write" (SIGKILL / uncaught throw / disk-full). Process crashes don't lose committed renames — only kernel-level events (OS panic, power loss) do. The audit JSON's worst-case loss on kernel crash is "most recent run's xf_audit.json is missing; rerun the phase" — recoverable, not corrupting.
  - Platform asymmetry: macOS APFS journals metadata so parent-dir fsync is largely a no-op; Linux ext4 with `data=ordered` actually needs it for kernel-crash durability. The dev surface is macOS; the prod machinery is unclear.
  - **Decision: OFF, no opt-in flag.** If a future operator-driven post-mortem shows a lost rename on a Linux production machine, add `{ parentDirFsync: true }` as a per-call option in a new item, with an ADR documenting the platform reasoning. Until then, OFF is the correct-by-cost-default. This affirms OQ-5 above.

- **RD-7 (same-filesystem invariant — all 3 Phase 5b writes are under `runDir`).** Verified by tracing path construction:
  - `reconciledDraftPath` = `ctx.draftPath.replace(/\.md$/, '_reconciled.md')` — same dir as `ctx.draftPath`, which is `task.latest_draft_path`, set elsewhere to `${runDir}/drafts/qa_plan_phase4_5_r${round}.md`.
  - `auditPath` = `join(runDir, 'xf_audit.json')`.
  - `summaryPath` = `join(runDir, 'xf_audit_summary.json')`.
  - All three target paths are under `runDir`. By the same-directory-temp-file invariant in AC-H-7, every temp file is created in `dirname(target)`, which is also under `runDir`. `runDir` is a single filesystem by construction (operator-controlled output path). Therefore `rename(2)` is guaranteed atomic at every site — no cross-filesystem degradation.
  - Same analysis holds for `runPhase4_5.mjs` (writes to `${runDir}/xf_audit.json`, `${runDir}/xf_audit_summary.json`, `${runDir}/drafts/qa_plan_phase4_5_r${round}.md`) and `applyGapFindingsToFs.mjs` (writes to `${repoRoot}/knowledge/cross_functional/<article>.md` and `${paths.runDir}/summary.md` — both under operator-controlled roots, each its own FS at most; the write_new + summary writes are in separate dirs but each write is in-dir, so the temp-rename invariant holds per-call).

- **RD-8 (CONTEXT.md — no new term).** Three-of-three filter for "atomic write": (a) project-specific? NO — it's standard POSIX systems terminology. (b) collides with another in-repo meaning? NO. (c) future reader would misunderstand? NO — they would google "POSIX rename atomicity" and get the right answer. Per CONTEXT.md format rule "General programming concepts don't belong even if the project uses them extensively." Skip. Affirms OQ-11.

- **RD-9 (ADR — none warranted).** Three-of-three test applied strictly:
  - Hard to reverse? NO — `writeJsonAtomic` can be downgraded to plain `writeFile` with a one-line revert × 12 call sites. The atomicity is defense-in-depth.
  - Surprising without context? PARTIALLY — an operator finding `*.tmp.*` files in a half-crashed runDir might wonder. But that's a code-comment in `json-io.mjs`, not architectural.
  - Real trade-off? PARTIALLY — sync vs async (resolved OQ-3), fsync mandatory (resolved OQ-4), parent-dir fsync default (resolved RD-6). Each trade-off is one-line resolvable.
  - Result: 1.5 / 3. Strict three-of-three filter → NO ADR. Affirms OQ-11. (If parent-dir fsync becomes opt-in in a future item, that future item SHOULD ship with an ADR because the platform reasoning is non-obvious and the decision is harder to reverse once callers depend on the flag.)

- **RD-10 (cross-skill atomic-write usage is load-bearing — but documented in code, not glossary).** Verified `writeJsonAtomic` already has 6 callers in `skills/qa-browser-test/scripts/lib/` (`atomicUnitCommit.mjs`, `objectsManifest.mjs`, `reconciler.mjs`, `runStageSubCommands.mjs`). Item 002 adds 12 more sites across qa-plan-orchestrator + qa-plan-gap-miner. Total: 18+ call sites across 3 skills. The helper module is cross-cutting infrastructure. The code comment at the top of `lib/json-io.mjs` (added by the implementation) should explain: (a) the temp-rename + fsync sequence, (b) the same-FS / same-dir invariant, (c) the deliberate choice to NOT parent-dir-fsync, (d) the sync-variants-for-legacy-callers caveat. This replaces what would otherwise be either an ADR or a CONTEXT.md term.

### Cross-references back to the spec

- AC-H-5 updated with sharpened test recipe (RD-4).
- Constraints "Failure cleanup" code block updated to use `tmpMayExist` (RD-3); old `tmpCreated` text struck through.
- OQ-5 affirmed via RD-6 (parent-dir fsync = OFF by default).
- OQ-11 affirmed via RD-8 + RD-9 (no CONTEXT.md term, no ADR).
- AC-P5B-4 affirmed via RD-5 (single state mutation; move-to-end is exhaustive).
- AC-X-3 affirmed: no new dependencies, no new modules, no ADRs, no CONTEXT.md edits — item 002 is a localized strengthening of one helper module + 12 call-site swaps + one sequencing fix.
