# What structured fields does a defects-analysis report carry that Refine could consume?

Research branch: `research/qpo-defects-analysis-report-shape`
Ticket: `.scratch/qpo-pr-suspicion-and-defect-refine/issues/02-what-defects-analysis-report-fields-refine-could-consume.md`
Primary checkout: `/Users/xuyin/Documents/Repository/qa-skills/output/defects-analysis/`

Terms from `CONTEXT.md`: **Refine** is the QPO `--refine` verb that hashes `context/` files (plus spine / capability extras) and diffs the committed `qa_plan_final.md`. **Gap-miner** (`qa-plan-gap-miner`) reads one feature's `qa_plan_final.md` plus a defects report and emits XF pattern drafts. It is not a plan rewrite.

No ingest is designed here. Facts only.

## Verdict

A completed feature run writes a 12-section markdown final plus JSON siblings under `output/defects-analysis/<FEATURE_KEY>/`. The bindable identities are `run_key` / `feature_key`, child defect `key`s, `blocking_defects`, `pr_links` / `top_risky_prs` (`repository`, `number`, `risk_level`, `linked_jira`), and rubric labels `Feature Key`, `Priority`, `Status`, `Functional Area`, P0/P1/P2, and `HOLD` / `CONDITIONAL GO` / `GO`. There is no field named failure mechanism, `/edit` vs consumption, or oracle gap. Parent lives on `jira_raw` `fields.parent.key`, not on `defect_index` rows. Defect-typed input is `issue_class` and delegates to `single-defects-analysis` (no feature `*_REPORT_FINAL.md`). Gap-miner resolves the report only when the same key's plan and `*_REPORT_FINAL.md` both exist; it reads the markdown as opaque text and writes XF drafts. QPO scripts never read `output/defects-analysis/`; overlapping QPO `context/` trees contain no copy of those files.

## 1. Canonical path and run-key identity

Live writer (`skills/defects-analysis/scripts/orchestrate.sh`): `RUNS_ROOT="${REPO_ROOT}/output/defects-analysis"` (primary checkout via `qa_skills_main_repo_root` / `QA_SKILLS_MAIN_ROOT`). SKILL.md Output Contract:

```
output/defects-analysis/<run-key>/
  context/  drafts/  reports/  archive/
  task.json  run.json
  <run-key>_REPORT_DRAFT.md
  <run-key>_REVIEW_SUMMARY.md
  <run-key>_REPORT_FINAL.md
```

`reference.md` Run-key derivation (stale tree prefix `workspace-reporter/skills/defects-analysis/runs/` vs SKILL.md `output/defects-analysis/`):

| Input | `run_key` |
|---|---|
| Single Jira key | `<ISSUE_KEY>` |
| Release, no owner filter | `release_<VERSION>` |
| Release + `qa_owner` (default) | `release_<VERSION>__scope_<sha1_8>` |
| JQL | `jql_<sha1_12>` |

`classify_input.mjs` `buildRoute` always sets `run_key` to the feature/issue key for single-key routes, or those hashed forms for release/JQL.

**Feature-keyed completed run (preferred exhibit):** `/Users/xuyin/Documents/Repository/qa-skills/output/defects-analysis/BCIN-9122/`

- `task.json`: `run_key: "BCIN-9122"`, `raw_input: "BCIN-9122"`, `route_kind: "reporter_scope_single_key"`, `feature_keys: ["BCIN-9122"]`, `overall_status: "completed"`, `processed_defects: 4`, `processed_prs: 4`, `delegated_skill: null`
- `context/route_decision.json`: `jira_issue_type: "Feature"`, `issue_key: "BCIN-9122"`, `delegates_to: null`, reason `"Feature inputs remain in reporter-local defect analysis scope"`
- `context/feature_metadata.json`: `feature_key: "BCIN-9122"`, `issue_type: "Feature"`
- Final: `BCIN-9122_REPORT_FINAL.md`

**Defect-keyed run (present, not a feature report):** `/Users/xuyin/Documents/Repository/qa-skills/output/defects-analysis/BCIN-8729/`

- `route_decision.json`: `route_kind: "issue_class"`, `jira_issue_type: "Defect"`, `issue_key: "BCIN-8729"`, `delegates_to: "skills/single-defects-analysis"`
- No `*_REPORT_FINAL.md`. `delegated_run.json` points at `skills/single-defects-analysis/runs/BCIN-8729`.

**Motivating feature, incomplete:** `BCIN-9016` is `reporter_scope_single_key` / `feature_keys: ["BCIN-9016"]` but `overall_status: "analysis_in_progress"`, `current_phase: "phase3_triage"`, no `*_REPORT_FINAL.md`.

No `release_*` or `jql_*` directories exist under the primary checkout tree (22 issue-key dirs + one loose `pr-791-qa-regression-analysis.md`).

## 2. Defect-typed input becomes `issue_class`, not a feature report

`reference.md` Route Classification: exactly one Jira key/URL whose type is `Issue`, `Bug`, or `Defect` → `issue_class` → delegate to `skills/single-defects-analysis`.

`classify_input.mjs`:

```js
const ISSUE_CLASS_TYPES = new Set(['issue', 'bug', 'defect']);
// ...
delegatesTo: 'skills/single-defects-analysis'
```

`phase0.sh` on `route_kind == issue_class` writes `context/phase0_delegation_manifest.json` and (on `--post` / `TEST_SKIP_DELEGATE_SPAWN`) `context/delegated_run.json` with `delegated_run_dir: "skills/single-defects-analysis/runs/${issue_key}"`, then prints `DELEGATED_RUN:`. SKILL.md: if stdout includes `DELEGATED_RUN: <path>`, record it and stop.

`single-defects-analysis/SKILL.md` outputs `output/single-defects-analysis/<issue_key>/` (`<issue_key>_TESTING_PLAN.md`, `tester_handoff.json`, `context/fc_risk.json`, `context/issue_summary.json`) — a testing plan, not a 12-section feature risk report.

`REPORTER_CLASS_TYPES` (`story`, `feature`, `epic`, `task`, `sub-task`, `subtask`) stay `reporter_scope_single_key`. Explicit `feature_key` also stays reporter-scope with `jiraIssueType: 'Feature'`.

BCIN-8729 on disk is that Defect path: `delegated_skill` in `task.json` is still `null` (phase0 seeds it null; delegation is the sidecar JSON), and no feature report was produced.

## 3. What gap-miner requires to resolve the defects report

`skills/qa-plan-gap-miner/scripts/lib/resolveInputs.mjs` is pure (no fs). For `issueKey` + `repoRoot` it returns:

| Field | Path |
|---|---|
| `planPath` | `<repoRoot>/output/qa-plan-orchestrator/<issueKey>/qa_plan_final.md` |
| `defectsPath` | `<repoRoot>/output/defects-analysis/<issueKey>/<issueKey>_REPORT_FINAL.md` |
| `ledgerPath` | `<repoRoot>/output/qa-plan-orchestrator/<issueKey>/coverage_ledger_<issueKey>.md` (optional) |
| `runDir` | `<repoRoot>/output/qa-plan-gap-miner/<issueKey>` |

Test fixture: `BCDA-9155` → `defectsPath: '/repo/output/defects-analysis/BCDA-9155/BCDA-9155_REPORT_FINAL.md'` (`resolveInputs.test.mjs`).

`validateInputs.mjs`: both `planPath` and `defectsPath` must exist or the run fatals. Ledger and knowledge dir missing are warnings. There is no parent-key remapping, no `issue_class` follow, no read of `task.json` / `defect_index.json` / `feature_summary.json`.

`dispatchGapAnalyzer.mjs` slurps `defectsPath` as `defectsMarkdown` and embeds it under `## Defect report (read-only)`. Phase 2 (`applyGapFindingsToFs.mjs` / `phase2Transformer.mjs`) writes XF articles under `knowledge/cross_functional/` and `summary.md`; comments state it does not reference `planPath`/`defectsPath`. `docs/qa-plan-testing-lifecycle.md`: gap-miner "does not silently rewrite a plan"; compare-plans "without changing either plan".

Same-key pairing only. A defect-keyed `output/defects-analysis/BCIN-8729/` has no `BCIN-8729_REPORT_FINAL.md`, so gap-miner cannot resolve a report there.

## 4. No copy/ingest into QPO `context/`

QPO Refine hashes **regular files directly under that feature run's `context/`**, not `output/defects-analysis/`:

- `CONTEXT.md` **Refine**: `refine_evidence_manifest.json` is content hashes of `context/` files, figma captures, spine inputs.
- `skills/qa-plan-orchestrator/scripts/lib/final/refineEvidenceManifest.mjs` `buildRefineEvidenceManifest`: `readdir(runDir/context)`, skip directories and non-regular entries, hash `context/<basename>` plus optional `coverage_spine.json` and `extraHashes` (capability lifecycle).
- `skills/qa-plan-orchestrator/scripts/lib/refine/evidenceManifest.mjs` `buildEvidenceManifest`: `{ hashes: { [path]: sha256 } }`.

Proof of no defects-analysis ingest:

- `rg 'output/defects-analysis|defects-analysis/' skills/qa-plan-orchestrator/scripts` → **no matches**.
- Remaining hits are plan-quality **benchmark fixtures** (`benchmarks/plan-quality/fixtures/analysis/*.json` identity paths, `build-analysis-fixtures.mjs`), not Refine.
- Overlapping keys on the primary checkout (including BCIN-9122, BCIN-8194, BCIN-9016, BCDA-9155): `find … -iname '*defect*' -o -iname '*REPORT_FINAL*' -o -iname 'feature_summary.json' -o -iname 'pr_impact_summary.json'` under `output/qa-plan-orchestrator` → **empty**.
- Latest QPO run `BCIN-9122/runs/20260820T100428Z-a1260405/context/` has QPO-owned names (`jira_issue_BCIN-9122.md`, `jira_related_issues_BCIN-9122.md`, `github_diff_BCIN-9122.md`, …) and none of `defect_index.json`, `feature_summary.json`, `pr_impact_summary.json`, or `*_REPORT_FINAL.md`.

QPO already fetches related Jira on its own (`jira_related_issues_*.md`). That is not a copy of the defects-analysis tree.

## Bindable fields (machine-readable)

### `task.json` (phase0 seed; `reference.md` additive schema)

Required names: `run_key`, `raw_input`, `route_kind`, `release_version`, `release_scope`, `selected_mode`, `overall_status`, `current_phase`, `feature_keys`, `processed_features`, `processed_defects`, `processed_prs`, `delegated_skill`, `delegated_run_dir`, `notification_status`, `updated_at`. Phase0 also writes `invoked_by`, `release_version_context`, `failed_prs`. Phase 5 may set `phase5_round`, `return_to_phase`.

BCIN-9122 live: `route_kind` `reporter_scope_single_key`, `feature_keys` `["BCIN-9122"]`, `processed_defects` 4, `processed_prs` 4, `overall_status` `completed`, `delegated_skill` null.

### `run.json`

`data_fetched_at`, `scope_discovered_at`, `pr_analysis_completed_at`, `output_generated_at`, `review_completed_at`, `spawn_history`, `notification_pending`, `auto_selected_defaults.{report_state,selected_mode}`, `updated_at`.

### `context/route_decision.json` (`classify_input.mjs` `buildRoute`)

`run_key`, `raw_input`, `route_kind`, `jira_issue_type`, `issue_key`, `delegates_to`, `reason`, plus `release_version` / `release_scope` on release routes.

### `context/feature_metadata.json` (`extract_feature_metadata.mjs`)

`feature_key`, `feature_title`, `issue_type`, `release_version`. Title inference order: existing metadata, `jira_raw` parent summary for this run key, run-key issue summary, `FEATURE_TITLE_HINT`, else the run key. `issue_type` from existing / `route_decision.jira_issue_type` / `task.issue_type` / default `'Feature'`.

BCIN-9122: `feature_title` `"Ability to save report as SQL view in Library."`, `issue_type` `"Feature"`, `release_version` null (report prose still said `26.09` — agent-written, not this JSON).

### `context/feature_summary.json` (`build_feature_summary.mjs`; `reference.md` Feature Summary Contract)

`feature_key`, `feature_title`, `report_final_path`, `risk_level` (`HIGH` if any open high-priority defect else `MEDIUM` if `open_defects > 5` else `LOW`), `total_defects`, `open_defects`, `open_high_defects`, `pr_count`, `repos_changed`, `top_risk_areas` (up to 3 inferred areas), `blocking_defects` (open High/Critical/Blocker/P0/P1 keys), `generated_at`.

BCIN-9122 live: `risk_level` `"HIGH"`, `blocking_defects` `["BCIN-9544"]`, `repos_changed` four GitHub repos, `top_risk_areas` `["Layout & Positioning"]`, `report_final_path` `"output/defects-analysis/BCIN-9122/BCIN-9122_REPORT_FINAL.md"`.

### `context/defect_index.json` (phase3 writer)

`{ defects: [ { key, summary, status, priority, assignee, resolutiondate, area, description, pr_links } ] }`. The feature/parent ticket is **excluded** from this array (kept in `jira_raw` for title + PR harvest). `pr_links` is an array of canonical GitHub PR URLs. `area` is Jira component / first label / issuetype / `'General'` before `inferFunctionalArea` reclassifies for summaries.

BCIN-9122 first row: `key` `BCIN-9464`, `status` `Done`, `priority` `High`, `area` `Reports`, `pr_links` `["https://github.com/mstr-kiai/web-dossier/pull/24408"]`. Index keys: `BCIN-9464`, `BCIN-9481`, `BCIN-9529`, `BCIN-9544`. **No `parent` field on the row.**

### Parent / linked keys (not on the index row)

Phase2 JQL (`phase2.sh`): `issuetype = Defect AND (issue in linkedIssues("<feature_key>") OR parent = "<feature_key>" OR "Parent Link" = "<feature_key>")`, plus a separate fetch of the feature issue itself.

On BCIN-9122 `jira_raw.json`, children carry `fields.parent.key: "BCIN-9122"`; the feature row is `BCIN-9122` with empty parent. `issuelinks` were empty in that dump. `extract_feature_metadata.mjs` reads `issue.fields.parent.key` / `.fields.summary` for title only.

### `context/pr_links.json`

Deduped canonical URLs `https://github.com/<owner>/<repo>/pull/<n>` (`extract_pr_links.mjs`). BCIN-9122: four URLs (`mojojs#10032`, `productstrings#16580`, `web-dossier#24408`, `react-report-editor#1681`).

### `context/pr_impact_summary.json` (`summarize_pr_impacts.mjs`)

`pr_count`, `repos_changed`, `merged_count`, `open_count`, `top_risky_prs[]` (`repository`, `number`, `title`, `risk_level` in `CRITICAL|HIGH|MEDIUM|LOW`, `summary`), `top_changed_domains`, `domains`. Domain keyword bag is hardcoded: `auth`, `api`, `ui`, `db`, `prompt`, `save-flow`, `i18n`, `other`.

Phase4 prompt is only `"Analyze PR " + url + " for QA regression risk and write markdown output."` with `output_file: context/prs/pr-N_impact.md`. No template is enforced (`phase4.sh`; comment in `summarize_pr_impacts.mjs`).

`parse_pr_impact_md.mjs` extra parse (used by the deterministic feature-report writer, not stored in `pr_impact_summary.json`): `linked_jira` (markdown `[KEY](url)`), `merged_at`, `risk_note`, plus `number` / `repository` / `title` / `risk_level`.

BCIN-9122 `pr-1_impact.md` headings actually present: `## …`, `### Summary of Change`, `### Files / Areas Changed`, `### Functional Areas Affected`, `### QA Regression Risk` with `**Risk rating: MEDIUM**`. `top_risky_prs[0]` on disk has `number: null`, `title: null`, `risk_level: "MEDIUM"` — the summary parser missed heading number/title on this shape.

### `context/analysis_freshness_<run-key>.json` (`phase5.sh` `write_evolution_support_artifacts`; `reference.md`)

`generated_at`, `source_issue_timestamp`, `pr_timestamp`, `upstream_qa_plan_timestamp`, `knowledge_pack_version_used`. Additive. BCIN-9122: `pr_timestamp` / `upstream_qa_plan_timestamp` / `knowledge_pack_version_used` all null (`pr_impact_summary` has no `pr_timestamp` / `latest_pr_timestamp` / `generated_at`; no `upstream_qa_plan_metadata.json`).

### Gap-bundle schema (not in the default 0–5 loop; **no live file** on primary checkout)

`gap_bundle_phase.mjs` only when `invoked_by=qa-plan-evolution`. Top-level: `run_key`, `generated_at`, `feature_id`, `feature_family`, `source_artifacts`, `gaps`. Per gap: `gap_id`, `root_cause_bucket` (`missing_scenario` | `scenario_too_shallow` | `analog_risk_not_gated` | `interaction_gap` | `sdk_or_api_visible_contract_dropped` | `developer_artifact_missing` | `traceability_gap` | `knowledge_pack_gap`), `severity`, `title`, `summary`, `source_defects`, `affected_phase`, `recommended_target_files`, `recommended_change_type`, `generalization_scope`, `feature_family`. Also markdown `<run-key>_SELF_TEST_GAP_ANALYSIS.md` and `<run-key>_QA_PLAN_CROSS_ANALYSIS.md`. `find` on the primary tree found none of these.

### Report-review sidecars (not defect facts)

`context/report_review_notes.md` criteria C1–C13 `pass|fail`. `context/report_review_delta.md` terminal `- accept` or `- return phase5`. `report_bundle_validator.mjs` requires draft, final, task, run, `route_decision.json`, `runtime_setup_<run-key>.json`, both review files, and an accept bullet.

Phase 5 agent facts table (what the report author is allowed to use) from `build_report_spawn_manifest.mjs`:

- Defects: `key`, `url`, `title`, `priority`, `status` (`summary` duplicated as title).
- PRs: `number`, `url`, `title`, `repo`, `risk_level`, `summary`.
- Plus run key / run dir / report type. Feature metadata is in the rubric contract (`feature_key`, `feature_title`, `release_version`) but is **not** injected into that facts table.

## Bindable fields (stable prose in `*_REPORT_FINAL.md`)

Production finals are **agent-written** from `references/report-generation-rubric.md`, then `cp DRAFT FINAL` (`phase5.sh`). `generate_feature_report.mjs` is a deterministic sibling used in tests; it is **not** called from `orchestrate.sh` / phase5. Live BCIN-9122 follows the rubric headings, not the deterministic writer's `| Field | Value |` header table.

Required headings (exact strings in rubric + `SECTION_HEADINGS` in `build_report_spawn_manifest.mjs` + review C1):

1. `## 1. Report Header`
2. `## 2. Executive Summary`
3. `## 3. Defect Breakdown by Status`
4. `## 4. Risk Analysis by Functional Area`
5. `## 5. Defect Analysis by Priority`
6. `## 6. Code Change Analysis`
7. `## 7. Residual Risk Assessment`
8. `## 8. Recommended QA Focus Areas`
9. `## 9. Test Environment Recommendations`
10. `## 10. Verification Checklist for Release`
11. `## 11. Conclusion`
12. `## 12. Appendix: Defect Reference List`

Quoted labels from `/Users/xuyin/Documents/Repository/qa-skills/output/defects-analysis/BCIN-9122/BCIN-9122_REPORT_FINAL.md`:

| Rubric / live label | BCIN-9122 value |
|---|---|
| `**Feature Title:**` | Ability to Save Report as SQL View in Library |
| `**Feature Key:**` | BCIN-9122 |
| `**Release Version:**` | 26.09 |
| `**Report Date:**` | 2026-08-22 |
| `**Report Type:**` | Feature Defect Analysis |
| Priority table cols | `Priority \| Total \| Resolved \| Open` |
| `**Release Readiness:**` | `**CONDITIONAL**` |
| Section 3 cols | `Status \| Count` (`Done` 3, `To Do` 1) |
| Section 4 cols | `Functional Area \| Total \| Open \| High-Priority Open` (e.g. `SQL View Report Execution & Navigation`) |
| Section 5 cols | `Priority \| Total \| Open \| Blocking Keys` (`BCIN-9544`) |
| Section 6 | repo headings + `PR #24408` + `MEDIUM ⚠️` |
| Section 7 cols | `Risk \| Severity \| Likelihood \| Mitigation` (row names `BCIN-9544: … consumption view …`) |
| Section 8 | `**P0 — Must Verify**` / `**P1 — Should Verify**` / `**P2 — Nice to Have**` |
| Section 11 | `**CONDITIONAL GO**` |
| Appendix cols | `Key \| Title \| Priority \| Status \| Assignee` |

Release-readiness tokens (rubric): `READY` / `NOT READY` / `CONDITIONAL`. Conclusion tokens: `HOLD` / `CONDITIONAL GO` / `GO`. P0/P1/P2 mapping is in the rubric (High/Critical or HIGH-risk PR → P0; Medium → P1; Low/Lowest → P2). Review C11 requires the conclusion token bolded.

Deterministic writer heading drift (if that path were used): header rows `Feature`, `Report Date`, `Total Defects`, `Open Defects`, `Linked PRs (all merged)`, `Fix Version`, `Overall Risk`; section 7 `Risk Category | Level | Detail`; conclusion is a sentence (`hold release…` / `proceed only…` / `ready for release verification`) not the bold GO/HOLD tokens. Live BCIN-9122 is the agent/rubric shape.

## Named questions vs actual fields

| Asked concept | Present as a field? | Where it actually lives |
|---|---|---|
| Failure mechanism | **No** named field. | Prose in section 6/7/8 (e.g. Redux clobber, race on `getReportDefinition`, Recently Viewed → consumption view). Gap-bundle `root_cause_bucket` would be the closest taxonomy; it is evolution-only and absent on disk. Gap-miner later infers XF `pattern_id` / `falsified_equivalence` from plan+report text; that is gap-miner output, not a defects-analysis field. |
| Causal PR | **Partial, machine-readable.** | `defect_index[].pr_links`; `pr_links.json`; `pr_impact_summary.top_risky_prs.{repository,number,title,risk_level,summary}`; report section 6 `PR #<n>` / repo headings; `parse_pr_impact_md` `linked_jira`. Numbers/titles may be null when impact MD does not match parsers. |
| Surface (`/edit` vs consumption) | **No** field, no `/edit` token in `skills/defects-analysis/` writers. | Only Jira title/summary prose. Appendix: `"[SQL View] From Recently Viewed shortcut, and open the sql-view report, it enters consumption view"`. Section 2 risk narrative uses the same phrase. `inferFunctionalArea` has no edit/consumption rule. |
| Oracle gap | **No.** | Not in SKILL.md, rubric, defect_index, or report headings. Gap-miner `gap_findings.json` schema has `plan_section_extended` and `falsified_equivalence`, produced **after** pairing, not stored on the defects report. |
| Linked / parent keys | **Split.** | Parent: `jira_raw.issues[].fields.parent.key` (BCIN-9122 children → `BCIN-9122`); **dropped** when building `defect_index`. Feature key: `feature_metadata.feature_key`, `task.feature_keys`, report `**Feature Key:**`. Child defect keys: `defect_index[].key`, appendix `Key`, `feature_summary.blocking_defects`. Issue links: harvested only if present in Jira ADF (`issuelinks` empty on this dump). Phase2 JQL also uses `linkedIssues` / `"Parent Link"`. |

## Phase writers that materialize the siblings

| Phase | Writes |
|---|---|
| 0 | `task.json`, `run.json`, `context/route_decision.json`, `context/runtime_setup_<run-key>.json`; on `issue_class`, delegation sidecar instead of a report |
| 1 | `context/scope.json` / `feature_keys.json` / `scope_query.json` (release) |
| 2 | `context/jira_raw.json`, `context/jira_issues/<KEY>.json` |
| 3 | `context/defect_index.json`, `context/pr_links.json`, `context/feature_metadata.json` |
| 4 | `context/prs/pr-N_impact.md`, `context/pr_impact_summary.json` (or `no_pr_links.md`) |
| 5 | agent `*_REPORT_DRAFT.md` → copy `*_REPORT_FINAL.md`, `*_REVIEW_SUMMARY.md`, `feature_summary.json`, `analysis_freshness_*.json`, review notes/delta |

## What this does not prove

- How Refine should ingest any of the above (out of ticket scope).
- That gap-miner's `planPath` still hits a live `qa_plan_final.md` after QPO moved plans under `runs/<id>/` (only the defects path was asked).
- That every completed report matches BCIN-9122's extra header labels (`Report Type`); C1 only enforces the 12 `## N. …` headings.
- A completed defect-keyed **feature** report: Defect inputs leave this skill before Phase 1.
- Gap-bundle / oracle-gap fields on a real primary-checkout run: none exist there.
