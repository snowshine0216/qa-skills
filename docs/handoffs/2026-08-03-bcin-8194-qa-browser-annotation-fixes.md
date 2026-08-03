# Handoff — BCIN-8194 qa-browser annotation fixes

## Goal

Fix every active annotation from run `20260802T122459Z-361688b5`, rerun the same BCIN-8194 v3 pilot through automated and visual exit gates, then land the integration PR on `main`. Plan: `docs/superpowers/plans/2026-08-03-bcin-8194-qa-browser-annotation-fixes.md`.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-03-bcin-8194-qa-browser-annotation-fixes.md`
- Just closed: **Stage 5 — Fresh BCIN-8194 rerun and annotation exit gate** (PR #616, squashed into `codex/bcin-8194-annotation-fixes` as `b6699664`)
- In progress: **Final integration — release, review, merge, and merged-main verification**
  - Milestone: "The entire five-stage remediation is independently reviewed, released once, merged to `main`, and the merged commit passes the complete automated and annotation exit gates."
- Remaining: create the final PR, merge to `main`, and verify the merged commit from the main checkout.
- Integration branch: `codex/bcin-8194-annotation-fixes` (worktree kept at `/Users/xuyin/.codex/worktrees/6f07/qa-skills`)

## Branch + PR

- Branch: `codex/bcin-8194-annotation-fixes`
- Stage 1 PR: [#606](https://github.com/xuyin_mstr/qa-skills/pull/606) — merged
- Stage 2 PR: [#607](https://github.com/xuyin_mstr/qa-skills/pull/607) — merged
- Stage 3 PR: [#610](https://github.com/xuyin_mstr/qa-skills/pull/610) — merged
- Stage 4 PR: [#611](https://github.com/xuyin_mstr/qa-skills/pull/611) — merged
- Stage 5 PR: [#616](https://github.com/xuyin_mstr/qa-skills/pull/616) — merged
- Final integration PR: none yet

## Environment & ports

- Runtime secrets/config: source `/Users/xuyin/Documents/Repository/qa-skills/.env` without printing it.
- Library direct probe previously timed out; proxy `http://10.23.37.244:8888` succeeded. The fresh run must record `browser_preflight.json` with `mode: proxy`, `status: ready`, and a successful proxy probe.
- Prior immutable run: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194/runs/20260802T122459Z-361688b5`.
- Fresh final run: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194/runs/20260803T132323Z-c4265452`.
- Stable review evidence: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194/verification/latest/`.
- Dashboard main root: `/Users/xuyin/Documents/Repository/qa-skills`.

## Done (with evidence)

- [x] Clean baseline — `npm test`: 1,406 Vitest files/16,979 tests, isolation gate, 133 Bats tests, and 13 cleanup assertions passed.
- [x] S4/S5 deterministic mode, S6 approval outcome, S7 reuse/no-op/dispatch mode, failure envelopes, and structured artifact applicability — commits squashed in `d6ba77c2`; independent review approved after three fix rounds.
- [x] Stage 1 A1/A2/A3 — 47, 21, and 8 tests passed in fresh controller runs.
- [x] Stage 1 eyeball evidence — `docs/stage-evidence/bcin-8194-s1/v3-stage-modes.md`.
- [x] Dashboard projection, truthful v3 modes, artifact explanations, exact retained prompt attribution, and Chromium PNG decoding — Stage 2 independent review approved with no findings.
- [x] Stage 2 A1/A2/A3 — 214, 126, and 1 tests passed; full `npm test` also passed with 17,018 tests, isolation, 133 Bats, and 13 cleanup assertions.
- [x] Stage 2 eyeball evidence — `docs/stage-evidence/bcin-8194-s2/dashboard-v3-overview.png` and `docs/stage-evidence/bcin-8194-s2/png-viewer.png`, both 1400x900 and visually inspected.
- [x] Promoted usage resolution, exact-once per-unit aggregation, fail-closed pilot telemetry, honest executor/orchestrator/legacy timing, and reconciled findings — Stage 3 independent review approved after two fix rounds.
- [x] Stage 3 A1/A2/A3 — 44, 40, and 161 tests passed; post-commit full `npm test` passed with 17,051 tests, isolation, 133 Bats, and 13 cleanup assertions.
- [x] Stage 3 eyeball evidence — `docs/stage-evidence/bcin-8194-s3/telemetry-and-findings.png`, 1400x900 and visually inspected against the final production renderers.
- [x] Exact current-sidebar subscription navigation, bounded one-retry recovery, orchestrator-owned contract versioning, owner-fixture isolation, and three-image evidence confinement — Stage 4 independent review approved after three fix rounds.
- [x] Stage 4 A1/A2/A3 — 113, 116, and documentation gate passed; full `npm test` passed with 17,097 tests, isolation, 133 Bats, and 13 cleanup assertions.
- [x] Stage 4 eyeball evidence — `docs/stage-evidence/bcin-8194-s4/recovered-empty-state.png`, 1400x900 and visually inspected.
- [x] Fresh proxy-backed BCIN-8194 v3 rerun — both dashboard and subscription campaigns passed; `browser_preflight.json` records proxy-ready access; all 13 phases completed with five truthful measured LLM calls, 25,531 tokens, 85,877 prompt bytes, and 618,526 ms wall time.
- [x] Stage 5 machine exit gate — annotation A3 passed 18/18 and visual A4 passed 13/13 for run `20260803T132323Z-c4265452`.
- [x] Stage 5 visual evidence — ten 1400x900 dashboard snapshots plus the dashboard and three-step subscription scenario evidence were saved under `verification/latest/` and visually inspected.
- [x] Stage 5 review hardening — fail-closed v3 status/topology/report handling, bounded PNG parsing, ordered/reconciled timing, exact trace measurement, and inventory-reuse corroboration were independently re-reviewed with no P0/P1 findings.
- [x] Stage 5 full verification — `npm test` passed 1,411 Vitest files (one skipped), 17,131 tests (12 skipped), all 12 isolation suites, 133 Bats tests (two skipped), and 13 cleanup assertions; the pre-push hook passed 122 files/2,240 tests.
- [x] Final integration review — three independent P0/P1 passes approved the whole delta after regression-driven hardening for manifest downgrades, usage-sidecar confinement, complete artifact scans, scan/trace contradictions, finding identity ownership, and indexed-PNG palette validation.
- [x] Final integration automated verification — after merging `origin/main` at `e4143bca`, `npm test` passed 1,451 Vitest files (one skipped), 17,345 tests (12 skipped), all 12 isolation suites, 138 Bats tests (two skipped), and 13 cleanup assertions; the qa-browser ratchet also reports no regressions. A later sync to `e7189751` is covered by focused overlap, pre-push, and the required merged-main rerun.
- [x] Final integration annotation verification — refreshed A3 passed 18/18 and A4 passed 13/13 with ten hash-matched, decoded 1400x900 snapshots for run `20260803T132323Z-c4265452`.
- [x] Synced with `origin/main` through `e7189751`; after `main` advanced to release `0.16.1.0`, the integration release was rebased to `0.16.2.0`.

## Remaining (ordered)

- [ ] Push release `0.16.2.0`, merge PR #620, then rerun the merged-main verification gates.

## Deviations

- Stage 1 required three review fix rounds. The final design persists approval outcome in task stage state rather than inferring rejection from a feedback file, and distinguishes matrix dispatch from deterministic no-op.
- Stage 2 required two review fix rounds. The fold retains the prompt actually dispatched while allowing completion records to provide promoted output paths and terminal token data; malformed nested task stages are ignored instead of crashing the dashboard.
- Stage 3 required two review fix rounds. Backfill gaps now fail the pilot gate, invalid executor spans cannot override valid envelopes, malformed findings are never presented as clean zero, and legacy spans use `legacy_meta_span` instead of invented orchestrator provenance.
- Stage 4 required three review fix rounds. Pass promotion now depends on an immutable dispatch marker, exact navigation identity, ordered evidence, one recovery, positive timing, and three distinct signature-valid screenshots confined under a non-symlink unit screenshot root; historical unmarked status remains idempotent.
- The written Stage 5 estimate expected six LLM calls, but the truthful v3 execution made five: S4, S5, and reproduction were deterministic and therefore did not fabricate agent calls.
- Two matrix object-creation tests exceeded their former 35-second per-test budget only during the concurrent whole-suite run. Their explicit budget is now 120 seconds, and the exact file passes 29/29; the trace-size ratchet baseline was also refreshed for the intentional telemetry growth.
- The normal stage-done pause was skipped because the user explicitly requested continuous execution; automated and visual evidence were still captured before merge.
- Final review added fail-closed handling for incomplete scans and retained-but-inapplicable artifact collisions; the BCIN exit gate now refuses to certify a partial disk walk.

## Awaiting human confirmation

- none — the user pre-authorized continuous stage closure and requested all evidence be captured for final review.

## Gotchas & landmines

- Do not reintroduce file-existence inference for artifact applicability; stale `v3_user_feedback.md` is a covered regression.
- Do not make v3 S4/S5 spawn fake agents. Zero expected LLM calls is correct and must be rendered distinctly from missing usage.
- Do not edit or backfill the finalized 2026-08-02 run.
- Do not alter the stable Stage 5 evidence directory or the finalized 2026-08-03 run while performing the release ceremony.
- S7 matrix creator dispatch must overwrite the initial deterministic-noop mode with truthful call records.
- Avoid running another repository-wide suite concurrently in a second worktree; it can distort the matrix timing tests.

## Next command to run

```bash
git push origin codex/bcin-8194-annotation-fixes
```
