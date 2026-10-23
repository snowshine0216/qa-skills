# Live results format

Under the run root resolved in [execution rules](execution-rules.md), create `<qa-plans-root>/<KEY>/runs/<YYYYMMDD-HHMM>/test-results.md` and the sibling directories `findings/issues/`, `findings/blockers/`, `findings/excluded/`, and `evidence/`. Use a separate data repository for normal production, or an explicitly injected fixture root that may be under primary output. Store every issue record, including recovered tool or automation issues, under `findings/issues/`; use the blockers and excluded directories for those finding kinds. Link each Findings and Results row to its exact file path so a reader never has to guess the directory. Use the shared `readRun` contract: required headings and tables must remain present in initial, running, paused, and finished files. Write and validate the index after every case.

```markdown
# Test Results: <KEY> <feature>

Plan: [test-plan.md](../../test-plan.md) (Status at run: approved)
Run: <ISO-8601 timestamp with explicit offset> · Env: <URL> · Build: <build> · Project: <project> · Browser: <browser> · User: `<ENV_VAR>` (env var; <role>) · Runner: <runtime> · Model: <actual model or unavailable> · Tester: <name>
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

Keep all headers and blank candidate tables so `readRun` can consume every checkpoint. Use only `pass`, `fail`, `blocked`, `not run`, or live-only `running`. Every blocked or not-run row has a reason. `pass` requires evidence for every expected result. Findings include issues, blockers, exclusions, and recovered tool failures; link each row to its file under the exact directory above and keep the file self-contained. Product findings begin as `product (suspected)`.

For a never-started case, retain every intended action in its finding as `Action: not attempted`, with `Actual: not observed`, zero attempts, and the reason. Use `not run` for a deliberate exclusion; a setup blocker can be `blocked` with zero actions and attempts. Excluded findings never enter Defect candidates.

For a partially executed case that is blocked or stopped, preserve every performed action, timestamps, observed Actual, screenshots, and actual attempt count in the linked blocker or issue. Mark only untouched remaining actions `Action: not attempted` and `Actual: not observed`; explain why and how to resume. If an expectation already failed, retain `fail`; use `blocked` only when no expectation failure was observed and remaining work cannot continue, including deliberate exclusion of that work. Never zero existing attempts or replace observed Actual with `not observed`.

Add only fully confirmed product issues to Defect candidates, and leave Verdict, Reason, and Jira blank for human review. The gate requires 3 of 3 timestamped attempts, including a fresh session with sign-out/in and hard reload; verified setup (objects reopened and matched to the plan, with permissions checked); an expected result traced to an acceptance criterion, design, or linked defect; and a complete Jira-ready record. Name a passing neighboring control case when one exists. Any unmet check stays `product (suspected)`, names exactly what is missing, and remains out of Defect candidates. Tool, automation, setup, blocker, and excluded findings never enter that table. Add every passed `automate: yes` case to Automation candidates, ordered P0 first and then by priority and case order; leave Approve and Spec blank. Only a human verdict of `real` can authorize a Jira handoff. Preserve verdict, reason, Jira, Approve, and Spec cells when resuming. Suggested fixes go in Notes for next time, never in the approved plan.
