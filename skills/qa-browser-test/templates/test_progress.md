# test_progress.md — Template (Stage 3)

Stage 3 (`qa-test-planner`) writes this file. Stages 5 and 6 update it in place using
deterministic section anchors.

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
