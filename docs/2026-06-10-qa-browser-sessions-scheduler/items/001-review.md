Verdict: PASS-WITH-NITS

Source: /ship steps 8+9 (pre-landing + adversarial review), with orchestrator triage-fix resolution.

Initial verdict was FAIL (1 latent + 2 nits). The latent and one nit were FIXED before push (commits below);
the remaining nit is accepted as intended-by-spec. Re-stated verdict: PASS-WITH-NITS.

Files reviewed:
- skills/qa-browser-test/scripts/lib/captureAdapter.mjs (new)
- skills/qa-browser-test/scripts/lib/defectFingerprint.mjs (modified)
- skills/qa-browser-test/scripts/lib/errorChannel.mjs (modified)
- skills/qa-browser-test/scripts/lib/productDefectStore.mjs (modified)
- skills/qa-browser-test/scripts/lib/scenarioRunner.mjs (modified)
- skills/qa-browser-test/scripts/lib/screenshotAuditor.mjs (modified)
- skills/qa-browser-test/scripts/lib/sessionName.mjs (modified)
- skills/qa-browser-test/scripts/lib/subObjectV1.mjs (modified)
- skills/qa-browser-test/scripts/lib/laneScheduler.mjs (new)
- skills/qa-browser-test/scripts/lib/lanePreflight.mjs (new)
- skills/qa-browser-test/scripts/lib/executorProbes.mjs (new)
- skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs (modified by triage-fix)
- skills/qa-browser-test/SKILL.md (modified)
- All corresponding test files under skills/qa-browser-test/scripts/test/

Findings + resolution:

- atomicUnitCommit.mjs:19/150 — latent — **FIXED.** The `opts.parallel` guard on `auditScreenshots` was
  unreachable: `commitUnit` did not accept or forward a `parallel` flag, so the cross-lane repo-root
  screenshot sweep would still fire once parallel lanes activate, misattributing strays. Resolution:
  `commitUnit`/`commitUnitLocked` now take `parallel = false` and forward `{ parallel }` to
  `auditScreenshots`. Default `false` → byte-identical serial behavior. Verified by new isolated test
  `atomicUnitCommitParallel.test.mjs` (forwards `parallel:true`; defaults to `false` when omitted).
  Fix commit: see git log `fix(qa-browser-test): thread parallel flag … (Plan C review)`.

- captureAdapter.mjs:normalizeCapture — nit — **FIXED.** `normalizeCapture` emitted any non-warning
  console event (incl. `type:'log'/'info'/'debug'`) as a `level:'error'` signal. Resolution: added
  `isErrorChannelConsole` so only `pageerror` + console `type ∈ {error,warning}` become signals;
  log/info/debug are dropped. ts indexing unchanged (monotonic, gaps OK). Verified by 2 new adapter tests.

- defectFingerprint.mjs:24 — nit — **ACCEPTED (intended by spec AC6).** The bare `token=` query-param rule
  is slightly broader than `authToken`/`auth_token` (would redact a harmless `?token=` cursor in a non-MSTR
  API). This is intended: spec acceptance criterion 6 explicitly lists generic `token`, and over-redacting
  *persisted evidence* is safe-by-design (a redacted cursor does not impair human triage; an un-redacted
  session token is a real leak). Kept as-is. `\b` boundary correctly spares `access_token`/`refresh_token`.

- productDefectStore.mjs:33 — non-finding — `console.warn` is inside `readDefects`, an I/O function; no
  CLAUDE.md "pure function" violation. Noted for completeness.

Detailed assessment by review topic (from the original adversarial pass — all confirmed against diff lines):

1. **captureAdapter / normalizeCapture correctness:** all event kinds mapped; `pageerror` → url:'' status:null;
   `requestfailed` → status:null (never 0); network level inferred from status>=400/failure; success/info
   filtered. ts stamped from capture-order index (dropped console events still advance the counter →
   monotonic). `parseStructuredCapture` handles non-string/double-encoded input and throws contextually on
   malformed JSON; no crash on empty/null capture. (Post-fix: non-error console types now also filtered.)
2. **Amendment A predicate:** `isResourceLoadEcho` guarded by `kind==='console'` (won't drop a pageerror) and
   `^`-anchored (won't match user echoes). `/i` flag correct. No false-drop risk.
3. **Amendment B / redaction ordering:** the new rule precedes Bearer/authorization rules safely (`=` vs `:`
   delimiters don't interact; `[^&\s"']+` stops at delimiters). `redactEvidenceObject` handles nested
   arrays/objects/null/primitives without throwing.
4. **Functional-style compliance:** new modules export pure functions; no arg mutation; `const` throughout;
   no hidden I/O in pure functions; sizes within guidance. No CLAUDE.md violations.
5. **Scheduler / subObjectV1 flag gating:** default path (no `dropChapterOrdering`) byte-identical; chapter-asc
   branch only fires on explicit opt-in; the prerequisite-capability gate is preserved; old call sites
   unaffected (default opts).
6. **screenshotAuditor parallel guard:** guard placed before `resolveRepoRoot()`; serial path still sweeps.
   Wiring gap fixed (see latent above).
7. **readDefects corrupt-line handling:** skips bad lines with file+line context; good records preserved.
8. **Plan-B commitLock invariant:** no new code calls a lock-guarded op while holding the lock; new modules
   are pure or read-only I/O. Non-reentrant contract not at risk.

Test suite after fixes: full `npx vitest run` on Node 22 → 493 files, 4917 tests, all pass.
