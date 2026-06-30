# /ship pre-push review — blocked findings (item 001)

Source: `/ship` steps 8+9 — pre-landing code-review + silent-failure-hunter + adversarial (3 Sonnet subagents, diff `feature/qa-browser-reverification-report...claude/qa-reverification-report-001`).

**Status:** push blocked pending fixes F1–F5 (per ship.md "/ship review can demand fixes before push"). Secret redaction confirmed clean by all three reviewers; `POST_COMPLETION_STAGES` bypass confirmed correctly scoped; no crashes / data loss.

## FIX (latent bugs — must resolve before PR opens)

- **F1 — `run.sh` `--repro-report` block swallows stderr + buffers SPAWN_MANIFEST.**
  Lines ~433-436 capture `out=$(node ... repro_report "$REPRO_DIR")` then `printf`. On a thrown error, the Node stack trace (stderr) is lost — operator sees a blank line; and `SPAWN_MANIFEST:` only appears after the process exits rather than streaming live like the main `run_stage` path.
  **Fix:** run `node ... repro_report "$REPRO_DIR"` directly (no command substitution) so stdout (incl. SPAWN_MANIFEST) and stderr both flow live; `exit $?` propagates the code. (code-reviewer P0-1 + silent-failure-hunter P1.)

- **F2 — corrupt/missing `task.json` masquerades as zero failures.**
  `readJsonSafe(join(runDir,'task.json'), {scenarios:[]})` → a truncated/corrupt `task.json` yields `selected=[]` → the "No failed or blocked scenarios in this run." short-circuit. A human trusts the blank report and closes real issues.
  **Fix:** distinguish ENOENT/parse-error from genuinely-empty. If `task.json` is missing or unparseable, fail loud (throw a clear error naming the path) — do NOT emit the zero-failure report. The zero-failure report fires only when `task.json` parsed successfully and truly has zero fail/blocked. (silent-failure-hunter P0-a.)

- **F3 — unreadable `test_progress.md` silently yields stepless dossiers.**
  `readFile(...,'utf8').catch(()=>'')` → `parseTestProgress('')` → every selected scenario gets `parsedScenario=null` → dossiers with no repro steps / expected, when failures exist.
  **Fix:** when there ARE selected fail/blocked scenarios but `test_progress.md` is unreadable, fail loud (throw / surface a clear error) rather than silently substituting `''`. (silent-failure-hunter P0-b / adversarial P2.)

- **F4 — `whereBroke` `|| null` coerces `step-0` to `null`.**
  `Number(String(e.component||'').replace('step-',''))||null` turns `step-0` into `null`, indistinguishable from a non-step component.
  **Fix:** explicit numeric parse — parse the integer, treat a valid non-negative result (incl. 0) as the step, only `null` when the component isn't `step-<int>`. (code-reviewer P1-4 / adversarial P1-1.)

- **F5 — no end-to-end coverage for a blocked scenario / 🚫 marker.**
  `reproFixture.mjs` only special-cases `scenario-11` (fail). The `DEPENDENCY_BLOCKED` → 🚫 path through disk→`runReproReport` is untested (only the in-memory `stepMarkers` unit test covers 🚫).
  **Fix:** add a blocked scenario (with a `DEPENDENCY_BLOCKED` error) to the fixture and assert the sidecar records `status:'blocked'`, the 🚫 marker, and the blocked count. (code-reviewer P1-6; aligns with spec Testing "Blocked dossiers use the same shape".)

## NIT / NOTED (not blockers — record, do not block)

- **N1 — log label "8.6" prints before "8.5".** The stage name `8.6` is spec-locked (SKILL.md, template, CHANGELOG all say 8.6) and execution order is correct (after final_report, before suggestion_generation). Cosmetic log-ordering only. Keep the name; optionally add a one-line code comment. (code-reviewer P0-2 — severity downgraded: cosmetic, not a bug.)
- **N2 — defensive edge cases:** out-of-range `step-N` error shows in `where_broke` but no per-step glyph; multiple errors on one step show one glyph (both still listed in `where_broke`); `selectEvidence` gallery path not existence-checked; blank `environment.json` → blank header; `runReproReport` is 35 lines (>20 guideline) with idiomatic `Map.set` in a `for-of`. Information is never hidden (all errors remain in `where_broke`); these are robustness/style notes. (adversarial P1-2/3/4, sf-hunter note, code-reviewer P1-3.)

**Adversarial verdict:** RISKS (no P0). **Resolution:** fix F1–F5 on the sub-branch with TDD before push; re-review the silent-failure surface; then write `items/001-review.md` as the final verdict.
