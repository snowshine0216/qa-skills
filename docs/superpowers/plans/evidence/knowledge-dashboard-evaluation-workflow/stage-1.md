# Stage 1 evidence — main-root authority and genuine empty evaluation

Date: 2026-08-04  
Branch: `codex/knowledge-dashboard-eval-s1`  
Base: `origin/main` at `c3d3c2ea3f847675c5f69c0b26c981f2b61d4868`

## Milestone result

Dashboard code launched from the linked Codex worktree now resolves the Git main worktree through the absolute common Git directory. Production configuration, committed knowledge, dashboard state, evaluation runs, feedback, and verification output are rooted in the main checkout. The real main evaluation directory was absent throughout the empty-state proof, while Overview, Inventory, artifact preview, Evaluation guidance, Usage, and Retrieval controls remained usable.

## TDD evidence

The first focused RED run contained 14 expected failures: strict main-root mode did not exist, authoritative output builders did not exist, `DashboardRoots` did not exist, and the optional evaluation reader did not exist. After the minimal implementation, the same focused suite passed 55 tests.

The server/UI RED run then failed because summary output had no `evaluation_state` or root provenance. The GREEN run passed the focused server/readers suite, followed by 110 dashboard/lib tests and all 9 dashboard browser regressions.

Visual review caught one fixture defect: the first Usage screenshot exposed a temporary dashboard-state directory. The empty-state browser fixture was changed to use the real main-owned default, the browser test passed again, and the evidence was regenerated.

## Automated verification

| Gate | Result | Evidence |
|---|---|---|
| A1 strict main-root/output authority | PASS — 4 files, 47 tests when run with A1; strict failure and confined output covered | `lib/tests/env.test.mjs`, `lib/tests/output.authoritativeRoot.test.mjs`, `dashboardRoots.test.mjs`, `mainOutputBoundary.test.mjs` |
| A2 optional evaluation reader | PASS — 2 files, 11 tests | Missing, empty, unfinished, valid, invalid JSON, unsupported schema, digest mismatch, and unreadable-root cases |
| A3 real empty precondition | PASS — `state: absent`, `entry_count: 0`, `evaluation_root_created: false` | `output/verification/knowledge-dashboard-evaluation-workflow/s1/empty-precondition.json` under the main worktree |
| A4 API and browser empty behavior | PASS — 5 API tests and 1 Playwright empty-evaluation journey | The dashboard loaded without evaluation and preserved inventory preview/review behavior |
| A5 worktree boundary | PASS — `valid: true`, `linked_worktree: true`, no forbidden or outside-main mutable paths | `output/verification/knowledge-dashboard-evaluation-workflow/s1/worktree-boundary.json` under the main worktree |
| Dashboard regression | PASS — 13 files / 116 tests plus 12 Playwright tests | Existing theme, sync recovery, feedback, inventory, evaluation-fixture, retrieval, refresh, and layout behavior remained green |
| Repository gate | PASS — 1,482 test files passed, 1 skipped; 17,528 tests passed, 12 skipped; isolation, 138 Bats tests, and 13 cleanup assertions passed | `npm test`, all four gates green |

## Eyeball verification

| Gate | Result | Evidence |
|---|---|---|
| E1 empty Evaluation | PASS | `output/verification/knowledge-dashboard-evaluation-workflow/s1/empty-evaluation.png` |
| E2 inventory without evaluation | PASS | `output/verification/knowledge-dashboard-evaluation-workflow/s1/inventory-without-eval.png` |
| E3 main-root provenance | PASS after fixture correction | `output/verification/knowledge-dashboard-evaluation-workflow/s1/main-root-provenance.png` |

Observed good state:

- Evaluation displays a neutral `Not run`, four suite explanations, exact result filenames, disabled Stage 4 run control, refresh, and Usage navigation.
- Knowledge artifacts remain selectable and previewable; digest-bound approval and feedback controls remain visible.
- Usage shows the linked code root separately from the authoritative main, knowledge, output, evaluation, and dashboard-state roots. Every mutable root shown is under the main worktree output.
- Retrieval replay is disabled when no evaluation run exists.

## Coverage map

| Milestone claim | Evidence |
|---|---|
| Dynamic main-root-only authority | A1, A5, E3 |
| Real absent evaluation root is supported | A2, A3, A4, E1 |
| Non-evaluation dashboard remains useful | A4, E2 |
| Evaluation and Usage guidance is clear | A4, E1, E3 |

## Pre-landing review

Three read-only reviewers found no P0 issues. Their P1 findings were resolved before landing:

- Unreadable evaluation storage now becomes an explicit optional-evaluation diagnostic while inventory and Usage remain available.
- Nested suites/cases, oversized results, and unaddressable run IDs become per-run diagnostics instead of dashboard crashes or dead selections.
- Authoritative output rejects existing symlink components that escape the main output boundary.
- Refresh clears stale run, case, artifact, retrieval, and run-ID selections.
- CLI startup rejection is caught, reported, and assigned a failing exit status; its subprocess regression probe has a bounded timeout.
- Mutation request bodies stop accumulating after the 64 KB limit is crossed.

Remaining reviewer notes are bounded Stage 4 hardening opportunities: cap total evaluation-run enumeration and use atomic producer publication to further narrow filesystem race windows.

## Shipping record

- Pull request: [#627](https://github.com/xuyin_mstr/qa-skills/pull/627)
- Release: `0.16.8.0`
- Feature commit: `9d2b685e`
- Release commit: `0739521a`
- Merge commit: `4e4b61da21007fb1f5a17582e91c0b6f1f70ce7c`
- Merged at: `2026-08-04T05:36:41Z`
