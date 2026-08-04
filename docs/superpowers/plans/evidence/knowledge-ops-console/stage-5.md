# Stage 5 Verification — Explicit Evaluation Dossiers and Disabled Drafts

**Branch:** `codex/knowledge-ops-design-source-s5`

**Design contract:** `knowledge-ops-console` / `2026-08-04-v1`

**Verified:** 2026-08-05

## TDD evidence

- Catalog red: the first focused run failed because `evaluationCatalog.mjs` did not exist.
- Catalog green: four suite summaries, exact row fields, phase 4.5 and golden dossiers, direct source bodies, readable references, exact draft schema, disabled state, and governed JSON non-mutation now pass.
- API red: suite/dossier and draft endpoints first returned 404; exact GET/POST contracts now pass, and an over-broad missing-resource classifier exposed by an unknown draft field was narrowed from 404 to the correct 400.
- Browser green: all ten desktop contracts passed. The mobile JSON journey initially observed the dossier's existing button label before the nested viewer completed; the contract now waits for the nested dialog's accessible name. Visual inspection then caught and fixed long-digest mobile widening.
- Full-gate red: the existing unreadable-evaluation-root regression returned `ENOTDIR` while probing for optional fixture cases. The root selector now treats both `ENOENT` and `ENOTDIR` as an absent optional fixture and preserves the original evaluation diagnostic path.

## Automated verification

| Check | Result |
|---|---|
| Catalog and evaluation regressions | 3 files, 24 tests passed. |
| Suite/dossier/draft API | 2 focused tests passed with 10 unrelated server tests skipped. |
| Desktop MX-01 evaluation contract | 10/10 passed, zero retries. |
| Light/mobile MX-05 applicable contract | 6/6 passed, zero retries. |
| Patch and module syntax hygiene | `git diff --check` and explicit module syntax checks exited 0. |
| Full repository release gate | 1,510 Vitest files passed with 1 skipped; 17,673 tests passed with 12 skipped; 12 isolation suites, 151 Bats tests, and 13 cleanup assertions passed. |

## Browser evidence

| State | Artifact | Inspection |
|---|---|---|
| Suite and case catalog | `output/playwright/knowledge-ops/v1/production/stage-5-evaluation-table-MX-01.png` | Four suite purposes and every query/result/dataset/gate are readable without a dropdown. |
| Phase 4.5 dossier | `output/playwright/knowledge-ops/v1/production/stage-5-phase45-dossier-MX-01.png` | Focused hierarchy exposes pinned inputs, cutoff, snapshots, result, gates, and exact reference action. |
| Upload-security body | `output/playwright/knowledge-ops/v1/production/stage-5-upload-security-body-MX-05.png` | Actual Pattern/Application/Acceptance Markdown is direct, readable, and free of expandable or synthesized rationale. |
| Exact JSON | `output/playwright/knowledge-ops/v1/production/stage-5-exact-json-MX-05.png` | Exact `phase45.json` is readable inside the mobile sheet with wrapped digest and no horizontal overflow. |
| Disabled draft | `output/playwright/knowledge-ops/v1/production/stage-5-evaluation-draft-MX-05.png` | Consequence explicitly says not enabled, will not run automatically, and governed JSON was unchanged. |

All listed screenshots were opened at original resolution. Desktop density, modal focus hierarchy, source-body readability, light-theme contrast, mobile wrapping, and fixed action placement were inspected.

## Milestone result

Evaluations now explains all accepted suites and case inputs at a glance. A selected case opens a focus-owned dossier with exact query/result/dataset/cutoff/gates/snapshots, direct source knowledge, governed JSON, golden components, and latest result. Add/Edit writes validated disabled drafts only and never mutates or enables committed evaluation JSON.
