Purpose: Record timing and optional run-level token totals for a manual `strategy-test` browser run.
**Related:** [../SKILL.md](../SKILL.md), [./session-handling.md](./session-handling.md)

# Cost recording

## Bootstrap a run

```bash
RUN_ID="library-banner-smoke"
RUN_DIR="output/strategy-test/runs/${RUN_ID}"

strategy-test-cost init "$RUN_DIR" --run-id "$RUN_ID"
```

Why: `init` creates `stage_index.json` and `stage_index.json.bak` only. There is no `run_log.md` diary file in v1.

## Start and end a stage

```bash
strategy-test-cost start "$RUN_DIR" "Open rendered application" --attempt 1
# manual browser work happens here
strategy-test-cost end "$RUN_DIR" "Open rendered application" --attempt 1
```

Why: stage rows are timing-only in v1. Token totals stay run-level even when you record exact usage later.

## Optional run-level usage artifact

Preferred file: `"$RUN_DIR/run_usage.json"`

```json
{
  "input_tokens": 123,
  "output_tokens": 45,
  "cache_read_tokens": 0,
  "cache_creation_tokens": 0
}
```

Alternate file: `"$RUN_DIR/run_usage.md"`

```markdown
## Usage

- input_tokens: 123
- output_tokens: 45
- cache_read_tokens: 0
- cache_creation_tokens: 0
```

Gotcha: if both files exist, `run_usage.json` wins. If `run_usage.json` exists but is malformed, the helper warns and does not silently fall through to `run_usage.md`.

## Aggregate the run

```bash
strategy-test-cost aggregate "$RUN_DIR" --run-id "$RUN_ID"
```

Why: writes `cost_report.json` and `cost_report.md`. If no `run_usage.*` exists, the run-level token source is reported as `not reported`, and numeric token totals remain `0`.

## Machine contract

`stage_index.json` is the authoritative machine file:

```json
{
  "run_id": "library-banner-smoke",
  "stages": [
    {
      "stage": "Open rendered application",
      "attempt": 1,
      "stage_key": "open-rendered-application",
      "registered_at": "2026-04-23T04:00:00.000Z"
    }
  ]
}
```

Why: it owns run identity, canonical stage keys, and registration order. It is not a per-stage token map in v1.

## Operating limits

- Token scope is run-level only in v1.
- No diary file is maintained for this run in v1.
- One operator or one agent should write to a run directory at a time. Concurrent `start` / `end` commands against the same run are out of scope.
