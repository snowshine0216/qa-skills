# strategy-test — cost recording for manual browser runs

Date: 2026-04-23
Status: approved (brainstorm), awaiting implementation plan
Related: `docs/superpowers/specs/2026-04-22-strategy-test-design.md`, `lib/cost-tracker/index.mjs`, `lib/cost-tracker/reportBuilder.mjs`, `lib/cost-tracker/usageParser.mjs`, `lib/cost-tracker/usageReportingInstruction.mjs`, `skills/qa-browser-test/scripts/lib/costTrackerHook.mjs`

## Goal

Add a small, optional cost-recording helper to `strategy-test` so manual
browser runs can produce per-run `cost_report.json` and `cost_report.md`
without turning the skill into a full runner.

The design must preserve three constraints:

1. `strategy-test` remains a docs-first knowledge skill whose browser work is
   still driven manually through `playwright-cli`.
2. Time tracking is authoritative from explicit start/end timestamps.
3. Token tracking is authoritative only when the run captures real usage data
   via a `## Usage` block or a `usage_<stage>.json` sidecar. Missing token data
   stays `not_reported`; no automatic estimator fallback is used.

## Non-goals

- Building a `strategy-test` stage pipeline or orchestrator.
- Replacing `playwright-cli` with a custom runtime.
- Inferring token cost from browser output after the fact.
- Requiring a fixed stage list for every run.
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

┌──── strategy-test helper (new, optional) ───────────────────────────────┐
│ init       -> create run dir + render run_log.md                        │
│ start/end  -> append timing events to cost_events.jsonl                 │
│ aggregate  -> resolve usage artifacts and write cost_report.{json,md}   │
└──────────────────────────────────────────────────────────────────────────┘

┌──── shared cost tracker (existing) ─────────────────────────────────────┐
│ buildStartEvent / buildEndEvent / aggregateEvents                       │
│ renderReportMarkdown                                                    │
│ parseUsageBlock / parseUsageSidecar                                     │
└──────────────────────────────────────────────────────────────────────────┘
```

The helper owns only `strategy-test`-specific file layout and naming
conventions. Shared token and report logic stays in `lib/cost-tracker/`.

This slightly relaxes the original "`strategy-test` has no runtime code"
position from the base design doc. The new runtime code is deliberately narrow:
it manages run artifacts only and does not execute browser steps, own a stage
pipeline, or persist credentials.

## File layout

Per-run artifacts live under:

```text
output/strategy-test/runs/<run-id>/
├── cost_events.jsonl
├── stage_index.json
├── run_log.md
├── usage_<stage-base>__attempt-N.json   # optional, real token data
├── stage_<stage-base>__attempt-N.md     # optional, may contain ## Usage
├── cost_report.json
└── cost_report.md
```

New skill files:

```text
skills/strategy-test/
├── SKILL.md
├── interaction-skills/cost-recording.md
└── scripts/
    ├── lib/
    │   ├── costTrackerHook.mjs
    │   └── costHookBridge.mjs
    └── templates/
        └── run_log.md
```

`run_log.md` is a human-facing ledger and reminder sheet. It is not the source
of truth for duration calculations; `cost_events.jsonl` remains authoritative
for timing.

`stage_index.json` is the machine-readable registry for stage-to-artifact
mapping. It prevents attempt ambiguity and filename collisions without forcing
operators to derive filenames by hand.

Shape:

```json
[
  {
    "stage": "execute scenario 1",
    "attempt": 1,
    "base": "execute-scenario-1",
    "usage_json": "usage_execute-scenario-1__attempt-1.json",
    "stage_markdown": "stage_execute-scenario-1__attempt-1.md"
  }
]
```

`start` is idempotent for the same `(stage, attempt)` pair: it reuses the
existing registry entry instead of creating duplicates.

Run-id precedence is explicit:

1. the CLI `--run-id` value for the command being executed
2. `basename(runDir)`

`run_log.md` is informational. The generated report uses the command-time
resolved run id, not the template as source of truth.

## Components

### `skills/strategy-test/scripts/lib/costTrackerHook.mjs`

CLI boundary for the helper. Supports four subcommands:

| Subcommand | Reads | Writes |
| --- | --- | --- |
| `init <runDir> --run-id <id>` | template | creates `runDir`, writes `run_log.md` and `stage_index.json` |
| `start <runDir> <stage> [--attempt N]` | `stage_index.json` | appends start event and registers canonical artifact paths |
| `end <runDir> <stage> [--attempt N]` | `stage_index.json` | appends end event and registers canonical artifact paths if missing |
| `aggregate <runDir> [--run-id <id>]` | events + stage index + usage artifacts | `cost_report.json`, `cost_report.md` |

The implementation reuses:

- `buildStartEvent`
- `buildEndEvent`
- `aggregateEvents`
- `renderReportMarkdown`
- `collectUsageReportsFromEntries`

`collectUsageReportsFromEntries` is a new shared parser entry point that
preserves attempt numbers and only accepts the two approved token sources:
`usage_<stage-base>__attempt-N.json` and markdown files named
`stage_<stage-base>__attempt-N.md` with a `## Usage` block. It does not parse
`<usage>...</usage>` agent metadata and it does not estimate missing tokens
unless an estimator is explicitly injected.

### `lib/cost-tracker/usageParser.mjs`

Add a new helper:

```js
collectUsageReportsFromEntries(runDir, {
  entries: [
    {
      stage: 'execute scenario 1',
      attempt: 2,
      candidates: [
        'usage_execute-scenario-1__attempt-2.json',
        'stage_execute-scenario-1__attempt-2.md'
      ]
    }
  ],
  allowAgentUsageBlocks: false,
  estimator: undefined
})
```

Behavior:

1. Iterate the entry list in order.
2. For each entry, try candidate files in order.
3. Parse JSON sidecars with `parseUsageSidecar`.
4. Parse markdown files with `parseUsageBlock`.
5. Skip `<usage>...</usage>` parsing unless `allowAgentUsageBlocks: true`.
6. Only estimate when an estimator is explicitly provided.

Candidate handling is strict:

- if a candidate file is missing, continue to the next candidate
- if a candidate file exists but is malformed, warn and stop for that stage
- only a completely missing preferred candidate may fall through to the next one

Existing functions in `usageParser.mjs` stay available so other skills do not
need to change.

### `skills/strategy-test/scripts/lib/costHookBridge.mjs`

Pure module that owns stage registration and aggregate-time entry building.

Responsibilities:

1. Normalize a human stage name into a collision-safe base name.
2. Register a `(stage, attempt)` pair into the in-memory stage index without
   creating duplicates.
3. Build canonical artifact filenames for that entry.
4. For aggregate, read `stage_index.json`-shaped data and emit an entry
   descriptor containing:
   - `stage`
   - `attempt`
   - `candidates: [usage_json, stage_markdown]`
5. Return the ordered entry list consumed by
   `collectUsageReportsFromEntries`.

This keeps stage handling open-ended while still giving the aggregator a
deterministic, attempt-aware file contract.

### `skills/strategy-test/scripts/templates/run_log.md`

Static markdown template rendered by `init`. It includes:

- run metadata (`run_id`, `created_at`, workflow, surface, target URL,
  operator)
- recommended stage names (`attach`, `login`, `execute`, `verify`,
  `consolidate`)
- a stage ledger table (`stage`, `attempt`, `usage json`, `stage markdown`,
  `status`, `notes`)
- a copy-paste JSON example for `usage_<stage-base>__attempt-N.json`
- reminders that:
  - timestamps come from `start` / `end`
  - tokens require a real Usage block or sidecar
  - `cost_report.*` is generated output

`init` only fills `run_id` and `created_at`. The operator fills workflow,
surface, target URL, and operator name manually during the run. `run_log.md`
remains operator-maintained; the helper does not rewrite table rows or status
notes after initialization. Canonical artifact filenames come from
`stage_index.json`, not from mutating the log.

### Documentation updates

`SKILL.md` should:

- mention cost recording in Quick Start
- add `interaction-skills/cost-recording.md` to the Topic Map
- point operators at `output/strategy-test/runs/<run-id>/`
- replace the current "no runtime code" wording with "no runtime browser
  orchestration; optional run-artifact helper only"

`interaction-skills/cost-recording.md` should be snippet-first and document:

- the run directory convention
- `init` / `start` / `end` / `aggregate` commands
- the canonical artifact naming contract
- that `stage_index.json` is the authoritative source for canonical filenames
- the `usage_<stage-base>__attempt-N.json` schema
- the alternate `stage_<stage-base>__attempt-N.md` + `## Usage` block contract
- the explicit limitation that missing token data stays `not_reported`

## Data flow

### 1. Run initialization

The operator chooses a run id and creates the run directory:

```bash
node skills/strategy-test/scripts/lib/costTrackerHook.mjs \
  init output/strategy-test/runs/<run-id> --run-id <run-id>
```

`init` creates the directory and writes `run_log.md`.
It also writes an empty `stage_index.json`.
The `run_id` written into the template comes from the `init --run-id` flag.

### 2. Stage timing

Before a meaningful unit of browser work starts:

```bash
node skills/strategy-test/scripts/lib/costTrackerHook.mjs \
  start output/strategy-test/runs/<run-id> "<stage>" --attempt 1
```

After the unit ends:

```bash
node skills/strategy-test/scripts/lib/costTrackerHook.mjs \
  end output/strategy-test/runs/<run-id> "<stage>" --attempt 1
```

`--attempt` defaults to `1`. The field exists so retries are representable, but
the design does not require a retry framework. Invalid attempts (`0`, negative,
non-integer) are rejected with a warning and no event write.

On `start` and `end`, the helper also ensures a `stage_index.json` entry exists
for the exact `(stage, attempt)` pair. The entry records:

- the original stage name
- the attempt number
- a canonical `usage_json` path
- a canonical `stage_markdown` path

This is the source of truth for artifact filenames.

If `init` was skipped, `start` and `end` bootstrap the run directory on demand:

- create `runDir` if missing
- create an empty `stage_index.json` if missing
- create `run_log.md` from the template if missing, using `basename(runDir)` as
  the default `run_id`

`init` remains the recommended path because it gives the operator the full
template up front, but the helper still produces valid timing and token
artifacts without it.

Operators must treat `stage_index.json` as the authoritative source for
canonical token-artifact filenames, especially when collision handling adds a
hash suffix. `run_log.md` is a manual aid, not the machine contract.

### 3. Token capture

If the stage produced real usage data, the operator stores one of:

1. the `usage_json` path recorded in `stage_index.json`

   ```json
   {
     "input_tokens": 123,
     "output_tokens": 45,
     "cache_read_tokens": 0,
     "cache_creation_tokens": 0
   }
   ```

2. the `stage_markdown` path recorded in `stage_index.json`, containing a
   trailing `## Usage` section in the
   shared format from `lib/cost-tracker/usageReportingInstruction.mjs`

No token artifact means no token data for that stage.

### 4. Aggregation

At the end of the run:

```bash
node skills/strategy-test/scripts/lib/costTrackerHook.mjs \
  aggregate output/strategy-test/runs/<run-id> --run-id <run-id>
```

Aggregation steps:

1. Read `cost_events.jsonl`.
2. Read `stage_index.json`.
3. Build ordered usage-entry descriptors from the stage index.
4. Parse usage JSON or markdown Usage blocks where present.
5. Merge timing + usage into the shared report shape.
6. Write `cost_report.json` and `cost_report.md`.

The report's `run_id` is resolved in this order:

1. `aggregate --run-id`
2. `basename(runDir)`

If the resolved aggregate run id differs from the informational run id already
present in `run_log.md`, the helper uses the aggregate value for the report and
emits a warning rather than silently rewriting the log.

## Naming contract

Stage names are arbitrary, but artifact filenames are deterministic once the
helper registers a stage:

- original stage: `execute scenario 1`
- stage base: `execute-scenario-1`
- attempt: `1`
- usage sidecar: `usage_execute-scenario-1__attempt-1.json`
- markdown artifact: `stage_execute-scenario-1__attempt-1.md`

Base-name rules should be conservative and stable:

- lowercase
- trim surrounding whitespace
- replace internal whitespace runs with `-`
- preserve `_`
- replace `/` with `~`
- collapse repeated `-`
- remove characters that are not alphanumeric, `_`, `~`, or `-`
- if the normalized base becomes empty, use `stage`

If two distinct stage names would still map to the same base, collision handling
is deterministic:

1. the first registered stage keeps the unhashed base
2. every later colliding stage gets `--<hash8>` appended to the base
3. existing entries are never rewritten

`hash8` is the first 8 lowercase hex characters of the SHA-1 of the original
stage string encoded as UTF-8. Operators should use the exact filenames shown
in `run_log.md` or `stage_index.json`, not re-derive them from memory.

This contract must be documented exactly once in
`interaction-skills/cost-recording.md` and reused by tests.

## Error handling

The helper must be fire-and-forget so it never blocks the browser workflow.

- Missing run directory on `start` / `end` / `aggregate` → create when possible,
  otherwise exit `0`.
- Missing `stage_index.json` during `aggregate` → treat as no usage artifacts and
  generate a timing-only report.
- Missing or empty `cost_events.jsonl` during `aggregate` → treat as no timing
  events; still generate a report from `stage_index.json` and any usage
  artifacts, with `duration_ms: 0` for all stages. If no stage index exists
  either, emit an empty report with zero totals.
- Malformed `stage_index.json` → warn and treat as no usage artifacts.
- Duplicate `(stage, attempt)` entries in `stage_index.json` → keep the first and
  warn on the rest.
- Missing usage artifact → keep the stage with `tokens_source: not_reported`.
- Missing end event → keep the stage in the report with `duration_ms: 0`.
- Corrupt JSONL line → warn and skip that line during aggregation.
- Duplicate start or end events → shared aggregator keeps the earliest matching
  timestamp.
- Malformed usage JSON or malformed markdown Usage section → ignore that artifact
  and leave the stage `not_reported`.

The report must never claim estimated or reconstructed tokens. Exact token
coverage is preferred over complete-but-speculative totals.

## Testing

Tests should mirror the existing `qa-browser-test` pattern.

### Unit tests

- `skills/strategy-test/scripts/test/costHookBridge.test.mjs`
  - stage slug generation
  - collision handling for same-base stage names
  - attempt-aware entry descriptors are built from `stage_index.json`
- `lib/cost-tracker/tests/usageParser.test.mjs`
  - `collectUsageReportsFromEntries` preserves attempts
  - JSON sidecar is preferred over markdown when both candidates exist
  - `## Usage` is parsed but `<usage>...</usage>` is ignored when
    `allowAgentUsageBlocks: false`
- template-rendering test that `init` fills `run_id` and `created_at` only

### CLI subprocess tests

- `init` creates the run directory and `run_log.md`
- `init` creates an empty `stage_index.json`
- `start` appends a start event
- `start` registers canonical artifact paths in `stage_index.json`
- `end` appends an end event
- `aggregate` produces `cost_report.json` and `cost_report.md`
- aggregation records `not_reported` when no usage artifact exists
- aggregation reads `usage_<stage-base>__attempt-N.json`
- aggregation reads `stage_<stage-base>__attempt-N.md` with a `## Usage` block
- aggregation ignores malformed usage artifacts without failing the parent flow

### Documentation wiring checks

- `skills/strategy-test/SKILL.md` links to `interaction-skills/cost-recording.md`
- the cost-recording doc describes the output path and naming contract

## Delivery slices

The implementation plan should split the work into four TDD slices:

1. Write failing tests for stage registration and usage-entry parsing, then add
   the helper CLI and pure bridge.
2. Write failing tests for `init` bootstrapping, then add the run-log template
   and directory initialization behavior.
3. Write failing tests for doc wiring, then update `strategy-test` docs and the
   Topic Map.
4. Write failing subprocess and edge-case tests, then close the remaining
   aggregate, malformed-input, and changelog coverage.

That sequence keeps the feature narrowly scoped and preserves the docs-first
character of `strategy-test` while still producing shared-format cost reports
for manual browser runs.
