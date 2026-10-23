# Test Results: DEMO-1087 Reproduction gate fixture

Plan: [test-plan.md](../../test-plan.md) (Status at run: approved)
Run: 2026-10-23 10:00 · Env: https://qa.example.test · Build: synthetic · Project: Demo · Browser: Chromium · User: `QA_FIXTURE_USER` (env var; tester) · Runner: fixture · Model: fixture · Tester: test
Run state: **finished**

## Summary
| | Pass | Fail | Blocked | Not run | Total |
| --- | --- | --- | --- | --- | --- |
| P0 | 0 | 5 | 0 | 0 | 5 |
| P1 | 0 | 0 | 0 | 0 | 0 |
| P2 | 0 | 0 | 0 | 0 | 0 |
| **All** | 0 | 5 | 0 | 0 | 5 |

Exit criteria: **pending**. Synthetic reproduction gate examples.

## Results
| Case | P | Category / Subcategory | Result | Finding |
| --- | --- | --- | --- | --- |
| TC-01 | P0 | Functional / Reproduction | fail | findings/issues/I-01.md |
| TC-02 | P0 | Functional / Reproduction | fail | findings/issues/I-02.md |
| TC-03 | P0 | Functional / Reproduction | fail | findings/issues/I-03.md |
| TC-04 | P0 | Functional / Reproduction | blocked | findings/blockers/B-01.md |
| TC-05 | P0 | Out of scope / Manual | not run | findings/excluded/X-01.md |

## Findings
| Finding | Kind | Cases | State | Next action |
| --- | --- | --- | --- | --- |
| findings/issues/I-01.md | product (suspected) | TC-01 | 1 of 3 | reproduce twice, including a fresh session |
| findings/issues/I-02.md | product (suspected) | TC-02 | 3 of 3 | verify object and user setup |
| findings/issues/T-01.md | tool | TC-03 | recovered | continue with next case |
| findings/blockers/B-01.md | blocker | TC-04 | blocked | restore test environment |
| findings/excluded/X-01.md | excluded | TC-05 | not run | owner decides whether to run |

## Test objects
| Object | Plan status | What happened | Verified | In inventory |
| --- | --- | --- | --- | --- |

## Defect candidates
| ID | Finding | Severity | Verdict | Reason | Jira |
| --- | --- | --- | --- | --- | --- |
| DC-01 | findings/issues/I-03.md | Major | | | |

## Automation candidates
| Case | P | Title | Approve | Spec |
| --- | --- | --- | --- | --- |
| TC-06 | P0 | Passed P0 automation example A | | |
| TC-08 | P0 | Passed P0 automation example B | | |
| TC-07 | P1 | Passed P1 automation example | | |

## Notes for next time
- Synthetic fixture only; human decisions remain blank.
