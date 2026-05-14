# qa-summary: Feature Overview, defect count, and Confluence title fixes

**Date:** 2026-05-14
**Skill:** `skills/qa-summary`
**Tracking example:** `BCIN-7624`

## Problem

Three independent bugs surface in the generated QA Summary for `BCIN-7624`:

1. **Feature Overview table is all PENDING** even though `output/qa-plan-orchestrator/BCIN-7624/qa_plan_final.md` carries the feature name, release, and a Confluence design link in its header.
2. **Defect count and Open Defects table include the feature key itself** (`BCIN-7624` shows up as a P0 open defect alongside the two real defects `BCIN-8235` and `BCIN-8241`), so the total is 3 instead of 2.
3. **Confluence page title omits the feature name** — the page published at `.../pages/6265110741/QA+Summary+BCIN-7624` is titled `QA Summary BCIN-7624`. Expected: `BCIN-7624: Browse Attributes and Elements inside a User Hierarchy`.

## Root causes

### 1. Feature Overview parsing — wrong sources, missing aliases

`buildFeatureOverviewTable` (`skills/qa-summary/scripts/lib/buildFeatureOverviewTable.mjs`) draws metadata from only two places:

- A `### 1. Feature Overview` heading section *inside* the plan — this heading does not exist in `qa_plan_final.md`.
- `summaryPath` → `output/qa-plan-orchestrator/<KEY>/context/final_plan_summary_<KEY>.md`, which is a planner stats file with no per-feature metadata.

The plan's **header block** (the lines between the H1 and the first `---` separator) carries the metadata as `**Feature:** ...`, `**Release:** ...`, `**Conflunce Link:** ...` — but the parser never reads it.

Additionally, `SUMMARY_KEY_ALIASES` has no entry for `confluence_link`, `conflunce_link`, `design_link`, or `design`, so the design URL would not map to the SE Design row even if the lines reached the parser.

Jira CLI fallback returned `summary: null` (the cached `jira_feature_meta.json` for `BCIN-7624` shows all fields null), so the LLM ended up with all rows blank → `source: "fallback_default"` in `feature_overview_source.json`.

### 2. Feature key counted as a defect

`buildDefectSummary.extractDefectsFromJira` (`skills/qa-summary/scripts/lib/buildDefectSummary.mjs:67`) maps every issue in `jira_raw.json` into a defect. `defects-analysis` writes the feature itself as the first issue (verified: `output/defects-analysis/BCIN-7624/context/jira_raw.json` contains `BCIN-7624` plus the two real defects), so the feature ticket gets counted, inflating `totalDefects`, `openDefects`, and the Open Defects table.

### 3. Confluence page title — missing fallback, wrong separator

`phase5.resolveFeatureSummary` (`skills/qa-summary/scripts/lib/phase5.mjs:153`) reads `jira_feature_meta.json` for the summary; phase 1 cached `summary: null` because the Jira CLI response shape did not carry the field. There is no fallback to the QA plan's H1 heading, so `featureSummary` ends up `null`.

The title formatter at `phase5.mjs:356` then yields the fallback `QA Summary — ${featureKey}`. Two issues:

- Even when `featureSummary` is present, the format is `${featureKey} ${featureSummary}` (space) instead of the requested `${featureKey}: ${featureSummary}` (colon).
- There is no parse path that recovers the feature name from `qa_plan_final.md`, which is the only artifact guaranteed to carry it on the local disk.

## Goals

- Feature Overview rows populate from the plan header (Feature, Release, SE Design from the Confluence link).
- The feature name appears both in the Feature Overview row and in the Confluence page title.
- Defect counts and the Open Defects table exclude the feature key.
- Confluence page title format becomes `<KEY>: <feature name>`.
- All changes are covered by unit/integration tests on the parsing and title-resolution paths.

## Non-goals

- Fixing the upstream planner's `Conflunce Link:` typo. The qa-summary consumer adds an alias.
- Re-running historical QA Summary publishes. Existing pages stay as-is; the next run picks up the new logic.
- Changing the schema of the Feature Overview rows (still `Feature | Release | QA Owner | SE Design | UX Design`).
- Adjusting the phase 3 LLM prompt to remove the "Note: Priority mapping…" paragraph. Once defect counts are clean, the rubric will not produce it; if it lingers, that is a follow-up.

## Design

### Decision: map the `**Conflunce Link:**` value to the SE Design row

Convention: the engineering design doc on Confluence lives in SE Design. UX Design stays PENDING when the plan has no separate UX field. The parser stays forward-compatible — if the planner later emits explicit `SE Design:` / `UX Design:` lines, they override the Confluence-link alias because `seen.has(key)` keeps the first match.

### Decision: cache the feature name in `jira_feature_meta.json`

The QA plan H1 is the only artifact guaranteed to carry the feature name on disk. Parse it once in phase 1 (when Jira CLI returns `summary: null`) and write it back into `jira_feature_meta.json` so phase 5 has a single source of truth — no need to re-read the plan in phase 5.

### Change 1: `buildFeatureOverviewTable.mjs`

- Add a helper `extractPlanHeader(planMarkdown)` that returns the text from the H1 (`# ...`) through the first `---` separator (or first `## ` if no separator). This is the header block.
- Add a third metadata source in `buildFeatureOverviewTable`: call `parseSummaryMetadataRows` on the extracted plan header in addition to the existing call on `summaryMarkdown`.
- Extend `SUMMARY_KEY_ALIASES`:
  ```js
  confluence_link: 'se_design',
  conflunce_link:  'se_design',   // intentional alias for the planner's typo
  design_link:     'se_design',
  design:          'se_design',
  ```
- Capture the **first** `**Feature:**` value (the descriptive name, e.g. `Browse Attributes/Elements inside a User Hierarchy (Library Report Editor)`) into a new `feature_name` field. The second `**Feature:** BCIN-7624` line is naturally ignored by the existing `seen.has(key)` guard.
- Render the Feature row as `[BCIN-7624](url) — <feature_name>` when `feature_name` is present; otherwise keep today's `[BCIN-7624](url)` link-only form. The `featureKey` link target is unchanged.
- Update the `source` enum in `feature_overview_source.json` to add `'planner_header'`. New precedence: `planner_section` → `planner_header` → `planner_metadata` (summary file) → `jira_meta` → `fallback_default`.
- Return the parsed `feature_name` from `buildFeatureOverviewTable` so phase 1 can persist it (see Change 3).

### Change 2: `buildDefectSummary.mjs`

- Thread `featureKey` (already in `buildDefectSummary`'s args) into `extractDefectsFromJira(jiraRaw, featureKey)` and `extractPrsFromDefectSources(jiraRaw, featureKey)`.
- Filter `jiraRaw.issues.filter(i => i.key !== featureKey)` at the head of both functions.
- All downstream functions (`countOpenDefects`, `countResolvedDefects`, `attachLinkedPrs`) already work on the returned array — no other changes needed.

### Change 3: `phase1.mjs` — feature name fallback for `jira_feature_meta.json.summary`

The Feature Overview row and the Confluence page title both need a feature name, but they may want slightly different strings. Two distinct values are captured, with a single cached field used by phase 5:

- **For the Feature Overview row** (Change 1 already covers this): `buildFeatureOverviewTable` captures the first `**Feature:** <value>` line from the plan header into `feature_name`. This is the longer descriptive form, e.g. `Browse Attributes/Elements inside a User Hierarchy (Library Report Editor)`. Rendered inline in the table.
- **For the Confluence page title** (this change): if `fetchJiraFeatureMeta` returns a real `summary`, use it. Otherwise, parse the QA plan's H1:
  ```
  /^#\s+(?:Feature QA Plan\s*[—-]\s*)?[A-Z]+-\d+\s*:\s*(.+)$/m
  ```
  matching `# Feature QA Plan — BCIN-7624: Browse Attributes and Elements inside a User Hierarchy`. The H1 form is cleaner for a page title (no trailing parenthetical scope).
- If the H1 parse also fails, fall back to the `feature_name` returned by `buildFeatureOverviewTable`.
- Persist the chosen value as `summary` in `jira_feature_meta.json`. Phase 5 stays unchanged in how it reads — it only consumes the cached `summary`.

Resolution order for `summary`: Jira CLI → plan H1 → plan `**Feature:**` line → null (phase 5 falls back to `QA Summary — <KEY>`).

### Change 4: `phase5.mjs` — title format

Single line edit at `phase5.mjs:356`:

```js
const resolvedTitle = featureSummary
  ? `${featureKey}: ${featureSummary}`     // colon, was space
  : `QA Summary — ${featureKey}`;          // keep fallback for the truly-no-summary case
```

### Change 5: `SKILL.md` doc update

Update the Confluence page title note at `skills/qa-summary/SKILL.md:91` from `<ISSUE_KEY> <Jira summary>` to `<ISSUE_KEY>: <Jira summary>`.

## Test plan

All tests live under `skills/qa-summary/scripts/test/`.

### `buildFeatureOverviewTable.test.mjs` — three new cases

1. Plan header alone (no `### 1. Feature Overview`, no summary file, no Jira meta) populates Feature, Release, SE Design rows from `**Feature:**`, `**Release:**`, `**Conflunce Link:**`.
2. `**Conflunce Link:** <url>` lands in the SE Design row; UX Design stays PENDING.
3. `**Feature:** Browse Attributes...` followed later by `**Feature:** BCIN-7624` — only the descriptive (first) value lands in `feature_name`, and the Feature row renders as `[BCIN-7624](url) — Browse Attributes...`.

### New `buildDefectSummary.test.mjs`

- Fixture: `jira_raw.json` containing `BCIN-7624` (feature) + two real defects.
- Assert: `totalDefects === 2`, feature key absent from `defects[]`, `openDefects` only counts the real defects.

### `phase5_title_fallback.test.mjs` — two extensions

- Assert colon separator: when `jira_feature_meta.json.summary === "Foo"`, resolved title is `KEY: Foo`.
- Assert plan-H1 fallback: when `summary === null` and the plan H1 carries `<KEY>: <name>`, phase 1 cached `summary` correctly so phase 5 ends up with `KEY: <name>` (covers the integration via the cached file rather than re-parsing in phase 5).

### Existing tests

`phase1.test.mjs` and `phase1.cli.test.mjs` may need a fixture update for the new H1-fallback branch. No expected behavioral break in the happy path where Jira returns a real summary.

## Verification on `BCIN-7624` after the fix

1. Delete `output/qa-summary/BCIN-7624/context/feature_overview_*`, `context/jira_feature_meta.json`, and `drafts/`.
2. Re-run `bash skills/qa-summary/scripts/orchestrate.sh BCIN-7624`.
3. Confirm:
   - `feature_overview_source.json.source === "planner_header"` and `missing_fields` excludes Release and SE Design.
   - Draft Feature row reads `[BCIN-7624](url) — Browse Attributes/Elements inside a User Hierarchy (Library Report Editor)`.
   - Open Defects table shows only `BCIN-8235` and `BCIN-8241`; section 4 reports `2 defects found, 2 open, 0 resolved`.
   - Confluence page title = `BCIN-7624: Browse Attributes and Elements inside a User Hierarchy` (or the `**Feature:**` value, depending on which fallback wins).

## Files touched

- `skills/qa-summary/scripts/lib/buildFeatureOverviewTable.mjs`
- `skills/qa-summary/scripts/lib/buildDefectSummary.mjs`
- `skills/qa-summary/scripts/lib/phase1.mjs`
- `skills/qa-summary/scripts/lib/phase5.mjs`
- `skills/qa-summary/SKILL.md`
- `skills/qa-summary/scripts/test/buildFeatureOverviewTable.test.mjs`
- `skills/qa-summary/scripts/test/buildDefectSummary.test.mjs` (new)
- `skills/qa-summary/scripts/test/phase5_title_fallback.test.mjs`

## Risks

- Plan-header parser could match too much if a plan ever has multiple H1s or skips the `---` separator. Mitigation: stop at first `---` *or* first `## ` *or* end-of-file, take the union of all rules.
- The `**Feature:**` line of the BCIN-7624 plan currently carries a trailing parenthetical `(Library Report Editor)`. That is part of the feature name and is fine to keep in both the Feature row and the page title. If a future plan inflates that parenthetical to multiple lines, the regex still terminates at the first newline.
- If a planner ever emits both a real `**SE Design:**` line *and* the typo'd `**Conflunce Link:**` line, `parseSummaryMetadataRows` keeps the first occurrence via `seen.has(key)`. Either way the SE Design row ends up with a design URL, which matches user intent. If we later need explicit priority (e.g. always prefer `SE Design:` over `Conflunce Link:` regardless of order), promote the alias map to a tiered structure — out of scope for this change.
