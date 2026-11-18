# Plan: Every number correct and explainable

Spec: [SPEC-data-accuracy.md](../SPEC-data-accuracy.md). Branch: `harness-scorecard-data-accuracy`.
Prototype: [prototype-da/index.html](../prototype-da/index.html). Checklist: [todo-data-accuracy.md](todo-data-accuracy.md).

**Rules for every task:**
- TDD: red, then green, then refactor, then commit.
- Tests live in `skills/harness-scorecard/scripts/test/`, mirroring the source path.
- Modules stay under about 200 lines; pure logic stays separate from I/O.
- Subagents never run `git stash` and never spawn agents.

**Gate for every task:**
- Run `npx vitest run skills/harness-scorecard lib/qa-plans lib/tests/noBridgeSelector.test.mjs`
  from the repo root, plus the task's own tests.
- Rule changes (T1, T2, T3) need the owner's signature on the answer-key amendment before merge.

## Order and dependencies

```
T1 Won't Fix leaves recall ─┐
T2 corrected = changed ─────┼─ T5 unit reasons + /api/rows ── T6 units panel ─┐
T3 issues as findings ── T4 match + re-step cards ──────────────────────────┤
T7 Jira updated + pagination (independent) ──────────────────────────────────┤
T8 evidence file route ── T9 evidence bundle ── T10 evidence panel ──────────┴─ T11 docs, real check, review
```

T1, T2, T3, T7 and T8 can start at once. T5 needs T1–T3, because the reasons describe their rules.

## Tasks

### T1: Won't Fix leaves every recall (spec §4.2)
- **Files:** `scripts/lib/metrics/runDetection.mjs`, `scripts/lib/metrics/escape.mjs`, their tests.
- **Acceptance:**
  - A confirmed escape whose genuineness is not real is left out of `run.detection.recall-observed`
    and `escape.recall`. An unconfirmed one is pending.
  - The leaked count and the step split still include it, with `counted: false`.
- **Verify:** unit tests. On the scratch ledger, run recall reads 23 / 23 and escape recall 23 / 28.

### T2: "Corrected" means the outcome changed (spec §4.4)
- **Files:**
  - `scripts/lib/ledger/corrections.mjs`, which keeps the row before corrections as `row.base`,
    not enumerable in JSON;
  - `scripts/lib/metrics/joins.mjs` (`unit`), `scripts/lib/metrics/result.mjs`;
  - tests.
- **Acceptance:**
  - `unit(row, hit, hitOf)` marks corrected only when `hitOf(row.base)` differs from `hit`.
  - Metrics without a `hitOf` keep today's rule, so nothing else moves silently.
  - The run-detection and escape metrics pass a `hitOf`.
  - The `/api/rows` units carry `answers[]`: every correction on the row. (Amended 2026-11-18: a
    per-answer `changed` flag was dropped; the unit-level `corrected` says whether the answers
    changed the outcome, and the tooltip lists every answer.)
- **Verify:** unit tests. Run recall's corrected count reads 3 on the scratch ledger.

### T3: Every reported issue is a finding (spec §4.1)
- **Files:**
  - `scripts/lib/readers/skills/testRun.mjs`;
  - a new `scripts/lib/readers/skills/runIssues.mjs`, a pure parser of `I-xx.md` text and of the
    filing table's `I-xx` → key links;
  - a new `scripts/lib/readers/skills/runIssueFiles.mjs`, which lists `findings/issues/` (I/O);
  - tests with fixture folders.
- **Acceptance:**
  - One finding row per `I-xx.md`, with the facts the spec lists.
  - Key order: the issue file's `- Jira:` line first, then the filing table.
  - A `DC-n` row that links no `I-xx` stays as its own finding.
  - A broken issue file is quarantined with `RUN_ISSUE_UNREADABLE`, never dropped silently.
  - A run folder with no `test-results.md` is noted as `RUN_FORMAT_UNREAD` in Data coverage.
- **Verify:** unit tests. The scratch collect gives 36 issue findings plus the old-format ones, and
  precision reads 10 / 10 with 26 pending.

### T4: Match cards and re-step cards (spec §4.3)
- **Files:**
  - a new `scripts/lib/queue/matchItems.mjs` (title overlap, top 3 at 0.3 or higher, the
    7-day rule);
  - `scripts/lib/queue/findingItems.mjs`, which this replaces for findings that have candidates;
  - `scripts/lib/queue/reviewQueue.mjs`, `scripts/lib/queue/answer.mjs`;
  - `scripts/lib/ledger/corrections.mjs`, which allows `facts.jiraKey` on `run-finding` rows;
  - `ui/js/render/queue.js`, for the candidate buttons and the "Another key" input;
  - tests.
- **Acceptance:**
  - The card offers the candidates, "Another key" (validated as `[A-Z]+-\d+`), "Not filed, but
    real" and "Not real".
  - A re-step card appears when a linked defect is a confirmed escape missed at plan or run. Yes
    writes `facts.missedAt = filing`.
  - Answers apply on read, so the card drops out at once.
- **Verify:** unit tests. Playwright answers one card on a scratch server, and precision moves.

### T5: Unit reasons and left-out units (spec §4.5)
- **Files:** `scripts/lib/metrics/runDetection.mjs`, `escape.mjs`, the plan-coverage metric module,
  `result.mjs` (`unitView`), `scripts/lib/ui/api.mjs` (`rowsRoute`), `scripts/lib/ui/tcRows.mjs`,
  tests.
- **Acceptance:**
  - Each unit carries a reason code and a sentence, e.g. `ai-found-real`, `confirmed-at-run`,
    `pending-no-key`. Sentences live in one table in the metric module.
  - Run recall and escape recall return `leftOut[]` with reasons.
  - `/api/rows` returns `hits`, `misses`, `pending` and `leftOut`, each with `reason`, `title`,
    `feature`, `corrected` and `answers`.
- **Verify:** unit tests. For each of the five NFT rates on the scratch ledger, the counts equal
  `k`, `n − k` and `pending`.

### T6: Units panel (spec §4.5)
- **Files:** a new `ui/js/render/unitsPanel.js`, `ui/js/render/result.js` (the "Show the N behind
  this" link), `ui/js/main.js`, `ui/js/api.js`, `ui/styles/tables.css`.
- **Acceptance:**
  - The link opens a dialog with the four groups, each a paginated `dataTable` with an Evidence
    button.
  - The dialog closes on Esc, and focus returns to the link.
- **Verify:** Playwright at 1440 and 390 px. Its counts equal the tile; no console errors and no
  overflow.

### T7: Jira `updated` and paginated tables (spec §4.6)
- **Files:** `scripts/lib/readers/jira/query.mjs`, `scripts/lib/readers/jira/facts.mjs`,
  `scripts/lib/ui/jiraColumns.mjs`, `ui/js/render/dataTable.js`, a new
  `ui/js/render/tablePager.js`, `ui/js/tableState.js`, `ui/js/state.js` (URL `tp`), the defect
  table renderers, tests.
- **Acceptance:**
  - 10 rows per page; Prev and Next; "Page x of y · n rows".
  - A filter or sort change resets to page 1.
  - The default order is `updated` descending, falling back to `created`. A header sort replaces
    it.
  - An "Updated" column on the defect tables.
- **Verify:** unit tests for paging and default order. Playwright: the page survives a reload.

### T8: Evidence file route (spec §4.7, security)
- **Files:**
  - a new `scripts/lib/ui/evidenceFile.mjs`, with a pure path check plus a realpath check at the
    boundary;
  - `scripts/lib/ui/server.mjs`, for the route and content types;
  - tests that use real temp folders and a symlink.
- **Acceptance:**
  - Only `output/qa-test-run/` and `output/qa-test-plan/` under the data root are served.
  - `..`, absolute paths, NUL, a symlink out of the roots, other extensions and oversize files
    return 403 or 413.
  - Responses send `X-Content-Type-Options: nosniff`, and text is served as `text/plain`.
- **Verify:** unit and integration tests. The security-auditor reviews this task.

### T9: Evidence bundle (spec §4.7)
- **Files:**
  - a new `scripts/lib/ui/evidenceBundle.mjs` (pure: rows plus a folder listing → sections);
  - a new `scripts/lib/ui/evidenceListing.mjs` (I/O: lists run and plan folders, reads receipt
    JSON);
  - the `/api/evidence-bundle` route;
  - tests.
- **Acceptance:**
  - Plan, Run and Session sections as the spec lists.
  - The closest case and excluded items are matched by title at 0.3 or higher and labelled "not
    confirmed".
  - The transcript appears as a path only.
  - A missing folder gives "none", not an error.
- **Verify:** unit tests. On the scratch data, bundles for BCIN-10464, BCFR-6572 and
  BCIN-6386 I-03 list the expected files.

### T10: Evidence panel (spec §4.7)
- **Files:** a new `ui/js/render/evidencePanel.js`, a new `ui/js/render/evidenceViewer.js`
  (escaped text plus images), wiring from the units panel, the leaked and escape tables and the
  by-feature Leaked cell, `ui/styles/evidence.css`.
- **Acceptance:**
  - The sections render. A file opens in the viewer as escaped text, and images show inline.
  - Copying a transcript path works.
  - No `innerHTML` of file content.
- **Verify:** Playwright at 1440 and 390 px opens a case audit and a screenshot.

### T11: Docs, answer key, real check, review, handoff
- **Files:** `METRICS-CATALOG.md` (run.detection.precision population, Won't Fix in recall,
  corrected), `answer-key.md` (an amendment awaiting the owner's signature), `tasks/HANDOFF.md`,
  this plan's todo.
- **Acceptance:** spec success criteria 1–6 hold on a scratch copy of the live ledger, and the
  code-reviewer, security-auditor and test-engineer findings are fixed.
- **Verify:**
  - the full gate;
  - Playwright screenshots in `output/playwright/harness-scorecard/da-*.png`;
  - a results table in the handoff.
