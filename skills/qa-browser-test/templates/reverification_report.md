# reverification_report.md — Template (Stage 8.6)

Stage 8.6 (`qa-repro-reporter`) writes this file from `reverification_data.json` (the join
sidecar) + `final_report.md`. The deterministic `reproReportBuilder.mjs` builds the sidecar;
the agent writes this prose. Dossiers cover every **failed and blocked** scenario only; the
`## Test objects (all scenarios)` table (sidecar `test_objects[]`, S5.2) covers every admitted unit.

## Format

```markdown
# QA Re-verification Report — <runId>

**Environment:** <url> · **User:** <user> · **Credential source:** environment variable `<pass_env>` · **Project:** <project_id>
**Counts:** N failed · M blocked
**Legend:** ✅ pass · ❌ fail · 🚫 blocked · ⚠️ mixed

## Defect Clusters

| Cluster | Finding | Cause status | Scenarios | Reverification scope | Unverified variants | Type | Priority |
|---|---|---|---|---|---|---|---|
| C1 | Data Explorer drops loaded selections | unknown | 67, 70, 74 | Completed: none. Proposed: retest 67 on the recorded object/history | 70, 74 | Product defect | P1 |
| C3 | Cube browse/filter differs from normal report | suspected | 11 | Completed: scenario-11 check-3 fail; check-5 fail. Proposed: repeat checks 3 and 5 for 11 | none supported by evidence | Product divergence | P1 |
| C8 | Fixture blocks execution | unknown | 79, 80, 84, 85, 87 | Completed: none. Proposed: restore each named fixture and rerun its blocked check | none supported by evidence | Environment block — not product | — |

## Test objects (all scenarios)

| Scenario | Alias | Role | Title | Object id | Folder | Open |
|---|---|---|---|---|---|---|
| scenario-36--Library-Report--authoring | RPT_NormalObjectPrompt__x36 | clone of RPT_NormalObjectPrompt (clone) | RPT_NormalObjectPrompt__x36 | 00000000000000000000000000000036 | /Shared Reports/BCIN-9446 | [open](<open_url>) |
| scenario-37--Library-Report--consumption | RPT_TemplatePrompt | base (inventory) | RPT_TemplatePrompt | 21FCCB81… | /Shared Reports/BCIN-9446 | — |

### <scenario-id> — <title>
**Priority:** P1 · **Status:** ❌ FAIL (2/5 steps passed) · **Cluster:** C3 · **Codes:** OPERATION_ABSENT, UI_CONTROL_ABSENT

**Setup / Preconditions**
- **Env:** <url> · **User:** <user> · **Credential source:** environment variable `<pass_env>` · **Project:** <project_id>
- **Objects for this scenario** (this dossier's `uses[]` then `derived_objects[]`)

| Role | Title (search Reports tab) | Object id | Folder | Open |
|---|---|---|---|---|
| Exclusive File > Save clone | `RPT_S36_AddRF` | `<object_id>` | Shared Reports/BCIN-9446 | [open](<open_url>) |
| Do not touch | clone source | `<source_oid>` | | |
| save_as | `S38_AddRF_USA_20260915T0112` (inferred from evidence) | `<object_id>` | Shared Reports/BCIN-9446 | [open](<open_url>) |

When `derived_objects` is empty: No Save As copy / overwrite target was recorded for this scenario
When `identity_source` is `manifest_only`: Object id cell is `oid not recorded`
When `pass_env` is absent: `Unavailable — credential source not recorded`. Never resolve or print credential values; preserve explicitly redacted URL components.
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

**Conclusion:** <for FAIL, preserve the observed status and write "reported/observed failure; reproducibility not established" unless an admitted same-scenario failing retest names the failed check/action; state any passing-check/FAIL-status discrepancy>
**Re-verify:** <the one chosen scenario-specific proposal; prefix `dossier-only recommendation:` when no cluster proposal exists>
**Reverification scope:** Completed: <named admitted checks or none>. Proposed: <identical proposal text from Re-verify, including `dossier-only recommendation:` when applicable>.
**Unverified variants:** <scenario IDs, or none supported by admitted equivalence evidence>

**Evidence (in order)**
![003 caption](scenarios/scenario-11/attempts/1/screenshots/003-tree-mode-browse.png)
![005 caption — KEY](scenarios/scenario-11/attempts/1/screenshots/005-cube-attr-no-element-drill.png)
```

## Rules

| Section | Source | Rule |
|---|---|---|
| Header / Env | sidecar `environment` (`url`, `user`, `pass_env`, `project_id`) | Use **Credential source:** environment variable `<pass_env>` and safe context. Configured identity stays configured unless observed in the case findings; credential values are excluded and secret URL components remain explicitly redacted. |
| Objects for this scenario | this dossier's `uses[]` then `derived_objects[]` | Same columns minus Scn. `identity_source` `manifest_only` → Object id `oid not recorded`. `source_oid` present → a `Do not touch` row. `provenance: inferred` → append ` (inferred from evidence)` to the title. Empty `derived_objects` → `No Save As copy / overwrite target was recorded for this scenario`. |
| Reproduce markers | sidecar `steps[]` and case findings | Authored steps are intended unless admitted same-case observations prove execution. Neutral markers prove neither an actual action nor success. Preserve ❌/🚫 attribution and separate actual from unattempted steps. |
| Where it broke | sidecar `where_broke[]` | One row per failing/blocked step only. Empty `errors[]` → "No structured error recorded" + list `observations`. |
| Evidence | sidecar `evidence` | Inline markdown images, run-relative paths so the viewer renders them. `evidence.key` shots tagged **KEY**; gallery = `evidence.galleryDir`. |
| Evidence authority | sidecar `evidence.key`, `evidence.galleryDir` | Screenshot and evidence paths are sidecar-only. Do not copy a path from final_report.md when it is absent from sidecar `evidence.key` and `evidence.galleryDir`. |
| Clusters | `final_report.md` + sidecar | Follow qa-report-evidence/v1. Group related observed symptom variants into one finding family even when cause is unknown; grouping never proves a shared cause. Read a legacy `**Root cause: ...**` label as a prior claim, never as proof. When the final report is absent or has no usable code/finding cluster headings, fall back to the sidecar codes, retain every failed or blocked scenario, and use cause status `unknown`. |
| Reverification scope | sidecar checks/status + admitted final-report evidence | Compute Unverified variants across all admitted evidence for the related run/finding family. Include only IDs that lack direct admitted verification or cited load-bearing equivalence across that family. A directly verified scenario is excluded while an untested related variant remains unverified even if final-report clusters split. Similarity does not verify another scenario: cited equivalence must bind object/data shape, action, flags/permissions, relevant history, and checks. Report generation proposes retests and does not execute them. |
| Step counts | sidecar `steps_pass`, `steps_total` | `steps_pass` is a passed-step count, never an executed-step count. Render passed/total only and never infer how many steps ran. |
| Completed checks | sidecar `checks[]` | Name a completed check only from admitted `checks[]`, with its ID/action and status. A passing check does not replace the scenario's overall status. |
| Cluster completed checks | every included scenario's admitted sidecar `checks[]` | Before writing the cluster table, aggregate every included scenario's admitted sidecar `checks[]` using check ID/action/status only. Do not promote final_report.md Verification Detail into completed scope. In each Reverification scope cell, render `Completed: <scenario ID + check ID/action + status entries, or none>`. The cluster row must not omit any completed check shown in one of its dossiers. Then render `Proposed:` with scenario-specific recommendations. |
| Proposed retest | cluster row + dossier | A cluster row may aggregate distinct scenario-specific proposals labeled by scenario ID. Each scenario dossier repeats only its own proposal, never the full aggregated cluster proposal. Choose exactly one scenario-specific proposed retest. Copy identical proposal text into both **Re-verify** and Reverification scope `Proposed:`. When the cluster row has no proposal for this scenario, label it `dossier-only recommendation` in both places and never imply that it came from the cluster. |
| Unverified cell reuse | cluster row + every related dossier | Before writing dossiers, determine each related finding-family's Unverified variants cell from all admitted run evidence. Copy that exact cell verbatim into every relevant dossier. Do not recompute, invert, or rewrite the cell per dossier. |
| Unverified variants | all admitted run/finding-family evidence | A directly checked scenario is not an unverified variant. Keep its passing check scoped, preserve its overall failed status, and do not infer sibling closure; retain untested related variants even when output clusters split. |
| Scenario-specific values | this scenario's sidecar + cited current-scenario final-report context | Never reuse another scenario's expected value, data, object, configuration, or history. Coordinate source precedence: sidecar wins status, checks, scope, and every coordinate it supplies. Current-scenario admitted final-report text may supplement only a missing, nonconflicting coordinate when cited. On conflict, keep the sidecar value and state the discrepancy. If neither admissible same-scenario source supplies a coordinate, state it as unknown and request a scenario-specific check; sidecar wins conflicts. |
| Proposed retest coordinates | this scenario's admitted final-report + sidecar evidence | Every proposal enumerates: Object/data; Action; Permissions/flags; Relevant history; Named check. Use only this scenario's admitted final-report or sidecar values; write `unknown` for each coordinate absent from both admissible sources. |
| Reproducibility | this scenario's admitted `checks[]` and status | Preserve every admitted FAIL status. Unless an admitted same-scenario failing retest names the failed check/action, use `reported/observed failure; reproducibility not established`. State a passing-check/FAIL-status discrepancy explicitly. Never transfer a check or retest result to another scenario. |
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

## Execution findings and standalone accounts

Before writing a dossier or any detailed reproduction/resume manifest, read
`skills/qa-browser-test/references/execution-findings/reporting.md`.
Include the general `execution_findings` index/record links and recovered/resolved history.
Use each dossier's applicable subset; preserve the existing failed/blocked dossier scope.
Each detailed account repeats full observed names, URL/account/role/environment/project/build,
prerequisites, current/reset state, one action per numbered step, inline expected/actual results,
original disposition/reason, exact next action and qualified trials/controls/limitations.
Separate actual attempts from intended actions. Unknown facts stay explicitly unavailable.
Supporting Evidence links are optional proof and cannot replace required inline facts.
