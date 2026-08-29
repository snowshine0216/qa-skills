# Stage 8 implementer summary

Branch: `wayfinder/qpo-pr-suspicion-and-defect-refine-s8`. No commit.

## Files created

| File | Lines | Role |
|---|---:|---|
| `skills/qa-wdio-author/scripts/lib/inputs/e2eSuggestions.mjs` | 157 | Pure parse / classify / freeze / 1:1 match |
| `skills/qa-wdio-author/scripts/test/inputs/e2eSuggestions.test.mjs` | — | Parse, freeze, uniqueness, prototype-20, 1:1 |
| `skills/qa-wdio-author/scripts/test/analyze/writeExtract.mjs` | — | Test helper to plant extract JSON |
| `skills/qa-wdio-author/scripts/test/inputs/fixtures/prototype-20-e2e.md` | — | Ticket 20 e2e table wrap (no unit `###`) |
| `skills/qa-wdio-author/scripts/test/inputs/fixtures/qa_plan_no_automation.md` | — | Leftover comprehensive (no heading) |
| `skills/qa-wdio-author/scripts/test/inputs/fixtures/qa_plan_folder_filter.md` | — | Prose-shape heading-bearing freeze |
| `docs/superpowers/plans/evidence/qpo-pr-suspicion-and-defect-refine/s8-wdio-extract.md` | — | E1 |
| this file | — | Implementer summary |

## Production modules edited (`wc -l`)

| File | Lines |
|---|---:|
| `scripts/lib/inputs/e2eSuggestions.mjs` | 157 |
| `scripts/lib/inputs/confirmInputs.mjs` | 98 |
| `scripts/lib/contract/paths.mjs` | 42 |
| `scripts/lib/pipeline/driveStages.mjs` | 163 |
| `scripts/lib/analyze/fillPlannerTask.mjs` | 54 |
| `scripts/lib/analyze/spawnPlanner.mjs` | 119 |
| `scripts/lib/analyze/promoteDraft.mjs` | 15 |
| `scripts/lib/plan/renderAutomationPlan.mjs` | 175 |
| `scripts/lib/plan/confirmPlan.mjs` | 58 |
| `scripts/lib/docs/stageLegendNotes.mjs` | 58 |
| `SKILL.md` | 163 |
| `references/planner-task.md` | 37 |
| `references/halt.md` | 35 |

Every production module ≤ 200 lines. `privilegeHide.mjs` was not edited.

## Other edits

- Extract path helper `e2eSuggestionsExtractPath(runDir)` → `context/e2e_coverage_suggestions.json`
- `confirmInputs` consumes after a valid `--qa-plan` stamp; writes extract only when `runDir` is set and ≥1 Library row
- Planner task case source is the extract (`{{EXTRACT_PATH}}`)
- `promoteDraft` schema-first, then 1:1; missing extract is fail-closed
- Automation plan `## Skips` after `## Selected cases`; digest stays contract JSON
- Fixture append of one SQL View Library row on with/without scenario-26; leftover copy kept
- `tc-shape` / `path-shape` / `prose-shape` `purpose`/`objects` frozen to consume grammar
- Regenerated generic-v2 s2 automation-plan + s3 author evidence so they match the new tc-shape freeze

## Deviations

- Gave `proseArgv` its own heading-bearing plan (`qa_plan_folder_filter.md`) instead of sharing the SQL View Library freeze. Ticket 16 allows either. `binding_requirements` (two keys) stay planner-owned; `objects` is one-element `[target-folder]`.
- 1:1 match stayed in `e2eSuggestions.mjs` (157 lines) rather than a second domain leaf.
- Regenerated `docs/evidence/qa-wdio-author-generic-v2/s2/bcin-9122-automation-plan.md` and `s3/author.prompt.txt` + `s3/spawn_manifest_author.json` because they pin live generation from `tc-shape`. Not in the listed blast-radius suites; required once the freeze landed.
- Missing extract at `confirmPlan` renders zero Skips (analyze already 1:1-checked). Missing extract at `promoteDraft` is fail-closed.

## Not done / not fixed

- Did not commit. Did not stage or revert unrelated tracked deletions (`.superpowers/sdd/…`, `output/verification/…`, `output/.gitkeep`, knowledge-dashboard fixture) or dirty `.scratch/…/issues/06|07|11.md`.
- Did not touch QPO mint/render, `privilegeHide.mjs`, halt taxonomy, bind-map, CI-green, or recorded v5 `planContract.mjs`.
- Left `extra-key.json` / `invalid-path.json` purposes on the old grammar so schema-first extra-key tests stay unchanged.
- Historical s4/s6 evidence still uses the planner-owned PR title `BCIN-9122; keep report SQL View coverage` (not a 1:1 field).

## Verification

```
npx vitest run skills/qa-wdio-author/scripts/test/inputs skills/qa-wdio-author/scripts/test/analyze/driveAnalyze.test.mjs skills/qa-wdio-author/scripts/test/analyze/promoteDraft.test.mjs
```

Exit 0. 9 files, 83 tests.

```
npx vitest run skills/qa-wdio-author/scripts/test/plan/renderAutomationPlan.test.mjs skills/qa-wdio-author/scripts/test/plan/planDigest.test.mjs
```

Exit 0. (with A3) 3 files, 28 tests including 11 privilege-hide.

```
npx vitest run skills/qa-wdio-author/scripts/test/inputs/privilegeHide.test.mjs
```

Exit 0. 11 tests. Detector true for with-scenario-26, false for without-scenario-26.

```
npx vitest run skills/qa-wdio-author/scripts/test/analyze/buildPlannerManifest.test.mjs skills/qa-wdio-author/scripts/test/pipeline skills/qa-wdio-author/scripts/test/bind skills/qa-wdio-author/scripts/test/plan skills/qa-wdio-author/scripts/test/docs/skillMd.test.mjs skills/qa-wdio-author/scripts/test/docs/haltDoc.test.mjs skills/qa-wdio-author/scripts/test/docs/stageLegendDoc.test.mjs
```

Exit 0. 28 files, 189 tests.
