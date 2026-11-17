# Plan: scorecard by function (SPEC-by-function.md)

Status: approved with the spec (owner, 2026-11-16). One approval covers all tasks. Prototype for review:
`docs/2026-11-14-claim-ledger/prototype/` (sample data).

Build order is bottom-up, and each slice ships with its tests (TDD, RED → GREEN → commit):
data first, then metrics, then the page. Run vitest from the repo root.

## Tasks

### 1. Data survey (no code): what's left
- Already settled (2026-11-16): the defect join is the TC named in the ticket (7 of 28 name one,
  6 match pipeline TCs); legacy ids stay unkeyed; the bots run on this Mac.
- Left: on **2026-11-17**, check the first Grok usage receipt for `apiDurationMs` (the owner asked
  to hold it today). Look in the plan folders for a plan approval date.
- **Acceptance:** both answered in `HANDOFF.md` with file evidence; spec §4 updated.
- **Verify:** read-only greps; no code.

### 2. Catalog first
- Add to `METRICS-CATALOG.md`: the function map (§2), `verify.fallback`, `cost.total:<fn>`,
  `time.active-*`, `turnaround.*`, the `verify` cost skill key, and the `feature` dimension.
- **Acceptance:** every new id has its definition before code. **Files:** catalog only.

### 3. Reader facts (small, additive)
- Claude usage reader: keep `activeMs = totalAPIDuration + totalToolDuration` from the same
  `cost-state` record as the cost (strict numbers, `TIME_NOT_REPORTED` if missing). Grok
  receipts: `apiDurationMs` if present. Codex: `TIME_NOT_REPORTED`.
- Hand report reader: keep the report day on each verdict (`facts.handAt`).
- Author PR join: keep `mergedAt` (already in the GitHub cache for fix PRs).
- Defect TC ids: for AI-claimed defects, also fetch `summary,description`. A pure
  `tcIdsIn(text)` keeps only the matched ids as `facts.tcIds`; the text is never stored or
  logged. The workflow rule adds `pipeline` when a `tcId` is a `pipeline-tc` row. Build the
  "no TC in the ticket" list (none named, or named but not in the ledger).
- **Acceptance:** unit tests per field; a test that no ticket text reaches the stored facts or
  the Jira cache; the usage cache shape allows `activeMs`; old cache files still load. Real-ledger
  check on a temp root: the 6 surveyed defects become pipeline, and 21 are listed.
  **Verify:** `npx vitest run skills/harness-scorecard`.

### 4. fix-confirmation stamp and bot evidence
- Stamp the session in fix-confirmation's per-defect run folder (best effort, as in the four
  skills), and add `fix-confirmation` to the stamp skill list. Attribution: a fix-confirmation
  session pays for `verify:<key>` rows whose key it stamped.
- Bots (spec §3): add one `Evidence:` line to each `bots/*.md`. The stamp reader accepts
  `evidence.json`: engine, optional session id, model and start/end times. Without a session id
  it shows "runtime not covered: <engine>".
- **Acceptance:** a bash stamp test like `tests/qa-wdio-fix-jobs-session-stamp.sh`; an attribution
  unit test; an `evidence.json` reader test (with and without a session id). **Files:**
  fix-confirmation script or SKILL.md line, `bots/*.md`, `lib/run-receipt/session.mjs`,
  `settle/usage.mjs`, tests.

### 5. Breakdowns: pipeline drill, verified defects, feature dimension
- Pipeline drill (Automation review): group `pipeline-tc` and `fix` rows by report family →
  Jenkins job → TC, with per-level counts; reuse the existing TC drill-down rows.
  **Acceptance:** levels add up to the tab totals.
- Verified defects (RTT): one row per verify-labelled defect, joined to its `defect` row for the
  resolved date and reopen. **Acceptance:** every verify row in the span appears once.
- A pure `featureOf(row)` per spec §6 (TC prefix, `facts.key`, `facts.feature`, `featureKeys`,
  session → paid rows); "(no feature key)" bucket; `feature` in `DIMS`, `DIM_FILTERS`, the API
  `FILTER_KEYS`, and each lane's dims. Multi-feature defects count in each feature row, once in
  totals.
- **Acceptance:** unit tests per lane; real-ledger check: 482 keyed pipeline TCs over 33 keys,
  537 in the no-key bucket. **Verify:** vitest + `run.sh status --dim feature` on a temp root.

### 6. New metrics
- `verify.fallback`; `verify` cost skill; `cost.total:<fn>` and `time.active-total:<fn>` with the
  function-membership rule (same-function shared sessions in, cross-function out and listed);
  `time.active-per-success|per-run:<skill>`; `turnaround.*` (median, p75, n; settled only).
- **Acceptance:** spec success criteria 2, 3, 5, 6; an answer-key amendment with hand counts for
  the fixtures, for owner sign-off; existing values unchanged (answer-key test green).
- **Verify:** vitest; `cli.test` catalog count updated.

### 7. API
- `/api/functions` (or a `function` param on the existing endpoints): per function the metric
  results, cost/time/model block and the feature table, all computed server-side from the same
  metric functions. **Acceptance:** API tests; no metric is computed in the browser.

### 8. Page: tabs, function sections, cost · time · model, by feature
- Build from the reviewed prototype: tab bar, Overview cards, one module per function section,
  shared cost-time-model block, pipeline drill (Automation), verified-defect list (RTT), feature
  table (New feature), header address hint. Keep today's custom From / To range and Refresh now,
  with span and filters in the URL query across tabs. Review queue and data coverage move into
  Overview unchanged.
- **Acceptance:** spec success criteria 1, 7, 9; Playwright desktop, mobile and dark per tab;
  0 console errors; no sideways scroll; English only. **Files:** `ui/js/render/*`, `ui/styles/*`,
  `ui/index.html` (split per module, none over ~200 lines).

### Checkpoints
- **A (after 3-5):** a real-data collect into a temp root shows the feature split and Claude
  active time for a stamped session; the live ledger is not touched.
- **B (after 6-7):** `run.sh status` lists every new id with a state; answer-key amendment drafted.
- **C (after 8):** three-persona review (code-reviewer, security-auditor, test-engineer), fixes,
  then PR when the owner asks.

## Risks

- **Half of pipeline TCs have no feature key.** The feature table shows the bucket honestly
  (no map exists; owner 2026-11-16).
- **Most AI defects name no TC yet (20 of 28 unlinked, plus 1 TC not found).** The "no TC in the ticket" list makes that the
  owner's to-do; the Jira Bot's evidence line keeps new tickets naming their TC.
- **Ticket text is sensitive.** Only matched ids leave the reader; a test guards it.
- **Turnaround on small n.** Show n and p75 next to every median; `tooFew` below 5, as for models.
- **Cursor runs of qa-wdio-author** stay uncovered for cost; shown as such.
