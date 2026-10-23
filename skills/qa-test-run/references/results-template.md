# Live results format

Create `qa-plans/<KEY>/runs/<YYYYMMDD-HHMM>/test-results.md`. Use the shared `readRun` contract: required headings and tables must remain present in initial, running, paused, and finished files. Write and validate the index after every case.

```markdown
# Test Results: <KEY> <feature>

Plan: [test-plan.md](../../test-plan.md) (Status at run: approved)
Run: <timestamp> · Env: <URL> · Build: <build> · Project: <project> · Browser: <browser> · User: `<ENV_VAR>` (env var; <role>) · Runner: <runtime> · Model: <actual model or unavailable> · Tester: <name>
Run state: **running (TC-01)**

## Summary
| | Pass | Fail | Blocked | Not run | Total |
| --- | --- | --- | --- | --- | --- |
| P0 | 0 | 0 | 0 | 1 | 2 |
| P1 | 0 | 0 | 0 | 0 | 0 |
| P2 | 0 | 0 | 0 | 0 | 0 |
| **All** | 0 | 0 | 0 | 1 | 2 |

Exit criteria: **pending**. <explanation>

## Results
| Case | P | Category / Subcategory | Result | Finding |
| --- | --- | --- | --- | --- |
| TC-01 | P0 | Functional / <group> | running | |
| TC-02 | P0 | Functional / <group> | not run | <reason> |

## Findings
| Finding | Kind | Cases | State | Next action |
| --- | --- | --- | --- | --- |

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
- <suggested plan fix or lesson>
```

Keep all headers and blank candidate tables so `readRun` can consume every checkpoint. Use only `pass`, `fail`, `blocked`, `not run`, or live-only `running`. Every blocked or not-run row has a reason. `pass` requires evidence for every expected result. Findings include issues, blockers, exclusions, and recovered tool failures; link each row to its file under `findings/` and keep the file self-contained. Product findings begin as `product (suspected)`.

The defect-candidate gate requires 3 of 3 reproductions, including one fresh session; verified setup and permissions; an expected result traced to an acceptance criterion, design, or linked defect; and a Jira-ready record. Only a human verdict of `real` can authorize a Jira handoff. Preserve verdict, reason, Jira, Approve, and Spec cells when resuming. Suggested fixes go in Notes for next time, never in the approved plan.
