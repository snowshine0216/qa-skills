# reverification_report.md — Template (Stage 8.6)

Stage 8.6 (`qa-repro-reporter`) writes this file from `reverification_data.json` (the join
sidecar) + `final_report.md`. The deterministic `reproReportBuilder.mjs` builds the sidecar;
the agent writes this prose. Dossiers cover every **failed and blocked** scenario only; the
`## Test objects (all scenarios)` table (sidecar `test_objects[]`, S5.2) covers every admitted unit.

## Format

```markdown
# QA Re-verification Report — <runId>

**Environment:** <url> · **User:** <user> · **Password:** <password> · **Project:** <project_id>
**Counts:** N failed · M blocked
**Legend:** ✅ pass · ❌ fail · 🚫 blocked · ⚠️ mixed

## Defect Clusters (re-verify once per cluster)

| Cluster | Root cause | Scenarios | Type | Priority |
|---|---|---|---|---|
| C1 | Data Explorer incremental-fetch drops loaded elements/selections | 67, 70, 74 | Product defect | P1 |
| C3 | Intelligent Cube browse/filter model diverges from normal report | 11 | Product divergence | P1 |
| C8 | Environment / engine / fixture blocks (reachable arm passed) | 79, 80, 84, 85, 87 | Environment block — not product | — |

## Test objects (all scenarios)

| Scenario | Alias | Role | Title | Object id | Folder | Open |
|---|---|---|---|---|---|---|
| scenario-36--Library-Report--authoring | RPT_NormalObjectPrompt__x36 | clone of RPT_NormalObjectPrompt (clone) | RPT_NormalObjectPrompt__x36 | 00000000000000000000000000000036 | /Shared Reports/BCIN-9446 | [open](<open_url>) |
| scenario-37--Library-Report--consumption | RPT_TemplatePrompt | base (inventory) | RPT_TemplatePrompt | 21FCCB81… | /Shared Reports/BCIN-9446 | — |

### <scenario-id> — <title>
**Priority:** P1 · **Status:** ❌ FAIL (2/5) · **Cluster:** C3 · **Codes:** OPERATION_ABSENT, UI_CONTROL_ABSENT

**Setup / Preconditions**
- **Env:** <url> · **User:** <user> · **Password:** <password> · **Project:** <project_id>
- **Objects for this scenario** (this dossier's `uses[]` then `derived_objects[]`)

| Role | Title (search Reports tab) | Object id | Folder | Open |
|---|---|---|---|---|
| Exclusive File > Save clone | `RPT_S36_AddRF` | `<object_id>` | Shared Reports/BCIN-9446 | [open](<open_url>) |
| Do not touch | clone source | `<source_oid>` | | |
| save_as | `S38_AddRF_USA_20260915T0112` (inferred from evidence) | `<object_id>` | Shared Reports/BCIN-9446 | [open](<open_url>) |

When `derived_objects` is empty: No Save As copy / overwrite target was recorded for this scenario
When `identity_source` is `manifest_only`: Object id cell is `oid not recorded`
When `password` is `null`: Password slot is `(password env <pass_env> not set)`
- **Knowledge needed:** <knowledge_required>

**Reproduce**
1. ✅ <step 1 text>
2. ✅ <step 2 text>
3. ❌ <step 3 text>
4. ⚠️ <step 4 text>
5. ❌ <step 5 text>

**Expected:** <expected>

**Where it broke (Expected vs Actual)**

| Step | Expected | Actual | Code |
|---|---|---|---|
| 3 | <expected behavior> | <actual behavior> | OPERATION_ABSENT |
| 5 | <expected behavior> | <actual behavior> | UI_CONTROL_ABSENT |

**Conclusion:** <one line — product divergence / defect / environment block>
**Re-verify:** <one imperative line>

**Evidence (in order)**
![003 caption](scenarios/scenario-11/attempts/1/screenshots/003-tree-mode-browse.png)
![005 caption — KEY](scenarios/scenario-11/attempts/1/screenshots/005-cube-attr-no-element-drill.png)
```

## Rules

| Section | Source | Rule |
|---|---|---|
| Header / Env | sidecar `environment` (`url`, `user`, `password`, `project_id`) | `**Environment:** <url> · **User:** <user> · **Password:** <password> · **Project:** <project_id>` in the header and every dossier Env line — verbatim live URL, user, password, and project id from the sidecar. `password === null` or missing → `(password env <pass_env> not set)`. |
| Objects for this scenario | this dossier's `uses[]` then `derived_objects[]` | Same columns minus Scn. `identity_source` `manifest_only` → Object id `oid not recorded`. `source_oid` present → a `Do not touch` row. `provenance: inferred` → append ` (inferred from evidence)` to the title. Empty `derived_objects` → `No Save As copy / overwrite target was recorded for this scenario`. |
| Reproduce markers | sidecar `steps[].marker` | ❌/🚫 verbatim; `neutral` renders ✅. **Never** from `[x]`/`[!]`/`[~]` checkboxes — those disagree with `result.json`. |
| Where it broke | sidecar `where_broke[]` | One row per failing/blocked step only. Empty `errors[]` → "No structured error recorded" + list `observations`. |
| Evidence | sidecar `evidence` | Inline markdown images, run-relative paths so the viewer renders them. `evidence.key` shots tagged **KEY**; gallery = `evidence.galleryDir`. |
| Clusters | `final_report.md` | Reuse the `### Code:` + `**Root cause: ...**` groupings; fall back to sidecar `codes` only if the final report is absent. |
| Blocked dossiers | sidecar | Same shape; Conclusion states env/engine/fixture block + names the reachable arm that passed. |
| Test objects (all scenarios) | sidecar `test_objects[]` | One row per entry, in sidecar order, columns `Scenario \| Alias \| Role \| Title \| Object id \| Folder \| Open` from `unit_id`, `alias`, `<role> (<source>)`, `title`, `object_id`, `folder_path`, `open_url`. Open = `[open](<open_url>)` when non-null, `—` only when null. `object_id`/`folder_path` null → `—`. Omit the section only when `test_objects` is empty. |
| Object under test | sidecar `uses[]` | **Object under test:** for each `uses` entry → `<alias>` (<role>, <source>) → type `<object_type>`, id `<object_id>`, at `<folder_path>`; unresolved entries as plain names; never invent an id or URL. The dossier table also includes `derived_objects[]`. |

## coverage-contract v2 (Task 8) — per-(dimension, value) evidence

A v2 scenario's sidecar entry carries an additional `checks[]` array — one entry per
manifest check that ran for that unit, each `{dimension, value, status, coverage_depth,
evidence}`. A v1 scenario (no `coverage_execution_manifest.json` for the run) always has
`checks: []`; render nothing extra for it.

When `checks[]` is non-empty, add a **Coverage Checks** subsection to that scenario's
dossier linking each evidence pointer against its own `(dimension, value)` pair — never
collapse multiple values into one line:

```
**Coverage Checks**

| Dimension | Value | Depth | Status | Evidence |
|---|---|---|---|---|
| metric-data-type | Date | secondary | ✅ pass | observed Date parity ok |
| metric-data-type | String | secondary | ❌ fail | observed String mismatch |
```

The run's overall coverage status (from `final_report.md`'s **Coverage Status** section,
computed by `statusAggregate.mjs`) uses the vocabulary `fail | blocked | partial |
pass_with_parity | pass` — always render `pass_with_parity` and `partial` distinctly from
a bare `pass`; never rewrite them to "pass" for brevity.
