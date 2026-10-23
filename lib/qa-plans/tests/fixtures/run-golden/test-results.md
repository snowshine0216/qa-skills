# Test Results: BCIN-8171 Library Report object browser shows object information

Plan: [test-plan.md](../../test-plan.md) (Status at run: approved)
Run: 2026-10-23 14:05 · Env: `https://<env>/MicroStrategyLibrary/` · Build: 26.08.0012 · Project: Tutorial · Browser: Chrome 141 · User: `QA_USER_AUTHOR` (env var) · Runner: grok (native) · Tester: QA-Test bot
Run state: **finished** 15:12 <!-- live values: running (TC-xx) · paused: <reason> · finished -->

<!-- PROTOTYPE for wayfinder ticket #1073. Run data is invented to show the shape. Throwaway. -->

This file is updated after every case. A finding is written to its own file the moment it is seen. A resumed run reads this file and `findings/` before picking the next case.

## Summary

| | Pass | Fail | Blocked | Not run | Total |
| --- | --- | --- | --- | --- | --- |
| P0 | 1 | 0 | 0 | 1 | 2 |
| P1 | 6 | 1 | 0 | 0 | 7 |
| P2 | 2 | 1 | 1 | 0 | 4 |
| **All** | 9 | 2 | 1 | 1 | 13 |

Exit criteria: **not met**. TC-02 (P0) was not run; TC-06 (P1) failed and has no Jira yet.

## Results

| Case | P | Category / Subcategory | Result | Finding |
| --- | --- | --- | --- | --- |
| TC-01 | P0 | E2E / Object selection journey | pass | |
| TC-02 | P0 | E2E / Developer parity | not run | [Excluded: needs Developer on a Windows VM](findings/excluded/TC-02-needs-developer.md) |
| TC-03 | P1 | Functional / Navigation state | pass | |
| TC-04 | P1 | Functional / Navigation state | pass | [Issue (recovered): popup-tree click missed once](findings/issues/I-01-popup-tree-click-missed.md) |
| TC-05 | P1 | Functional / Type and subtype labels | pass | |
| TC-06 | P1 | Functional / Type and subtype labels | **fail** | [Issue: Python query report shows Type "Report"](findings/issues/I-02-python-query-type-label.md) |
| TC-07 | P2 | Functional / Type and subtype labels | pass | |
| TC-08 | P1 | Functional / Grid layout | pass | |
| TC-09 | P2 | Functional / Sorting and preferences | **fail** | [Issue: blank Owner row moves between sorts](findings/issues/I-03-blank-owner-sort-unstable.md) |
| TC-10 | P1 | Functional / Sorting and preferences | pass | |
| TC-11 | P2 | Error / State recovery | blocked | [Blocker: limited user can still open the Restricted folder](findings/blockers/TC-11-restricted-folder-open.md) |
| TC-12 | P1 | X-Func / Filter qualification | pass | |
| TC-13 | P1 | Regression / Linked defects | pass | |

Results: `pass` (every expected result seen, with evidence) · `fail` · `blocked` (could not reach the check) · `not run` (skipped on purpose) · `running` (live only). No evidence means blocked, never pass.

## Findings

| Finding | Kind | Cases | State | Next action |
| --- | --- | --- | --- | --- |
| [I-01 Popup-tree click on folder `ALT` missed once](findings/issues/I-01-popup-tree-click-missed.md) | tool | TC-04 | recovered | none; watch for repeats |
| [I-02 Python query report in `FLD_OB_TYPES` shows Type "Report"](findings/issues/I-02-python-query-type-label.md) | product (confirmed) | TC-06 | open | verdict, then Jira |
| [I-03 Blank-Owner row in `FLD_OB_MIXED` moves between ascending sorts](findings/issues/I-03-blank-owner-sort-unstable.md) | product (suspected) | TC-09 | open, seen 1 of 3 | retest with throttled network |
| [TC-11 blocker: `QA_USER_LIMITED` can open `FLD_OB_ALT/Restricted`](findings/blockers/TC-11-restricted-folder-open.md) | setup | TC-11 | open | remove Browse right, re-run TC-11 |
| [TC-02 excluded: needs Developer](findings/excluded/TC-02-needs-developer.md) | manual | TC-02 | open | run by hand on the Windows VM |

## Test objects

| Object | Plan status | What happened | Verified | In inventory |
| --- | --- | --- | --- | --- |
| `RPT_OB_CORE` | existing | reused | opened | yes |
| `FLD_OB_MIXED` | to-create | created: 22 objects, 3 owners | re-opened, counted | recorded |
| `FLD_OB_EMPTY` | to-create | created | re-opened | recorded |
| `FLD_OB_ALT` | existing | reused | opened | yes |
| `FLD_OB_TYPES` | to-create (unverified) | created in project `Python QA` (needs Python enabled) | re-opened | recorded, recipe fixed |

## Defect candidates

Only **confirmed** product issues are listed. To be confirmed, an issue must pass the reproduction gate:

1. Reproduced **3 of 3** tries, and at least one try in a fresh session (sign out, then sign back in with a hard reload).
2. Setup ruled out: the objects were re-opened and match the plan, and the user has the rights the plan says.
3. The expected result comes from a source (AC, design or linked defect), not the tester's guess.
4. The record is Jira-ready: summary, env/build/project/browser, user and role, preconditions, numbered steps, expected (with source), actual (exact text), frequency, evidence, proposed severity.

Anything short of that stays `product (suspected)` in Findings, with what is missing, and never goes to Jira.

A person fills in **Verdict**. The Jira bot logs only `real` rows and writes the key back here.

| ID | Finding | Severity | Verdict | Reason | Jira |
| --- | --- | --- | --- | --- | --- |
| DC-1 | [I-02 Python query report shows Type "Report"](findings/issues/I-02-python-query-type-label.md) | Major | | | |

## Automation candidates

Every passed case marked `automate: yes` in the plan, P0 first. A person marks **Approve**; QA-Automation-Author bot writes specs only for approved rows.

| Case | P | Title | Approve | Spec |
| --- | --- | --- | --- | --- |
| TC-01 | P0 | Browse metadata, add an object, apply and run the report | | |
| TC-03 | P1 | Parent sort comes back after opening an attribute's children | | |
| TC-04 | P1 | Search, then switching folder in the popup tree, loads the new folder cleanly | | |
| TC-05 | P1 | Prompt shows its detailed subtype | | |
| TC-08 | P1 | Empty folder keeps full column headers after Tree → Flat | | |
| TC-10 | P1 | Column show/hide is kept for the same user only | | |
| TC-12 | P1 | Filter on a midnight DateTime element runs correctly | | |
| TC-13 | P1 | An unknown subtype shows "Unknown object type", never a number | | |

## Notes for next time

- Suggested plan fix: `FLD_OB_TYPES` must be created in a Python-enabled project. The plan was not edited; the lesson was added to the `strategy-test` inbox.
