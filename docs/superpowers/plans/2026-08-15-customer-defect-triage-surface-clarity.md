# Plan: Customer Defect Triage surface clarity

## Context (required)

The live accuracy serve at http://127.0.0.1:4319/ now reads
`/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/accuracy/cohort-in-triage-7/projection.json`
(PID 35731). A live Jira reconcile of seven Stage 1 in-triage keys succeeded (`mismatchCount: 0`).
The page is understandable only to someone who already knows the Stage 6 vocabulary. The user
stopped the accuracy walk and asked to fix the surface first, then rerun, then continue
analyze → all-projects accuracy → hourly `run-once` wiring.

What the page does today:

- Default filter is `processing=live` (`parseTriageQuery` and `parseView`). That keeps only
  `isLiveRow` tickets, so four of the seven fetched rows are hidden.
- Assignee cell renders `displayName` or the literal `Unassigned`
  (`static/render-live.mjs`). v2 source records store only `accountId`
  (`v2Identity` in `scripts/lib/source-record.mjs`). The accuracy projection looked display
  names up in the 12-person operator directory; most Jira assignees are not in that directory,
  so the cell says Unassigned even when Jira has an assignee.
- `BCDA-10877` is escalated **and** unscheduled. `assignmentPolicyOf` disables Assign as
  Wayfinder #679 / the approved spec ("Escalated-plus-unscheduled policy exception"). The
  other two live rows are escalated only, so Assign stays enabled.
- Affected Customers is persisted only as `affectedCustomersPresent` (boolean). Customer
  names must never appear. The row/view does not expose that boolean.
- Latest comment bodies are stripped in v2 (`v2Comment` keeps id/author/timestamps only).
  The accuracy projection set `latestComment: null`, so the cell says "No comments yet"
  despite dozens of comments.
- Latest Status (`customfield_10050`) is persisted only as `latestStatusPresent`. The Status
  cell shows Jira workflow status (`In Progress` / `To Do`) and then the raw
  `processingEvidenceStatus` string `complete`.
- v2 records already have `fields.project.name` (for example `BI-Dashboards CTC`). The view
  never copies it onto the row.
- `processingEvidenceStatus: complete` means "processing evidence is resolved" (we know who
  processed, or that no rostered QE processed). It is **not** Jira Done. Rendering the raw
  word `complete` in the status cell is what made tickets look finished.
- `processedBy` for `BCDA-10857` has two roster account IDs. `processorsOf` drops
  `displayName`. `processorHtml` prints only `accountId`.
- There is no category dropdown. Processing dropdown values are `Live rows`,
  `Processed by QE`, `No QE processing observed`, `Unresolved` — easy to read as ticket
  lifecycle rather than roster-comment evidence.
- Default sort is priority, then `lastMeaningfulProgressAt`, then key — not Jira updated.
- Jira moved `BCED-6813` → `AHSC-3452`, `BCED-6884` → `BCSM-7727`, `BCFR-5914` → `BHMO-5797`. The live fetch stored the **current** keys only. The page has no origin-key column, no “moved out of the five projects” label, and the daily summary does not count those tickets or their QE processing. `/api/summary` builds today’s window in memory only (`buildSummaryViewModel`); there is no dated archive to look back.

Trigger: user review of http://127.0.0.1:4319/ after the live seven-key fetch, plus the follow-up that moved tickets and a quarter of daily summaries must stay visible.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Default row set | `processing=all`: show every fetched ticket; Live triage is a filter | Keep default `live` and tell operators to change the dropdown | Low. One default string. |
| Default order | Newest Jira `updated` first, then priority, then key | Keep priority-first | Low. Sort comparator only. |
| Assignee names | Live Jira `displayName` is a **presentation overlay** on the projection, never written into v2 source records. UI shows `displayName`, else a short account-id fallback, never "Unassigned" when `accountId` exists | Persist display names in v2 | Medium if we persist; reversing a persist change rewrites the source contract. |
| Affected customers | Show the live Jira **Affected Customers** field text exactly as Jira returns it (example: `{Emirates - CS1055286}`). Never Yes/No. This is a **presentation overlay** from the live issue, not a v2 source-record field | Yes/No only | Low for overlay. The operator explicitly needs the customer identity on the page. |
| Latest comment | Presentation overlay from live Jira: excerpt plus **author and every tagged/mentioned user as Jira `displayName`**, never account IDs. Timestamp stays. v2 records stay body-free | Author+time only, or account IDs | Low for overlay; high if we persist bodies. |
| Latest status | Show Jira workflow status **and** Case/Latest Status candidate (`customfield_10050` / `caseStatusCandidate`) as separate labels | Overload one Status cell | Low. |
| `complete` wording | Stop printing raw `processingEvidenceStatus`. Use `QE processing known` / `No rostered QE comment` / `Processing evidence incomplete` | Keep `complete` | Low. Tests that assert the raw string must change. |
| Category filter | New `category` query param: All, Escalated, Unscheduled · AI proposed, Unscheduled · Needs human review, Not active triage | Reuse the processing dropdown for category | Low. |
| Processing dropdown | Relabel to roster-evidence language and add All: `All tickets`, `Active triage only`, `Has rostered QE comment`, `No rostered QE comment`, `Processing evidence incomplete` | Invent new enum values | Medium. Existing `live`/`processed`/`none`/`unresolved` stay as values; only default and labels change. |
| BCDA-10877 Assign | Keep disabled. Make the hint say `Escalated and unscheduled — Assign is a policy exception` | Enable Assign | High if enabled: contradicts the approved spec. |
| Where the work lands | New surface-clarity branch from `11d7a013`. Do not rewrite sealed canary/shadow files. Re-run Stage 7 A1–A5 before any later commit that must stay bound to a promoted candidate | Patch only the injected projection and leave committed UI | High later: the next accuracy rerun would hit the same UI bugs. |
| Moved-ticket identity | Every row keeps `originIssueKey` (what we asked Jira for) and `currentIssueKey` / `currentProject` (what Jira returned). `movedOutOfScope` is true when `currentProject` is not in `BCFR,BCED,BCDA,BCVE,BCIN` | Drop moved tickets from the page | High. We would lose the only trail that a customer defect left the five projects. |
| Live-table column | New **Key / project** column: `BCED-6813 → AHSC-3452` plus current project name. Origin equals current when the ticket did not move | Overload the existing Issue cell only | Low. Column is additive. |
| Moved + QE processing | Moved-out rows stay on the default All list. `processedBy` is still computed from roster comments. Assign stays disabled (`not in customer-defect scope`) | Hide moved rows once they leave the five projects | Medium. Hiding them is how they disappeared today. |
| Daily summary counts | New cards: `Moved out of five projects` (count + origin→current keys) and `Moved and QE-processed` (subset with `processedBy.length > 0`). They add to the same day’s human/QE processing totals, not a separate universe | Mention moved tickets only on the live table | Low for cards; do not double-count the same issue in both “in-scope processed” and “moved processed” — moved processed is a slice of moved, and QE processing totals include them once. |
| Daily summary archive | One immutable JSON per Asia/Shanghai date at `output/customer-defect-triage/runtime/summaries/daily/YYYY-MM-DD.json`. UI lists the last **90 Shanghai days** (one quarter) and `/api/summary?date=YYYY-MM-DD` loads that snapshot | Keep summary in memory for today only | Medium. New store + GET. 90 days matches Stage 7’s 90-day detailed horizon; do not invent a new retention class. |
| Archive write | Accuracy rebuild writes today. Later hourly `run-once` (out of this plan) writes/replaces **today** only after completeness; past dates are immutable | Rewrite history when Jira changes | High if past days become mutable. |

## Assumptions & open questions (required)

- Assumed "dashboard" is the Customer Defect Triage page on `:4319`, not the knowledge dashboard on `:4318`.
- Assumed we may change Stage 6 view/static modules on a child of `11d7a013` and then re-run Stage 7 A1–A5 (and Stage 6 browser checks if they fail). We will not reopen sealed Stage 6 gate bytes unless a test forces it.
- User override 2026-08-15: Affected Customers on the page is the real Jira field text, including customer name and case id. That overrides the earlier Yes/No decision. v2 source records still do not persist that text.
- User override 2026-08-15: latest-comment author and tagged users are always Jira display names.
- Comment excerpt may still be shortened for layout; names are not.
- Assumed a “quarter” of lookback is **90 Asia/Shanghai days**, not a calendar Q1/Q2 boundary. The 90-day Stage 7 detailed retention already exists; the UI does not keep a second, longer copy.
- Assumed moved-out tickets remain customer-defect **history** we still track (origin key + current key + QE processing), even though they are no longer in the five-project assignable set.
- Open: after this surface ships, the next accuracy analyze step still needs a live observation spawn. That is **out of this plan**.

## Out of scope (required)

- Wiring hourly `run-once` to hydrate Jira, spawn analysis, or publish last-known-good.
- Jira assignment clicks (still blocked until the user picks a ticket and QE).
- Rewriting sealed `rollout/real/{shadow,canary}` files.
- Persisting comment bodies, customer names, or display names into v2 source records.
- Changing the escalated+unscheduled assign prohibition.
- Making moved-out tickets assignable.
- Knowledge dashboard (`:4318`).
- Rollback rehearsal, cutover, Jenkins job creation.
- A 24-month daily-summary browser (disk may keep aggregates longer; this UI is 90 days).

---

## Stages (required for multi-stage work)

**Integration branch:** `codex/customer-defect-triage-s7` — keep the existing worktree at
`/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`.
Stage sub-branches: `codex/customer-defect-triage-s7-surface` then
`codex/customer-defect-triage-s7-accuracy-rerun` if the rebuild needs its own PR.
User approved implementation on 2026-08-15 after revising Affected Customers to live field text and comment people to Jira display names.

### Stage 1 — Filters, sort, and honest labels

**Milestone:** With no query string, `/api/triage` returns every projection row newest-updated first; the Processing and Category dropdowns use the labels in the decisions table; `processingEvidenceStatus` is never shown as the word `complete`; processed-by lists QE display names; `BCDA-10877` still cannot assign and the hint names the policy exception.

**Branch:** `codex/customer-defect-triage-s7-surface`

**Files touched:**
`scripts/lib/view/constants.mjs`,
`scripts/lib/view/query.mjs`,
`scripts/lib/view/processed.mjs`,
`scripts/lib/view/row.mjs`,
`scripts/lib/view/assignment.mjs`,
`static/state.mjs`,
`static/render-live.mjs`,
`scripts/test/view/triage.test.mjs`,
`scripts/test/view/page-state.test.mjs`,
and a new focused `scripts/test/view/query.test.mjs` if query cases do not fit the existing file.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Default all-rows + newest-first + category/processing filters | `npx vitest run skills/customer-defect-triage/scripts/test/view/triage.test.mjs skills/customer-defect-triage/scripts/test/view/page-state.test.mjs` | Exit 0; new tests prove default `processing=all` returns non-live rows; `updated` desc; category filter; processedBy includes displayName; assignment hint for escalated+unscheduled matches the new copy |
| A2 | Stage 7 regression still green on this branch | `npx vitest run skills/customer-defect-triage/scripts/test/rollout skills/customer-defect-triage/scripts/test/operations skills/customer-defect-triage/scripts/test/completeness` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Default live page | http://127.0.0.1:4319/ after accuracy serve restart | All seven fetched keys visible without touching filters; `BCDA-10857` shows QE names not raw account ids; `BCDA-10877` Assign disabled with the policy-exception sentence; no cell says only `complete` | `docs/handoffs/evidence/s7/surface/E1-default-all.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Default shows every fetched ticket | A1, E1 |
| Newest Jira update first | A1 |
| Processing/category dropdown language | A1, E1 |
| `complete` is not shown as ticket-done | A1, E1 |
| Processed-by QE is named | A1, E1 |
| Escalated+unscheduled assign stays blocked and explained | A1, E1 |
| Category can isolate moved-out / not-in-scope rows | A1 |

### Stage 2 — Presentation overlay and accuracy rerun

**Milestone:** The accuracy projection carries Jira display names, project name, affected-customers Yes/No, latest-status text, latest-comment presentation, and origin→current key/project for moved tickets; `:4319` shows those fields including a Key/project column; sealed canary/shadow files are unchanged.

**Branch:** `codex/customer-defect-triage-s7-surface` (same PR unless Stage 1 already merged)

**Files touched:**
`scripts/lib/view/row.mjs`,
`static/render-live.mjs`,
a new `scripts/lib/view/presentation.mjs` (pure: join live Jira presentation onto sanitized rows),
`scripts/test/view/presentation.test.mjs`,
`scripts/test/view/row.test.mjs` or extensions of `triage.test.mjs`,
plus a non-committed accuracy rebuild script under
`output/customer-defect-triage/runtime/accuracy/` (not tracked).

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Presentation overlay is pure | `npx vitest run skills/customer-defect-triage/scripts/test/view/presentation.test.mjs skills/customer-defect-triage/scripts/test/view/triage.test.mjs` | Exit 0; displayName used when present; Unassigned only when `accountId` is null; project name copied; affected customers is the live field text (e.g. `{Emirates - CS1055286}`); latest status exists; latest comment author and tagged users are display names; `originIssueKey`/`currentIssueKey`/`movedOutOfScope` join is correct for the BCED-6813→AHSC-3452 shape |
| A2 | v2 source records still have no displayName, no comment body, no customer text | `node -e "const r=require('fs').readFileSync('/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/accuracy/cohort-in-triage-7/source-records/BCDA-10857.json','utf8'); if(r.includes('displayName')\|\|r.includes('bodyText')\|\|r.includes('affectedCustomersText')) process.exit(1)"` | Exit 0 after the rebuild (source records stay v2-shaped) |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Full row content | http://127.0.0.1:4319/ | Each row shows Jira display assignee or a short id fallback; project name; Affected Customers as Jira text (not Yes/No); Latest status text when present; latest comment author and tagged users as display names; moved rows show `BCED-6813 → AHSC-3452` (and the other two moves) plus whether a rostered QE processed them | `docs/handoffs/evidence/s7/surface/E2-row-fields.png` |
| E2 | Filters | Change Category and Processing, then reset to All | Filters hide/show the expected subset; default All + newest-first still holds after reload | `docs/handoffs/evidence/s7/surface/E3-filters.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Jira display assignee | A1, E1 |
| Project name | A1, E1 |
| Affected Customers live Jira text | A1, E1 |
| Latest status + latest comment | A1, E1 |
| Origin→current key and project for moved tickets | A1, E1 |
| v2 records stay sanitized | A2 |
| Sealed rollout files untouched | A2 (no writes under `gates/stage-7/rollout/real/`) |

### Stage 3 — Daily summary includes moves and a 90-day lookback

**Milestone:** Today’s end-of-day summary counts moved-out tickets and how many of those have rostered QE processing, without double-counting; the page can open any stored daily summary from the last 90 Asia/Shanghai days; writing today does not mutate a past date.

**Branch:** `codex/customer-defect-triage-s7-surface` (same PR unless Stages 1–2 already merged)

**Files touched:**
`scripts/lib/view/summary.mjs`,
`scripts/lib/view/summaryCards.mjs`,
`scripts/lib/view/window.mjs` (date list only if needed),
a new `scripts/lib/view/summaryArchive.mjs` (pure: build/read dated snapshot, 90-day window),
`scripts/lib/http/reads.mjs`,
`scripts/lib/http/router.mjs`,
`static/render-summary.mjs`,
`static/app.js`,
`scripts/test/view/summary.test.mjs`,
`scripts/test/view/summaryArchive.test.mjs`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Moved cards and no double-count | `npx vitest run skills/customer-defect-triage/scripts/test/view/summary.test.mjs` | Exit 0; a fixture with `BCED-6813→AHSC-3452` processed and `BCDA-10857` processed yields moved=1, movedProcessed=1, qeProcessing.processed=2 |
| A2 | Archive is date-keyed and immutable | `npx vitest run skills/customer-defect-triage/scripts/test/view/summaryArchive.test.mjs` | Exit 0; write of `2026-08-15` does not change `2026-08-14`; list returns at most 90 dates; `?date=` older than 90 days is rejected |
| A3 | Router exposes dated summary | `npx vitest run skills/customer-defect-triage/scripts/test/http/server.test.mjs` | Exit 0; `GET /api/summary` is today; `GET /api/summary?date=YYYY-MM-DD` returns that snapshot; `GET /api/summaries` lists dates newest first |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Today’s summary | http://127.0.0.1:4319/?view=summary | Cards show moved-out count 3 (AHSC/BCSM/BHMO) and how many of those have a rostered QE; live in-scope processed is still visible | `docs/handoffs/evidence/s7/surface/E4-summary-moved.png` |
| E2 | Lookback | Summary date control: pick an older stored day | Page shows that day’s cards, not a live recompute of yesterday from today’s Jira | `docs/handoffs/evidence/s7/surface/E5-summary-lookback.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Moved-out tickets counted on the daily summary | A1, E1 |
| Moved + QE-processed counted without double-counting | A1, E1 |
| 90 Shanghai days of daily summaries are openable | A2, A3, E2 |
| Past dates are immutable | A2, E2 |

## After this plan

Only after Stages 1–3 are on the page and the user confirms the eyeballs:

1. Live observation/analysis for `BCDA-10857`, `BCDA-10877`, `BCFR-5847`.
2. Overall accuracy on remaining in-scope Stage 1 E1 keys.
3. Hourly `run-once` wiring on a new candidate.

## Approval gate

Approved to implement 2026-08-15 with these locked choices: default-all; Affected Customers is live Jira text never Yes/No; comment author and tagged users are Jira display names; Assign stays disabled on escalated+unscheduled and moved-out rows; daily summary counts moved tickets and keeps 90 Shanghai days of immutable snapshots.
