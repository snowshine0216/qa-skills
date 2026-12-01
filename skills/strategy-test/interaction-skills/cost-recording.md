Purpose: Record timing + optional run-level token totals for manual
`strategy-test` browser runs. For agent-driven runs, use the companion runner
at `bin/strategy-test-run`, which wraps `strategy-test-cost init/start/end/aggregate`
internally and also handles `<usage>` capture and end-of-run consolidation.
This doc covers the **legacy manual path**; the companion runner's default
behavior is documented in `SKILL.md` Quick start.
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

`strategy-test-cost aggregate <run-dir> [--run-id <id>] [--run-usage <path>]`

When `--run-usage <path>` is provided, the aggregate reads the canonical
`run_usage.json` shape (`captured_keys`, `missing_keys`, `totals`, etc.) and
renders `cost_report.json.run_usage_capture` alongside stage timing. Missing /
unreadable / invalid files exit non-zero with `RUN_USAGE_INVALID`.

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

## Companion runner integration

When running under `strategy-test-run`, the operator does **not** call
`strategy-test-cost` directly. The companion runner:

1. issues `strategy-test-cost init` on run start
2. manages three fixed stages:
   - `strategy-test session`
   - `consolidate findings`
   - `aggregate cost report`
3. passes `--run-usage <path>` to `strategy-test-cost aggregate` so token totals
   reflect exact captured `<usage>` data from `run_usage.json`
4. emits `cost_report.json.run_usage_capture` with `captured_keys`,
   `missing_keys`, `coverage_status`, and `breakdown_status`

When running manually, operators must still supply `run_usage.json` or
`run_usage.md` themselves and call `strategy-test-cost aggregate` directly —
`--run-usage` is optional.

### `capture-finding` needs a begun run; assert `"stored":true`

`strategy-test-run capture-finding <run-dir>` against a directory with no
`run_state.json` (never `begin`-ed) fails with `RUN_NOT_ACTIVE`; open one with
`strategy-test-run begin <run-id> --runs-root <root> --json`. With `--json`, every
failure (`RUN_NOT_ACTIVE`, a missing schema key, an unreadable `--from-file`, malformed
JSON) is a `{"ok":false,"error_code":…}` line on **stdout** with a non-zero exit, so a
piped call (`| tail`) hides it and the finding is silently lost. Redirect and assert:

```bash
strategy-test-run capture-finding "$RUN_DIR" --from-file finding.json --json > "$SCRATCH/cf.out" 2>&1
grep -q '"stored":true' "$SCRATCH/cf.out" || { cat "$SCRATCH/cf.out"; exit 1; }
```
