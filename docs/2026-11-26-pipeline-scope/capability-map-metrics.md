# Capability Map: every skill writes its own cost and effort record; the scorecard never reads session logs

Status: approved with decisions (owner, 2026-11-26); module specs in progress. This replaces the single delta spec
[SPEC-plan-run-metrics.md](SPEC-plan-run-metrics.md), which becomes the spec of modules `plan-metrics`,
`run-metrics` and `feature-rounds` once this map is approved.

## Rule being enforced

The harness scorecard reads cost, time and human effort only from `qa-task-metrics/v1` records.
It never opens `~/.claude/projects`, `~/.codex/sessions` or the scheduled session JSON. Each skill writes its
own record in its end step, and that is where the skill reads its own transcript (AGENTS.md rule 7).
Owner, 2026-11-26: the rule applies to the scorecard only. A guard test enforces the
rule, the same way `noBridgeSelector.test.mjs` enforces the dispatch rule.

## Skills the scorecard prices from session logs today

| Skill | How it is costed today | Has its own record? |
|---|---|---|
| automation-review (review, hand) | records | yes |
| automation-review-file / -fix, **scheduled** sessions C and D | `readers/areview/sessionLogNewRows.mjs` reads the session JSON | **no** |
| defect-verify | records in code, but **0 records written** for its 17 runs (adopted after they ran); no human-effort or gate time | partly |
| qa-test-plan | stamps + transcripts (run-cost / session-usage) | **no** |
| qa-test-run | stamps + transcripts | **no** |
| qa-wdio-author | stamps + transcripts | **no** |
| qa-wdio-fix-jobs (direct) | stamps + transcripts | **no** |

## Backfill audit (ledger `output/harness-scorecard/ledger.sqlite`, run 2026-11-26)

The ledger is append-only, so it still holds the priced session rows after a transcript is deleted.

| Skill | Sessions stamped | Transcript still on disk | Priced row in ledger | Lost everywhere | Detail available for backfill |
|---|---|---|---|---|---|
| qa-test-plan | 7 | 3 | 6 | 0 | step split for 2 sessions (BCIN-6386-formal, traced); whole session for the rest |
| qa-test-run | 7 | 0 | 7 | 0 | whole session only (no lane split) |
| qa-wdio-author | 3 | 0 | 3 | 0 | whole session; 1 session (\$96.76) paid two runs |
| qa-wdio-fix-jobs | 4 + 3 Codex | 0 | 4 + 3 tokens-only | 0 | whole session; 2 sessions (\$38.46, \$74.15) paid two runs; Codex has tokens only, no USD |
| defect-verify | 17 (16 Claude, 1 Codex) | 0 | 16 | 1 (Codex, no transcript) | whole session only; batch sessions paid many runs (\$35.35 over 7, \$13.32 over 6, \$14.47 over 2), with no per-run split in the ledger |

What the audit shows:

- **Totals:** the ledger is enough to keep every total the scorecard shows today, so no history is lost.
- **Detail:** it is not enough for most historic per-round, per-step or per-lane detail. Backfilled records carry the
  session totals and one `(not recorded)` step.
- **No receipts before 2026-11-16:** runs from before then were never costed, so nothing changes for them.

**Ordering constraint:** backfill must run before the usage source is removed. Once that source stops emitting rows,
`retireMissing` marks them `retired` and `latestRows` hides them. They are still in the database, but backfill
would then have to read retired revisions.

## Modules

| Module id | Responsibility | Depends on |
|---|---|---|
| `contract-ext` | `lib/task-metrics` gains four things: the optional `steps`; a `backfill` cost source; a shared **human-effort log and CLI**; and a shared end-step helper (receipts → own sessions → cost split by stamp window and stage window) | — |
| `plan-metrics` | qa-test-plan writes `plan_round` records: rounds, TLA+/PBT steps, owner decision (`approved` / `changes-requested` / `rejected` + reason), review minutes and gate clock | contract-ext |
| `run-metrics` | qa-test-run writes `test_run` records (per RUN_ID, lane steps) and records human effort at each owner stop | contract-ext |
| `author-metrics` | qa-wdio-author writes a record per run (halt/resume = attempts, human approvals = effort) | contract-ext |
| `verify-metrics` | defect-verify: a per-stage record (Jira read, build inclusion, case plan, case verify, verdict, comment post, apply); batch-safe cost (fixes a 7× double count); records for skipped and pilot runs; a step order gate; human effort at the two approval gates | contract-ext |
| `verify-view` | Scorecard: rename **RTT verify → Defect verify** (old id kept as an alias); defect → run → stage drilldown with charts | verify-metrics |
| `fixjobs-metrics` | qa-wdio-fix-jobs (direct) writes a record per fix run (human plan approval = effort) | contract-ext |
| `areview-scheduled` | Scheduled automation-review sessions C and D write their records from their own session JSON, so the scorecard no longer reads it | contract-ext |
| `feature-rounds` | Scorecard: Cost by feature → round view with charts (TLA+, PBT, lanes, AI, machine and human time, skill version) | plan-metrics, run-metrics |
| `ledger-backfill` | One-off `backfill` records for qa-test-plan, qa-test-run, qa-wdio-author, qa-wdio-fix-jobs and defect-verify, read from the ledger, with live transcripts where they still exist. A session that paid several runs and has no per-run split in the ledger becomes one `shared_session` record linked to every run, counted once in totals | plan-metrics, run-metrics, author-metrics, fixjobs-metrics, verify-metrics |
| `records-only` | Scorecard (after `verify-view` too): delete the usage and session-log readers; take Spend, cost.*, featureCost and the Formal tab costs from records; add a guard test forbidding session-log reads outside a skill's own end step | ledger-backfill, areview-scheduled, feature-rounds |

Build order: `contract-ext` → `plan-metrics`, `run-metrics` → `feature-rounds` → `author-metrics`,
`fixjobs-metrics`, `verify-metrics`, `areview-scheduled` → `ledger-backfill` → `records-only`.

The two modules that come right after `contract-ext` (`plan-metrics` and `run-metrics`) can be built in parallel,
and so can `author-metrics`, `fixjobs-metrics`, `verify-metrics` and `areview-scheduled`, each in its own checkout.

## Human effort, one mechanism for every skill (`contract-ext`)

```
node lib/task-metrics/cli/effort.mjs --run-dir <dir> --skill <name> --activity <id> --minutes <n> [--note <text>] [--round <id>]
```

- The CLI appends to `<run-dir>/metrics/human-effort.jsonl`. The end step sums the entries into
  `human_intervention_minutes`, and `context` gets `human_minutes_<activity>` per activity. The note text is scrubbed
  with the same secret patterns.
- A gate clock is optional. A skill with stage traces also records the open→close wall time of its owner gates as
  `context.gate_wall_seconds`.
- qa-test-run asks for minutes at each owner stop and records each under its own activity:
  - `start-approval`: the account gate and the plan check;
  - `unblock`: a setup blocker the owner fixes;
  - `candidate-review`: filling in the Verdict and Approve cells;
  - `upload-confirm`.

  An `owner-wait` gate stage gives the clock. The record's minutes are the sum.
- qa-test-plan's `owner-review --close --minutes` writes through the same log (activity `plan-review`). qa-wdio-author
  and qa-wdio-fix-jobs use it at their human-approval stops (`plan-confirm`, `assertion-approval`).

## Decisions (owner, 2026-11-26)

1. Only the scorecard is barred from reading session logs. A skill's own end step reads its own transcript.
2. "defect-fix" means **defect-verify**. It is in scope as `verify-metrics` and `ledger-backfill`.
3. A backfilled session that paid several runs is split per run where the ledger already has the split. Otherwise
   it becomes one shared record linked to all its runs and counted once.
4. A new `llm_cost_source: "backfill"` marks history recovered from the ledger. `context.backfill_from` names the ledger row id.
