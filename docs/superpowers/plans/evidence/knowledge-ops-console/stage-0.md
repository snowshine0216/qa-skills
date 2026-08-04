# Stage 0 Verification — Deterministic Harness and Baseline

**Branch:** `codex/knowledge-ops-design-source-s0`

**Design contract:** `knowledge-ops-console` / `2026-08-04-v1`

**Verified:** 2026-08-04

**Shipped:** PR [#633](https://github.com/xuyin_mstr/qa-skills/pull/633), squash merge `c113cc3b5468e43066305619ac1096078d133c3e`

## TDD evidence

- Fixture contract red: 3/3 tests failed with `ENOENT` for the absent tracked fixture files.
- Fixture contract green: 3/3 tests passed after adding frozen inventory, manifest, evaluation, and source-knowledge fixtures.
- Fixture workspace red: module import failed because `knowledgeOpsFixture.mjs` did not exist.
- Fixture workspace green: isolated roots were copied and removed successfully; the production server started without operator output.
- Legacy evaluation isolation red: the deterministic seed contract failed because `seedLegacyEvaluation` did not exist.
- Legacy evaluation isolation green: the tracked phase-zero input now builds a digest-bound 33-case run with all four preview artifacts and no dependency on ignored operator output.
- Operation ordering red: sync and evaluation registry tests observed terminal events before `lease-released` (`3` was not less than `2`).
- Operation ordering green: both registries release the shared lease before exposing terminal state.
- Lease retry review red: both registries treated a failed release attempt as successful and called `release()` only once.
- Lease retry review green: the release marker advances only after a successful effect; both registries retry a transient failure and durably report the affected operation as failed.
- Oracle CSP red: the headed browser reported blocked inline script and data-image errors.
- Oracle CSP green: the local oracle executes its interactive design, loads repository-pinned fonts, and reports zero console errors.

## Automated verification

| Check | Result |
|---|---|
| Fixture/oracle contract | 3 files passed, 8 tests passed. |
| Immediate evaluation after terminal sync | 1 passed, 8 skipped; 20/20 sync-to-evaluation sequences returned `202`. |
| Dashboard unit baseline | 21 files passed, 108 tests passed. |
| Lease release ordering and retry | 2 files passed, 12 tests passed. |
| Existing dashboard Playwright regression | 17/17 tests passed against the deterministic evaluation seed. |
| Main-output boundary | `valid: true`, no forbidden worktree paths, no paths outside main output. |
| Full repository release gate | Vitest: 1,505 files passed, 17,639 tests passed, 12 skipped; isolation: 12 suites; Bats: 151 passed; cleanup: 13 passed. |

## Browser evidence

| View | Artifact | Inspection |
|---|---|---|
| Desktop `1440 × 900` | `output/playwright/knowledge-ops/v1/oracle/stage-0-inventory-desktop.png` | Local Bricolage/Source Code fonts rendered; five destinations, hierarchy, filters, rows, and status colors are legible; no clipping or overlap. |
| Mobile `390 × 844` | `output/playwright/knowledge-ops/v1/oracle/stage-0-inventory-mobile.png` | Header wraps intentionally; navigation remains reachable; metrics become a 2×2 grid; filters and actions remain visible; rows compact without body-level horizontal overflow. |

Both headed states were opened through `playwright-cli`, re-snapshotted after viewport changes, captured at CSS scale, opened with the local image viewer at original resolution, and produced zero browser console errors or warnings. Generated PNGs remain untracked under `output/playwright/`.

## Milestone result

The committed oracle and tracked fixture set are clean-clone inputs, the isolated production server starts without operator output, the pre-existing browser suite no longer copies ignored evaluation output, design identity is pinned, mutable roots remain temporary/main-owned, the terminal-operation lease race is covered and fixed, and release `0.16.12.1` passes all four repository gates.
