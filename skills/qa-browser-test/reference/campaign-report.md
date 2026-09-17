# Campaign report (`campaign_report.md` / `campaign_report.json`)

**Schema:** `qbt-campaign-report/v1` (`schema_version: 1`).
**Location:** `output/qa-browser-test/<KEY>/campaign_report.{md,json}` — the FEATURE ROOT, beside `runs/`, never inside a run.
**Producer:** `run-reporting/campaignReport.mjs` (pure model + markdown) fed by `run-reporting/campaignReportIo.mjs` (disk).

A key accumulates runs, continuation segments and invalidations. Every `final_report.md` answers for ONE run; this report answers the campaign question — *which scenarios still need a run, and what did the newest attempt say?* — with exactly one row per source-scenario family across every ACTIVE run under the key.

## When it is written

| Trigger | Who | State used |
|---|---|---|
| A run's `final_report` stage completes (resume branch) | `finalReportClose.closeReportedRun` | the completed `{ task, run }` **in memory** — the dispatcher persists after the handler returns, so a disk re-read would record the run as `in_progress` on its only write |
| `--invalidate` stamps a run | `runInvalidationCli.writeInvalidation`, after the `RUN_INVALIDATED` line | the stamped `{ task, run }` in memory |
| On demand | `bash run.sh --campaign-report <KEY>` → `runStage.mjs campaign-report "$(feature_dir KEY)"` | disk |

The two in-pipeline hooks are **best-effort** (`writeCampaignReportBestEffort`): a run dir outside `<feature>/runs/` is skipped silently (`not_under_runs`); any other failure prints exactly one `campaign_report skipped: <reason>` warning and never changes the caller's return value or exit code. `--invalidate --check` and the `RUN_ALREADY_INVALIDATED` path never write it.

The verb takes the FEATURE ROOT, is served from `pipeline/directVerbs.mjs` before `refuseIfInvalidated`, loads no run state and opens no trace bracket — so a key whose latest run is invalidated (BCIN-9446 today, where `latest_run_dir` resolves to the hand-renamed `runs/strategy-test`) still gets a report. `<featureRoot>/runs` not being a directory is `CAMPAIGN_REPORT_REFUSED (feature_root_not_found): <path>` exit 3.

## Inputs (per `runs/<id>/`, in directory-name order)

| Field | Source | Missing → |
|---|---|---|
| `run`, `task` | `run.json`, `task.json` via `readRunInvalidation` (or the in-memory `current` override for that run dir) | a parse failure, or neither file, → `skipped_runs` with `state_unreadable` |
| `classification` | `classifyRunInvalidation` — marker / `task.status` / `INVALIDATED.md` / legacy flags / `MOVED.md` / `invalidated-*` name / hand-renamed minted dir; `legacy-*` migration dirs stay active | `active` |
| `scope` | `execution_scope.json` | every unit attributed to segment 1 |
| `manifest` | `coverage_execution_manifest.json` | no titles, no fixtures, families by the `scenarioIdOfUnitId` fallback |
| `results` | `scenarios/<unit>/result.json` (real results only, generation-fenced) | the run contributes no scenario rows |
| `unit_completed_at` | `scenarios/<unit>/meta.json` `completed_at` ?? `orchestrator_completed_at` | see instants below |
| `plan_sha256` | objects aggregate `source_plan_sha256` (fail-open) | `—` in the Runs table, `plan_differs: false` |

Feature-level `invalidated-*` directories (hand-moved runs) come from `listInvalidatedRuns` and are appended to `invalidated_runs` after the `runs/` entries. A `runs/` root that exists but cannot be listed yields zero runs and one `skipped_runs` row `{ run_id: 'runs', reason: 'runs_unreadable' }`.

## Model

```json
{
  "schema_version": 1,
  "feature_key": "BCIN-9446",
  "generated_at": "<ISO>",
  "runs": [{ "run_id", "started_at", "finalized_at", "task_status", "plan_sha256", "segments", "counts": { "pass", "fail", "blocked", "unsupported", "conditional", "out_of_scope" }, "invalidation": { "state", "source", "detail" } }],
  "scenarios": [{ "family_key", "title", "latest_status", "provenance": { "run_id", "segment", "completed_at" }, "fixtures": ["<alias>"], "runs_seen", "plan_differs" }],
  "invalidated_runs": [{ "run_id", "state", "source", "detail", "invalidated_at" }],
  "skipped_runs": [{ "run_id", "reason" }]
}
```

### Row identity and ordering (OD-S5-4)

- **Identity** = the source-scenario family key from `qbt-report-families/v1` (`reportFamilies.mjs`): v2 `execution_units[].source_scenario_id`; v3 `campaign_id`; otherwise the first `--` segment of the unit id. A result unit the manifest never named still lands in a family through that fallback (title `null`).
- **Title** = the family's title from the same contract (`source_scenarios[].title`, v3 `scenario_titles` joined by ` | `, or the planned scenario's own title); `—` when unknown.
- **Status inside one run** = the WORST of the family's units by `CAMPAIGN_STATUS_PRECEDENCE = ['fail', 'blocked', 'unsupported', 'pass']`, after `resolveScenarioStatus` (a missing or off-enum status is `blocked`, never `pass`).
- **Instant** of a unit = `result.completed_at` ?? `meta.json.completed_at` ?? `meta.json.orchestrator_completed_at` ?? `null`; a family's instant in a run is the max over its units; `null` sorts oldest.
- **Latest across runs** = the active run whose family instant is greatest; an equal instant goes to the run with the newest `started_at`. Only ACTIVE runs compete — an invalidated run's newer pass never overrides an older fail.
- **`runs_seen`** = number of active runs with at least one real result for the family.
- **`fixtures`** = distinct, sorted `checks[].fixture_name` bound to the family's units in the providing run.
- **`plan_differs`** = the providing run's `plan_sha256` differs from that of the newest active run by `started_at`; `false` when either is null.
- Rows are sorted by `familyKeyCompare` (`scenario-2` before `scenario-10`).

### Segment attribution (XS-7 — provenance rule)

`provenance.segment` is the `index` of the `execution_scope.json` segment whose **`added_ids`** first admitted the providing unit to the frozen union — `added_ids` is the unit-level field; `added_scenario_ids` is only its family projection and is not consumed. The segment that first admitted a unit owns it: a unit re-executed inside a later `--continue` segment keeps its admitting segment, because segments record how the scope GREW, not which attempt produced the newest result (that is what `provenance.run_id` and `completed_at` say). A run with no `execution_scope.json` attributes every unit to segment 1.

## Markdown

```
# Campaign report — <KEY>

Generated: <generated_at>

## Runs

| Run | Started | Finalized | Status | Plan | Segments | Counts | Invalidation |

## Scenarios (latest status)

| Scenario | Title | Latest | Provenance | Fixtures | Runs seen | Plan |

## Invalidated runs

- <run_id> — <state> (<source>)      (or `(none)`)

## Skipped runs                        (only when non-empty)

- <run_id> — <reason>
```

`Plan` in the Runs table is the first 12 hex of `plan_sha256` (`—` when null; the JSON carries the full digest). `Provenance` reads `<run_id> · segment <k>`. `Plan` in the Scenarios table is `differs` or `same`. Empty cells render `—`; pipes inside a cell are escaped. Rendering the same model twice is byte-identical; regenerating over unchanged inputs changes only `generated_at`.

## Non-goals

- No per-unit rows — that is the per-run `final_report.md`'s job (and the readability problem this report exists to fix).
- No status from an invalidated or legacy-invalidated run, ever; they are listed apart.
- No new fail-closed path: nothing here can fail a stage or the `--invalidate` verb.
