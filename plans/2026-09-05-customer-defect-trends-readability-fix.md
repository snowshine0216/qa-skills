# Plan: Customer Defect Trends readability fix

## Context (required)

The live dashboard at `http://127.0.0.1:4320/` is served from the current
`wayfinder/customer-defect-trends-charts-s4` worktree. Operator review found five
readability/interaction defects in the current Stage 4 UI:

- `static/components.css` lets the first track inside `.mark` / `.lead-gap`
  expand with `minmax(7.5rem, auto)`, pushing every bar toward the page center.
- `static/render-drawer.mjs` renders eight columns in a 36rem fixed-layout table,
  leaving Summary too narrow.
- `static/charts/trend.mjs` computes one maximum for both Generated and Fixed,
  even though they need independent scales.
- `static/app.js` handles trend clicks, but has no hover interaction and only
  Generated points open a bucket.
- `static/render-release.mjs` renders every release for Fix lead time, and
  `static/state.mjs` removes `.0` from integer day values.

The 1440px baseline is captured at
`output/playwright/customer-defect-dashboard-before/desktop-full.png`.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Bar alignment | Make the label track a fixed `7.5rem` so all bar plots begin immediately after the label. Apply to every `.mark` and `.lead-gap`. | Change the outer chart grid or shorten labels. | One CSS rule and visual regression evidence. |
| Bucket table sizing | Widen the desktop drawer and give Summary the largest explicit column share with a `colgroup`; preserve full-width mobile behavior. | Hide secondary columns or make the table horizontally scroll. | Drawer markup/CSS and responsive tests. |
| Volume axes | Generated uses a fixed left axis `0–150`; Fixed uses a fixed right axis `0–50`. Plot each series against its own axis and preserve raw tooltip values. | One dynamic shared axis. | Trend model/render tests. |
| Trend interaction | Hover/focus shows the point tooltip; click opens the bucket represented by that point. Generated maps to generated-build membership, Fixed to release volume, lead-time points to done-in-release, and regression points to the corresponding escalated side. | Click toggles a tooltip and only Generated opens a bucket. | App event handling and browser tests. |
| Lead-time window | Only the Fix lead time trend and detail bars use the inclusive calendar range `25.10`–`26.10`. Volume and Regression retain the full calendar series. | Filter every tab to the same range. | One pure filter and render tests. |
| Day formatting | Every visible lead-time day value uses exactly one decimal place, including whole numbers (`20.0`). | Trim trailing `.0`. | Shared formatter and snapshots/tests. |

## Assumptions & open questions (required)

- `25.10` and `26.10` are inclusive.
- Suffix releases such as `25.12.01` remain in the lead-time window because they
  sort between the two boundaries.
- Fixed means all defects fixed in that Defect Release; its trend-point bucket is
  therefore `kind=volume` without an extra split.
- There are no open questions; the numeric scales and date window are explicit in
  the operator request.

## Out of scope (required)

- Changing projection data, Jira refresh logic, record schema, or Build Number parsing.
- Changing Volume/Regression date coverage.
- Restyling the established paper theme or overlay clerk.
- Touching unrelated dirty files already present in this worktree.

---

## Steps

1. Add failing unit/browser assertions for compact bar alignment, Summary column
   width, dual volume axes, hover tooltips, click-to-bucket behavior, lead-time
   range, and one-decimal day formatting.
2. Implement the smallest pure rendering/state helpers and CSS changes that pass
   those assertions.
3. Run focused Vitest and Playwright coverage, then the full customer-defect-trends
   suite.
4. Restart/refresh the live app if required, capture desktop and mobile evidence
   under `output/playwright/customer-defect-dashboard-after/`, and inspect every
   image.
5. Commit only the files relevant to this dashboard change on the current branch.

## Verification (required)

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Rendering contracts | `npx vitest run skills/customer-defect-trends/scripts/test/browser/render-rank.test.mjs skills/customer-defect-trends/scripts/test/browser/render-drawer.test.mjs skills/customer-defect-trends/scripts/test/browser/render-release.test.mjs skills/customer-defect-trends/scripts/test/browser/trend.test.mjs skills/customer-defect-trends/scripts/test/browser/state.test.mjs` | Exit 0; dual axes, range, formatting, and layout assertions pass. |
| A2 | Real interactions | `npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium` | Exit 0; hover tooltip and click bucket work at desktop/mobile sizes. |
| A3 | Full skill regression | `npx vitest run skills/customer-defect-trends/scripts/test` | Exit 0 with zero failed tests. |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Customer ranking and calendar volume | `http://127.0.0.1:4320/` at 1440×1000 | Bars begin near their labels; no large dead gap; volume chart clearly shows Generated left axis to 150 and Fixed right axis to 50. | `output/playwright/customer-defect-dashboard-after/desktop-volume.png` |
| E2 | Trend interactions and bucket table | Hover then click a nonzero Volume point | Hover tooltip names release/series/value; click opens a bucket; Summary visibly receives the widest useful column. | `output/playwright/customer-defect-dashboard-after/desktop-volume-bucket.png` |
| E3 | Fix lead time | Select Fix lead time at 1440×1000 | Trend and detail list begin at 25.10 and end at 26.10; day values always show one decimal. | `output/playwright/customer-defect-dashboard-after/desktop-lead.png` |
| E4 | Responsive state | Same route at 390×844, open a bucket | No horizontal page overflow; chart labels and drawer controls remain readable and reachable. | `output/playwright/customer-defect-dashboard-after/mobile-bucket.png` |
