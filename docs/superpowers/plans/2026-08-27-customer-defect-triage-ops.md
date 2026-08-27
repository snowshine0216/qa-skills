# Plan: Customer Defect Triage Attention Teams, JQL overlay, ranker, quarter summary

## Context (required)

Wayfinder map: `.scratch/customer-defect-triage-ops/map.md`. Operator approved the HITL tickets on 2026-08-27 (all recommended). Live page is `http://127.0.0.1:4319/` from `deploy/serve-live.mjs` / launchd hour, production root `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.

Today:

- Attention is `Needs AI or human schedule` (`view/attention.mjs` `needsAttention`). Teams delivery is designed (`notification/outbox.mjs`, Stage 6 A6) but live `refresh-hour.mjs` never `releaseOutbox`s. Hourly payload is a tiny JSON stub (`delivery/payload.mjs`) with **zero** mentions. `countRoutineChannelNames` must stay 0 on **routine** cards.
- Operator JQL membership is missing **19** keys from hour `run-2026-08-27T11-30`, all fresh **Urgent Research** (`research/02-operator-jql-missing-keys.md`). Open JQL is `escalation = Yes OR release = Unscheduled OR EMPTY` (`jira-source.mjs` `revisedScopeClause`). `labels NOT IN (…Q3)` dropped 25 unlabeled. Live six projects; `QAC` never ingested.
- Live ranker is `rankOwnership` (80% both-hit). Journal mismatches: substring `report` in “the reported bug” (`BCDA-10742`), missing yaolli `filter` domain (`BCDA-11170` / `11379`), BCSA-forced nwang domain on Cheng Qi (`BCSA-4944` / `4762`).
- End-of-day is one Shanghai day `00:00–18:00` (`view/window.mjs`). One QE matrix mixes AI and processing (`summaryMatrix.mjs`). Hour ingest leaves `movements` empty.

Prototypes (throwaway, not `:4319`):

- `.scratch/customer-defect-triage-ops/prototypes/05-attention-teams-card.html`
- `.scratch/customer-defect-triage-ops/prototypes/06-quarter-eod-split-grids.html` (`?variant=A|B|C`)

Locked: no auto-assign; no reseal Stage 1 five keys or Stage 4 `0.90` / `0.85` / twelve-name universe; current-assignee column stays Jira-as-is; daily Teams+Feishu 18:00 card stays `00:00–18:00`.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Attention card shape | Prototype 05 FactSet, live-row fields, no Assign, `postAdaptiveCard` + corp-email mentions | Screenshot; keep JSON stub | Low until first real send |
| Who is mentioned | CSS-lead (Qiong/wjiang/Irene/Menglu → `sxiong`; Xiaoning/Mengyuan/Nshen → `yaolli`; else none) plus `proposedQePOC` if live `accepted` ≥ 80%; collapse duplicate accountIds | Always tag both leads | Medium (mention tests + Teams noise) |
| Cutover | New Attention **entries** only vs previous hour projection | One-shot backfill | Low before first ship hour |
| Mention directory | `skills/customer-defect-triage/config/teams-mention-directory.json` `{accountId, displayName, corpEmail}`, live approval `runtime/approvals/teams-mention-directory.json` by `xuyin`, includes `nwang`. Missing CSS-lead email → skip that mention, still send | Fail the hour; put email on operator-directory | Medium after first approval file |
| Urgent Research | Live **open** JQL includes UR; live overlay treats UR as unscheduled for category/Attention (sealed `isUnscheduled` for Stage 1 five stays Unscheduled/empty only) | Fetch UR but leave `unscheduled: false` (Not active triage) | Medium once hour is live |
| Q3 / unlabeled / 26.12 | Unscheduled overlay drops listed `*_Q3`; unlabeled kept (`labels is EMPTY OR labels NOT IN`); Escalated stays; `26.12` stays on no-progress as scheduled-stale; do not exclude `nwang_Q3` | Verbatim operator `labels NOT IN` (drops unlabeled) | High once operators rely on unlabeled rows |
| QA-Consumption | Add `QAC` to live overlay project list (seven keys). Sealed five unchanged | Skip until a QAC ticket exists | Low (0 hits this hour) |
| 14-day clock | Hour `noProgress14Days` uses meaningful-progress timestamp when comments/changelog exist; Jira `updated` alone does not reset | Keep `fields.updated` | Medium (stale set will grow) |
| Ranker overlay | Token-boundary `report`; yaolli `filter`/`filters`; BCSA→nwang inject only Menglu CSS or auth haystack. Keep lizhu @ 0.40 fallbacks | Accept css_only / OR first name | High (reopens 2026-08-16 agreement) |
| EOD layout | Stacked grids; **QE processing on top**; processing rows **grouped by processor displayName** (`localeCompare`), processor **leftmost** column; then AI proposal grid; windowed metric cards; quarter picker current+previous; day filter; short review = assignment note else latest comment | Variant B/C; AI proposal on top; ungrouped rows | Low until Stage 4 UI lands |
| Routine vs Attention send | New outbox kind `attention-entry` (Teams only, named mentions). Existing `hourly` routine stays name-free and compact | Put mentions on all hourly deltas | High (breaks `countRoutineChannelNames === 0`) |
| Branch | Integration `cdt/ops-attention-jql-summary` from `origin/main` | Continue a previous CDT branch | Low |

## Assumptions & open questions (required)

- Assumed Jira `emailAddress` equals Teams Entra UPN for sxiong/yaolli and the live roster. Five names still “Entra/Teams not verified”; a failed mention renders as plain text and is not a stage-fail.
- Assumed live seven-project allowlist is `BCFR, BCED, BCDA, BCVE, BCIN, BCSA, QAC` in that order.
- Assumed listed Q3 labels are exactly the operator list (no `nwang_Q3`, no `_Q4`).
- Assumed first live Attention send happens only after Stage 1 merge + `git pull` on primary + hour. Stage 1 E1 is a **captured payload fixture**, not a required production ping.
- Operator approved the plan 2026-08-27, including Attention card prototype 05. End-of-day: stacked grids with QE processing on top, grouped by processor name, processor leftmost. Open: none blocking.

## Out of scope (required)

- Auto-assign.
- Resealing Stage 1 `EXACT_SOURCE_PROJECTS` or Stage 4 `0.90` / `0.85` / `OWNER_UNIVERSE` / `promoted.json`.
- Changing the Current assignee column.
- Adding `nwang` to `operator-directory.json`.
- Feishu for Attention cards.
- One-shot Attention backfill.
- Production self-training of the ranker.
- Knowledge dashboard.

---

## Stages (required for multi-stage work)

**Integration branch:** `cdt/ops-attention-jql-summary` — long-lived; worktree survives every stage.
Stage sub-branches are `cdt/ops-attention-jql-summary-s1` … `-s4`. Each is PR’d into the integration branch and closed with `/stage-done`. The integration branch PRs to `main` once at the end.

Parent stays orchestrator. Each stage’s code slice goes to an `implementer`. TDD. Production writes only under `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.

---

### Stage 1 — Attention Teams entry cards

**Milestone:** When a ticket flips into Attention versus the previous hour projection, the hour writes one Teams Adaptive Card with live-row field parity, CSS-lead and ≥80% `proposedQePOC` corp-email mentions (duplicates collapsed), and does not re-send while the ticket stays in Attention. Routine hourly cards stay name-free. Tickets already in Attention at cutover are silent.

**Branch:** `cdt/ops-attention-jql-summary-s1`

**Files touched:** `skills/customer-defect-triage/config/teams-mention-directory.json`; `scripts/lib/view/` or `scripts/lib/notification/` CSS-lead + card builder; `notification/delta.mjs`; `notification/outbox.mjs`; `delivery/payload.mjs`; `delivery/deliver.mjs`; `deploy/refresh-hour.mjs`; matching tests under `scripts/test/`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | CSS-lead routing + mention collapse | `npx vitest run skills/customer-defect-triage/scripts/test/notification/css-lead.test.mjs skills/customer-defect-triage/scripts/test/notification/attention-card.test.mjs` | Exit 0; Irene/wjiang/Menglu/Qiong → sxiong; Xiaoning/Mengyuan/Nshen → yaolli; Jing Sun/empty/Cheng Qi → no CSS-lead; Qiong+sxiong@82% mentions once; Mengyuan+miyan@82% mentions yaolli and miyan |
| A2 | Attention entry delta and no re-fire | `npx vitest run skills/customer-defect-triage/scripts/test/notification-delta.test.mjs skills/customer-defect-triage/scripts/test/notification-outbox.test.mjs` | Exit 0; `needsAttention` false→true emits `attention-entry`; true→true emits none; routine `hourly` still Teams-only and name-free (`countRoutineChannelNames === 0`) |
| A3 | Hour delivers attention cards via `postAdaptiveCard` | `npx vitest run skills/customer-defect-triage/scripts/test/deploy/refresh-hour.test.mjs skills/customer-defect-triage/scripts/test/delivery/deliver.test.mjs` | Exit 0; injected previous/next with one new Attention row calls `postAdaptiveCard` once with `yaolli@microstrategy.com` (or sxiong) in `msteams.entities`; sitting row does not send; missing mention email skips that entity and still posts |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Card copy vs live row | Open `.scratch/customer-defect-triage-ops/prototypes/05-attention-teams-card.html` and the A3 captured payload JSON | Same fields as the live row minus Assign; three mention cases match the prototype | `docs/handoffs/evidence/cdt-ops/s1/E1-attention-card.md` plus payload JSON |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Entry-only Adaptive Card with live-row fields | A2, A3, E1 |
| CSS-lead + ≥80% proposed mentions by corp email, duplicates collapsed | A1, A3, E1 |
| No re-send while sitting in Attention; cutover silent | A2, A3 |
| Routine hourly remains name-free | A2 |

---

### Stage 2 — Operator JQL live overlay

**Milestone:** Live open fetch includes Urgent Research and `QAC`; unlabeled tickets remain; listed Q3 labels leave the unscheduled overlay; Escalated stays; `26.12` remains on no-progress as scheduled-stale; hour `noProgress14Days` does not reset on Jira `updated` alone when meaningful progress is older than 14d.

**Branch:** `cdt/ops-attention-jql-summary-s2`

**Files touched:** `scripts/lib/jira-source.mjs`; `scripts/lib/source-scope.mjs`; `scripts/lib/source-policy.mjs` (live overlay only); `scripts/lib/operations/ingest.mjs`; `deploy/refresh-hour.mjs`; `scripts/lib/view/triage.mjs`; tests `jira-source.test.mjs`, `source-policy.test.mjs`, `operations/ingest.test.mjs`, `view/triage.test.mjs`, `deploy/refresh-hour.test.mjs`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Open JQL includes Urgent Research and QAC; sealed five JQL unchanged when projects are five | `npx vitest run skills/customer-defect-triage/scripts/test/jira-source.test.mjs skills/customer-defect-triage/scripts/test/source-scope.test.mjs` | Exit 0; live-seven open JQL contains `"Urgent Research"` and `QAC`; five-project open JQL has neither QAC nor a Stage 1 contract break. (`source-scope.test.mjs` is new; write it TDD.) |
| A2 | Live overlay membership: UR counts as unscheduled; Q3 dropped from unscheduled overlay; unlabeled kept; Escalated kept | `npx vitest run skills/customer-defect-triage/scripts/test/source-policy.test.mjs skills/customer-defect-triage/scripts/test/view/triage.test.mjs skills/customer-defect-triage/scripts/test/operations/ingest.test.mjs` | Exit 0; UR+empty escalation is on Live Attention-eligible; `yaoli_Q3` unscheduled is not in unscheduled/Attention; unlabeled UR is kept; escalated Yes still Escalated |
| A3 | Meaningful-progress 14-day clock | `npx vitest run skills/customer-defect-triage/scripts/test/meaningful-progress.test.mjs skills/customer-defect-triage/scripts/test/operations/ingest.test.mjs` | Exit 0; cosmetic `updated` after a 15-day-old progress comment does **not** clear `noProgress14Days`; a QE progress comment does |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Hour vs operator JQL | After a live-seven hour on primary, diff projection keys to the 19 missing UR list | At least `BCVE-9836` (or current equivalent UR key) is on Live, not only `?view=no-progress`; `BCDA-10854` (`yaoli_Q3`) is not in Attention; Escalated cards unchanged | `docs/handoffs/evidence/cdt-ops/s2/E1-jql-overlay.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Urgent Research in open fetch and on Live | A1, A2, E1 |
| QAC allowed on live overlay | A1 |
| Q3 excluded, unlabeled kept, Escalated kept, 26.12 stale remains | A2, E1 |
| 14-day clock ignores cosmetic `updated` | A3 |

---

### Stage 3 — Live ranker overlay from the journal

**Milestone:** Live ranking token-matches `report` (AutoDev “the reported bug” is not a domain hit); Mengyuan+filter both-hits yaolli @ 82%; BCSA injects nwang domain only for Menglu CSS or auth haystack; `BCSA-5619`-shaped Menglu both-hit still accepts nwang; css_only / OR-set / unmapped / domain_only stay lizhu @ 40%.

**Branch:** `cdt/ops-attention-jql-summary-s3`

**Files touched:** `scripts/lib/proposal/ownership-signals.mjs`; `scripts/lib/proposal/ownership-rank.mjs`; `scripts/lib/proposal/proposal-why.mjs` only if Cheng Qi why case changes; `scripts/test/proposal/ownership-rank.test.mjs`; `scripts/test/proposal/proposal-why.test.mjs`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Three overlay changes and explicit keeps | `npx vitest run skills/customer-defect-triage/scripts/test/proposal/ownership-rank.test.mjs skills/customer-defect-triage/scripts/test/proposal/proposal-why.test.mjs` | Exit 0; `the reported bug` + Mengyuan is not `css_domain_conflict` on `report`; filter+Mengyuan is `accepted` yaolli ≥ 0.80; Cheng Qi+BCSA without auth is not nwang-domain; Menglu+BCSA without auth still both-hit nwang; Jing Sun stays unmapped lizhu; css_only stays lizhu |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Live why copy | `:4319` after hour; rows analogous to `BCSA-4944`, a Mengyuan filter ticket if present, Qiong dashboard | Cheng Qi why does not claim sec-auth solely from project=BCSA; Qiong dashboard still `sxiong · 82%` | `docs/handoffs/evidence/cdt-ops/s3/E1-ranker-why.md` plus screenshots |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Token-boundary `report` | A1 |
| yaolli `filter` both-hit | A1 |
| BCSA nwang inject narrowed; Menglu does not regress | A1, E1 |
| Fallbacks stay lizhu @ 40% | A1 |

---

### Stage 4 — Quarter End-of-day split grids

**Milestone:** `/?view=summary` defaults to Asia/Shanghai current-quarter start 00:00 through now, can filter to one day, shows stacked grids with **QE processing above** AI proposal, QE rows grouped by processor displayName (A–Z) with processor in the leftmost column, windowed metric cards, ticket summary, short review (assignment note else latest comment), and first/last processed timestamps. Dashboard Assigns in the span appear as processing rows. Daily 18:00 channel card still `00:00–18:00`.

**Branch:** `cdt/ops-attention-jql-summary-s4`

**Files touched:** `scripts/lib/view/window.mjs`; `summary.mjs`; `summaryCards.mjs`; `summaryMatrix.mjs`; `http/assignment-journal.mjs` (merge into movements); `deploy/refresh-hour.mjs` `writeTodaySummary`; `static/render-summary.mjs`; `static/app.js`; tests `view/summary.test.mjs`; `view/page-state.test.mjs`; `http/server.test.mjs`; browser spec if needed.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Quarter default, day filter, split grids, windowed cards | `npx vitest run skills/customer-defect-triage/scripts/test/view/summary.test.mjs skills/customer-defect-triage/scripts/test/summary-view-model.test.mjs skills/customer-defect-triage/scripts/test/view/page-state.test.mjs` | Exit 0; no `now` → window start is current Shanghai quarter T00:00; `date=YYYY-MM-DD` is that day only; `processingGrid` precedes `proposalGrid` in the view model/HTML; processing rows are grouped by `processor.displayName` localeCompare and the first column is processor; assignment on 2026-08-05 is **not** in a 2026-08-13 day filter and **is** in Q3-2026 default if that date is in-quarter |
| A2 | Journal Assigns become movements; 18:00 daily payload unchanged | `npx vitest run skills/customer-defect-triage/scripts/test/http/assignment-journal.test.mjs skills/customer-defect-triage/scripts/test/delivery/deliver.test.mjs skills/customer-defect-triage/scripts/test/notification-outbox.test.mjs` | Exit 0; journal assignment appears on the processing grid; daily-summary payload still has `00:00–18:00` window fields / compact health |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Summary UI | `http://127.0.0.1:4319/?view=summary` at 1440 and 390; then `?view=summary&date=<one day>` | Heading shows quarter span; **QE processing table above** AI proposal; processor is the leftmost column and rows for one processor sit together in name order; day filter hides other days; no Assign button on this view | `docs/handoffs/evidence/cdt-ops/s4/E1-summary-quarter.png` and `E2-summary-day.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Default quarter → now | A1, E1 |
| One-day filter | A1, E1 |
| Split AI vs QE-processing grids with summary/review/timestamps | A1, E1 |
| Assignments in span visible | A2, E1 |
| Daily channel window unchanged | A2 |

---

After Stage 4 `/stage-done` and operator eyeball of a **real** Attention Teams ping on the next genuine entry, PR integration → `main`, `git pull` on primary, restart `:4319`.
