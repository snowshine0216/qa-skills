# Stage 1 review — Customer Defect Trends calendar

Reviewer: read-only review of uncommitted work on `codex/customer-defect-enhancements-s1` against base `1b2300f7d`. Production code was not modified.

**Verdict:** Safe to merge from a correctness/spec standpoint. No blocking defects found. Playwright A3 remains unrun stage evidence, not a code defect in this diff.

**Confidence:** 85%. A1 and A2 were re-executed in this review (`npx vitest run` series+projection: 13 files / 127 tests, exit 0; render-release+trend: 2 files / 37 tests, exit 0). Residual uncertainty is the unrun real-browser A3 pass and visual overflow of the longer caption/axis strings.

## Extra-attention checks

1. **Old June→25.07 / December→26.01 tests** — gone from the live parser. `buildNumber.test.mjs` now maps June→`25.06` and December→`25.12`. The only remaining next-month expectations are under `SHIFTED_CALENDAR_POLICY` (`calendarPolicy.test.mjs`), which is the superseded before-image for diffs, not current parsing.
2. **Census/assignment `25.07`** — `RESEARCH_02_RELEASE_COUNTS['25.07']` is still 25. CAL-03 and the migration assignment tests keep those rows as Defect Release assignment; production grouping still keys on `record.defectRelease` and never writes parser output back onto it.
3. **September fixtures vs chart window** — in-window generated fixtures moved September 2025 → October 2025 (`manager.mjs`, `release.test.mjs`, membership generated-split, Playwright drawer assertion). `CALENDAR_FLOOR` remains `{ yy: 25, mm: 10 }`; exclusive ceiling remains `{ yy: 26, mm: 12 }`. September is still used in the migration planted set, where same-month yields out-of-window `25.09`.
4. **Double-shift of derived tokens** — `parseBuildNumberByPolicy('25.07' | '25.06', either policy)` returns empty calendar. Rebuild of a record whose `reportBuild` is already `25.07` is unlabeled, not shifted again. Live projection always re-parses raw `reportBuild`; it does not feed derived YY.MM tokens back into the parser.
5. **Visible labels vs leftover Generated/Fixed** — chips, axes, tooltips, bar labels, volume summary, SKILL.md, and `CALENDAR_CAPTION` now say Report-build / Release assignment (or the caption's "neither series is introduction, deployment, or proven fix"). Data-kind / data-volume-metric keys remain `generated` / `fixed`. Remaining "Generated"/"Fixed" hits are internal names (`rebuildGeneratedSeries`, `typeGenerated`, Playwright variable `laterFixed`) or historical plans/CHANGELOG outside this UI. "Fix lead time" is the existing lead-time tab, not the volume series.

## Spec coverage (CAL-01–04)

| Case | Result |
|---|---|
| CAL-01 same-month for all 12 named months | Pass (`buildNumber.test.mjs`) |
| CAL-02 December does not advance the year | Pass (December 2025 → `25.12`; January 2026 stays `26.01`) |
| CAL-03 do not rewrite Defect Release `25.07` | Pass (census fixture and assignment buckets unchanged) |
| CAL-04 idempotent raw rebuild; totals reconcile including window boundary | Pass (`calendarMigration.test.mjs`: generated+unlabeled+empty=population; June/September out of window; October in window) |
| Invalid/missing builds empty calendar | Pass |
| Chart floor/ceiling/no-patch unchanged | Pass (`defectRelease.mjs` untouched; tests still lock 25.10 / exclusive 26.12) |

## Standards

Pure functions, no argument mutation (frozen-input tests), mirrored `scripts/test/series/` tests, modules well under 200 lines, no classes with mutable state. Live parser is `parseBuildNumber`; policy ids version the derivation on `manager.json` and drive the migration report object only.

## Remaining stage evidence (not an Issue)

- Plan A3 Playwright (`customer-defect-trends.spec.mjs`, desktop/mobile) was not run. Spec and October fixture are updated; this review did not execute the browser command or capture `calendar-diff.md`.

## Issues

