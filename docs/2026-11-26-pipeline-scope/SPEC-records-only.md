# Spec: Scorecard reads records only — V1

Status: proposed · Module `records-only` of the [capability map](capability-map-metrics.md) · Depends on: ledger-backfill, areview-scheduled, feature-rounds
Code style, commands and conventions: the same as [SPEC-plan-run-metrics](SPEC-plan-run-metrics.md) (pure builders, I/O only at the CLI edge, TDD, tests under `test(s)/`).

## Objective

The scorecard stops reading Claude and Codex transcripts, the Claude cost-state and the scheduled session JSON. Every
cost, time and human-effort number comes from `task-metric` rows. A guard test keeps it that way.

## Design

- **Delete:**
  - `readers/usage/` log readers: claude, claudeFiles, codex, codexFiles, sessionPricing, pricedSession, runCost*,
    runSteps, runWindows, runAttribution, runSharedGroups, runCostTranscript, runCostReport, cache, pickReading and
    partialReport;
  - `readers/areview/sessionLog*.mjs`.
  - The `usage` collect source keeps only the stamp reading. Stamps are not logs, and they still feed the evidence
    panels and run attribution.
- **Retire:** the stored `session-usage` and `run-cost` rows are retired explicitly as one family, after the backfill
  reconciliation, so nothing is counted twice.
- **Move to records:**

  | Consumer | New source |
  |---|---|
  | `metrics/totals.mjs` (Spend, AI time) | sum of records per function skill |
  | `metrics/cost.mjs` / `costSkills.mjs` (cost.*) | `taskCostMetrics` |
  | `metrics/formalShare.mjs` | `plan_round` steps |
  | `metrics/dims.mjs` (feature) | `context.jira_key` |
  | `ui/costSteps*.mjs` (Cost by step) | record `steps` |
  | `ui/featureCost.mjs`, `featureTable.mjs` | records (feature-rounds) |
  | `ui/formalCosts.mjs`, `formalTab.mjs` | `plan_round` rows |
  | `ui/costSessions.mjs` | "records behind a number" (the record path, attempts and source) |
  | `ui/planEvidence.mjs`, `authorEvidence.mjs`, `evidenceParts.mjs` | the record list. The transcript location string is removed |
  | `collector/settle/usage.mjs` | units are linked to records by `run_id`, the feature key and the PR; the model comes from `record.model` |
  | `collector/merge.mjs` | the usage-lane carry-over is removed |
  | `metrics/sessionSplit.mjs`, `sessionSpend.mjs`, `sessionParts.mjs`, `skillSessions.mjs`, `costPopulation.mjs` | costPopulation deleted; the other four moved to `backfill/` (only the backfill reconciliation reads session rows), so `metrics/` reads records only (done 2026-11-27) |

- **Guard `lib/tests/noSessionLogInScorecard.test.mjs`:** it fails on any file under `skills/harness-scorecard`
  (comments included, the same as `noBridgeSelector`) that does any of the following:
  - names `.claude/projects`, `.codex/sessions` or `logs/sessions`;
  - names `costSession` or `sessionFiles`;
  - imports `lib/task-metrics/costIo` or `transcript`, or `lib/run-trace/usage/sessionFiles`.

  The only exception is the one-time backfill tool. Besides the ledger it prices history from transcripts
  (design-backfill.md decision 2), so the guard exempts by name the files that need it: `scripts/backfill-task-metrics.mjs`
  and `scripts/lib/backfill/{inventory,planRecords,skillRecords}.mjs`. No module outside the backfill tool may import it.
  (Revised 2026-11-27 at T42; this spec first said the backfill reads only the ledger.)
- **Docs:** `METRICS-CATALOG.md`, the harness-scorecard SKILL.md collect line and AGENTS.md rule 7 are updated.

## Testing

- Every existing metric test is re-fixtured from usage rows to task-metric rows, and the expected values stay the same
  for the backfilled history.
- The guard has a self-test with a planted violation.
- `npx vitest run skills/harness-scorecard lib` passes.

## Success criteria

1. **Same totals:** after collect, every cost, time and per-success value for the 14 days before the switch equals the
   value before it, within tolerance (a before/after `status --json` diff saved in `tasks/evidence/`).
2. **No log reads:** the guard is green, and `rg` finds no session-log path in the scorecard.
3. **Evidence panels still work:** they show the records and the stamps, and Playwright evidence of them is saved.
