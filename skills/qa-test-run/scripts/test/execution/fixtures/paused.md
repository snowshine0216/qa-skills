# Test Results: DEMO-1086 Counter fixture

Plan: [test-plan.md](../../test-plan.md) (Status at run: approved)
Run: 2026-10-23 09:30 · Env: http://127.0.0.1:4173 · Build: local fixture · Project: Synthetic · Browser: Chromium · User: `QA_FIXTURE_USER` (env var; anonymous fixture) · Runner: code-engine · Model: test fixture · Tester: QA test runner
Run state: **paused: fixture session stopped after TC-01**

## Summary
| | Pass | Fail | Blocked | Not run | Total |
| --- | --- | --- | --- | --- | --- |
| P0 | 1 | 0 | 1 | 0 | 2 |
| P1 | 0 | 0 | 0 | 0 | 0 |
| P2 | 0 | 0 | 0 | 0 | 0 |
| **All** | 1 | 0 | 1 | 0 | 2 |

Exit criteria: **not met**. Synthetic checkpoint.

## Results
| Case | P | Category / Subcategory | Result | Finding |
| --- | --- | --- | --- | --- |
| TC-01 | P0 | Functional / Counter | pass |  |
| TC-02 | P0 | Functional / Counter | blocked | [Blocker: fixture session unavailable](findings/blockers/TC-02-session.md) |

## Findings
| Finding | Kind | Cases | State | Next action |
| --- | --- | --- | --- | --- |
| [TC-02 session blocker](findings/blockers/TC-02-session.md) | blocker | TC-02 | open | restore named fixture session, then resume |

## Test objects
| Object | Plan status | What happened | Verified | In inventory |
| --- | --- | --- | --- | --- |

## Defect candidates
| ID | Finding | Severity | Verdict | Reason | Jira |
| --- | --- | --- | --- | --- | --- |

## Automation candidates
| Case | P | Title | Approve | Spec |
| --- | --- | --- | --- | --- |

## Notes for next time
- Synthetic fixture; no product claim.
