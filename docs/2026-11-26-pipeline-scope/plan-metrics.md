# Implementation Plan: every skill writes its cost, time and effort record; scorecard by feature, round and stage

Source specs (approved by the owner on 2026-11-26), all in this folder:

- [capability map](capability-map-metrics.md);
- [contract-ext](SPEC-contract-ext.md);
- [verify](SPEC-verify-metrics.md);
- [plan/run](SPEC-plan-run-metrics.md);
- [author](SPEC-author-metrics.md);
- [fix-jobs](SPEC-fixjobs-metrics.md);
- [areview scheduled](SPEC-areview-scheduled.md);
- [backfill](SPEC-ledger-backfill.md);
- [records-only](SPEC-records-only.md).

**Task list:** [todo-metrics.md](todo-metrics.md). This file sits beside the specs, following the repo's
`docs/2026-11-26-pipeline-scope/{plan,todo}.md` precedent. `tasks/todo.md` still holds unchecked boxes from the
earlier defect-verify rename plan and is left untouched.

**Branch:** `claude/scorecard-pipeline-metrics-contract-c93991`.

**Node:** `export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh" && nvm use` (from `.nvmrc`).

**Focused tests:**

```
npx vitest run lib/task-metrics lib/tests skills/defect-verify skills/qa-test-plan skills/qa-test-run skills/qa-wdio-author skills/qa-wdio-fix-jobs skills/automation-review skills/harness-scorecard
```

## Overview

- **The fix comes first.** The defect-verify double count is fixed before anything else (owner, 2026-11-26).
- **Shared building blocks come second.** `lib/task-metrics` gains `steps`, the `backfill` source, the effort log and
  the own-cost helper.
- **Then each skill writes detailed records:**
  - defect-verify gets stages, skipped and pilot records, and an order gate;
  - qa-test-plan gets review rounds with TLA+/PBT and the owner's decision;
  - qa-test-run gets RUN_ID rounds, lanes and owner effort;
  - qa-wdio-author, qa-wdio-fix-jobs and scheduled automation-review write records too.
- **The scorecard gains two views:** Cost by feature → round, and Defect verify (defect → run → stage).
- **Last, history moves out of the ledger.** Backfill writes records from it, and then the scorecard stops reading
  session logs, with a guard test.

## Architecture decisions

- **Records are written by the skill that did the work.** They are built by a pure builder in the skill, and the I/O sits
  at its CLI edge. The scorecard only reads `task-metric` rows. A skill reads its own transcript only in its end step
  (owner decision 1).
- **Contract changes stay additive.** `steps` (with `phase` and `status`), `backfill`, `shared_session`,
  `verify_batch` and `defect_assessment` are optional or new values. Every existing record stays valid, and the
  schema name stays `qa-task-metrics/v1`.
- **Cost is split by window, never evenly** (decision 2). In batch mode a run gets its own subagent plus the
  orchestrator's usage inside its own step windows, and the rest goes to a `verify_batch` or `shared_session` record.
  No usage entry is counted twice. Every multi-run fixture asserts this.
- **T1 builds the defect-verify split locally first,** so the fix lands fast. T7 then moves the window logic into
  `lib/task-metrics/ownCost.mjs` and points defect-verify at it. The tests stay the same, so the move is a refactor.
- **Writing records never blocks a skill.** A failure prints one warning line, and the skill exits as before.
- **The scorecard keeps its old readers until backfill has reconciled** (T36). Removing them (T38–T43) only starts after
  the owner has seen the dry-run report.
- **Delegation:** the phases after Checkpoint C can run in parallel, one checkout each. Shared files (`lib/task-metrics`,
  the adoption guard, `readers/usage/adopted.mjs`, `AGENTS.md`) are changed only by the coordinator, one at a time.

## Phases

| Phase | Tasks | Ends with |
|---|---|---|
| 0 Baseline | T0 | before-snapshot evidence |
| 1 Double-count fix | T1–T2 | Checkpoint A |
| 2 Contract | T3–T8 | Checkpoint B |
| 3 defect-verify detail | T9–T12 | Checkpoint C |
| 4 qa-test-plan | T13–T17 | |
| 5 qa-test-run | T18–T20 | Checkpoint D |
| 6 Scorecard views | T21–T27 | Checkpoint E (Playwright) |
| 7 Other skills (parallel) | T28–T33 | Checkpoint F |
| 8 Backfill | T34–T36 | Checkpoint G (**owner approves the real run**) |
| 9 Records only | T37–T43 | Final checkpoint |

## Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| The batch split leaves orchestrator usage that matches no run window (F1) | High | `verify_batch` takes the remainder. A fixture checks that the sum equals the session total, so nothing is dropped and nothing is counted twice. |
| A run with no trace (most history) cannot be split | Medium | Its cost is `unavailable` per run and its whole session goes on a shared record. The scorecard shows it as "not split", never as a guess. |
| Adoption drops run-cost rows before the views move, and the Formal tab goes blank | High | The skills join `ADOPTED_SKILLS` only in T37, after backfill. Until then the Formal tab keeps its current source. |
| Retiring old rows hides history that backfill needs | High | Backfill reads the latest revision including `retired` (T34). Retiring happens last (T41). |
| Backfill totals drift from today's scorecard | High | The reconciliation aborts the real run above `SUM_TOLERANCE`, and the owner reviews the dry run. |
| The step order gate breaks a valid flow (for example `CONFIRM_IN_UI`, or a skipped approval in pilot) | Medium | The gate covers only `comment`, `apply` and `browser-confirm`, and pilot has none of them. A subprocess test runs each SKILL.md path. |
| The rename breaks saved links or the API | Low | `rtt-verify` stays an alias, with a test. |
| A large consumer migration in the scorecard | Medium | It is split into four tasks (T38–T41), each re-fixtured with the same expected values. T43 diffs `status --json` before and after. |

## Open questions

None blocking. Owner gates still to come:

- Checkpoint G: the dry-run report, before the real backfill writes into the primary checkout.
- The review checkpoints marked "review with owner".
