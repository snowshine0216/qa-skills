# AI Validation Metrics — post-ship redesign plan

Date: 2026-11-04 · Reviewed build: `main` @ `1abe081ed` (v1.21.0) · Live server: `http://127.0.0.1:8117`
Inputs: owner screenshots (Sync panel, RCA "gap" charts, 14 zero-cards for Script fix), handoff
`docs/handoffs/2026-11-04-avm1146-post-ship-dashboard-review.md`, accepted prototype P05R1
(`output/qa-progress/dashboard-redesign/runs/20261027-wayfinder/reports/ai-validation-metrics-prototype-P05R1.zip`).

## 1. What the owner sees, and why

### 1a. "What do these timestamps mean?" (Sync panel)

| On screen | Actual meaning | Problem |
| --- | --- | --- |
| `collection:daily-20261026-175219:0b19…129b` | Source registered from the Grok daily-report *collection* run at 2026-10-26 17:52:19; the hex is the SHA-256 of the file | Internal provenance ID shown as the label |
| `daily-report:…:package:def8…a599` | The publication package built from that daily report | Same |
| `rca-candidates:rca-pilot-20261026-part-a` | A one-off RCA candidate list file from the Oct 26 pilot | Same |
| 15 ticked checkboxes | "Sources the next Sync will read" | 11 of 15 are legacy one-off files with **0 items in any range after Oct 28**. They always "succeed" and add nothing |
| `2026-10-29 – 2026-11-04 · 3361c0b0-…` | Sync range and attempt UUID | UUID means nothing to a reader |
| `partial · revision 31` | At least one source failed; the attempt row has changed 31 times | "Revision" is storage detail |
| `15/15 source outcomes persisted. Durable receipts recovered from this Mac.` | All 15 sources wrote a result row to `metrics.sqlite` | Sounds like 15/15 succeeded, which is false |
| `10-2210-2310-24…11-04` (chart x-axis) | 14 date tick labels with no spacing | Rendering bug |
| `gap gap gap …` | No source is installed for this metric on that day | 14 words where one sentence would do |

### 1b. "After Sync nothing shows up" — measured causes

| Area | What Sync retained | What the page shows | Root cause |
| --- | --- | --- | --- |
| RTT | **24 real verified issues** (Oct 20–30) | 0 | All 24 carry the legacy `ai-fix-confirmation` label and a free-text "Verified fixed on build …" comment. The parser (`lib/rtt/ai-verify.mjs` `LINE`) accepts only an `ai-verify: pass …` line, so no event time is chosen and every issue goes to the untimed backlog. **The Jira changelog has the label-add time for 24/24 issues**, which is authoritative history the spec allows |
| Script fix | nothing; no producer (#1119) | 14 day-cards of "0 verified fixed … Coverage unknown" | An unavailable area is drawn as 14 cards of zeros |
| RCA stages | nothing; no stage source installed | 4 charts × 14 "gap" | Same pattern |
| Feature / candidate quality | nothing | Unavailable | `QA_PLANS_ROOT` unset; launch never asks for it |
| Attribution | 0 | partial | Owner-answer ledger index `qp-index-ai-close-confirmations` doesn't exist |
| Confirmed PRs | 231 PRs, 5 in range | Unavailable | Needs owner confirmations, but nothing tells you that or offers the action |
| Whole page | — | "Loading…" for ~20 s | `GET /api/calendar` (14 days) returns **34 MB in 19 s**. 30 MB of that is `pr.details[*].lastRead`: every one of 231 PR rows carries its own copy of the 128 KB source receipt |

The page has the right facts underneath, but it renders every unknown at full size, shows no real numbers, and puts the to-dos where you won't see them.

### 1c. Trace data already exists but isn't shown

Each RTT evidence file (`output/qa-progress/dashboard/rtt/evidence/<sha>.json`) already stores:
- `sources[].query`, for example `labels in (ai-verify-pass, ai-fix-confirmation) ORDER BY created ASC`
- `fields` and `pageSize`
- `requests[]`: 27 entries, each a method, a path (`/rest/api/3/search/jql`, `/issue/<KEY>/changelog?…`) and request/response hashes
- `observations[]`: every issue's comments and changelog

It does **not** record HTTP status, duration or the error per request. That missing data is why the 6-minute failed reads in attempt `3361c0b0` can't be diagnosed. Note also that the RTT JQL is **not bounded by the Sync range**: every Sync re-reads every labelled issue ever.

## 2. Target design (follows P05R1, adds trace and a to-do queue)

```
┌ AI Validation Metrics ─────────────────────────────── Asia/Shanghai ┐
│ Sync  [2026-10-29 → 2026-11-04 ▾]  [Sync]   ● Synced 11-04 09:57    │
│        13 of 15 sources OK · 2 need attention ▸   (opens drawer)    │
├─────────────────────────────────────────────────────────────────────┤
│ View  [2026-10-22 → 2026-11-04 ▾]  ◀ ▶   Last 7 · Last 14 · Month    │
├───────────────┬───────────────┬───────────────┬─────────────────────┤
│ RTT verified  │ Script fix    │ RCA           │ Feature testing     │
│ 24 pass /24   │ not wired     │ 4 candidates  │ needs QA_PLANS_ROOT │
│ ▁▃▅▂▇▃  tgt 80%│ #1119 ▸      │ stages: n/a ▸ │ [Set up] ▸          │
├───────────────┴───────────────┴───────────────┴─────────────────────┤
│ Trend (one chart per live metric, daily points, real x-axis)        │
├─────────────────────────────────────────────────────────────────────┤
│ Needs your confirmation (6)                                         │
│  · 5 merged PRs awaiting AI-fix confirmation        [Review]        │
│  · 1 RTT issue: label and comment disagree          [Inspect]       │
│  · Attribution ledger not set up                    [Create empty]  │
├─────────────────────────────────────────────────────────────────────┤
│ Evidence  [area ▾] [outcome ▾] [included/excluded ▾]  search…       │
│  KEY        date   outcome  clock-source         included?  ▸ trace │
└─────────────────────────────────────────────────────────────────────┘
 Trace drawer (per record): JQL · fields · page n/N · request list with
 status/ms · changelog entry used as event time · comment used for
 outcome · parser decision + exclusion reason codes in plain words
```

Rules:
- An area with no installed source gets one short line with its ticket or setup action, never 14 empty cards.
- Zero is shown only for a proved empty population.
- Every exclusion is shown in words ("excluded: no verification time"), not as a raw code.

## 3. Milestones

Each milestone is one PR, built test-first, with desktop and mobile Playwright evidence under `output/playwright/avm1146/redesign-<milestone>/`.

### M0 — Make it load and stay responsive (no visual change)
- Strip `lastRead` from each PR detail; reference the source receipt once by ID. Goal: `/api/calendar` for 14 days under 1 MB and under 1 s.
- Return details in pages or on demand (`/api/records/:id`), not the whole 14-day evidence set.
- Run Sync acquisition off the HTTP event loop (worker or child task) so `/api/sync-attempts` answers while Sync runs (handoff issue 3).
- Allow one active Sync attempt; a second request returns 409 with the running attempt's ID (issue 2).
- Record HTTP status, duration, page index and error per request in the evidence `requests[]` log (needed for issue 1 and for M3).
- Likely also fixes the 30 `SYNC_DID_NOT_SETTLE` red tests. Check that first.

**Done when** the calendar payload is under 1 MB, a concurrent Sync is refused, and the page polls progress during a live Sync.

### M1 — Real data appears
- **RTT event time:** for a legacy `ai-fix-confirmation` pass with no `ai-verify:` line, use the Jira changelog time when the label was added (authoritative history, never folder or mtime), and keep the matching "Verified fixed…" comment as supporting trace. Expected on today's data: 24 timed passes, Oct 20–30. *(Owner decision D1.)*
- Bound the RTT JQL by the Sync range (`updated >= <syncStart NY wall time>`) so the source stops re-reading everything. Keep the full read available as "Backfill".
- Missing attribution ledger means an empty answer set with "0 owner answers recorded" plus a create action, instead of a permanent partial. *(D4.)*
- `dashboard:review` warns at launch when `QA_PLANS_ROOT` is unset, and the Feature card shows the setup step.
- Retire the 11 legacy one-off file sources from the default Sync set (keep them registered as history, unticked).

**Done when** the 2026-10-22 → 11-04 view shows RTT with 24 issues on the correct days, and the replayed evidence shows the same numbers.

### M2 — Rebuild the layout to the prototype
- Compact Sync bar: range, button, one status line ("Synced 09:57 · 13/15 OK · 2 need attention"). Source list, attempt history and retry move into a drawer, with readable source names ("Jira · RTT verification", "GitHub · automation PRs", "Legacy file · daily report Oct 26").
- Four KPI cards: value, numerator/denominator, sparkline, target. Unavailable areas collapse to one line with the action.
- Trend charts get a proper axis (rotated or thinned ticks), with gaps drawn as gaps in the line, not as words.
- Single-day view becomes an evidence table. Multi-day view groups the same table by day. Remove the per-day zero-card grid.
- Remove "durable receipts", "revision N", UUIDs and "persisted" wording from the main surface (keep them in the drawer).

**Done when** a side-by-side screenshot matches P05R1's structure and nothing unavailable takes more than one line.

### M3 — Trace and error-analysis panel
- Per **source**: the JQL or GitHub query, fields, page count and terminal-reached flag, request list (status, ms, error), the Sync range captured, and why the source is partial.
- Per **record**: the issue link, the changelog entry chosen as event time, the comment chosen for the outcome, the parser decision, every gap code with its plain-English meaning, and the raw versus effective value with correction history.
- "Why is this excluded?" filter on the evidence table, plus a copy-JQL button to re-run the query in Jira.

**Done when** you can explain any number on the page, or any missing number, from the UI alone without opening JSON.

### M4 — "Needs your confirmation" queue
- One list built from what already exists: untimed records, label/comment conflicts, unconfirmed merged PRs, awaiting candidate verdicts, attribution answers, unset targets, and stale corrections.
- Each row has one action (confirm, correct, set target, open trace). Counts update when an item is resolved.

**Done when** each of the 5 in-range PRs and every untimed RTT issue appears with an action, and resolving one updates the KPI.

### M5 — Calendar interaction
- One range control (click start, then end, in a two-month popover) replaces the two separate native date inputs. Same for Sync.
- ◀ ▶ shifts the view by its own length. Quick ranges: Today, Last 7, Last 14, This month. *(D2: this reverses the Oct 27 "no presets/arrows" decision.)*
- Clicking a trend point or a day header drills into that day; the URL keeps the state.

**Done when** going from "today" to "last 14 days" to "one day in that range" takes three clicks or fewer on desktop and mobile.

Order: M0 → M1 → M2. M3 and M4 can run in parallel after M2 (they touch different files). M5 comes last.

## 4. Owner decisions (accepted 2026-11-04: the owner chose "Yes, start M0" on the recommended answers)

| ID | Question | Accepted answer |
| --- | --- | --- |
| D1 | RTT legacy event time: Jira changelog label-add time, or the "Verified fixed" comment time? | **Label-add time** (structured, present 24/24); show the comment as trace |
| D2 | Bring back quick ranges and ◀ ▶ arrows (reverses Oct 27)? | **Yes**, the date-only interaction is the stated pain point |
| D3 | Collapse areas with no installed source into one line? | **Yes** |
| D4 | Missing attribution ledger = empty answer set? | **Yes**, with a visible "0 answers recorded" |

## 5. Out of scope here
New producers for Script fix (#1119) and RCA stage events. They stay visible as "not wired", not faked. No external Jira or GitHub writes.

## 6. M0 result (2026-11-04, branch `claude/avm1146-dashboard-review-9fc5b0`)

Measured against WAL-consistent copies of the live `metrics.sqlite` / `review.sqlite` (the primary store was never written).

| Measure | HEAD `1abe081ed` | M0 |
| --- | --- | --- |
| `/api/calendar` 2026-10-22 → 11-04 compute | 8.7 s | 0.87 s |
| `/api/calendar` payload | 34.7 MB | 5.2 MB |
| `/api/records` payload | 34.5 MB | 3.5 MB |
| `/api/sync-attempts` latency while one calendar request runs (separate client process) | 7.96 s | 0.36 s |
| Pre-existing dashboard test failures (`SYNC_DID_NOT_SETTLE`) | 30 in 16 files | 0 |

Root causes fixed:
1. **Tests read live Jira.** `createSyncExecutor` resolved live RTT/RCA/GitHub/attribution/feature capabilities from `.env` by default, so tests that stubbed only the local reader also ran live provider reads and never settled in 1 s. Live capabilities now resolve only at the `serve` boundary (`sync/capabilities.mjs`, used by `cli.mjs`); the executor defaults to none.
2. **Per-record N×M rework.** Every retained record re-read all sync runs and re-parsed every source envelope (including the 574 KB RTT one); every PR re-hashed and re-projected the 309 KB PR envelope per run. Shared reads are now taken once per snapshot (`record-store.mjs snapshotReads`), and envelope digest/projection use an identity-keyed memo (`pr-measures/identity-memo.mjs`).
3. **Duplicated read history.** Every PR calendar detail and `/api/records` PR row carried the full `prRead` (all runs' provenance and policy candidates). Responses now carry only the read status (`records/pr-read-status.mjs`); the store keeps the full read.
4. **Overlapping user Syncs.** `POST /api/sync-attempts` and `/api/sync-retries` return `409 ATTEMPT_IN_PROGRESS` (with the running attempt) while one is queued or running; the check runs inside the `BEGIN IMMEDIATE` transaction. Executor-level source fencing is unchanged and still guards crashed or other-process executors. The page now says "A Sync is already running for <dates>" and follows it.
5. **No request timing.** RTT acquisition records `{index, method, path, startedMs, durationMs, ok, status, code}` per provider request into the Sync receipt (`requestLog`, `requestSummary`). Timings stay out of the sealed evidence, so replay identity is unchanged.

Carried to later milestones:
- The remaining 5.2 MB calendar payload is mostly raw `sources[].envelope.*Evidence` bodies and per-day detail; HTTP contract tests read them, so trimming belongs with M2's data-loading redesign.
- On load the page fetches calendar and records twice, by design: the first-observed terminal attempt republishes to defeat a pre-completion startup snapshot (`client-publication.test.mjs`). Revisit in M2.
- Request timing covers RTT only; RCA, GitHub and attribution reads get the same log in M3.
- Browser evidence: `output/playwright/avm1146/m0-20261104/` (desktop and mobile 14-day view, API timings). The only console errors are the known unset-target 404s listed in `TODOS.md`.

## 7. M1 result (2026-11-04, branch `claude/avm1146-m1-real-data`, cut from M0 @ `6dee0678f`)

Measured against WAL-consistent copies (`VACUUM INTO` from a read-only handle) of the live `metrics.sqlite` / `review.sqlite`; the primary store was never written, and no Sync ran against live Jira.

| Measure | Before M1 (M0) | M1 |
| --- | --- | --- |
| RTT passes, 2026-10-22 → 11-04 | 0 (all 24 untimed) | **23** · 10-22:3 · 10-23:2 · 10-24:4 · 10-27:6 · 10-28:7 · 10-31:1 |
| RTT passes, 2026-10-20 → 11-04 | 0 | **24** (adds BCFR-6485 on 10-21) |
| Same evidence replayed into a fresh store | 0 | identical days and totals, all 24 under `label-history` event IDs |
| Default-ticked Sync sources | 15 (11 legacy files) | 4 live providers; 11 retained files unticked, still registered |
| Attribution owner-answer ledger | permanent `partial` (`ATTRIBUTION_HISTORY_MISSING`) | "AI-close owner answers: 0 owner answers recorded" + setup action; evidence coverage `complete` |
| `QA_PLANS_ROOT` unset | silent "Unavailable" | `serve` prints a WARNING; Feature card shows the setup step |

**Correction to the done-criterion:** the 10-22 → 11-04 window holds 23 passes, not 24. BCFR-6485's label was added 2026-10-20 20:44 New York = 2026-10-21 08:44 Shanghai, so it counts on 10-21. Every day was checked by hand against the changelog label-add instant (+12 h EDT → Shanghai).

What changed:
1. **D1 label clock** (`rtt/verification/legacy-label-fact.mjs`, `label-transitions.mjs`, `instant.mjs`). Applies only to current labels with `ai-fix-confirmation`, no verdict label, no `ai-verify:` line, complete history and comments, and a provable history ID. Event ID `rtt:<site>:<issue>:label-history:<historyId>`; the nearest earlier "Verified fixed…" comment is kept as `trace.supportingComment`. Label conflict, a disagreeing `ai-verify:` line, truncation, after-observation, a removed-then-not-re-added label and malformed history all still leave the issue untimed.
2. **Heal without re-Sync** (`dashboard/rtt/retained.mjs`). The 24 stored records were minted as `rtt:unproven:<digest(observation)>`. They rebind only to that same hash-bound observation; a different digest never binds.
3. **No double count.** The 26 legacy daily-report / audit-supplement copies of the same keys are `identity-unproven` and never selected. If a legacy copy ever proved identity, the existing rule makes the issue `latest-verification-unproven` (held back, not counted twice). Both cases are tested.
4. **Bounded RTT JQL** (`rtt/verification/query.mjs`). Live reads use `… AND updated >= "<Sync start, New York wall time>" ORDER BY created ASC`; the transport allowlist accepts only the full query or that exact bounded form. The live capability descriptor carries `queryPolicy: rtt-updated-since-sync-start/v1` (fingerprint changes, so retrying a pre-M1 RTT attempt reports `RTT_SCOPE_CHANGED`). The **Backfill** checkbox sends `backfill: true` for the full read. Retained replays keep their recorded queries and sealed hashes.
5. **D4** (`attribution/metrics/ledgers.mjs`). The sealed capture keeps the raw missing-index fact; projection reads a never-created answer index as an empty set. A missing entry named by an existing index is still a gap.
6. **Setup surfacing.** `/api/calendar` carries `setup` (the executor's unavailable providers and actions). `/api/sync-catalog` entries carry `defaultSelected` / `reason: RETAINED_FILE`.

Gates: `npx vitest run skills/qa-progress/scripts/test/dashboard skills/qa-progress/scripts/test/rtt`: 216 files / 1497 tests passed. Full `npx vitest run`: 1699 files passed, 1 skipped; 15,648 tests passed, 8 skipped (1485 s). Every step was written test-first (RED, then GREEN).

Evidence: `output/playwright/avm1146/m1-20261104/` (desktop 1440 and mobile 390: top, RTT, Feature setup, attribution ledger, Sync defaults, 10-20 span; DOM JSON; API summary). Console errors are only the known unset-target 404s. Mobile has no horizontal overflow.

Carried forward / known:
- RTT days still read "Unknown gap … N retained" with `COVERAGE_UNPROVEN` and `UNTIMED_POPULATION_MEMBER`. The 26 untimed legacy copies keep the RTT status qualified. Presenting that compactly belongs to M2; surfacing them as to-dos belongs to M4.
- The attribution span stays `partial` until the next Sync, because the last recorded attribution run was `partial` (`NO_USABLE_RECORDS`, caused by the missing-ledger gap at the time). With D4 the next run records success.
- Re-admitting the *identical* pre-M1 RTT evidence file into a store that already holds it is refused (`SOURCE_ID_CONFLICT`: the same source ID now projects new item IDs). A real Sync seals a new file with a new hash, so this only matters for manual re-admission.
- The RTT chart x-axis is still crammed and the card is tall (M2).

## 8. M1b result (2026-11-04, branch `claude/avm1146-m1b-no-unknown-9b17b2`, cut from M1 @ `c3fdba28b`)

Plan: [`m1b-no-unknown-plan.md`](m1b-no-unknown-plan.md). Measured on fresh WAL-consistent `VACUUM INTO` copies of the live `metrics.sqlite` / `review.sqlite` (the primary files were never written: mtimes still 10:32 and Oct 27), served on port 8119. Sync was not pressed; no external read or write ran.

| Measure (10-22 → 11-04 unless noted) | M1 | M1b |
| --- | --- | --- |
| RTT passes | 23 · 10-22:3 10-23:2 10-24:4 10-27:6 10-28:7 10-31:1 | **23**, same days |
| RTT passes, 10-20 → 11-04 | 24 (adds BCFR-6485 on 10-21) | **24**, same days |
| Untimed RTT records | 26 | **0** |
| `identity-unproven` RTT details | 42 (26 records) | **0** |
| RTT day status | every day `unknown` (`UNTIMED_POPULATION_MEMBER` / `COVERAGE_UNPROVEN`) | 10-22 → 11-03 `complete` / `complete-empty`; 11-04 `partial` · "Synced through 09:57" |
| Clock of the selected passes (10-20 → 11-04) | 24 label-add | **24 fix comment, 0 label-add fallbacks** (after the matcher was widened; see below) |
| "Unknown gap" in rendered page text (desktop / mobile) | 15 (one wide-viewport read, M1 code) | **0 / 0** |
| "Unavailable" in rendered page text (desktop / mobile) | 45 (same read) | **0 / 0** (also 0 case-insensitive) |
| Unconfigured areas | grids of unknown days and "Unavailable" panels | one line each: Script outcomes, RCA stages, Feature execution, Candidate quality |

What changed (one commit per plan step, each written test-first):
1. **D5 fix-comment clock** (`ca4abcab1`, widened in the follow-up commit below; `rtt/verification/fix-comment-fact.mjs`). A comment with any text line matching `/^\s*(?:result:\s*)?verified\s+fixed\b/i` is the clock: the newest one at or before a proven label add, otherwise the newest. Trace `{ kind: 'fix-comment', commentId, labelAdd }`. Ties, edits, an unproven comment ID, after-observation, truncation, label conflict and a disagreeing `ai-verify:` line withhold the time. With no fix comment the M1 label-add fact is the fallback.
2. **Heal pre-D5 records** (`b4a88d600`, `dashboard/rtt/retained.mjs`). A record minted under the M1 `label-history` ID of the same observation's label add rebinds to that observation; an ID the observation does not prove stays unbound. (`rtt:unproven:<digest>` healing is unchanged.)
3. **Legacy copies bind to the Jira event** (`e81bc3c8f`, `dashboard/rtt/legacy-binding.mjs`). The copy takes the Jira event's ID, identity and clock plus its own `legacy-copy` proof ref; the issue still counts once. A disagreeing outcome adds `legacy-copy-outcome-conflict`; a competing own clock, no single matching proven Jira event, or a revision read from a retained Jira source stays as before.
4. **D6 day coverage** (`d4c649bfc`, `dashboard/rtt/coverage-claim.mjs`, `calendar/rtt-coverage.mjs`). `coverageForDay` uses it for RTT when no authoritative event-history claim proves the day. States `complete`, `partial`/`SYNCED_THROUGH`, `not-synced`; the removed-labels limit is a footnote on the RTT card. `newYorkWallInstant` (core) reads a bounded query's start back from its JQL.
5. **D3 collapse** (`752e1b760`, `466d61888`, `calendar/area-setup.mjs`, `assets/setup-line.js`). `/api/calendar.setup` gains `script-outcomes`, `rca-stages` and `candidate-quality` steps; each unconfigured area shows exactly one "Not set up · <action>" line, and its per-day sections, trends and panel body are gone (the RCA panel keeps membership).

Differences from the plan, for the owner's review:
- **BCIN-10526 and the widened matcher (owner, 2026-11-04: "Yes, widen matcher").** As first written, D5 accepted only a comment whose *first* line starts with "Verified fixed". BCIN-10526's verification comment (1070944) opens "Hi …, cc … — validation completed on 2026-10-31." Its only fix line, inside a success panel, is a bold "Result:", a green "Pass" status lozenge (no text node, so `commentText` drops it), then "Verified fixed on u6btx …". It therefore fell back to the label-add clock. The rule is now: a comment qualifies when **any** text line matches `/^\s*(?:result:\s*)?verified\s+fixed\b/i`, meaning it starts with "Verified fixed", optionally after a "Result:" label. "Result:" followed by other text, any other label prefix ("Foo: Verified fixed"), a mid-sentence mention and "Verified fixedness" do not qualify. Ties and edits still withhold the time. On a fresh copy all 24 selected passes use the fix-comment clock (0 label-add fallbacks). BCIN-10526 is `rtt:…:481966:comment:1070944` at 2026-10-31 08:36:51 Shanghai, the same day, and totals and days are unchanged. The M1 label-fallback tests now use a "Status: Verified fixed …" line, which does not qualify.
- **Legacy split.** The 26 untimed copies are 16 daily-report+collection records (both revisions carry `metadata.issueId`) and 10 audit-supplement records. Plan §2 said 15 and 11. All 26 match a proven Jira event.
- **Site check on issue-ID matches.** Daily items carry `metadata.issueId` but no `metadata.provider`, so the site comes from the `sourceRef` host (`https://<site>/rest/api/3/issue/<id>`). An issue ID on another site is refused. This is stricter than "by `metadata.issueId`" alone.
- **Bounded window start.** The start is the sealed JQL's New York wall minute (at or before the Sync start; the later instant in the repeated DST hour), not the Sync start itself, because that bound is what the query actually covered. The live reads are pre-M1 full reads, so their window is `(-∞, observedAt)`.
- **Where the D6 claim is made.** It is derived from the hash-bound `rttEvidence` at query time, not written into `projectRttEvidence`'s stored coverage list. Stored reads heal without a Sync, and identical-file re-admission stays stable.
- **Extra wording outside §4's file list, needed for §5 ("no Unavailable on the page").** Zero-denominator PR rates show "—" (the k / n line and "No interval: zero denominator." remain). The record list says "No outcome recorded". The open record says "Not recorded — excluded from timed totals". §4.5 had said that record-detail word stays, but a record is open by default, so it reached the page. RCA membership says "No complete membership read yet".
- **Contract changes in existing tests (intended by D5/D6).** M1 D1 tests now use a fixture whose comment does not start with "Verified fixed" (the fallback path). `current-untimed` expects `CURRENT_LABEL_READ_COMPLETE`. `enumeration` expects a defined span rate, now that complete reads prove their days.

Unchanged and known:
- Attribution stays `partial` until the next real Sync (its last recorded run was `partial`, before D4).
- The RTT span status stays `qualified` while today is "Synced through"; a Sync after midnight Shanghai makes the past range fully complete.
- PR measures still show partial confirmation coverage (0 / 18); owner confirmations are M4.
- Console errors are only the known unset-target `404 /api/targets/rtt-outcomes/2026-10-22` (×2 per load). Mobile has no horizontal overflow.

Gates:
- `npx vitest run skills/qa-progress/scripts/test/dashboard skills/qa-progress/scripts/test/rtt`: 221 files, 1546 passed, 1 skipped; after widening the matcher, with `AVM1146_LIVE_COPY` set, 221 files, 1556 passed, 0 skipped. The skip is the opt-in live-copy test in `legacy-binding.test.mjs`; with `AVM1146_LIVE_COPY=<copy>` it passes: 0 untimed, 0 identity-unproven, same days.
- Full `npx vitest run` at `466d61888`: 1704 files passed, 1 skipped; 15,697 tests passed, 9 skipped (1476 s), exit 0.

Evidence: primary `output/playwright/avm1146/m1b-20261104/` (captured before the matcher was widened, so `m1b-summary.json` still lists BCIN-10526 under `label-history`; the rendered text and every count are unaffected). It holds desktop 1440 and mobile 390 top and full page, the RTT card with its footnote, 10-22, 11-04 "Synced through 09:57", the trends with the four Not set up lines, page text, and `m1b-summary.json` (API numbers, day statuses, clock kinds, setup IDs, word counts, console errors).

## 9. M2 result (2026-11-04, branch `claude/avm1146-m2-layout`, cut from `main` @ `5b2116bb8`)

Measured on fresh WAL-consistent `VACUUM INTO` copies (read-only handle) of the live `metrics.sqlite` / `review.sqlite`, served on port 8119 next to the extracted P05R1 prototype on 8127. The primary files were never written (mtimes still Nov 4 10:32 and Oct 27 17:55). Sync was not pressed, and the evidence run recorded no non-GET request.

| Measure (2026-10-22 → 11-04 unless noted) | M1b | M2 |
| --- | --- | --- |
| RTT passes | 23 · 10-22:3 10-23:2 10-24:4 10-27:6 10-28:7 10-31:1 | **23**, same days |
| RTT passes, 10-20 → 11-04 | 24 (adds 10-21:1) | **24**, same days; 0 untimed |
| Sync panel on the main surface | 15 checkboxes, attempt UUID, "revision 7", "3/3 source outcomes persisted. Durable receipts recovered" | one line: **"Synced 09:57 · 14/15 OK · 1 needs attention"**, plus a closed **Sources** drawer |
| Page height, desktop 1440 | ~32,950 px | **5,825 px** (mobile 390: 12,578 px) |
| Per-day grid (14 day groups of area cards and zero facts) | yes | **none**: one evidence table, 14 day groups, 77 rows (23 RTT) |
| RTT trend x-axis | 14 run-together labels | **5 ticks**: 10-22 · 10-25 · 10-28 · 10-31 · 11-04 |
| Main-surface words "Unknown gap" / "Unavailable" / "persisted" / "durable receipt(s)" / "revision N" / UUIDs / "gap" or "unknown" on a chart | 0 / 0 / 1 / 1 / 342 / 4 / 0 (M1b's saved desktop page text) | **0 / 0 / 0 / 0 / 0 / 0 / 0** (desktop, mobile, and the single-day view) |
| Unavailable areas | one line each | one line each (Script outcomes, RCA stages, Feature execution in their KPI cards; candidate quality in its panel) |
| `/api/calendar` 14 days | 4.69 MB (sources 1.08 MB) | **3.69 MB** (sources 84 KB), ~0.9 s |
| Startup API reads | calendar ×2, records ×2 | **calendar ×1, records ×1**, both after the first attempts list |

What changed (one commit per step, each written test-first; RED was shown either on the step's own run or on the previous commit in a detached worktree):
1. **Compact Sync bar** (`3d66d593f`; `assets/sync/summary.js`). `statusLine` reads the latest attempt: its own `finishedAt` in Shanghai time (prefixed with `MM-DD` when not today, "Sync finished" when it has no clock), succeeded plus carried-over successes over the total, and failed/partial/interrupted as "need attention". Superseded sources are left out of the count. While an attempt runs, the line reads "Syncing · k/n sources done". The line is a toggle (`aria-expanded`, `aria-controls`) for a drawer that holds the source choices, Backfill, attempt history, Retry and receipts. `sourceLabel` names providers ("Jira · RTT verification", "GitHub · automation PRs") and legacy files ("Legacy file · daily report Oct 26 · package", "Legacy file · RCA candidates pilot Oct 26 · part a"). The raw ID stays as the tooltip and as a receipt footnote. An unknown ID is shown as written. A failed request opens the drawer so its message is visible.
2. **Four KPI cards** (`68849f50e`; `assets/layout/kpi.js`). Both modes open with one card per visible area. RTT shows the qualifying-issue count, "23 passed / 23 verified", a sparkline, the effective-dated target (or "Target unset", or "Target changed in range · no overall verdict") and "13/14 days complete" (the day's label for a single day). An unset-up area is a card that holds its one Not set up line. The trend grid no longer holds Not set up cards.
3. **Trend charts** (`d0d186478`; `assets/layout/trend-chart.js`). One shared daily line chart serves RTT, RCA stages, Feature, candidate precision and attribution M12. It shows at most seven `MM-DD` ticks (always the first and last day, never two neighbours) and a max/0 scale. A day whose coverage is not `complete`, `complete-empty` or `partial` breaks the line and gets a faint band with a tooltip. The old `gap` and `unknown` words are gone. RCA keeps its `rca-slot` / `rca-gap` / `rca-segment` selectors.
4. **Evidence table** (`def03da49`; `assets/layout/evidence-table.js`). The columns are Key, Area, Outcome, Clock ("Fix comment · 09:57", "Merged · 11:50", "Created · 09:29"), Included, Review and Trace. Each day is one `tbody` whose header carries its coverage label and record count. The day's RTT qualification (reasons, history, exclusions) sits behind one "Day coverage and exclusions" disclosure. RTT rows are the events the day counts, one row per Jira event (legacy copies folded). PR rows read "Awaiting owner confirmation". Attribution rows read "Counted in M12" only when `involved`, otherwise "Not counted · no AI signal". The per-area `dayHtml` grids are deleted. Page order now follows P05R1. The long per-area panels and retained sources fold into one closed **Area detail** section, the twelve visibility checkboxes into a **Show** menu, and the record list scrolls beside its detail.
5. **Payload and startup** (`d8eb5f5b2`; `calendar/public-sources.mjs`, `assets/startup.js`). `/api/calendar` drops every `envelope.*Evidence` body and lists the omitted keys in `envelope.omittedBodies`. Setup is still derived from the full envelopes, and the originals stay byte-exact behind `/api/evidence`. On startup the calendar and record list wait for the Sync controller's first attempts list, for at most 600 ms. Attempts already finished in that list are inside the snapshot, so they are not republished. A consumer that loaded earlier, or a list slower than the bound, still gets the republish, so the race guard in `client-publication.test.mjs` still means something. A new `startup-load.test.mjs` pins one read each and a later publication when a running Sync finishes.
6. **Follow-up found by the live check** (`8fa57a2ce`). "revision N" appeared 341 times on the main surface, once on each record-list row and once in the open record's header. List rows drop it. The open record keeps "Saved revision N" under a closed "Record facts" disclosure.

Differences from the plan, for the owner's review:
- **KPI cards in the multi-day view.** P05R1 shows cards only for a single day and trends only for a range. M2 shows the four cards in both, as §2's target sketch has them above the trend. The side-by-side capture shows this difference.
- **Installed Script/RCA/Feature cards keep their M1b bodies.** The generic KPI card (value, ratio, sparkline, target) is wired for RTT, the only installed area on live data. Script outcomes, RCA stages and Feature execution keep their existing cards when installed. Today each of them is a Not set up line. Moving them onto `kpi.js` is small once a producer exists.
- **Contract changes in existing tests (intended):** `not-set-up` (lines move from `#trends` to `#overview`), `rca/view` (a day's contributors are evidence-table rows), `feature-execution/view` and several fixtures (they load the new scripts), `attribution-http` (it reads the native answer from `/api/evidence` and the store), `client-publication` "batches…" (no second publication on startup), `record-view-missing-values` and `record-ui-identity-transport` (where the revision now appears).
- **Remaining calendar weight.** 3.69 MB is still mostly `rtt.selectedIssues` (0.71 MB, part of the `qa-progress-rtt-range/v1` projection contract and not read by the page), `pr.details` (0.81 MB) and `attribution.days[].rows` / unjoined answers (0.57 MB). The 1 MB goal from M0 needs per-record detail on demand (`/api/records/:id`), which fits with M3's trace panel.
- **Record review panel.** It stays on the main surface beneath the table (P05R1's "Selected evidence"). Its first record is still the first admitted record (a legacy BCFR-6485 copy), not the first table row. Opening the record from the table's Review button is the M3/M4 path.

Gates:
- `npx vitest run skills/qa-progress/scripts/test/dashboard skills/qa-progress/scripts/test/rtt`: 229 files, 1621 passed, 1 skipped (the opt-in live-copy test).
- Full `npx vitest run` at `8fa57a2ce`: 1712 files passed, 1 skipped; 15,772 tests passed, 9 skipped (1484 s), exit 0.

Evidence: primary `output/playwright/avm1146/m2-20261104/` holds desktop 1440 and mobile 390 captures (top, full page, KPI cards for 10-22 and 10-20, trends, the 10-27 evidence group, the Sync drawer open, single-day 10-27), page text, P05R1 range and single-day full pages, `m2-side-by-side-desktop-1440.png` / `-mobile-390.png`, and `m2-summary.json` (DOM facts, word counts, startup requests, payload sizes, RTT days). The only console errors are the known unset-target `404 /api/targets/rtt-outcomes/<date>`, one per page load (three loads per viewport). Neither width has horizontal overflow.

## 10. M3 result (2026-11-04, branch `claude/avm1146-m3-trace-d57834`, cut from `main` @ `f976bc26c`)

Measured on fresh WAL-consistent `VACUUM INTO` copies (read-only handle) of the live `metrics.sqlite` / `review.sqlite`, served on port 8119. The primary files were never written (mtimes still Nov 4 10:32 and Oct 27 17:55). Sync was not pressed; the evidence run recorded no non-GET request, and no external read ran.

| Question the owner could not answer before | Where the page answers it now (live copy, 2026-10-22 → 11-04) |
| --- | --- |
| What JQL does RTT run, and how many pages came back? | Sync drawer → source → **Trace**: three JQLs with fields, page size 100, pages, issues, "reached / did not reach the last page", **Copy JQL** and **Open in Jira** |
| Why did attempt `3361c0b0` take 6 minutes and end partial? | Its RTT trace: read 09:50:54 → 09:56:50 (5 min 56 s); `ai-verify-pass` **Failed · READ_FAILURE, 0 pages**, request 1 of 3 failed with no HTTP status ("usually a network error or a timeout"); the other two queries complete. Attribution in the same attempt: `ai-labels` failed the same way, `ai-label-candidates` complete (1 page, 25 issues) |
| Which comment set BCIN-10526's time, and why that one? | Evidence row → **Trace**: comment 1070944, 10-31 08:36:51 Shanghai, rule D5, matched line "Result: Verified fixed on u6btx …", outcome Passed from label `ai-fix-confirmation`, 1 fix comment of 7 comments (complete), label added by changelog 3702535 about five seconds later, found by `ai-verify-pass` (copyable JQL), raw = effective = Passed, no corrections |
| Why is a row not counted? | **"Why is this excluded?"** filter: All 77 · Counted 44 · Not counted 33 = "no AI signal" 15 + "Awaiting owner confirmation" 18, each with its reason in words. Counted shows 23 RTT rows, matching the KPI "23 passed / 23 verified" |
| What does a gap code mean? | Every code in a trace is followed by its meaning; the glossary covers every code on the live copy, every RTT event qualification and every source-run reason (80 tested) |

All 66 selected RTT events on the copy (10-20 → 11-04, all retained attempts) resolve through `/api/record-trace` with a matched fix line, about 11 ms each. `/api/source-trace` answers in 2–3 ms.

What changed (one commit per step, each written test-first, RED shown before the change):
1. **Request timing everywhere** (`3377801a8`; `dashboard/sync/request-log.mjs`). One wrapper records `{index, method, path, startedMs, durationMs, ok, status, code}` per provider request. RCA (`rca/candidate-sync.mjs`), attribution (`quality/attribution-acquire.mjs`) and GitHub (`pr-measures/evidence.mjs`, search pages and `pulls/<n>` details) now put `requestLog` and `requestSummary` in their receipts, as RTT already did. Timings stay out of the sealed evidence.
2. **`GET /api/source-trace`** (`4e9acd497`; `trace/source-trace.mjs`, `trace/source-queries.mjs`, `trace/http.mjs`). A pure `sourceTrace` flattens each adapter's sealed search outcome (RTT `sources[].search`, attribution `reads[].search`, RCA snapshot `source.query` + `coverage`, GitHub receipt `acquisition`) into one query list, adds the captured range (with Backfill), the request list (timed from `requestLog`, or the sealed request paths marked untimed for reads made before M0), and the why-list. Sealed bytes are re-verified by SHA-256.
3. **`GET /api/record-trace`** (`caa8e92a9`, `8f7f763f4`; `trace/record-trace.mjs`, `trace/comment-trace.mjs`). Reads one RTT event back from its sealed observation, found by retained-evidence ID (never a client path).
4. **Page** (`7df0a77c3`, `648beea7b`; `assets/trace/{glossary,format,record-trace,source-trace,exclusion-filter,controller}.js`, `trace.css`). Row and source traces render what the client knows at once and fetch the rest when opened, once. Sync reasons read in words first. The RTT-range panel in Area detail is unchanged.
5. **Mobile fixes found by the evidence run** (`e4ef6879f`). The 650 px row grid overrode `[hidden]`, so the filter hid nothing on mobile; and a `vw`-based min-width on an open trace widened the mobile layout viewport from 390 to 671 px.

Differences from the plan, for the owner's review:
- **Pre-M0 reads have no timings.** Every attempt in the live store ran before M0, so their request lists show method, path and failure from the sealed log and say "not timed". The next Sync of any provider records milliseconds. GitHub and attribution captures keep no sealed request list, so their pre-M3 reads show "No per-request log was kept".
- **"Comment chosen for the outcome."** For a legacy `ai-fix-confirmation` pass (all 24 live issues) the outcome comes from the label, and the trace says so; for an `ai-verify:` comment the same comment carries clock and outcome, and the trace shows that line.
- **Comment author** is not shown: the sealed observation keeps no author (it is sanitized at capture).
- **Record trace is RTT-deep, PR/attribution-shallow.** PR rows show the PR link, suggestion, confirmation state and read state; attribution rows show the issue link and labels. Their sealed evidence was already explained by the source trace, and their confirmation work is M4.
- **Calendar payload unchanged** (still ~3.7 MB). Traces are read on demand rather than added to `/api/calendar`; per-record detail on demand for the existing payload remains a later trim.

Gates:
- `npx vitest run skills/qa-progress/scripts/test/dashboard skills/qa-progress/scripts/test/rtt` at `e4ef6879f`: 242 files, 1753 passed, 1 skipped (the opt-in live-copy test).
- Full `npx vitest run` at `648beea7b`: 1725 files passed, 1 skipped; 15,904 tests passed, 9 skipped (1525 s), exit 0. The only later commit (`e4ef6879f`) changes CSS alone; the focused gate above ran after it.

Evidence: primary `output/playwright/avm1146/m3-20261104/` holds, for desktop 1440 and mobile 390: the evidence table with the filter, the BCIN-10526 record trace, a PR record trace, the filter on "Awaiting owner confirmation", the RTT and attribution source traces of attempt `3361c0b0`, the full page, page text, and `m3-summary.json` (filter counts, copied JQL, trace text, overflow, non-GET requests, console errors). Copy JQL put `labels in (ai-verify-pass, ai-fix-confirmation) ORDER BY created ASC` on the clipboard in both. The only console error is the known unset-target `404 /api/targets/rtt-outcomes/<date>`. Neither width has horizontal overflow, with every trace open.

## 11. M4 result (2026-11-04, branch `claude/avm1146-m4-queue-b3dd5a`, cut from `main` @ `ee8d93d6e`)

Measured on fresh WAL-consistent `VACUUM INTO` copies (read-only handle) of the live `metrics.sqlite` / `review.sqlite`, served on port 8119. The primary files were never written (mtimes still Nov 4 10:32 and Oct 27 17:55). Sync was not pressed; the only non-GET requests in the evidence run were the owner actions under test (`POST /api/pr-confirmations` ×2, `POST /api/targets` ×1), all against the copy. No Jira, GitHub or progress-ledger write exists on this path.

| View on the live copy | Queue | Rows and actions |
| --- | --- | --- |
| 2026-10-29 → 11-04 | **8** | 5 merged PRs (#25337, #25357, #25362, #25373, #25390), each **Confirm** · 2 AI-label answers (BCFR-6718 miss check, BCIN-10455 unjoined answer), **Open trace** · RTT target unset, **Set target** |
| 2026-10-22 → 11-04 | **35** | 18 merged PRs (**Confirm**) · 16 AI-label answers (**Open trace**) · RTT target (**Set target**) |
| 2026-10-20 → 11-04 | 42 | 21 PRs · 20 AI-label answers · RTT target |

Untimed RTT records: **0** on the copy (M1b timed all 24), so the untimed group is absent; the group, its Open trace action and the label/comment-conflict group are covered by tests. Candidate verdicts and stale corrections are 0 on the copy (Feature evidence not set up; no corrections saved).

Resolving rows on the copy (desktop 1440 first, then mobile 390):

| Action | Before | After |
| --- | --- | --- |
| Confirm #25337 (desktop) | queue 8 · "Confirmation coverage: 0 of 5" · `/api/calendar` `confirmationCoverage` 0/5 · evidence row "Awaiting owner confirmation" | queue 7 · "1 of 5" · 1/5 (rate 0.2) · row **Counted** |
| Set RTT target 20 from 10-29 (desktop) | queue 7 · RTT card "Target unset" | queue 6 · RTT card **"Target 20"** |
| Confirm #25357 (mobile) | queue 6 · "1 of 5" | queue 5 · **"2 of 5"** (rate 0.4) · row Counted |

What changed (one commit per step, each written test-first, RED shown before the change):
1. **Queue builder** (`b0a63d3dd`; `queue/{build,records,answers,targets,corrections}.mjs`). Pure `confirmationQueue(body)` → `{schema, total, groups[{kind, label, count, items, note?}]}` in a fixed order: untimed, label-conflict, pr-confirmation, candidate-verdict, attribution-answer, unset-target, stale-correction. The calendar body gains `corrections` (records whose `conflict.active`, i.e. the raw source value changed after the correction).
2. **PR owner answer** (`c922c58ac`, `76bc06b15`; `confirmations/{schema,validate,store,http}.mjs`, `pr-measures/local-confirmation.mjs`). `POST /api/pr-confirmations` saves one answer per merged PR in two additive `metrics.sqlite` tables, following the target store: mutation-ID replay, `MUTATION_ID_CONFLICT`, CAS `STALE_REVISION`, fault rollback. The server refuses facts that are not the PR's current confirmable facts (`409 STALE_FACTS`, checked through the same `qualifiedPr` path the calendar uses). `projectPrRange` joins the answer while its digest matches; `/api/calendar` carries `queue`.
3. **Page** (`88f8b67be`, `e3c7cd819`; `assets/queue/{forms,view,api,controller}.js`, `queue.css`). "Needs your confirmation (N)" sits between the trends and the evidence table; each group is one line with its count, opening to its rows. Confirm is an inline form prefilled from the suggestion (kind, human assisted, TC counts); Set target is an inline value/effective-date/reason form; Correct opens the record review panel; Open trace reuses the M3 record trace (its summary label is now a parameter). After a save the calendar reloads, so the counts, the PR coverage note and the KPI card follow. A refused save is explained in words and the row stays.
4. **Docs** (`baa58be04`): `references/dashboard.md` describes the queue and the route.

Decisions taken in M4, for the owner's review:
- **D7 — Confirming a PR in the dashboard is a local owner answer, not a ledger write.** It lives in `metrics.sqlite` (`pr_owner_confirmations`), bound to the PR's current facts digest; when the facts change it reads `stale` and the PR returns to the queue with "confirm again". A synced progress-ledger answer that is confirmed for the same facts wins over it. It does not require `QA_PROGRESS_APPROVED_REVIEWER`: like record corrections and targets, it is an owner action through the loopback, origin-checked dashboard. The confirmation detail carries `source: dashboard` and `basis: dashboard-owner`, so it is never mistaken for a ledger answer. If the owner prefers that only ledger answers count, the overlay is one call in `projectPrRange` to remove.
- **D8 — AI-label (attribution) answers stay read-only in the queue.** The answer path (`qa-progress confirm-batch` / `confirm`) can write Jira labels, which this milestone must not do, and a local-only answer would let M12 disagree with Jira. Those rows offer Open trace, and the group note gives the ledger action.
- **Untimed records and label/comment conflicts offer Open trace only.** Event time and identity cannot be corrected (spec), so the trace explaining the gap is the one useful action.
- **Unset target** = an installed area whose metric has no target anywhere in the view; the form defaults the effective date to the view start. Areas that are "Not set up" are not asked for targets.
- Schema `user_version` stays 5: the two tables are additive (`CREATE TABLE IF NOT EXISTS`), and older code ignores them.

Known and carried forward:
- The page's known unset-target `404 /api/targets/rtt-outcomes/<date>` console error remains for views that start before a target's effective date.
- The queue does not yet list Feature execution exclusions or PRs whose membership is uncertain (`pr.membershipUncertain`); neither has an owner action today.
- `assets-http.test.mjs` (assets served and page order) was written after the wiring it checks, so it never showed RED; the page-level `page.test.mjs` did.

Gates:
- `npx vitest run skills/qa-progress/scripts/test/dashboard skills/qa-progress/scripts/test/rtt` at `baa58be04`: 249 files, 1790 passed, 1 skipped (the opt-in live-copy test).
- Full `npx vitest run` at `baa58be04`: 1732 files passed, 1 skipped; 15,941 tests passed, 9 skipped (1503 s), exit 0. The only later commit adds this section (docs only).

Evidence: primary `output/playwright/avm1146/m4-20261104/` holds, for desktop 1440 and mobile 390: the week queue collapsed and expanded, the 14-day queue, an AI-label Open trace, the Confirm form, the queue after the PR was confirmed, the full page and page text, and `<viewport>-summary.json` (queue groups and row actions, coverage before and after, the evidence row's counted flag, non-GET requests, console errors, overflow). Desktop also has the Set target form and the RTT card after the target was saved. The script that produced them is `m4-evidence-script.mjs`. Neither width has horizontal overflow.

## 12. M5 result (2026-11-04, branch `claude/avm1146-m5-calendar-e1f416`, cut from `main` @ `7e8878de1`)

Measured on fresh WAL-consistent `VACUUM INTO` copies (read-only handle) of the live `metrics.sqlite` / `review.sqlite`, served on port 8121. The primary files were never written (mtimes still Nov 4 10:32 and Oct 27 17:55). Sync was not pressed, and the evidence run recorded no non-GET request. The run used real Playwright clicks and key presses.

| Task on the live copy (today = 2026-11-04 Shanghai) | Before M5 | M5, desktop 1440 and mobile 390 |
| --- | --- | --- |
| Today → last 14 days → one day in that range | Edit four native fields (Start, End, each a date picker), no presets, no drill | **2 clicks**: **Last 14** (2026-10-22 → 11-04, 23 RTT passes) → day header **2026-10-27** (6 passes). Also 2 clicks through the RTT trend point **2026-10-28** (7 passes) |
| Return to the range | Re-type both dates | **↩ Back to 2026-10-22 → 11-04 · 14 days** (1 click), or the browser's Back |
| Previous / next period | none | **◀** gives 2026-10-08 → 10-21 ("Previous 14 days"); **▶** returns, and is disabled at today |
| Pick a range with the keyboard only | native fields | Enter on the view control opens the popover on 11-04. Up, Home, Enter, End, Left, Left, Enter commits **2026-10-26 → 10-30**. Focus returns to the control |
| Change the Sync range | two more native fields | its own popover: 10-22 then 11-03. **0 calendar reads**, view dates unchanged, no Sync request |
| Old URL `?start=2026-10-22&end=2026-11-04&syncStart=2026-10-29&syncEnd=2026-11-04` | works | works unchanged. "Last 14" shows as active |

What changed (one commit per step, each written test-first; RED was shown before each change):
1. **Range model** (`ab8cee8a0`; `assets/range/model.js`). Pure Shanghai-day arithmetic: inclusive length, quick ranges (Today, Last 7, Last 14, This month = the 1st to today), the active quick range, ◀ ▶ shift, the two-click pick, a Monday-first month grid and range labels ("2026-10-22 → 11-04 · 14 days"). `today` is always passed in.
2. **Popover** (`4b1b9fd90`; `assets/range/{grid,popover}.js`). A non-modal `role="dialog"` with two `role="grid"` months: the month before the range end, and the end month. It uses a roving `tabindex`. Arrows move a day or a week, Home/End move to the ends of the week, Page Up/Down move a month (with Shift, a year), Enter or Space picks, and Escape, Close or an outside click cancels. After the start is picked, the range under the pointer is previewed. Days after today are disabled. Selection classes are repainted in place, so hovering never rebuilds the grid.
3. **Page wiring** (`cf5eac937`; `assets/range/controller.js`, `range.css`, `dashboard.js`, `index.html`, `server.mjs`). The four `type="date"` inputs become hidden carriers (`#start`, `#end`, `#syncStart`, `#syncEnd`), so the Sync controller and every existing consumer read the same fields. The controls send `qa-range-request`. `dashboard.js` owns the state and the URL, and announces `qa-range-applied`. A view change pushes a history entry; Sync dates and visibility replace the current one. `popstate` restores the state and reloads.
4. **Drill** (`225499fac`; `assets/range/drill.js`, `layout/trend-chart.js`, `layout/evidence-table.js`). In a multi-day view, each trend day is a `role="button"` with `tabindex="0"`, "Show only <date>: <tooltip>", and a full-height transparent hit column, so a 3.5 px point is not the target. The chart's role becomes `group`. Each evidence day header becomes a button. A drill keeps `drilledFrom` in the history entry, and the page shows "Back to <range>". A single-day view has no drill targets.
5. **Fixes found by the evidence run** (`c564f2eed`, `0e0583cc1`). After a drill from a day header far down the page, the mobile viewport was left at the bottom of the shorter page, and the re-rendered header dropped focus. The view bar now scrolls into view and focus moves to the view control, also after Back. Inside the dark Sync bar, the popover's day buttons inherited `.sync-bar button` styling (dark filled squares). The popover rules now win, checked by computed style in both viewports.
6. **Docs** (`cc50a1959`). `references/dashboard.md` describes the range controls, the drill and the history behaviour.

Decisions taken in M5, for the owner's review:
- **D9 — Month views step by month; ▶ never passes today.** "This month" is the 1st through today, since future days hold no evidence. When the view is a calendar month (or this month so far), ◀ ▶ step a whole calendar month: 11-01 → 11-04 ◀ gives 10-01 → 10-31, not four days back. Any other view moves by its own length. A step forward that would pass today lands on a view of the same length ending today. A single day is always stepped by a day, including Today on the 1st.
- **D10 — Days after today are disabled in both popovers.** The old native inputs accepted any date. The server still validates and accepts what it accepted before; only the picker refuses the future.
- **D11 — A view change is a history entry.** Back undoes a quick range, an arrow or a drill. Sync dates and visibility replace the entry. The "Back to <range>" button comes from the history entry, not from the URL, so a shared drilled URL opens as a plain single day. No new URL parameters were added, and the six existing ones are unchanged.
- **Weeks start on Monday** in the popover (Asia/Shanghai convention).
- **Contract change in an existing test (intended, D2):** `calendar/ui-shell.test.mjs` asserted the Oct 27 rule "exactly four `input[type="date"]`". It now asserts no date inputs, the four hidden carriers and the range buttons. The guard against the retired `period`/`date`/`#previous`/`#next` controls is kept, and the new controls use other names (`#view-prev`, `#view-next`, `data-quick`). `calendar/ui-fixture.mjs` now loads the range scripts, so every calendar UI test runs with the new controls in place.
- `range/assets-http.test.mjs` (every asset the page references is served, with the range scripts in order) was written after the wiring. It was shown RED against the previous commit in a detached worktree.

Known and carried forward:
- The known unset-target `404 /api/targets/rtt-outcomes/<date>` console error remains, once per view whose start has no target (12 per evidence run, 6 distinct dates).
- Each trend day is its own tab stop (14 per chart in a 14-day view). Every day header is also a button, so a roving-focus chart is optional polish.

Gates:
- `npx vitest run skills/qa-progress/scripts/test/dashboard skills/qa-progress/scripts/test/rtt` at `cc50a1959` and again at `d39540a28`: 254 files, 1834 passed, 1 skipped (the opt-in live-copy test).
- Full `npx vitest run` started at `cc50a1959`: 1737 files passed, 1 skipped; 15,985 tests passed, 9 skipped (1506 s), exit 0. During the run, `d39540a28` was committed: a behaviour-preserving refactor of `layout/trend-chart.js` that builds each day's drill target once. Tests that loaded the file late in the run may have used the new version. The focused gate above and the chart, range, RCA, quality and feature tests (49 files) pass on it. The only other later commit adds this section (docs only).

Evidence: primary `output/playwright/avm1146/m5-20261104/` holds, for desktop 1440 and mobile 390: today, Last 14, the day opened from a day header, Back to the range, the trend before the drill and the day opened from it, the previous 14 days, the view popover open, the keyboard pick, the Sync popover open and the Sync range set, the old URL, the full page and page text. It also holds `<viewport>-summary.json` (every step's URL, label, pressed quick range, arrow labels, Back text, click count, overflow, calendar reads, failed responses, non-GET requests and the Sync popover's computed colours) and the script `m5-evidence-script.mjs`. Neither width has horizontal overflow at any step.

## 13. Closing summary — M0 to M5

The owner's complaint was that the dashboard was slow, empty after Sync, unreadable, unexplainable, and clumsy to filter by date. Each milestone answered one part. All were measured on copies of the live store, and none wrote to Jira, GitHub or the primary databases.

| Milestone | PR | What the owner gets |
| --- | --- | --- |
| M0 speed | #1179 | Calendar compute 8.7 s → 0.87 s, payload 34.7 MB → 5.2 MB. Sync runs off the HTTP loop and a second Sync is refused (409). The 30 red tests (which were reading live Jira) are fixed |
| M1 / M1b real data | #1180 | RTT shows 24 timed passes. The event time is the label-add changelog time (D1). The JQL is bounded by the Sync range, with Backfill kept. A missing attribution ledger reads as "0 answers recorded" (D4). The legacy sources are unticked |
| M2 layout | #1181 | P05R1 layout: a one-line Sync status with a Sources drawer, four KPI cards, readable trend axes, one evidence table. Page height 32,950 → 5,825 px. No UUIDs, "revision N" or "gap" words on the main surface |
| M3 trace | #1182 | Every number and exclusion is explained in the UI: source queries and pages, the timed request list, per-record clock and outcome comments, reason codes in words, and the "Why is this excluded?" filter |
| M4 queue | #1183 | "Needs your confirmation": merged PRs to confirm (local owner answer, D7), AI-label answers (read-only, D8), unset targets. KPIs follow each answer |
| M5 calendar | this PR | One range control per range, quick ranges, ◀ ▶ (D2, D9), drill to a day with Back (D11). Today → last 14 → one day takes 2 clicks on desktop and mobile |

Open decisions for the owner (each is reversible in a small change):
- **D7** PR confirmations made in the dashboard are local owner answers in `metrics.sqlite`, not progress-ledger writes.
- **D8** AI-label answers stay read-only in the queue, because the answer path writes Jira labels.
- **D9** month-wise ◀ ▶ on month views; ▶ never passes today. **D10** future days are disabled in the pickers. **D11** view changes are browser-history entries.
- **M2 KPI cards in the multi-day view** (P05R1 shows them only for a single day; §2's sketch shows them for both).

Still open (not faked, out of this redesign's scope or carried):
- Script fix (#1119) and RCA stage events have no producer and stay "Not set up". Feature execution needs `QA_PLANS_ROOT`.
- `/api/calendar` is ~3.7 MB for 14 days, above M0's 1 MB goal. The rest needs per-record detail on demand.
- The unset-target 404 console error remains (`TODOS.md`).
- Reads made before M0 carry no per-request timings. The next Sync of each provider records them.
- The queue does not list Feature execution exclusions or PRs with uncertain membership; neither has an owner action yet.
