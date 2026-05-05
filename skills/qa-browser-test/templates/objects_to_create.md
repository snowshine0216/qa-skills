# objects_to_create.json — Template (Stage 2)

Stage 2 (`qa-dep-classifier`) writes this file listing every test dependency.
All items start with `status: "pending"`; Stage 5 updates status as subagents complete.

## Schema

```json
{
  "standalone_files": [
    {
      "name": "test_prompt_3col.csv",
      "target_path": "test-data/test_prompt_3col.csv",
      "format": "csv",
      "creation_spec": { "columns": ["year", "month", "day"], "rows": [["2024","01","01"]] },
      "when_to_use": "Used by scenario-12.",
      "scenarios": ["scenario-12"],
      "status": "pending"
    }
  ],
  "strategy_objects": [
    {
      "name": "QA-AttrQual-Category-Dashboard",
      "object_type": "dashboard",
      "target_location": "/Shared Reports/BCED-4945/",
      "when_to_use": "Used by scenario-08.",
      "creation_steps": "Create dashboard with category attribute import grid.",
      "scenarios": ["scenario-08"],
      "env_info": {},
      "status": "pending",
      "result_path": null,
      "errors": [],
      "attempts": 0,
      "last_attempt_at": null,
      "findings_synced_files": []
    }
  ]
}
```

## Status enum

- `pending` — Stage 5 has not dispatched a subagent yet.
- `in_progress` — Subagent dispatched; result file not on disk yet.
- `created` — Object exists; no errors.
- `partial` — Object container exists but one or more components failed (see `errors[]`).
- `failed` — Object could not be created.

## errors[] shape

Each entry: `{ component, code, message, screenshot, captured_at }`. The `screenshot` path is relative to the run-dir root so the run dir is portable as a tarball.

## Naming Rules

- **Standalone files**: descriptive kebab-case or snake_case with correct extension
  (e.g. `test_prompt_3col.csv`, `user_list_admin.csv`)
- **Strategy objects**: clear prefix + PascalCase
  (e.g. `QA-AttrQual-Category-Dashboard`, `QA-Prompted-SalesReport`)
- Names are meaningful identifiers — not generic placeholders like `file1` or `dashboard_1`
- `env_info: {}` always empty from Stage 2 — orchestrator fills values in Stage 5 via `AskUserQuestion`
- `status: "pending"` everywhere from Stage 2 — Stage 5 updates as subagents complete
