Verdict: PASS-WITH-NITS

Source: /code-review on PR #321
PR comment URL: https://github.com/xuyin_mstr/qa-skills/pull/321#issuecomment-4950701921
Findings: 3
  - skills/qa-plan-orchestrator/scripts/lib/captureArrivalRecognizer.mjs:11 — nit — F3: `task.provisional.some(m => m.kind === 'figma-pending')` predicate duplicated across 4 call sites (captureArrivalRecognizer.mjs, promptBuilders.mjs:335, finalPlanHeader.mjs:38, pre-existing uxPreflight.mjs:29); already tracked as a deferred follow-up (PROGRESS.md task_6328fe6b), non-blocking.
  - docs/2026-07-12-oracle-recall-refine-gate/items/001-plan.md (test commands) — nit — F4: plan's literal `cd skills/qa-plan-orchestrator && npx vitest run <path>` produces false MODULE_NOT_FOUND for the 4 `refine.*` subprocess-smoke files (repo-root-relative path resolution); pre-existing artifact, already documented in items/001-notes.md, non-blocking.
  - skills/qa-plan-orchestrator/scripts/test/promptBuilders.figmaSentinel.test.mjs:882-887 — nit — "no bare DEFERRED EVIDENCE substring" guard scans scripts/lib non-recursively, would miss a future occurrence under phaseDescriptions/ subdir; zero occurrences today (verified via recursive grep), latent test-coverage gap only, non-blocking.

## Independent verification performed
- Fetched PR #321 diff (23 files, +1069/-50) and read it in full (not summarized from docs).
- Checked out PR head (ab5bb551) into an isolated git worktree and re-ran the new/modified UX-gate test files from the repo root: `refineUxGate.test.mjs`, `captureArrivalRecognizer.test.mjs`, `uxPreflightHalt.test.mjs`, `promptBuilders.figmaSentinel.test.mjs`, `refine.uxGateStaleManifest.test.mjs`, `refine.runSmoke.test.mjs` — 6 files / 37 tests, all green.
- F1 (stale-manifest false REFINE_NOOP, AC-5): confirmed fixed by reading `refine.mjs:606-627` directly — `postGateManifest` is recomputed via a fresh `buildRefineEvidenceManifest(runDir)` call after `runRefineUxGate` returns, and `isRefineNoop` checks against `postGateManifest`, not the stale pre-gate `currManifest`.
- F2 (second raw "DEFERRED EVIDENCE" literal, AC-11): confirmed fixed by reading `refineUxGate.mjs:17,25` — `EXPECTED_CAPTURE_LINE` interpolates `DEFERRED_EVIDENCE_SENTINEL` from `uxEvidenceSentinel.mjs`. Independently re-ran `grep -rn "DEFERRED EVIDENCE" skills/qa-plan-orchestrator/scripts/lib/ | grep -v uxEvidenceSentinel.mjs` at PR head from a clean worktree — zero hits.
- F3 (marker-predicate duplication): confirmed still present via `git grep` at PR head — 4 occurrences, matching the pre-triaged expectation. Not re-raised as a new/blocking issue.
- F4 (test-invocation cwd artifact): confirmed pre-existing and documented; not re-raised as new/blocking.
- No new bugs found in the gate wiring (`refine.mjs`), the pure recognizer (`captureArrivalRecognizer.mjs`), the halt-renderer extraction (`uxPreflightHalt.mjs`), or the `run.sh` flag-parsing loop.

Classification: only nit/stylistic findings survived independent review (F3, F4, and one latent test-coverage sub-nit already flagged in items/001-review.md); no bug, no high-confidence issue, no CLAUDE.md violation → PASS-WITH-NITS.
