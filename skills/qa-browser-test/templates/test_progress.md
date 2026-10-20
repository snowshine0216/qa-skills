# test_progress.md — Template (Stage 3)

Stage 3 stages descriptions and Setup; the repository renders canonical v2 content.
See [checkpoint presentation](../reference/checkpoint-presentation.md) for the JSON prepass,
source refs, review routing and recovery. Stages 5 and 6 update runtime fields using stable identity.

> **Canonical storage (ADR 0027).** On every NEW coverage-contract v2 run this content
> lives as the canonical `test_progress/` DIRECTORY — `manifest.json` (unit order + shard
> membership), `header.md` (the static blocks below, without a persisted Status Summary),
> `checkpoints.json` (digest-bound prose identity), and `shards/<family>-NN.md` (strict `<!-- unit: id -->` fragments). The planner never
> writes the directory itself: each wave dispatch edits a pre-seeded
> `.staging/test_progress/<shard>.md` checkout that the store validates and promotes.
> The Status Summary is DERIVED at read time; immutable aggregate snapshots land at
> `derived/test_progress.<sha256>.md`. The monolithic file below remains the layout for
> v1 runs (forever) and for pre-migration legacy v2 runs — mutating a legacy v2 monolith
> requires `run.sh migrate-run-artifacts <runDir>` first (exact source bytes archived at
> `archive/test_progress.v1.md`).

**Stage 3 mandate:** every step referencing a file or object must use the exact name from
`objects_to_create.json`. Stage 4 reviewer fails the plan if any reference is vague.

## Format

```markdown
# Test Progress — <ISSUE_KEY>

## Status Summary
- Total: N
- Completed: 0
- Failed: 0
- Pending: N

## Prerequisites (from objects_to_create.json)

### Standalone Files
| Name | Path | Created |
| --- | --- | --- |
| test_prompt_3col.csv | test-data/test_prompt_3col.csv | ⏳ |

### Strategy Objects
| Name | Type | Env | Created |
| --- | --- | --- | --- |
| QA-AttrQual-Category-Dashboard | dashboard | (pending) | ⏳ |

## Scenarios

### scenario-01 — <title> (P1)
**Status:** ⏳ Pending
**Uses:** test_prompt_3col.csv, QA-AttrQual-Category-Dashboard

**Steps:**
1. [ ] Navigate to Library at {env_url}
2. [ ] Open `QA-AttrQual-Category-Dashboard`
3. [ ] Click Import, select `test_prompt_3col.csv` from test-data/

**Expected:** …
**Notes:** (populated during execution)
```

## Step Checkbox Legend

Filled by Stage 6 and `--reconcile-progress`:

| Symbol | Meaning |
|--------|---------|
| `[ ]` | Not yet executed |
| `[x]` | Passed |
| `[!]` | Failed (only the failing step; later steps stay `[ ]`) |
| `[~]` | Blocking — prevented continuation (later steps stay `[ ]`) |

> **Note (per-unit rework, 2026-05-04):** Each scenario's outputs land in
> `scenarios/<scenario-id>/` — `result.json`, `meta.json`, `usage.json`, and a
> `screenshots/` directory. The orchestrator pins the screenshot directory via
> `$QA_BROWSER_SCREENSHOT_DIR` on the subagent process. Strays at the run-dir
> root will be swept into the responsible scenario folder by `write-meta`.

## sub-object-v1 (matrix) plans

For a matrix run the Prerequisites section is a **DB1 Build Inventory** grouped by chapter →
page (one dashboard, objects nested via `parent`) instead of the two flat tables. Scenarios are
generated in **chapter → page → operation** order, one per (page × operation), with ids
`c<chapter>p<page-minor>-<op-slug>` (e.g. `c1p1-duplicate`). Stage 6 enforces a chapter-order
gate (chapter N+1 scenarios stay blocked until every chapter N scenario PASSES).

## coverage-contract v2 (Task 4)

A v2 run is projected from `coverage_execution_manifest.json` (ADR 0024) instead of the QA
plan's `### scenario-NN` scenarios directly. It is detected purely by content — the
`<!-- coverage_contract_version: 2 -->
<!-- checkpoint_presentation_format: prose-v1 -->` marker near the top of the file — never by a caller
flag. **Everything above (the v1 format, its legend, and the sub-object-v1/matrix format) is
unaffected and continues to apply exactly as documented when this marker is absent.**

```markdown
# Test Progress — <ISSUE_KEY>

<!-- coverage_contract_version: 2 -->

## Status Summary
- Total: N
- Completed: 0
- Failed: 0
- Pending: N

## Unsupported Execution Units

| Scenario | Surface | Mode | Execution |
| --- | --- | --- | --- |
| scenario-03 — <title> | Workstation-Report | authoring | execution: manual |

## Scenarios

<!-- unit: scenario-04--Library-Report--authoring -->
### scenario-04--Library-Report--authoring — <title> (Library-Report/authoring)
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** QA-MetricType-Report
**Depends on:** (none)

**Setup:**
1. [ ] Navigate to QA-MetricType-Report and open it for authoring

**Checks:**
- [ ] In QA-MetricType-Report, choose Date; the metric displays Date values correctly.
- [ ] In QA-MetricType-Report, choose String; the metric displays String values correctly.

<!-- unit: scenario-04--Library-Report--consumption -->
### scenario-04--Library-Report--consumption — <title> (Library-Report/consumption)
**Status:** ⏳ Pending
**Coverage depth:** secondary
**Fixture:** QA-MetricType-Report
**Depends on:** scenario-04--Library-Report--authoring (requires_artifact)

**Setup:**
1. [ ] Open QA-MetricType-Report for consumption

**Checks:**
- [ ] In QA-MetricType-Report, choose Date; the metric displays Date values correctly.
```

### Key differences from v1

| v1 | v2 |
|----|----|
| `## Manual Execution` | `## Unsupported Execution Units` (same table shape, renamed) |
| Section keyed by `### scenario-NN` (renumbering-fragile; `<!-- sid: ... -->` works around it) | Section keyed by `### <execution_unit_id>` — `<source-id>--<Surface>--<mode>` (`executionUnitId.mjs`), already stable identity, no sid workaround needed |
| One `**Uses:**` block naming prerequisite names | `**Coverage depth:** master\|secondary`, `**Fixture:** <name>`, `**Depends on:** <unitId> (requires_artifact\|requires_pass)` |
| One `**Steps:**` checkbox list mixing setup and assertions | `**Setup:**` checkbox list (browser navigation/prep) + `**Checks:**` list, one line per manifest `check_id` |

### Checks list format and identity

New v2 stores use `prose-v1`: each row is exactly `- [<glyph>] <action and observable result>`.
The descriptor and `checkpoints.json` bind exact unit+text to immutable manifest IDs;
Markdown contains no checkpoint hashes or hidden ID legend. The JSON prepass completes
before partitioning; ordinary Setup planners leave Checks byte-for-byte unchanged.
`updateCheckBoxById` receives validated presentation+manifest context and changes only
the exact target's glyph. Text/order/membership failures reject rather than using position.

Historical `legacy-id-v1` stores keep their original rows indefinitely:

```
- [ ] `<check_id>` <dimension> = <value> (fixture: <fixture_name>)
```

Existing descriptors choose their own format. The new default never converts them.

### Step Checkbox Legend (shared with v1)

The same glyphs from the v1 legend above apply to both `**Setup:**` steps and `**Checks:**`
lines:

| Symbol | Meaning |
|--------|---------|
| `[ ]` | Not yet executed |
| `[x]` | Passed |
| `[!]` | Failed |
| `[~]` | Blocked |

## Three-level coverage status (Task 8)

`showStatus.mjs --json` and `final_report.md` report THREE denominators for a v2 run —
never just one flat scenario count:

1. **Source scenarios** — `coverage_execution_manifest.json`'s `source_scenarios[]`, the
   QA-plan-level scenarios before matrix expansion.
2. **Logical (execution) units** — `execution_units[]`, split into `browser` (dispatchable)
   and `unsupported` (non-browser platform, never dispatched) — further split by
   `coverage_depth` into `master` and `secondary`.
3. **Checks** — `checks[]`, one per `(source, unit, dimension, value)` — split by
   `status_kind` into `required` (master, always exhaustive), `canary` (one representative
   secondary check per fixture group), and `conditional` (predeclared-dormant secondary
   diagnostics, activated only after a failure).

Setup steps (`**Setup:**` checkboxes above) are reported separately from checks — setup
progress does not increase the coverage numerator (spec: "Setup does not increase the
coverage numerator; setup failure may block remaining checks").

`statusAggregate.mjs`'s `aggregateStatus(manifest, checkResults)` rolls all of the above up
into one strict-precedence status: `fail > blocked > partial > pass_with_parity > pass`.
`pass_with_parity` (exhaustive master + all required secondary canaries pass) and `partial`
(unsupported coverage, an explicit operator scope filter, or incomplete coverage) always
render distinctly from a bare `pass` — never collapsed to the same label in any report. A
review waiver (`review_waiver.json`, proceed-at-risk) is surfaced as `review_waived: true`
— a visible qualification that never changes the computed status itself.
