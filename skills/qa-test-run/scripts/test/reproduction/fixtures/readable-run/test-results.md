# Test Results: DEMO-1087 Reproduction gate fixture

Plan: [test-plan.md](../../test-plan.md) (Status at run: approved)
Run: 2026-10-23T10:00:00+08:00 · Env: https://qa.example.test/MicroStrategyLibrary/ · Build: synthetic · Project: Demo · Browser: Chromium 140 · User: `QA_LANE_1_USER` (env var; report author) · Runner: fixture · Model: fixture · Tester: test
Run state: **finished**

## Read this first

2 pass · 2 fail · 1 blocked · 1 not run of 6. Gaps: 1 passed case has 2 unrun variants.

### Issues found
- [I-01](findings/issues/I-01.md) [Report Editor] Apply after deleting Country shows "invalid FilterUnit" — TC-02 · product (confirmed) · Seen 3 of 3
- [I-02](findings/issues/I-02.md) [Report Editor] Save As drops the shortcut filter — TC-03 · product (suspected) · Seen 3 of 3
- [I-03](findings/issues/I-03.md) [Report Editor] Resume briefly shows an empty grid — TC-04 · product (intermittent) · Seen 1 of 3

### Blocked by cause
| Cause | Cases | Unblock |
| --- | --- | --- |
| [B-01](findings/blockers/B-01.md) The prompted template fixture is not shared with lane accounts | 1: TC-05 | Owner shares the template with the lane accounts, then rerun TC-05 |

## Summary
| | Pass | Fail | Blocked | Not run | Total |
| --- | --- | --- | --- | --- | --- |
| P0 | 2 | 2 | 1 | 1 | 6 |
| P1 | 0 | 0 | 0 | 0 | 0 |
| P2 | 0 | 0 | 0 | 0 | 0 |
| **All** | 2 | 2 | 1 | 1 | 6 |

Exit criteria: **pending**. Synthetic reproduction gate examples.

## Results
| Case | P | Category / Subcategory | Result | Finding |
| --- | --- | --- | --- | --- |
| TC-01 | P0 | Functional / Reproduction | pass | Gaps: paused mode, Save and View |
| TC-02 | P0 | Functional / Reproduction | fail | [I-01](findings/issues/I-01.md) |
| TC-03 | P0 | Functional / Reproduction | fail | [I-02](findings/issues/I-02.md) |
| TC-04 | P0 | Functional / Reproduction | pass | [I-03](findings/issues/I-03.md) intermittent |
| TC-05 | P0 | Functional / Reproduction | blocked | [B-01](findings/blockers/B-01.md) |
| TC-06 | P0 | Out of scope / Manual | not run | [X-01](findings/excluded/X-01.md) |

## Findings
| Finding | Kind | Cases | State | Next action |
| --- | --- | --- | --- | --- |
| [I-01](findings/issues/I-01.md) | product (confirmed) | TC-02 | 3 of 3 | awaiting human verdict |
| [I-02](findings/issues/I-02.md) | product (suspected) | TC-03 | 3 of 3; setup unverified | verify the target folder rights |
| [I-03](findings/issues/I-03.md) | product (intermittent) | TC-04 | 1 of 3 | watch in the next run |
| [I-04](findings/issues/I-04.md) | tool | TC-01 | recovered | use the menu path in the report |
| [B-01](findings/blockers/B-01.md) | blocker | TC-05 | blocked | share the template |
| [X-01](findings/excluded/X-01.md) | excluded | TC-06 | not run | owner runs manually |

## Test objects
| Object | Plan status | What happened | Verified | In inventory |
| --- | --- | --- | --- | --- |

## Defect candidates
| ID | Finding | Severity | Verdict | Reason | Jira |
| --- | --- | --- | --- | --- | --- |
| DC-01 | [I-01](findings/issues/I-01.md) | High | | | |

## Automation candidates
| Case | P | Title | Approve | Spec |
| --- | --- | --- | --- | --- |
| TC-01 | P0 | Passed P0 automation example A | | |
| TC-04 | P0 | Passed P0 automation example B | | |

## Notes for next time
- Synthetic fixture only; human decisions remain blank.
