# Plan: Customer Defect Triage dashboard and candidate-set fixes

## Context (required)

User review of the `run-2026-08-15T13` page at http://127.0.0.1:4319/ (projection
`runtime/hours/run-2026-08-15T13/projection.json`) stopped AI-proposal work until
the dashboard and the Jira ticket set are fixed.

What the page does today:

- Live summaries (`static/render-live.mjs:123-129`) render only the four
  `SUMMARY_KEYS` cards (`Escalated`, `Unscheduled · AI proposed`,
  `Unscheduled · Needs human review`, `No progress ≥14 days`). There is no
  total-ticket count. The hour fetched **25** keys; the Escalated card is 4;
  Needs-review and No-progress cards are **0** because
  `deriveTriageSummaries` (`scripts/lib/lifecycle/summaries.mjs`) only counts
  `open` rows (`inTriage !== false`) and the hour rows never set
  `noProgress14Days` / `sourceHistory`.
- Scope / status cells print a prefix and then a value
  (`render-live.mjs:99`, `104`): `Affected Customers ${…}` and
  `Latest status ${…}`. `.cell { overflow: hidden }`
  (`static/components.css:90`) clips the line. The hour overlay used
  `affectedCustomersText` / `latestStatusText`
  (`scripts/lib/view/presentation.mjs:19-36`), which do not walk ADF. Live
  Jira stores both fields as ADF documents (`customfield_10355`,
  `customfield_10050`). Example: `BCVE-9108` Affected Customers ADF is
  `{MSN Healthcare Solutions - CS1058449}` but the page shows `—`.
- Hour ingest used `buildOpenScopeJql` (Defect, not Done, Affected Customers
  present, five projects, **and** Executive Escalation = Yes **or** Release
  Unscheduled/empty). That is exactly **25** keys. `BCVE-9108` **is** in that
  25 (already processed, updated `2026-08-14`). It is easy to miss: customer
  name is blank, and it is not in the 14-day stale set. Tickets the user named
  as missing from the 14-day list — `BCIN-9182`, `BCVE-9312` — have Release
  `Urgent Research` and are **not escalated**, so open-scope JQL excludes
  them.
- Live Jira right now, five projects, Defect, not Done, Affected Customers
  present, `updated <= -14d`: **28** keys, including `BCIN-9182` and
  `BCVE-9312`. The user said 22. Last-meaningful-progress after hydrate may
  land closer to 22; the plan will show the computed set and not invent 22
  if Jira’s updated-only count is 28.
- `Unresolved` on the processing strip
  (`render-live.mjs:134`, `processingAggregate.unresolved` in
  `scripts/lib/view/processed.mjs:28-31`) means
  `processingEvidenceStatus === 'unresolved'`: roster-comment evidence could
  not be evaluated (missing comment author account id, or a roster
  restriction was unevaluable). It is **not** Jira Done / unresolved ticket
  status. The hour forced `processingEvidenceStatus: 'complete'`, so the
  card is 0 and the word is unexplained.
- End-of-day Day dropdown (`static/render-summary.mjs:27-34`) lists
  `extras.dates` from `/api/summaries`, which reads
  `projection.summaryArchive` (`scripts/lib/http/reads.mjs:48-50`). The hour
  projection has **no** `summaryArchive`, so the list is empty and the
  select falls back to today only. Choosing a date calls
  `/api/summary?date=` which looks up the archive and returns `not_found`
  (`reads.mjs:42-44`). Even the default `/api/summary` builds from **all**
  projection rows and **all** `movements` (`scripts/lib/view/summary.mjs:16-54`);
  only the assignment card uses the Shanghai 00:00–18:00 window. That is why
  the summary looks like “everything we captured.”

- Live triage mixes “nobody has looked” with already-human-triaged rows and
  sorts newest-first. `BCFR-5960` has only a `Jira Integration` comment
  (no human look-in) but Assign is off because `inTriage === false`.
  `BCVE-9909` has human comments (Xiaoning Cui, Chen Zhou, Yihong Xiang)
  and is already triaged; it must not sit in the attention queue.

AI ranking / `--proposal-needed` stays parked until this plan is implemented
and the user accepts the page.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Live-triage fetch set | Keep today’s open-scope 25 (escalated **or** unscheduled/empty release) on **Live triage** | Put all 144 not-done + Affected-Customers tickets on Live triage | Low if we already hydrate 144 for the stale tab; one default filter. |
| Missing scheduled tickets | Hydrate a **second** set: five-project, Defect, not Done, Affected Customers present, no meaningful progress ≥14 days (Jira `updated <= -14d` as the search bound; exact count after `isNoProgress14Days`). Show them on a new **No progress ≥14 days** tab. Includes `BCIN-9182`, `BCVE-9312`. | Expand Live triage to all 144 | Medium. A 144-row default live table hides the 25 operational tickets. |
| `BCVE-9108` | Keep it on Live triage (it was fetched). Fix customer-name overlay so it is findable. Do **not** put it on the 14-day tab (Jira `updated` is 2026-08-14). | Treat “missing” as a fetch bug and re-query | Low. |
| 14-day definition | `isNoProgress14Days` on `lastMeaningfulProgressAt` vs hour `now`, after hydrate. Jira `updated <= -14d` is only the search net (28 keys today). If the reduced count is not 22, show the real number; do not pad. | Trust Jira `updated` only and force the card to 22 | Low for display; high if we lie about 22. |
| New tab | `/?view=no-progress` as a fourth nav item, sibling of Live / Summary / Journal. Same table columns. Live triage card “No progress ≥14 days” becomes a link into that tab and counts only live-scope stale rows **or** the full stale set (see open question). | Category filter only, no new tab | Low. |
| Total card | New first summary card **All tickets** = unfiltered fetched row count for the current view (25 on Live after this hour; stale count on the new tab). | Count only filtered rows | Low. |
| Affected Customers / Latest status | Drop the `Affected Customers` / `Latest status` prefixes. Render ADF via `adfToText`. Allow wrap (remove clip, or clip only the comment excerpt). v2 records stay body-free; overlay only. | Keep prefix, widen the column | Low. |
| Unresolved copy | Relabel the strip to **Processing evidence incomplete** and add a one-line hint: “Comment authors missing or roster match could not be evaluated — not Jira status.” Keep the `unresolved` query value. | Remove the metric | Low. |
| Summary day | Hour ingest writes `runtime/summaries/daily/YYYY-MM-DD.json` (today only; past dates immutable). Projection carries `summaryArchive` for the last 90 Shanghai days. Dropdown lists those dates. `/api/summary?date=` returns that snapshot only. Default today filters movements and day-scoped cards to 00:00–18:00 Asia/Shanghai. | Filter the live projection in memory and never persist days | Medium. Without a store the dropdown cannot show yesterday after a refresh. |
| Needs AI / human schedule | A ticket **needs attention** when it is not escalated, not moved out of scope, has no rostered QE `processedBy`, and no **human** comment (`classifyAuthor` === `human`; `Jira Integration` / `Gamma AI` / `Automation for Jira` do not count). Live triage renders these in a **separate section above** the rest of the table. Default sort: attention first, then newest `updated`. | Mix them in one table with only a badge | Low. |
| Processing filter | New value `unseen` labeled **No user has processed** (needs attention). Existing `none` stays “No rostered QE comment.” | Reuse `none` | Low. |
| Assign for unseen | `assignmentPolicyOf` **allows** Assign when `needsAttention` is true, even if Stage 1 `inTriage` is false. `BCFR-5960` Select QE enabled. Escalated / rostered-QE-processed / moved stay off. Already-human-triaged (`BCVE-9909`) stays off. | Enable Assign for every unscheduled row | High if we assign over an in-flight human thread. |
| Top metric strip | Six cards, attention immediately after Escalated: **All tickets**, **Escalated**, **Needs AI or human schedule**, **AI proposed**, **Needs Human review**, **No progress ≥14 days**. Stage 3 reducer keys stay internal (`Unscheduled · AI proposed` / `Unscheduled · Needs human review`). Category filter values stay the internal strings. | Keep the long Unscheduled · labels and omit the attention count | Low. |

## Assumptions & open questions (required)

- Assumed “dashboard” is `:4319`, not the knowledge dashboard on `:4318`.
- Assumed “tickets candidate” means the set the page should show operators, not the sealed Stage 1 E1 33-key list.
- Assumed `BCVE-9108` looked missing because the customer name is blank and it is not on the 14-day card — not because ingest dropped it.
- Assumed we must **not** start `--proposal-needed` until this plan is closed.
- Assumed v2 source records still must not persist customer text; overlay may show `{Hillside (Technology) Limited - CS0990751}` as Jira returns it.
- Open: should the Live triage “No progress ≥14 days” card stay (count among the 25) or disappear once the new tab exists? Recommendation: keep a card that links to the tab and shows the **full** stale count (28 today / computed).
- Open: if last-meaningful-progress reduces 28 to something other than 22, do we accept the computed number? Recommendation: yes, and show the key list on the new tab for the user to confirm.
- Open: hydrate all 144 not-done+affected tickets once per hour (needed if Live should also list scheduled-but-fresh tickets), or only open-scope 25 + stale-28? Recommendation: **25 + stale-28** this pass (about 49 unique keys). All-144 is a later decision.

## Out of scope (required)

- AI ranking, `--proposal-needed`, Assign clicks, Teams/Feishu, rollback, Jenkins, Stage 7 write-gate.
- Rewriting sealed shadow/canary or `runtime/version-bundles/promoted.json` (`11d7a013`).
- Changing Stage 1 membership / `inTriage` (still escalated or unscheduled+support-only).
- Persisting ADF customer text into v2 source records.
- Changing Wayfinder #679 / escalated assign ban.

---

## Stages (required for multi-stage work)

**Integration branch:** `codex/customer-defect-triage-s7-surface` — keep this worktree. One stage. No AI-proposal work until `/stage-done` for this stage (or the user accepts the page).

### Stage 1 — Dashboard copy, stale tab, candidate coverage, dated summary

**Milestone:** `:4319` shows a total-ticket card; Affected Customers and Latest status render full Jira text without those labels and without clipping; `BCVE-9108` remains on Live triage with customer name visible; a **No progress ≥14 days** tab lists the stale customer-defect set including `BCIN-9182` and `BCVE-9312`; Unresolved is labeled as processing-evidence incomplete; the End-of-day Day dropdown lists archived Shanghai dates and each date shows only that day’s snapshot; tickets no human has looked at (`BCFR-5960`) sit in a **Needs AI or human schedule** section at the top with Select QE enabled; already-human-triaged tickets (`BCVE-9909`) stay out of that section; a processing filter **No user has processed** selects that set.

**Branch:** `codex/customer-defect-triage-s7-surface` (continue on the existing surface branch; do not commit onto `11d7a013`)

**Files touched:**
- `scripts/lib/view/presentation.mjs` (+ ADF via `lib/jira/adf.mjs`)
- `scripts/lib/view/attention.mjs` (human look-in / needsAttention)
- `scripts/lib/view/processed.mjs` (hint copy)
- `scripts/lib/view/constants.mjs`, `query.mjs`, `triage.mjs`, `assignment.mjs`
- `scripts/lib/lifecycle/summaries.mjs` (total + stale count)
- `scripts/lib/view/summary.mjs`, `summaryArchive.mjs`
- `scripts/lib/http/reads.mjs`, `router.mjs`
- `scripts/lib/operations/ingest.mjs` (stale JQL + daily archive write)
- `static/render-live.mjs`, `render-summary.mjs`, `app.js`, `state.mjs`, `components.css`, `responsive.css`
- tests under `scripts/test/view/`, `scripts/test/http/`, `scripts/test/operations/ingest.test.mjs`

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Overlay parses ADF customer / latest-status text | `npx vitest run skills/customer-defect-triage/scripts/test/view/presentation.test.mjs` | Exit 0; ADF `{Emirates - CS1055286}` equals that string; prefix-free helper exists |
| A2 | Live view model exposes total count and no-progress rows | `npx vitest run skills/customer-defect-triage/scripts/test/view/triage.test.mjs skills/customer-defect-triage/scripts/test/view/page-state.test.mjs skills/customer-defect-triage/scripts/test/triage-summaries.test.mjs` | Exit 0; total equals row count; stale rows include a scheduled-not-escalated fixture |
| A3 | Summary date archive isolates days | `npx vitest run skills/customer-defect-triage/scripts/test/view/summary.test.mjs skills/customer-defect-triage/scripts/test/view/summaryArchive.test.mjs skills/customer-defect-triage/scripts/test/http/server.test.mjs` | Exit 0; `/api/summaries` lists archive dates; `/api/summary?date=` returns that day only; default today does not include another day’s movements |
| A4 | Ingest hydrates open-scope **and** stale-14d keys | `npx vitest run skills/customer-defect-triage/scripts/test/operations/ingest.test.mjs` | Exit 0; fixture with Release `Urgent Research` + old updated is ingested for the stale set; `BCVE-9108`-shaped already-processed row stays on the live set |
| A5 | Attention section, unseen filter, Assign for unseen only | `npx vitest run skills/customer-defect-triage/scripts/test/view/triage.test.mjs skills/customer-defect-triage/scripts/test/view/page-state.test.mjs` | Exit 0; bot-only comment row is `needsAttention`, sorts first, Assign allowed; human-comment row is not; `processing=unseen` keeps only attention rows |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Total card + customer / latest-status text | http://127.0.0.1:4319/ after rebuild | All-tickets count matches the table; `BCVE-9108` shows `MSN Healthcare Solutions - CS1058449` with no `Affected Customers` prefix; latest status wraps, not clipped | `docs/handoffs/evidence/s7/dashboard-fixes/E1-live.png` |
| E2 | No-progress tab | http://127.0.0.1:4319/?view=no-progress | `BCIN-9182` and `BCVE-9312` present; count is the computed stale set (28 from Jira `updated` today, or fewer after progress reduce). Not padded to 22 | `docs/handoffs/evidence/s7/dashboard-fixes/E2-no-progress.png` |
| E3 | Unresolved copy | Live processing strip | Label is `Processing evidence incomplete` plus the hint; no bare `Unresolved` | `docs/handoffs/evidence/s7/dashboard-fixes/E3-processing-strip.png` |
| E4 | Summary day dropdown | http://127.0.0.1:4319/?view=summary then pick another listed day | Each day shows only that day’s cards/movements; empty day is an empty snapshot, not “all time” | `docs/handoffs/evidence/s7/dashboard-fixes/E4-summary-day.png` |
| E5 | Mobile | 390×844 on live + no-progress | Customer name and latest status readable; no clipped mid-word labels | `docs/handoffs/evidence/s7/dashboard-fixes/E5-mobile.png` |
| E6 | Attention section + Assign | http://127.0.0.1:4319/ and `?processing=unseen` | `BCFR-5960` is in **Needs AI or human schedule** at the top; Select QE enabled (after recorded operator). `BCVE-9909` is below, Assign still off | `docs/handoffs/evidence/s7/dashboard-fixes/E6-attention.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Total ticket count is visible | A2, E1 |
| Affected Customers / Latest status show Jira text, no prefix, no clip | A1, E1, E5 |
| `BCVE-9108` stays on Live with customer name | A4, E1 |
| Stale tab includes scheduled tickets `BCIN-9182`, `BCVE-9312` | A2, A4, E2 |
| Unresolved means processing-evidence incomplete | A2, E3 |
| Summary Day dropdown isolates one Shanghai day | A3, E4 |
| Needs-attention tickets are a top section and an unseen filter | A5, E6 |
| `BCFR-5960` Assign on; `BCVE-9909` Assign off | A5, E6 |
