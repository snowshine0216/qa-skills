# Live results format

Under the run root resolved in the [execution rules](execution-rules.md), each run folder holds:

```text
runs/<YYYYMMDD-HHMM>/
├── test-results.md          # live index, written only by the coordinator
├── findings/issues/I-NN.md  # reader issue reports
├── findings/blockers/B-NN.md
├── findings/excluded/X-NN.md
├── audit/I-NN.md            # attempts, gate, IDs for each issue
├── audit/cases/TC-NN.md     # per-case step logs written by lanes
└── evidence/                # screenshots
```

Link every Results, Findings, and candidate row to its exact relative file path. Keep the index free of run jargon: a reader should know within one screen what broke, what blocked the run, and what to do next.

```markdown
# Test Results: <KEY> <feature>

Plan: [test-plan.md](../../../../qa-test-plan/<FEATURE>/test-plan.md) (Status at run: approved)
Run: <ISO-8601 timestamp with explicit offset> · Env: <URL> · Build: <build> · Project: <project> · Browser: <browser> · User: `<ENV_VAR>` (env var; <role>) · Runner: <runtime> · Model: <actual model or unavailable> · Tester: <name>
Run state: **running (TC-01)**

## Read this first

<counts in one line>. Gaps: <N> passed cases have <M> unrun variants.

### Issues found
- [I-01](findings/issues/I-01.md) [<Area>] <symptom> — <cases> · <kind> · Seen <N> of <M>

### Blocked by cause
| Cause | Cases | Unblock |
| --- | --- | --- |
| [B-01](findings/blockers/B-01.md) <cause> | <N>: <TC-NN, ...> | <action> |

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

Read this first lists each issue on one line (fails first, then suspected and intermittent) and groups every blocked case under its cause, largest group first. Write `None.` under a heading that has nothing yet.

Use only `pass`, `fail`, `blocked`, `not run`, or live-only `running` in Results. Every fail links its `I-NN` report, every blocked row links its `B-NN` cause, every not-run row states a reason or links its `X-NN` record, and a pass with unreached variants notes `Gaps: <variants>`. Excluded findings never enter Defect candidates.

Findings lists every issue, blocker, and exclusion with the same Kind as its file. Each product issue file records its filing decision as one `- Jira:` or `- Filing:` bullet ([finding-template.md](finding-template.md)). Add only `product (confirmed)` issues to Defect candidates, and leave Verdict, Reason, and Jira blank for human review; only a human verdict of `real` authorizes a Jira handoff. Add every passed `automate: yes` case to Automation candidates, ordered P0 first and then by case order; leave Approve and Spec blank. Preserve human-edited cells when resuming, and keep all headings and blank tables so `readRun` can read every checkpoint.

The coordinator uses the [candidate operation](execution-rules.md#candidate-operation) when inserting or updating Defect candidates. It compatibly appends `First recorded at` and a table-local `qa-candidates/v1` binding for each newly inserted row. Preserve that exact field/binding across surrounding rewrites and resume. Leave the initial empty table above unchanged; the helper owns forward clock adoption, and existing legacy rows remain unknown. Verdict/Reason/Jira stay human-review cells, independent of technical confirmation and producer chronology.
