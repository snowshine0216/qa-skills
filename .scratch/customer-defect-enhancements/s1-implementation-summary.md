# Stage 1 implementation summary

Report-build calendars now use the named month (`monthIndex + 1`), historical rebuilds reconcile from raw `reportBuild`, and chart labels name report-build versus Defect Release assignment. Chart-window policy (`25.10`–exclusive `26.12`, no dotted patch) is unchanged. No commit, push, PR, live Jira refresh, or production output writes.

## Files changed

### Production

- `skills/customer-defect-trends/scripts/lib/series/buildNumber.mjs` — same-month parser; exported `matchNamedBuild` for policy parsing
- `skills/customer-defect-trends/scripts/lib/series/calendarPolicy.mjs` — **new**; policy ids and parse-by-policy
- `skills/customer-defect-trends/scripts/lib/series/calendarMigration.mjs` — **new**; pure rebuild/diff/reconcile from raw `reportBuild`
- `skills/customer-defect-trends/scripts/lib/projection/project.mjs` — `calendarPolicyVersion` on manager projection
- `skills/customer-defect-trends/static/charts/trend-model.mjs` — visible metric labels
- `skills/customer-defect-trends/static/charts/trend.mjs` — X-axis caption
- `skills/customer-defect-trends/static/release-controls.mjs` — chip labels
- `skills/customer-defect-trends/static/render-release.mjs` — bar labels, volume summary, `CALENDAR_CAPTION`
- `skills/customer-defect-trends/SKILL.md` — same-month calendar note

### Tests / fixtures

- `skills/customer-defect-trends/scripts/test/series/buildNumber.test.mjs`
- `skills/customer-defect-trends/scripts/test/series/calendarPolicy.test.mjs` — **new**
- `skills/customer-defect-trends/scripts/test/series/calendarMigration.test.mjs` — **new**
- `skills/customer-defect-trends/scripts/test/series/defectRelease.test.mjs`
- `skills/customer-defect-trends/scripts/test/projection/release.test.mjs`
- `skills/customer-defect-trends/scripts/test/projection/membership.test.mjs`
- `skills/customer-defect-trends/scripts/test/projection/project.test.mjs`
- `skills/customer-defect-trends/scripts/test/browser/trend.test.mjs`
- `skills/customer-defect-trends/scripts/test/browser/render-release.test.mjs`
- `skills/customer-defect-trends/scripts/test/browser/fixtures/manager.mjs`
- `skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs`

Census fixture `RESEARCH_02_RELEASE_COUNTS['25.07'] = 25` was left as assignment volume.

## CAL-01–04 coverage (test names)

### CAL-01 same-month mapping

- `CAL-01 maps all twelve months to the same named month`
- `maps mixed-case month names case-insensitively`
- `trims surrounding whitespace before parsing`
- `zero-pads MM to two digits`
- `returns empty calendar for unknown or missing %j` (`11.4.1200.01506`, `2021 Update 12`, `not a build`, `''`, `null`, `undefined`)
- `does not mutate the input`
- `same-month-v1 matches parseBuildNumber and keeps the named month`

### CAL-02 December does not advance the year

- `CAL-02 does not advance the year at December`

### CAL-03 do not rewrite Defect Release

- `CAL-03 keeps planted Defect Release 25.07 as assignment volume`
- `CAL-04 leaves a raw July assignment unchanged in the assignment series`
- `lists keys whose parsed Build Number matches a generated click` (June raw build matches `25.06`; `defectRelease` is not rewritten)

### CAL-04 historical rebuild from raw fields

- `CAL-04 rebuilding twice from the same raw records is idempotent`
- `CAL-04 generated plus unlabeled plus empty reportBuild equals the population`
- `rebuilds from raw reportBuild and ignores derived tokens`
- `CAL-04 shows June leaving 25.07 generated and entering 25.06 without rewriting defectRelease`
- `CAL-04 leaves a raw July assignment unchanged in the assignment series`
- `never treats an already-derived YY.MM token as a named month`
- `shifted-v1 is the superseded next-month mapping for before/after diffs only`
- `throws for an unknown policy id`
- `projects overlay-empty records with schema, strip, empty rankings, and seven RCA rows` (asserts `calendarPolicyVersion`)

### Chart-window boundary (mapping independent of inclusion)

- `excludes a parsed June token from the chart window and keeps October`
- `parses June and October independently of chart-window inclusion`
- existing `isTrackedCalendarRelease` floor/ceiling/patch tests preserved
- existing `filterTrackedCalendarBuckets` test preserved

## Fixture month changes

| Location | Old planted month | New planted month | Token |
|---|---|---|---|
| `scripts/test/browser/fixtures/manager.mjs` `majorityLabeledRecords` | `MicroStrategy ONE September 2025` | `MicroStrategy ONE October 2025` | `25.10` (in window) |
| `scripts/test/projection/release.test.mjs` generated-only union | September → `25.10`, October → `25.11` | October → `25.10`, November → `25.11` | same-month |
| `scripts/test/projection/release.test.mjs` generated splits | September → `25.10` | October → `25.10` | same-month |
| `scripts/test/projection/membership.test.mjs` generated click | June click `25.07` | June click `25.06` | mapping, not chart inclusion |
| `scripts/test/projection/membership.test.mjs` generated split | September click `25.10` | October click `25.10` | same-month |
| Playwright drawer assertion | `MicroStrategy ONE September 2025` | `MicroStrategy ONE October 2025` | generated `25.10` |

Chart floor was not widened. June (`25.06`) and September (`25.09`) parse but stay untracked.

## Exact label strings shipped

Data-kind / data-volume-metric keys remain `generated` and `fixed`.

| Surface | String |
|---|---|
| Chip / axis `generated` | `Report-build` |
| Chip / axis `fixed` | `Release assignment` |
| Tooltip / bar / legend | `Report-build (All)`, `Release assignment (All)` |
| Same pattern | `Report-build (Escalated)`, `Release assignment (Escalated)`, `Report-build (Regression)`, `Release assignment (Regression)` |
| X-axis | `Calendar token (YY.MM)` |
| Volume row summary | `report-build 12 · assignment 43` |
| `CALENDAR_CAPTION` | `Tabs switch the chronological trend and the detail chart. Volume plots report-build calendar versus Defect Release assignment; neither series is introduction, deployment, or proven fix. Chips filter types and those two volume metrics. Hover or focus a trend point for values; click it to open the matching bucket.` |

## Commands run and exit codes

```bash
npx vitest run skills/customer-defect-trends/scripts/test/series skills/customer-defect-trends/scripts/test/projection
# A1_EXIT:0 — 13 files, 127 tests passed

npx vitest run skills/customer-defect-trends/scripts/test/browser/render-release.test.mjs skills/customer-defect-trends/scripts/test/browser/trend.test.mjs
# A2_EXIT:0 — 2 files, 37 tests passed

npx vitest run skills/customer-defect-trends/scripts/test/browser/render-drawer.test.mjs skills/customer-defect-trends/scripts/test/browser/state.test.mjs skills/customer-defect-trends/scripts/test/runtime/isolation.test.mjs
# EXTRA_EXIT:0 — 3 files, 27 tests passed
```

## Anything not finished

- Playwright A3 was not run. Spec and fixture are updated for:

```bash
npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium --workers=1 --output=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends/enhancements/s1/test-results
```

- `calendar-diff.md` is a later stage-done artifact. Migration functions return a serialisable report object only; no filesystem write.
- No commit, push, or PR.
