# Spec: Scheduled automation-review sessions write their own records — V1

Status: proposed · Module `areview-scheduled` of the [capability map](capability-map-metrics.md) · Depends on: contract-ext
Code style, commands and conventions: the same as [SPEC-plan-run-metrics](SPEC-plan-run-metrics.md) (pure builders, I/O only at the CLI edge, TDD, tests under `test(s)/`).

## Objective

Scheduled automation-review sessions (A analyze, B hand, C file, D fix) run as `claude -p --output-format json` from
`scheduled.sh`, and the scorecard prices them by reading that session JSON (`readers/areview/sessionLog*.mjs`). C and D
are not stamped, so the JSON is their only cost record. After this change automation-review reads its own session JSON
at the end of each scheduled session, and the scorecard never opens it.

## Design

- **When:** in `scheduled.sh`, right after each `run_session`, when the JSON file exists.
  `run.sh metrics session --file <json> --letter <A|B|C|D> --run-id <id> [--case <caseKey>]` adds that session's cost as
  attempts on the run's existing records:
  - A adds a `scheduled-analyze` attempt to `review_run`;
  - B adds a `hand` attempt to the case's `failure_triage` when `--case` is given; scheduled.sh runs B per run folder, so without `--case` it goes to the run's `review_run` (decided at T33, 2026-11-27);
  - C adds a `file` attempt to `review_run`;
  - D adds a `fix` attempt to `script_fix`.
- **Cost:** `total_cost_usd` with `cost_source: "reported"`. `duration_ms` gives wall time and `duration_api_ms` gives AI
  time. `modelUsage` gives the model and tokens.
- **No double count:** a session that also has a stamp and a transcript is priced once, from the reported JSON. The
  helper drops the transcript window that has the same `session_id`.
- **Backfill:** `run.sh metrics backfill` also reads the existing `logs/sessions/*.json` (5 files from 2026-11-19).
- **Pure mapping:** `sessionJsonCost(json)` reuses `sessionLogReading.mjs` field rules. The rules move from the
  scorecard to `skills/automation-review/scripts/lib/metrics/sessionJson.mjs`.

## Testing

- **Pure:** `sessionJsonCost`, including an error session (`is_error`) and a session with no `total_cost_usd`. The
  attempt append for each letter. No double count when a stamp exists.
- **I/O:** a `scheduled.sh` dry path test with a fixture JSON.

## Success criteria

- After a scheduled C or D session, its cost is in a record.
- The scorecard's totals for the 5 historic sessions are unchanged after the backfill.
