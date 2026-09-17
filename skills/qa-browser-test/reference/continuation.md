# Same-run continuation

`--continue <KEY> --scenario <expr>` appends one scope segment to a completed qa-browser-test run and re-enters that same run directory. It is a direct verb (`stage: continue`); the pipeline stage legend covers pipeline stages only and does not list this verb.

## Identity

A continuation inherits the original run's headless mode and env slots (`init` does not re-run). Current `QA_BROWSER_ENVS_JSON` is compared, never applied. Comparison uses the `envs` block only (`project` / `headless` excluded). Segment results keep the frozen coverage manifest's `env_build_identity`. `--reuse-plan-from` against a continued run sees the union id list as the reusable selector, never the original `priority:P0`.

## Gate-block staging (`continuation/pending/`)

When a newly selected alias is still `unresolved`, the verb writes only:

- `spawn_manifest_test_objects.json` (paths point into `continuation/pending/`)
- `continuation/pending/test_objects_manifest.json`
- `continuation/pending/test_objects_manifest.md`
- `continuation/pending/test_objects_decisions.json`

Edit the pending markdown Decision column and re-run the identical `--continue`. A pending set whose manifest digest does not match the rebuilt manifest is discarded.

## Files the verb writes on success

- `execution_scope.json` (appended `segments[]`, union projection)
- `test_objects_manifest.json` / `test_objects_manifest.md`
- `test_objects_decisions.json` (when a decisions file already existed or the gate was resolved from operator input)
- `objects_to_create/**` (undefer of the delta clones)
- `task.json` / `run.json` (`continuations[]`, `finalized_at` parked, rebound strategy-test run)
- `events.jsonl` (`continuation_opened`)
- `continuation/segment-<k>/**` (archived reports and pre-mutation snapshots)
- `strategy-test/segment-<kk>/**` (fresh strategy-test run for the segment)

`k` is the number of segments **before** the append (zero-padded). `kk` is the new segment index (`segment-02` for the first continuation).

## Schemas

`run.json.continuations[]` records each appended segment (`segment`, `expression`, `added_ids`, `added_scenario_ids`, `undeferred_aliases`, `delta_aliases`, identity hashes, `superseded_finalized_at`, `reopened_stages`, previous and new `strategy_test_run_dir`, `archived`). `task.continuation` is `{ segment, opened_at, reopened_stages }` for the latest continuation. Reopened stages are `object_creation`, `execution`, `knowledge_save`, and `final_report`.
