# Stage 5 E1–E4 — Customer ranking, drawer breakdown, Issue detail, docs

Captured 2026-09-05 during Stage 5 implementation. Playwright fixture names only (`Acme Fixture Co`, `Beta Fixture`). Planted `INC999` does not appear. No live Jira. No live customer names.

**Good looks like:** standing Customer ranking is on `/` without a click (names legible; Escalated/Regression split only; no ServiceNow ids). A Release volume click → Customers view ranks names for **that bucket only**; Keys has no names column. Issue detail shows stripped Affected Customers text, `hasServiceNowCase` Yes/No, Jira link, gist if assigned. Repo README names Customer Defect Trends `:4320` as not Customer Defect Triage `:4319`. Spec §9–§10 puts Customer ranking on the standing page; names stay off the Trends record.

## Commands

A1:

```bash
npx vitest run skills/customer-defect-trends/scripts/test/customer \
  skills/customer-defect-trends/scripts/test/http/issueDetail.test.mjs \
  skills/customer-defect-trends/scripts/test/export
```

40 passed (parse splits the A1 example; multi-label ranking; records have no `customers`; export has no names/`INC`/`customfield_10355`/`hasServiceNowCase`; missing index → `bars: []` + `index-missing`).

A2:

```bash
PLAYWRIGHT_JSON_OUTPUT_FILE=output/playwright/customer-defect-trends/s5/results.json \
  npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs \
  --project=chromium --reporter=json --output=output/playwright/customer-defect-trends/s5
```

16 passed (re-run 2026-09-05, 12.5s). `/` shows Customer ranking with fixture names; `INC999` absent. Customer bar → Keys of that name, no names column. Volume bar → Keys without names; Customers is that bucket only. Issue detail shows stripped text + `hasServiceNowCase`.

A3: `rg -n "4320" README.md` — Customer Defect Trends `:4320` is not `:4319`.

A4: `rg -n "Customer ranking" .scratch/customer-defect-trends/spec.md CONTEXT.md` — both files mention **Customer ranking**. Spec still forbids names on the Trends record and a page-level customer filter.

Isolation: `npx vitest run skills/customer-defect-trends/scripts/test/runtime/isolation.test.mjs` — passed.

## Screenshots

| Plan | File |
|---|---|
| E1 standing Customer ranking at 1440 | [customer-ranking.png](customer-ranking.png) |
| E2 Customer breakdown in the drawer | [customer-breakdown.png](customer-breakdown.png) |
| E3 Issue detail live fields | [issue-detail.png](issue-detail.png) |

Same bytes also under `output/playwright/customer-defect-trends/s5/` (worktree scratch).

## SKILL / README (E4)

`skills/customer-defect-trends/SKILL.md` verbs: `refresh`, `project`, `serve`, `draft-overlays`, `accept-overlay`, `export-test-planning`. Warning not to use `:4319`. README ports table and a dedicated Customer Defect Trends section bind `:4320` and say it is a different product from the `:4319` Assign board.
