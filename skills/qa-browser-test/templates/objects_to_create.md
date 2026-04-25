# objects_to_create.json — Template (Stage 2)

Stage 2 (`qa-dep-classifier`) writes this file listing every test dependency.
All items start with `created: false`; Stage 5 flips to `true` on success.

## Schema

```json
{
  "standalone_files": [
    {
      "name": "test_prompt_3col.csv",
      "target_path": "test-data/test_prompt_3col.csv",
      "format": "csv",
      "creation_spec": {
        "columns": ["year", "month", "day"],
        "rows": [["2024", "01", "01"], ["2024", "01", "02"]]
      },
      "when_to_use": "Scenarios 12 and 14 import this to test 3-column prompt values.",
      "scenarios": ["scenario-12", "scenario-14"],
      "created": false
    }
  ],
  "strategy_objects": [
    {
      "name": "QA-AttrQual-Category-Dashboard",
      "object_type": "dashboard",
      "target_location": "/Shared Reports/BCED-4945/",
      "when_to_use": "Prompted dossier used by scenarios 08, 10 for category attribute import.",
      "creation_steps": "Create dashboard with category attribute import grid.",
      "scenarios": ["scenario-08", "scenario-10"],
      "env_info": {},
      "created": false
    }
  ]
}
```

## Naming Rules

- **Standalone files**: descriptive kebab-case or snake_case with correct extension
  (e.g. `test_prompt_3col.csv`, `user_list_admin.csv`)
- **Strategy objects**: clear prefix + PascalCase
  (e.g. `QA-AttrQual-Category-Dashboard`, `QA-Prompted-SalesReport`)
- Names are meaningful identifiers — not generic placeholders like `file1` or `dashboard_1`
- `env_info: {}` always empty from Stage 2 — orchestrator fills values in Stage 5 via `AskUserQuestion`
- `created: false` everywhere from Stage 2 — Stage 5 flips to `true` on success
