# Plan: QE lens, Latest Status modal, Assign identity, ownership ranking

## Context (required)

User review of T15 on http://127.0.0.1:4319/ asked for three things: Latest Status in a pop-out, a filter for “tickets I need / I already touched”, and a real explanation of the scores (they are inaccurate).

Grill (2026-08-15) settled that the filter is **not** recorded-operator “me” and **not** “AI proposed vs already processed.” It is a **QE person lens**. T15 scores were one LLM pass over summary + CSS display names, with no Meeting Note ownership table and no 0.90/0.85 gate. They will be replaced.

Facts on disk today:

- Latest Status is Jira `customfield_10050`. Rendered inline in `static/render-live.mjs` (status cell). About 3/25 Live rows have text.
- Masthead **Recorded operator** (`static/render-shell.mjs`) is required before Assign (`assignControls` disables when `!operator`).
- Processing filter already has roster-comment / unseen. No QE-person filter.
- T15 proposals live on `runtime/hours/run-2026-08-15T15/projection.json`. All 17 are `human_review_required` / `below_threshold`.
- Stage 4 sealed universe is exactly 12 names in `CANDIDATE_ORDER` / `OWNER_UNIVERSE`. **`nwang` is not in it.**
- Ning Wang Jira account resolved as `5c044c2fd8fae3561c1966c0` (`nwang@microstrategy.com`). Confirm on first eyeball.
- Min (`miyan`, `557058:5adfb8b4-…`): Stage 4 processor ledger has only `BCDA-10857` (escalated grid). **Jira assignee history** is iOS Library / iOS 27 popover / Liquid Glass / Search box / Map / Prompt / RSD — matches Meeting Note Min (iOS, Cache, SelectorGUI, PromptGUI, BI Web, Panel Stack). Use that, do not invent more from one ledger row.
- Meeting Note: https://microstrategy.atlassian.net/wiki/spaces/CQT/pages/4877648545/Meeting+Note

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Latest Status chrome | Link only when text exists; click opens a page modal with the full Latest Status. No link and no “—” when empty | Keep inline dump; or link to Jira | Low |
| Recorded operator masthead | **Remove** from the top corner | Keep as Assign identity | Medium: Assign and browser tests today depend on it |
| QE filter | **One** new dropdown in the filter row, labeled **QE**, values `All` + live roster names. There is no second “current assignee” dropdown. Inclusion is **OR**: show the row if **any** of (1) proposed QE, (2) Jira Current assignee, (3) rostered QE commenter equals the selected person. A ticket that only matches (3) still appears. Sort among matches: proposed-first, then current-assignee, then comment-only, then updated, then priority | Multi-select; AND of the three rules | Low |
| Current assignee **column** | **No change.** Keep today’s cell. If Jira assignee is null, show it as null / Unassigned as now. Do not write a QE name, CSS→QE map, or proposal into that column | Replace CSS names with mapped QE; or hide the column | None — we do not touch the column |
| Rule (2) in the **QE** filter only | Same existing field, read-only for matching: `currentAssignee.accountId` == selected QE. Not a dropdown. Today no Live row matches (CSS accounts). After Assign to a roster QE, that row can match rule (2) without the column’s renderer changing | Treat Xiaoning/Mengyuan/Nshen as Yaoli for this rule | Low. CSS→QE stays **ranker-only** |
| Assign identity | Assign click opens a **modal**: Acting as (last-used in localStorage, not in the corner), Assign to (defaults to proposal), required reason + optional note. Identity frozen on the command | Reuse masthead; or QE filter = actor | Medium: Stage 6 command shape already has `recordedOperator` — keep the field, change only how it is collected |
| Assignment reason | New codes + optional note, **required**, shown on the row, written to the command **and** an append-only outcomes journal for later auto-assign training | Today’s override list only | Low |
| `nwang` on roster (Q14 C) | **Live successor roster** (12 + `nwang`) for filter / rank / Assign / ingest `processedBy`. **Do not** edit sealed Stage 4 `OWNER_UNIVERSE` / `CANDIDATE_ORDER` (those stay 12 for historical gates) | Rewrite the 12-person universe and re-seal Stage 4 | High if we touch Stage 4 seals; low if live-only |
| Ranker | Deterministic: Meeting Note domain table + CSS→QE map + Stage 4 history. Score &lt; 0.60 → `lizhu` with reason `below_60_unmapped`. Still no `accepted` without 0.90 and 0.85. No auto-assign | Another LLM vibe pass | Medium to swap the scorer later |
| Show new scores | Put them on :4319 immediately (Q17 A) | Review table first | Low |

## Assumptions & open questions (required)

- Assumed Ning Wang `5c044c2fd8fae3561c1966c0` is `nwang`. Wrong id is a one-line fix before Stage 4 live roster is approved.
- Assumed `bxu` = Xu Bin / Jason with the domains you listed (Report, Android Library partial, Android Mobile, iOS RWD widgets/GM, Application/Content group).
- Assumed `miyan` = Min from Meeting Note + the iOS/Library assignee set above.
- Open: unmapped CSS (Jing Sun, Jian Li, Junjuan Qian, Sergio, Yixin Yang, Mingkang Fan, Mengru Gao) stay in the &lt;60% → `lizhu` bucket until you name owners.
- Open: journal view already has an operator filter; after masthead removal it filters command actor, not a global identity.

## Out of scope (required)

- Auto-assign. Outcomes journal is training input only.
- Rewriting sealed Stage 4 `OWNER_UNIVERSE`, frozen evaluation, or `promoted.json` (`11d7a013`).
- Teams / Feishu.
- Changing the **Current assignee** column (layout, labels, CSS→QE overlay, or forcing a QE name). It stays as Jira returns it, including null.
- Counting unscheduled-not-support-only rows on the Stage 3 **AI proposed** / **Needs Human review** cards (still `inTriage` only). Review lives in the AI proposal column + QE filter.
- Expanding Live to all 144 customer defects.

---

## Stages (required for multi-stage work)

**Integration branch:** `codex/customer-defect-triage-s7-surface` — keep this worktree.

### Stage 1 — Latest Status modal

**Milestone:** Live rows with Latest Status text show a “Latest status” link; the modal shows that text; rows without text have no link and no “—”.

**Branch:** `codex/customer-defect-triage-s7-surface` (continue; no new Stage-4 seal)

**Files touched:** `static/render-live.mjs`, `static/app.js`, `static/components.css`, `scripts/test/view/page-state.test.mjs`

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Modal link only when text exists | `npx vitest run skills/customer-defect-triage/scripts/test/view/page-state.test.mjs` | Exit 0; fixture with status has `data-latest-status`; empty fixture has neither the link nor a lone `—` in that slot |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Live Latest Status | http://127.0.0.1:4319/ — `BCDA-10857` (has text) vs `BCFR-5960` (empty) | `BCDA-10857` opens a modal with the Latest Status paragraph; `BCFR-5960` has no Latest Status link | `docs/handoffs/evidence/s7/qe-lens/E1-latest-status.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Link only when Latest Status text exists | A1, E1 |
| Modal shows the text | A1, E1 |

### Stage 2 — QE lens filter and masthead removal

**Milestone:** The corner recorded-operator control is gone. The filter row has one **QE** dropdown (`All` + live roster names). Picking a person shows every row that matches **at least one** of: proposed QE is that person, **or** Jira Current assignee is that person, **or** that person left a rostered QE comment. Those matches sort proposed → current-assignee → comment-only → updated → priority.

**Files touched:** `static/render-shell.mjs`, `static/render-live.mjs`, `static/state.mjs`, `scripts/lib/view/query.mjs`, `scripts/lib/view/constants.mjs`, `scripts/test/view/query` / `page-state` / `triage` tests, browser journeys that focus `#recorded-operator`

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Filter OR + sort + no masthead select | `npx vitest run skills/customer-defect-triage/scripts/test/view/triage.test.mjs skills/customer-defect-triage/scripts/test/view/page-state.test.mjs` | Exit 0; a row that is only a Yaoli comment (not proposed, not assignee) is kept when `qe=yaolli`; proposed rows sort above comment-only; shell HTML has no `#recorded-operator` |

**Verification — eyeball**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | QE filter | http://127.0.0.1:4319/ — one **QE** dropdown, pick `yaolli` then `All` | Only that one new dropdown. Yaoli’s list includes every ticket that is proposed-to-Yaoli **or** assigned-to-Yaoli **or** commented-by-Yaoli. Proposed ones sit above comment-only. Today no Live row is assigned to Yaoli’s Jira account | `docs/handoffs/evidence/s7/qe-lens/E2-qe-filter.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Masthead operator is gone | A1, E1 |
| QE filter is OR of the three rules + sort | A1, E1 |

### Stage 3 — Assign identity modal, reason, audit

**Milestone:** Assign opens a modal (Acting as, Assign to, required reason + optional note). The row shows a concise reason. The command and an append-only outcomes journal both record actor, target, reason, proposal (if any), and time. Escalated still cannot assign.

**Files touched:** `static/render-live.mjs`, `static/app.js`, `static/state.mjs`, `scripts/lib/assignment/command.mjs` (reason persistence), new `scripts/lib/assignment/outcomes.mjs`, journal view, tests under `scripts/test/assignment/` and `scripts/test/view/`

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Modal payload + journal row | `npx vitest run skills/customer-defect-triage/scripts/test/assignment/command.test.mjs skills/customer-defect-triage/scripts/test/view/page-state.test.mjs` | Exit 0; assign body includes actor + reason; missing reason does not post; outcomes append is immutable |

**Verification — eyeball**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Assign modal + row reason | http://127.0.0.1:4319/ on `BCFR-5960` (Assign on) | Modal asks Acting as / Assign to / reason. After a successful assign (only if you choose to click), the row shows the reason; Journal has the actor | `docs/handoffs/evidence/s7/qe-lens/E3-assign-modal.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| No masthead identity; modal collects actor | A1, E1 |
| Reason visible and recorded for later calibrate | A1, E1 |
| Escalated still blocked | A1 |

### Stage 4 — Live roster + `nwang` + ownership ranker on the page

**Milestone:** Live ranking uses the Meeting Note tables (not T15 vibe scores). `nwang` is selectable on the live roster. Scores &lt; 0.60 propose `lizhu` with `below_60_unmapped`. :4319 shows the new copy. Stage 4 sealed 12-person universe and `promoted.json` are unchanged.

**Files touched:** new `config/live-eligible-roster.json` + approval under `output/.../runtime/` (not gates/stage-4 sealed files), ranker module under `scripts/lib/proposal/`, hour rebuild of `runtime/hours/run-2026-08-15T15` or T16 projection, operator-directory add `nwang`, tests for ranker + live roster loader

**Minimize `nwang`:** add one live-roster candidate (`nwang` / `5c044c2fd8fae3561c1966c0`). Do **not** change `CANDIDATE_ORDER`, `OWNER_UNIVERSE`, `qe-candidate-universe.json`, or `gates/stage-4/approvals/final-eligible-roster.json`. Runtime ingest/filter/rank/Assign read the live roster. Historical Stage 4 verify commands keep the sealed 12.

**Ranker inputs (in order):**

1. CSS→QE (ranker only): Qiong/Irene/Menglu → `sxiong`; Xiaoning/Mengyuan/Nshen → `yaolli`
2. Domain keywords from Meeting Note + your `bxu` list + Min’s iOS/Library/selector/prompt assignee history
3. Stage 4 processor ledger as a weak historical prior
4. If top raw score &lt; 0.60 → `lizhu` + `below_60_unmapped` (or `unmapped_css` / `ning_live_only` as applicable)

Still `human_review_required` unless a future cohort passes 0.90 and 0.85. No Assign from the ranker. No Teams.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Ownership ranker + live roster | `npx vitest run skills/customer-defect-triage/scripts/test/proposal/ownership-rank.test.mjs skills/customer-defect-triage/scripts/test/owner/candidate-universe.test.mjs` | Exit 0; Xiaoning-shaped fixture proposes `yaolli` not `xuyin`; score &lt; 0.60 proposes `lizhu`; sealed 12-name universe tests still pass; live roster includes `nwang` |
| A2 | Stage 4 universe untouched | `npx vitest run skills/customer-defect-triage/scripts/test/owner/roster-policy.test.mjs` | Exit 0; still exact 12 in `CANDIDATE_ORDER` |

**Verification — eyeball**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Recalibrated board | http://127.0.0.1:4319/ and QE=`yaolli` | Xiaoning/Mengyuan/Nshen tickets propose `yaolli`. Unmapped CSS show `lizhu` + below-60 reason. QE list includes `nwang`. No Teams. No Assign unless you open the modal | `docs/handoffs/evidence/s7/qe-lens/E4-calibrated.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Meeting Note / CSS map drive proposals | A1, E1 |
| &lt;60% → lizhu with reason | A1, E1 |
| `nwang` live-only; Stage 4 12-name seal intact | A1, A2 |
| Page shows new scores (Q17 A) | E1 |
