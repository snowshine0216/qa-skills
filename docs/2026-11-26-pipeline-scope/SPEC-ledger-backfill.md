# Spec: Backfill task metrics from the scorecard ledger — V1

Status: proposed · Module `ledger-backfill` of the [capability map](capability-map-metrics.md) · Depends on: plan-metrics, run-metrics, author-metrics, fixjobs-metrics, verify-metrics
Code style, commands and conventions: the same as [SPEC-plan-run-metrics](SPEC-plan-run-metrics.md) (pure builders, I/O only at the CLI edge, TDD, tests under `test(s)/`).

## Objective

Write `qa-task-metrics/v1` records for every historic run of the newly adopted skills, so removing the scorecard's
session-log readers loses no total. The ledger audit is in the [capability map](capability-map-metrics.md#backfill-audit-ledger-outputharness-scorecardledgersqlite-run-2026-11-26).
That audit found a priced ledger row or a live transcript for every stamped session, except 1 Codex defect-verify
session, which has neither.

## Design

- **CLI:** `node skills/harness-scorecard/scripts/backfill-task-metrics.mjs [--skill <s>] [--dry-run]`. It is a one-off
  migration owned by the ledger's owner, and it reads the ledger read-only.
  - It builds each record with the skill's own pure builder, so the field rules exist in one place. Only the cost input
    is ledger-derived.
  - It writes through `writeTaskMetrics` into each run's `metrics/`.
- **Source order per session:**
  1. A live transcript: the skill's own `metrics.mjs --backfill` prices it as `transcript`.
  2. The ledger's `run-cost` row with `stepsFrom: "trace"`: steps and totals.
  3. The ledger's whole-session `session-usage` row for a single-run session: one `(not recorded)` step.
  4. A multi-run session with no per-run split in the ledger (`sharedWith` set, `byRun` zero): one `shared_session`
     record, counted once (owner decision 3).
  5. Otherwise `unavailable`.

  Ledger-derived cost is `backfill` with `context.backfill_from` set (decision 4). Codex tokens-only sessions become
  `unavailable`, with the tokens kept in the step.
- **Ledger reads:** the latest revision per row id, including `retired` revisions, so the backfill still works after
  the usage source has stopped.
- **Idempotent:** it never overwrites a record whose cost source is not `backfill`. A re-run writes nothing new.
- **Reconciliation report (dry run and real run):** for each skill, the records' total next to the scorecard's current
  total for that skill. A difference above `SUM_TOLERANCE` aborts the real run.
- **Human minutes and plan rounds in history:**
  - Human minutes come from the `owner-minutes:<n>` trace reasons where present, otherwise 0.
  - Plan folders with no trace get one round, `r1`, whose steps say `(not recorded)`.

## Testing

- **Pure:** the source-order chooser for each of the five cases, the shared-session builder, and the reconciliation.
- **I/O:** a temp ledger (node:sqlite) seeded with real row shapes (copied from the audit, no secrets) and temp run
  folders. A subprocess smoke test for `--dry-run`.

## Success criteria

- A dry run on the primary checkout reports, for each of the five skills, totals equal to the scorecard's current totals.
- The real run writes valid records for all stamped runs (≈ 41 sessions).
- A second real run writes nothing.

## Boundaries

- **Ask first:** before the real run on the primary checkout (show the dry-run report).
- **Never:** write to the ledger; read session logs from the scorecard code.
