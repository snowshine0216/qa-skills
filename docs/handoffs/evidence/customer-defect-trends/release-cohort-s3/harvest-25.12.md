# Stage 3 live diffs — 25.12

- snapshotId: `2026-09-08T08-05-54-444Z` (unchanged)
- Live path: reused Stage 2 `prs.json` (31 features / 450 PR URLs) then `gh pr view --json files,additions,deletions` at `minIntervalMs: 2100`, fan-out 1. Did **not** re-run `gh search` (Stage 2 landmine: search errors look like empty harvest).
- Jira census refresh: **31** features, **509** test, **67** customer
- Diffs attempted: **450**; all captured `loc` (none omitted)
- Captured-diff Features: **30/31** (majority yes). Uncaptured: `BCDA-2867` (0 PRs → churn `—`, not 0)
- `delivered-code-churn`: **computed 154850** (sum of captured LOC); missingness `BCDA-2867`; numerator 30 / denominator 31
- Calendar 25.12: `featuresReleased=31`, `churnLoc=154850` (only that month has a churn point)
- manager.json `strip.population`: **942**
- Stage 2 backups: `prs.json.s2.bak`, `features.json.s2.bak`, `metrics.json.s2.bak`, `manager.json.s2.bak` next to the live files

Log: [diff-harvest-25.12.log](diff-harvest-25.12.log)

## Eyeball artifacts

| # | File |
|---|---|
| E1 | [s3-features.png](s3-features.png) |
| E2 | [s3-metrics.png](s3-metrics.png), [s3-trend.png](s3-trend.png) |

Copies also under `output/playwright/customer-defect-trends-release-cohort/`.
