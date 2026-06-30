Verdict: PASS-WITH-NITS
Source: /code-review on PR #293
PR comment URL: https://github.com/xuyin_mstr/qa-skills/pull/293#issuecomment-4831451330
Findings: 6
  - skills/qa-browser-test/scripts/lib/reproReportBuilder.mjs:41-45 — latent-bug — `selectEvidence`: `dirname(key[0])` returns `"."` (not `null`) when an error's `screenshot` field is a bare filename with no directory separator. Agent sidecar would contain `galleryDir: "."` instead of a meaningful path or `null`.
  - skills/qa-browser-test/scripts/lib/reproReportBuilder.mjs:125 — latent-bug — Template reference `skills/qa-browser-test/templates/reverification_report.md` is a relative path embedded in the agent task prompt. If `qa-repro-reporter` runs from a working directory other than the repo root, this silently resolves wrong. Should be absolute (derived from `import.meta.url` or a REPO_ROOT constant), matching the pattern used for `sidecarPath` and `outputFile`.
  - skills/qa-browser-test/scripts/lib/reproReportBuilder.mjs:152-157 — latent-bug — `listAttemptsDirs` calls `readdir` after `existsSync` without try/catch; EACCES or other non-ENOENT failures propagate uncaught with no path context. No test exercises this failure path.
  - skills/qa-browser-test/scripts/run.sh:117-121 — latent-bug — `--repro-report` backfill does not export `RUN_ID` before invoking `runStage.mjs`. For a healthy run the persisted `run.json.run_id` is used correctly; if `run.json` is absent (partial init), `state.run.run_id` silently falls back to `"unknown"` in the sidecar header. Fix: add `export RUN_ID="${REPRO_RUN_ID}"` before the node call.
  - skills/qa-browser-test/scripts/run.sh:417-421 — nit — Stage log labels are numerically out of order: "Stage 8.6" appears before "Stage 8.5". Execution order is correct for the pipeline, but log output is confusing. PR acknowledges this as N1 (spec-locked).
  - skills/qa-browser-test/scripts/lib/reproReportBuilder.mjs:167-203 — nit — `runReproReport` (37 lines) interleaves pure logic and I/O throughout; violates CLAUDE.md Input→Transform→Output separation (under the 50-line hard cap; above the 20-line ideal). PR acknowledges this as N2 (accepted).

Notes:
  - No security holes. Secret redaction (authToken, host) is tested and confirmed clean.
  - No P0 correctness bugs. Missing/corrupt task.json throws (F2 fix). Missing test_progress.md throws (F3 fix). Zero-failure short-circuit is correct and tested.
  - No immutability violations. All pure functions return new objects/arrays; no argument mutation found.
  - No dead exports. All 10 exported symbols exercised in the test file.
  - The 4 latent-bugs are low-to-medium severity: 3 require unusual conditions (bare screenshot filename, non-root CWD for agent, EACCES on attempts dir, missing run.json on backfill). None cause silent data loss in the common path.

## Resolution (commit `36ed6ea1`)

All 4 latent-bug findings fixed with TDD (39 tests pass, +7 new):
1. `selectEvidence` bare-filename → `galleryDir: "."` — guarded; falls through to latest-attempts-dir fallback or null.
2. relative template path in the agent prompt — now absolute via `import.meta.url` (`resolve(MODULE_DIR,'..','..','templates','reverification_report.md')`), consistent with sidecar/output paths.
3. `listAttemptsDirs` unguarded `readdir` — wrapped in try/catch → returns `[]` on EACCES/ENOTDIR (advisory evidence degrades, never crashes the report); covered by an ENOTDIR test.
4. `run.sh --repro-report` — added `export RUN_ID="${REPRO_RUN_ID}"` so the run id survives a missing `run.json`; bash test asserts the export.

The 2 nits (N1 spec-locked log label, N2 runReproReport length) remain accepted (tracked in TODOS.md). Verdict stays **PASS-WITH-NITS** — no blockers, no security issues, all named latent-bugs resolved.
