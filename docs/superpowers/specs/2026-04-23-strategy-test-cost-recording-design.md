# strategy-test — cost recording for manual browser runs

Date: 2026-04-23
Status: approved (review-aligned), implementation plan drafted
Related: `docs/superpowers/specs/2026-04-22-strategy-test-design.md`, `bin/strategy-test-cost`, `lib/strategy-test/costRecordingCli.mjs`, `lib/strategy-test/stageIndex.mjs`, `lib/cost-tracker/index.mjs`, `lib/cost-tracker/reportBuilder.mjs`, `lib/cost-tracker/usageParser.mjs`

## Goal

Add a small, optional shared helper so manual `strategy-test` runs can produce
per-run `cost_report.json` and `cost_report.md` without turning the skill into a
browser runner.

The design preserves four constraints:

1. `strategy-test` remains a docs-first knowledge skill. Any runtime helper
   lives outside `skills/strategy-test`; the skill itself only documents how to
   use it.
2. Stage timing is authoritative from explicit `start` / `end` timestamps.
3. Token capture in v1 is run-level only. One optional run-level usage artifact
   may provide exact totals; there is no per-stage token bookkeeping, no
   estimator fallback, and no `<usage>...</usage>` parsing.
4. `stage_index.json` remains the authoritative machine contract for stage
   identity and ordering, even though token scope is run-level in v1.

## Non-goals

- Building a `strategy-test` stage pipeline or orchestrator.
- Replacing `playwright-cli` with a custom runtime.
- Generating `run_log.md` or any other operator diary file.
- Reintroducing per-stage token artifacts in v1.
- Adding concurrent-writer support or locking for one run directory.
- Adding benchmark adapter code in `skills/strategy-test/benchmarks/`.
- Recording credentials, cookies, or any sensitive session material in run
  artifacts.

## Architecture

Three boundaries keep the feature small and understandable:

```text
┌──── Manual browser session ─────────────────────────────────────────────┐
│ Operator / agent runs playwright-cli against Chrome and the target app  │
│ No orchestration changes; stage names are chosen per run                │
└──────────────────────────────────────────────────────────────────────────┘

┌──── Shared strategy-test helper (new, optional) ────────────────────────┐
│ bin/strategy-test-cost                                                  │
│   init      -> create run dir + machine index                           │
│   start/end -> register stage + append timing events                    │
│   aggregate -> merge timing + optional run-level usage into reports     │
└──────────────────────────────────────────────────────────────────────────┘

┌──── Shared cost tracker (existing, extended) ───────────────────────────┐
│ buildStartEvent / buildEndEvent / aggregateEvents                       │
│ renderReportMarkdown                                                    │
│ collectUsageReportsWithFallback (strict-mode reuse, no new parser line) │
└──────────────────────────────────────────────────────────────────────────┘
```

`skills/strategy-test/` stays documentation-only. The optional runtime helper is
shared repo code (`bin/` + `lib/`), not `skills/strategy-test/scripts/**`.

## File layout

Per-run artifacts live under:

```text
output/strategy-test/runs/<run-id>/
├── cost_events.jsonl
├── stage_index.json
├── stage_index.json.bak
├── run_usage.json      # optional, preferred exact run-level token totals
├── run_usage.md        # optional alternate, parsed only via trailing ## Usage
├── cost_report.json
└── cost_report.md
```

New or updated implementation files:

```text
bin/
└── strategy-test-cost

lib/
├── strategy-test/
│   ├── costRecordingCli.mjs
│   └── stageIndex.mjs
└── cost-tracker/
    ├── index.mjs
    ├── reportBuilder.mjs
    └── usageParser.mjs

skills/strategy-test/
├── SKILL.md
└── interaction-skills/
    └── cost-recording.md
```

There is intentionally no new `skills/strategy-test/scripts/**` runtime code in
this design.

## `stage_index.json` contract

`stage_index.json` is retained in v1 for one reason: timing events are
append-only, but the run still needs a stable machine registry of which
`(stage, attempt)` pairs exist, what canonical machine key each one owns, and
what order they were registered in.

It is **not** a token-artifact map in v1.

Shape:

```json
{
  "run_id": "library-banner-smoke",
  "stages": [
    {
      "stage": "execute scenario 1",
      "attempt": 1,
      "stage_key": "execute-scenario-1",
      "registered_at": "2026-04-23T04:00:00.000Z"
    }
  ]
}
```

What it owns in v1:

1. the persisted `run_id` metadata for the run
2. the canonical `stage_key` for each `(stage, attempt)` pair
3. the registration order used for stable report rows
4. the extension point for future per-stage artifacts without renaming old runs

`start` and `end` are idempotent at the index layer for the same
`(stage, attempt)` pair: they reuse the existing entry instead of duplicating
it.

## Components

### `bin/strategy-test-cost`

Thin operator-facing CLI. Supports four subcommands:

| Subcommand | Reads | Writes |
| --- | --- | --- |
| `init <runDir> [--run-id <id>]` | CLI args | creates `runDir`, writes `stage_index.json` + `.bak` |
| `start <runDir> <stage> [--attempt N]` | `stage_index.json` | updates stage index, appends start event |
| `end <runDir> <stage> [--attempt N]` | `stage_index.json` | updates stage index, appends end event |
| `aggregate <runDir> [--run-id <id>]` | events + stage index + optional `run_usage.*` | `cost_report.json`, `cost_report.md` |

The CLI exits non-zero for unrecoverable operator-facing failures. It exits `0`
only for safe degradations such as missing optional token artifacts.

### `lib/strategy-test/costRecordingCli.mjs`

I/O boundary for the helper. Responsibilities:

1. Parse subcommands and options.
2. Bootstrap a run directory when `init` was skipped.
3. Read and write `stage_index.json` atomically, with `.bak` recovery.
4. Append `cost_events.jsonl` entries using shared event builders.
5. Resolve the optional run-level usage artifact in strict mode.
6. Compose the final report shape and write `cost_report.{json,md}`.

This module is the only place that touches the filesystem for the helper.

### `lib/strategy-test/stageIndex.mjs`

Pure helper module for stage validation and registration.

Responsibilities:

1. Validate stage names at the edge:
   - `trim()`ed value must be non-empty
   - no control characters
   - bounded length (`<= 120` characters after trim)
2. Validate attempts as positive integers.
3. Normalize a human stage name into a stable `stage_key`.
4. Register a `(stage, attempt)` pair without creating duplicates.
5. Preserve first-write ownership when two distinct stage names normalize to the
   same base, using deterministic hash suffixes for later collisions.

### `lib/cost-tracker/usageParser.mjs`

Do **not** add a new parser family. Extend the existing
`collectUsageReportsWithFallback` path with explicit strict options.

The function must accept a candidate-list entry shape in addition to the
existing string and `{ path, attempt }` shapes:

```js
collectUsageReportsWithFallback(runDir, {
  stageFiles: {
    __run__: { candidates: ['run_usage.json', 'run_usage.md'], attempt: 1 },
  },
  allowAgentUsageBlocks: false,
  estimator: undefined,
})
```

Strict-mode behavior for `strategy-test`:

1. Try `run_usage.json` first, then `run_usage.md`.
2. Parse JSON with `parseUsageSidecar`.
3. Parse markdown only through `parseUsageBlock`.
4. Ignore `<usage>...</usage>` blocks when `allowAgentUsageBlocks: false`.
5. Do not estimate missing tokens when `estimator` is absent.
6. If a candidate file is missing, continue to the next candidate.
7. If a candidate file exists but is malformed, warn and stop for that run; do
   not silently fall through to the alternate candidate.

The returned usage record is lifted into top-level run metadata; it is not
assigned to any individual stage.

### `lib/cost-tracker/index.mjs` and `lib/cost-tracker/reportBuilder.mjs`

The shared report shape is extended to support optional run-level token data:

```json
{
  "run_usage": {
    "source": "usage.json",
    "tokens": {
      "input": 123,
      "output": 45,
      "cache_read": 0,
      "cache_creation": 0
    }
  }
}
```

Rules:

1. `aggregateEvents` remains the authority for stage timing rows.
2. When `run_usage` exists, totals are populated from that run-level record
   rather than pretending any stage has exact token coverage.
3. Stage rows still show `tokens_source: not_reported` unless future versions
   add real per-stage token data.
4. `renderReportMarkdown` must explicitly say when token scope is run-level
   only, so the markdown output does not imply per-stage attribution that does
   not exist.

### Documentation updates

`skills/strategy-test/SKILL.md` should:

- mention optional cost recording in Quick Start
- add `interaction-skills/cost-recording.md` to the Topic Map
- point operators at `output/strategy-test/runs/<run-id>/`
- replace "no runtime code" with the narrower promise: no in-skill runtime
  browser orchestration; optional shared helper only

`interaction-skills/cost-recording.md` should be snippet-first and document:

- the run directory convention
- `strategy-test-cost init|start|end|aggregate`
- the `stage_index.json` machine contract
- the `run_usage.json` preferred schema
- the `run_usage.md` alternate `## Usage` contract
- that token scope in v1 is run-level only
- that `run_log.md` does not exist
- the explicit single-writer assumption

## Data flow

### 1. Run initialization

The operator may create the run directory explicitly:

```bash
strategy-test-cost init output/strategy-test/runs/<run-id> --run-id <run-id>
```

`init` creates the directory and writes an empty `stage_index.json` plus
`stage_index.json.bak`. No `run_log.md` is generated.

If `--run-id` is omitted, the stored run id defaults to `basename(runDir)`.

### 2. Stage timing

Before a meaningful unit of browser work starts:

```bash
strategy-test-cost start output/strategy-test/runs/<run-id> "<stage>" --attempt 1
```

After the unit ends:

```bash
strategy-test-cost end output/strategy-test/runs/<run-id> "<stage>" --attempt 1
```

Behavior:

1. `--attempt` defaults to `1`.
2. Invalid attempts (`0`, negative, non-integer) are rejected with non-zero
   exit.
3. The stage name is validated before any file write.
4. The helper upserts the `(stage, attempt)` entry in `stage_index.json`.
5. The helper appends the timing event to `cost_events.jsonl`.

If `init` was skipped, `start` and `end` bootstrap `runDir` and
`stage_index.json` on demand.

### 3. Optional run-level token capture

If the run produced real usage data, the operator stores exactly one optional
run-level artifact:

1. preferred: `run_usage.json`

   ```json
   {
     "input_tokens": 123,
     "output_tokens": 45,
     "cache_read_tokens": 0,
     "cache_creation_tokens": 0
   }
   ```

2. alternate: `run_usage.md` containing a trailing `## Usage` section in the
   shared format from `lib/cost-tracker/usageReportingInstruction.mjs`

If both files exist, `run_usage.json` wins. If neither exists, token totals
remain `not_reported`. The helper never estimates missing tokens in v1.

### 4. Aggregation

At the end of the run:

```bash
strategy-test-cost aggregate output/strategy-test/runs/<run-id> --run-id <run-id>
```

Aggregation steps:

1. Read `cost_events.jsonl`.
2. Read `stage_index.json`, recovering from `.bak` when possible.
3. Build stage timing rows from the shared event aggregator.
4. Resolve optional `run_usage.*` through the strict parser path.
5. Merge timing rows with optional run-level token totals.
6. Write `cost_report.json` and `cost_report.md`.

Run-id precedence during aggregation:

1. `aggregate --run-id`
2. `stage_index.json.run_id`
3. `basename(runDir)`

If an explicit aggregate-time run id differs from the stored run id, the helper
uses the explicit value for the report and warns instead of silently mutating
historical metadata.

## Stage-key naming contract

Stage names are operator-facing text, but `stage_index.json` stores a stable
machine key:

- original stage: `execute scenario 1`
- stage key: `execute-scenario-1`
- attempt: `1`

Normalization rules:

- lowercase
- trim surrounding whitespace
- replace internal whitespace runs with `-`
- preserve `_`
- replace `/` with `~`
- collapse repeated `-`
- remove characters that are not alphanumeric, `_`, `~`, or `-`
- if the normalized key becomes empty, use `stage`

Collision handling is deterministic:

1. the first registered stage keeps the unhashed key
2. every later colliding stage gets `--<hash8>` appended
3. existing entries are never rewritten

`hash8` is the first 8 lowercase hex characters of the SHA-1 of the original
stage string encoded as UTF-8.

This contract must be documented exactly once in
`interaction-skills/cost-recording.md` and reused by tests.

## Error handling

The helper is no longer "fire-and-forget at any cost." Operator-facing commands
return non-zero for unrecoverable failures and `0` only for safe degradations.

Non-zero failures:

- invalid CLI usage
- invalid stage name or invalid attempt
- failed writes to required files
- unreadable or unrecoverable `stage_index.json` during `start` / `end`
- missing run directory on `aggregate`

Safe degradations (`0` with warning when needed):

- missing or empty `cost_events.jsonl` during `aggregate` -> write a zero-duration
  report from the stage index, or an empty report if neither source exists
- missing `run_usage.*` -> write timing-only report with `run_usage: null`
- malformed preferred `run_usage.*` -> warn, ignore tokens for the run, and do
  not fall through to an alternate candidate
- corrupt primary `stage_index.json` with valid `.bak` -> recover from `.bak`
- missing `stage_index.json` during `aggregate` -> derive rows from events only
- corrupt JSONL line -> warn and skip the line
- duplicate start or end events -> keep the earliest matching timestamp
- duplicate stage-index entries -> keep the first and warn on the rest

Single-writer assumption:

- v1 assumes one operator or one agent writes to a run directory at a time
- no file locking or merge-safe concurrent updates are added
- overlapping writers against one run directory are out of scope

## Testing

Tests should mirror existing `lib/` and `bin/` patterns.

### Unit tests

- `lib/strategy-test/tests/stageIndex.test.mjs`
  - stage validation (`trim`, control-char rejection, length cap)
  - stage-key normalization
  - deterministic collision handling
  - idempotent registration of the same `(stage, attempt)` pair
- `lib/cost-tracker/tests/usageParser.test.mjs`
  - strict candidate mode prefers `run_usage.json` over `run_usage.md`
  - malformed preferred candidate warns and does not fall through
  - `## Usage` is accepted while `<usage>...</usage>` is ignored when
    `allowAgentUsageBlocks: false`
  - no estimator fallback when the strict call omits `estimator`
- `lib/cost-tracker/tests/index.test.mjs`
  - optional `run_usage` populates totals without inventing per-stage coverage
- `lib/cost-tracker/tests/reportBuilder.test.mjs`
  - markdown explicitly distinguishes run-level token totals from per-stage
    coverage

### CLI subprocess tests

- `bin/strategy-test-cost.test.mjs`
  - `init` creates the run directory and index files
  - `start` appends a start event and registers the stage
  - `end` appends an end event
  - `aggregate` produces `cost_report.json` and `cost_report.md`
  - bootstrap flow works when `init` was skipped
  - malformed optional `run_usage.*` does not fail aggregation
  - invalid stage names and unrecoverable index corruption exit non-zero
  - one full documented flow covers `init -> start -> optional run_usage -> end -> aggregate`

### Documentation wiring checks

- `skills/strategy-test/SKILL.md` links to `interaction-skills/cost-recording.md`
- the cost-recording doc describes the output path, helper command, run-level
  token scope, and single-writer rule
- the docs contain no `run_log.md` references

## Implementation plan

The work should land in four TDD slices:

1. **Shared report groundwork**
   - write failing tests in `lib/cost-tracker/tests/usageParser.test.mjs`,
     `index.test.mjs`, and `reportBuilder.test.mjs`
   - extend `collectUsageReportsWithFallback` with strict candidate mode
   - add optional `run_usage` support to the shared report shape and markdown
     renderer
2. **Shared strategy-test helper**
   - write failing tests for `lib/strategy-test/tests/stageIndex.test.mjs`
   - add `lib/strategy-test/stageIndex.mjs`
   - add `lib/strategy-test/costRecordingCli.mjs`
   - add the thin `bin/strategy-test-cost` entrypoint
3. **Flow, recovery, and exit semantics**
   - write failing subprocess tests in `bin/strategy-test-cost.test.mjs`
   - cover bootstrap-without-init, `.bak` recovery, malformed optional usage,
     and non-zero invalid-input cases
   - close aggregate behavior until the documented full flow is green
4. **Docs and wiring**
   - write failing doc wiring assertions if needed
   - update `skills/strategy-test/SKILL.md`
   - add `skills/strategy-test/interaction-skills/cost-recording.md`
   - document the exact command snippets and the no-`run_log.md` contract

Implementation note:

- This design should not add new `skills/strategy-test/scripts/**` files.
- If that changes during implementation, use `git add -f` for any newly added
  ignored `skills/*/scripts/**` paths before creating the commit.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | — | — |
| Codex Review | `/codex review` | Independent 2nd opinion | 0 | — | — |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | CLEAR | 6 issues, 0 critical gaps, mode: SCOPE_REDUCED |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | — | — |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | — | — |

- UNRESOLVED: 0
- VERDICT: ENG CLEARED — ready to implement
