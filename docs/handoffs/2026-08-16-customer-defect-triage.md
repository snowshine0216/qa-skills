# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) via [QE-lens / calibrate plan](../superpowers/plans/2026-08-15-customer-defect-triage-qe-lens-calibrate.md). **QE-lens Stages 1–4 plus the local Assign slice are implemented.** Next session: **grill → plan → implement** the 2026-08-16 enhancements (live Jira assign + comment mentions + AI proposal reason on the board). Do **not** implement until grill consensus and a written plan are approved. Do **not** auto-assign. Do **not** send Teams.

## Acceleration directive — start here in every session

**Grill is closed.** Next: write a plan (`~/.agents/templates/plan-template.md`), get approval, then implement. Do not start code in the same breath as the plan. Parent stays orchestrator; spawn `implementer` for code. TDD. No Teams. No auto-assign. Do not edit sealed Stage 4 `OWNER_UNIVERSE` / `CANDIDATE_ORDER` / `promoted.json` (`11d7a013`). `nwang` is live-roster only (`5c044c2fd8fae3561c1966c0`).

Keep Stages 1–4 and the local Assign slice as separate commits. Fast-forward only; never squash.

## Locked user rules — do not re-litigate

| Rule | Meaning |
|---|---|
| Escalated ⇒ no human or AI assign | Includes scheduled `BCFR-5847` |
| Rostered QE comments ⇒ not proposal-eligible | `BCDA-10857` / `BCVE-9108` stay Assign-off |
| Affected Customers | Live Jira overlay. No prefix. v2 body-free |
| Latest Status | Overlay only. Link + modal when text exists; **no link and no “—” when empty**. Close must hide the dialog |
| Current assignee **column** | **No change.** Show Jira as-is (null stays null / Unassigned). No QE overlay |
| QE filter | **One** dropdown (`All` + live roster including `nwang`). Inclusion is **OR**: proposed QE **or** exact Jira Current assignee **or** rostered QE commenter. Sort: proposed → current-assignee → comment-only → updated → priority |
| “Current assignee” in that filter | Not a dropdown. Read-only match on the existing column’s `accountId` |
| Recorded operator masthead | **Removed.** Assign identity is a per-click modal (Acting as / Assign to / required reason + **required comment**) |
| Assign modal **comment** | **Required (landed).** Empty and whitespace-only are invalid. **Assign & comment** is enabled only after a non-blank comment (plus Acting as, Assign to, and reason) |
| No Teams / no auto-assign | Still in force |
| Ranker (Stage 4, landed; **to be tightened**) | **Both** CSS map and domain must hit the **same** QE. CSS-only, domain-only, or CSS vs different domain → `lizhu`. Unmapped CSS → `lizhu`. `nwang` is never AI-proposed (no CSS map). Still no `accepted` without 0.90 and 0.85 |
| AI proposal **why** (settled, not built) | Always a 1–2 sentence why in the **current** AI proposal cell, above or below 90%. Name the CSS assignee and the domain. No new column. Modal UI unchanged |
| Live Assign (settled, not built) | Modal click: Jira `setAssignee` + one comment. Comment **mentions assignee and actor**. Template: `{@assignee}: the ticket is assigned to you by {@actor}. Reason: {modal reason}; {modal note}`. Then the existing audit marker. Do **not** change the Assign modal chrome |
| `nwang` | Live roster only (`5c044c2fd8fae3561c1966c0`). Do **not** rewrite the sealed 12-name Stage 4 universe. Not added to `operator-directory.json` (Stage 6 still requires the approved twelve). Acting-as stays 12; QE filter + Assign-to use `projection.roster` (13) |

## Stage status

- Plan: `docs/superpowers/plans/2026-08-15-customer-defect-triage-qe-lens-calibrate.md`
- Dashboard-fix plan: implemented (six-card strip + attention + stale tab)
- Campaign Stage 6 closed (PR #717). Stage 7 shadow/canary approved.
- QE-lens **Stage 1 — Latest Status modal**: `9247975f`. A1 + E1 done. No stage PR. No `stage-done`.
- QE-lens **Stage 2 — QE lens filter and masthead removal**: `5814649c`. A1 47/47. E1 captured. No stage PR. No `stage-done`.
- QE-lens **Stage 3 — Assign identity modal, reason, audit**: `176854e8`. A1 32/32. E1 modal captured. No live assign posted. No stage PR. No `stage-done`.
- QE-lens **Stage 4 — Live roster + `nwang` + ownership ranker**: `a7c672f2`. A1 18/18. A2 6/6. E1 captured. Sealed 12-name universe unchanged. No stage PR. No `stage-done`.
  - Milestone (verbatim): “Live ranking uses the Meeting Note tables (not T15 vibe scores). `nwang` is selectable on the live roster. Scores &lt; 0.60 propose `lizhu` with `below_60_unmapped`. :4319 shows the new copy. Stage 4 sealed 12-person universe and `promoted.json` are unchanged.”
- **Assign live-wire + required comment** (user-ordered 2026-08-16): `0ffebe5b`. Local in-memory adapter (no Jira). Modal comment required. Proven with POST + modal submit on `BCFR-5960`.
- Next: **2026-08-16 enhancements**. **Grill is closed** (rounds 1–3 settled). Next session writes the plan, gets approval, then implements. Do not implement without that plan.
- Integration: `codex/customer-defect-triage` (worktree `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills` on `codex/customer-defect-triage-s7-surface`)

## Branch + PR

- Branch: `codex/customer-defect-triage-s7-surface` (see `git log -1`; do not treat a stale SHA in this line as authority).
- Integration: `origin/codex/customer-defect-triage` last fast-forwarded to `ebfc1585`. Fast-forward only; never squash.
- QE-lens implementation PR: **none yet**.
- Sealed skeleton: `11d7a013`. Do not amend.

## Environment & ports

- Page: http://127.0.0.1:4319/ — T15 projection `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/hours/run-2026-08-15T15/projection.json` (Meeting Note overlay applied). Vibe backup: `projection.vibe.json` in the same hour dir. Serve PID **22401** with **local in-memory** `assignmentAdapter`. Assign updates memory only; disk T15 is unchanged. Restart after `scripts/lib/**/*.mjs` or `static/**` edits. Static must not import `scripts/`.
- Restart serve (from worktree root):

```bash
# if 4319 is down:
node --input-type=module -e '
import { readFile } from "node:fs/promises"
import { createT15ServeOptions } from "./skills/customer-defect-triage/scripts/lib/http/local-assignment.mjs"
import { createTriageServer } from "./skills/customer-defect-triage/scripts/lib/http/server.mjs"
const path = "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/hours/run-2026-08-15T15/projection.json"
const server = createTriageServer(createT15ServeOptions({ readFile, projectionPath: path }))
server.listen(4319, "0.0.0.0", () => process.stdout.write("up " + process.pid + " T15+assign\n"))
'
```

- Production-shaped serve (has the `assignmentAdapter` slot): `skills/customer-defect-triage/scripts/lib/http/serve.mjs` → `createTriageServer({ readProjection, assignmentAdapter: runtime.assignmentAdapter })`.
- Fixture write path to copy: `skills/customer-defect-triage/scripts/test/browser/fixture-server.mjs`.
- Production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`
- T15 run: `runs/run-2026-08-15T15/`
- Live roster approval (not a Stage 4 gate): `runtime/approvals/live-eligible-roster.json`
- Run lease **released**
- Meeting Note (ranker tables): https://microstrategy.atlassian.net/wiki/spaces/CQT/pages/4877648545/Meeting+Note
- Stage 4 A1: `npx vitest run skills/customer-defect-triage/scripts/test/proposal/ownership-rank.test.mjs skills/customer-defect-triage/scripts/test/owner/candidate-universe.test.mjs`
- Stage 4 A2: `npx vitest run skills/customer-defect-triage/scripts/test/owner/roster-policy.test.mjs`

## Name / domain map (for Stage 4; do not invent)

| Meeting | Roster | Domain / CSS |
|---|---|---|
| Yaoli | `yaolli` | RWD / SelectorBackend. CSS: Xiaoning, Mengyuan, Nshen |
| Shuai | `sxiong` | Grids / Auth. CSS: Qiong, Irene, Menglu |
| Xue Yin / Snow | `xuyin` | Report, Android/iOS Library (partial), Library Home, Snapshot |
| Emma | `pchen` | Viz |
| Xuejie | `xuezhang` | Transaction, iOS Library, BI Web GUI |
| Hu Yi | `yihu` | Export, URL API |
| Bingjie | `bizhu` | Workflow, PromptBackend |
| Yanping | `yatong` | Dataset Panel, Theme, Panel Stack |
| Lingping | `lizhu` | Collaboration + **fallback &lt;0.60** |
| Shuang | `shuanwang` | BI Web |
| Xu Bin | `bxu` | Report, Android Library (partial), Android Mobile, iOS RWD widgets/GM, Application / Content group |
| Min | `miyan` | iOS, Cache, SelectorGUI, PromptGUI, BI Web, Panel Stack (Jira assignee history, not the 4-row ledger) |
| Wang Ning | `nwang` | Auth / Library-Web-Mobile server (not session). Live roster only. Account `5c044c2fd8fae3561c1966c0` |

Unmapped CSS (Jing Sun, Jian Li, Junjuan Qian, Sergio, Yixin Yang, Mingkang Fan, Mengru Gao) → `lizhu` + `unmapped_css` until named.

## T15 snapshot after Stage 4 overlay (2026-08-16)

Calibrated 25 proposal-eligible rows. All still `human_review_required`. Completeness incomplete, `notified: false`. Cards unchanged: All 25 / Escalated 4 / Needs AI or human schedule 5 / AI proposed **0** / Needs Human review **0** / No progress 28. AI proposed card stays 0 because Stage 3 counts `inTriage` only — **out of scope**.

QE=`yaolli` live: 10 rows, all `No proposal · yaolli · 82% < 90% gate`. Current assignee column still CSS names:

- Xiaoning Cui: `BCFR-5960`, `BCFR-5851`
- Mengyuan Guan: `BCDA-11122`, `BCDA-10743`, `BCDA-10775`, `BCDA-10742`
- Ni (Season) Shen: `BCVE-9909`, `BCVE-9908`, `BCVE-9883`, `BCVE-9836`

QE=`lizhu` live: 4 unmapped-CSS rows, copy `No proposal · lizhu · 40% · unmapped_css` (Jing Sun `BCVE-9510`, Jian Li `BCVE-9871`, Junjuan Qian `BCVE-9645`, Sergio `BCDA-9931`).

QE list includes `nwang`. `/api/operators` is still the Stage 6 twelve (Acting as). `projection.roster` is 13.

Irene/Qiong tickets propose `sxiong` at 0.82 (`BCIN-8640`, `BCED-6647`, `BCED-6593`).

Eyeball Latest Status unchanged: `BCDA-10857` has text; `BCFR-5960` does not.

`BCFR-5960` `assignmentPolicy.allowed` is **true** (attention). After the local Assign submit, Current assignee is `yaolli` in memory only. Disk T15 still shows Xiaoning Cui. GET `/api/issues/BCFR-5960/assign` stays 404 (POST-only).

## Done (with evidence)

- [x] Dashboard strip, attention queue, stale tab, dated-summary wiring.
- [x] T15 `--proposal-needed` stop/resume. No Teams, no Assign.
- [x] Below-gate copy `No proposal · {qe} · {pct}% < 90% gate` (`9a0782bb`).
- [x] Grill + plan written and revised (OR filter; Current assignee column untouched).
- [x] **Stage 1 Latest Status modal** — `9247975f`. Evidence under `docs/handoffs/evidence/s7/qe-lens/E1-*.png`.
- [x] **Stage 2 QE filter + masthead removal** — `5814649c`.
  - A1: triage + page-state **47/47**.
  - E1 Yaoli live empty: `docs/handoffs/evidence/s7/qe-lens/E2-qe-filter.png`.
  - xuyin sort: `docs/handoffs/evidence/s7/qe-lens/E2-qe-filter-xuyin.png`.
  - Yaoli no-progress comment-only: `docs/handoffs/evidence/s7/qe-lens/E2-yaolli-no-progress.png`.
  - Mobile: `docs/handoffs/evidence/s7/qe-lens/E2-qe-filter-mobile.png`.
- [x] **Stage 3 Assign identity modal** — `176854e8`.
  - A1: command + page-state **32/32**. Outcomes **2/2**.
  - Playwright assign journeys passed on the **fixture** server (that server has an `assignmentAdapter`).
  - E1 modal on `BCFR-5960`: `docs/handoffs/evidence/s7/qe-lens/E3-assign-modal.png`.
  - Mobile: `docs/handoffs/evidence/s7/qe-lens/E3-assign-modal-mobile.png`.
  - Note / comment is still **optional** in this commit. That is the pre-fix state.
- [x] **Stage 4 live roster + Meeting Note ranker**
  - A1: ownership-rank + candidate-universe **18/18** (parent re-ran).
  - A2: roster-policy **6/6**; `CANDIDATE_ORDER` still exact 12; no `nwang`.
  - Live roster config: `skills/customer-defect-triage/config/live-eligible-roster.json` (12 + `nwang` / `5c044c2fd8fae3561c1966c0`).
  - Ranker: `scripts/lib/proposal/ownership-rank.mjs` + `ownership-signals.mjs`. Apply: `apply-ownership.mjs`.
  - T15 overlay via `applyOwnershipToProjection`. Vibe backup `projection.vibe.json`. Approval `runtime/approvals/live-eligible-roster.json`.
  - E1 yaolli: `docs/handoffs/evidence/s7/qe-lens/E4-calibrated.png`
  - Unmapped lizhu: `docs/handoffs/evidence/s7/qe-lens/E4-unmapped-lizhu.png`
  - Mobile cards: `docs/handoffs/evidence/s7/qe-lens/E4-calibrated-mobile.png`
  - QE dropdown includes `nwang` (Playwright snapshot of the QE combobox).
- [x] **Assign 404 + required comment** (after Stage 4)
  - A1: page-state **22/22**, local-assignment **7/7**, http server **9/9**. Playwright `needs-human-review|stale-revision|assignment-confirmed` **3/3**.
  - GET `/api/issues/BCFR-5960/assign` still `404` (POST-only).
  - POST with JSON body → **200** `{ state: completed }` via `createT15ServeOptions` / `createLocalAssignmentAdapter`. No Jira. Disk T15 unchanged.
  - Modal: submit stays disabled until Acting as + Assign to + reason + non-blank Note. Evidence: `docs/handoffs/evidence/s7/qe-lens/E5-assign-comment-required.png`.
  - Modal submit on `BCFR-5960` as `xuyin` → `yaolli`, reason Capacity, note `handoff from Stage 4 calibrate`. Live region `Assigned BCFR-5960`. Evidence: `docs/handoffs/evidence/s7/qe-lens/E5-assign-submitted.png`. Ready state: `E5-assign-ready.png`.

## Remaining (ordered)

- [x] **Grill closed 2026-08-16** (rounds 1–3). Consensus is in Locked user rules + below.
- [ ] **Write a plan** (`~/.agents/templates/plan-template.md`). Locked sequence after approval:
  1. Tighten ranker (CSS **and** domain, else `lizhu`) and show 1–2 sentence why in the current AI cell.
  2. Live Jira Assign: `setAssignee` + one comment that @mentions assignee and actor using the settled template + modal reason/note + audit marker. First live ticket `BCFR-5960`. Modal UI unchanged.
- [ ] **Implement** only after the plan is approved. Parent orchestrator; `implementer` per stage; TDD.
- [ ] Fast-forward integration when a stage is ready (never squash). QE-lens PR: none yet.
- [ ] Rollback / Jenkins / Stage 7 write-gate / Feishu rotation — only if asked.

## Next enhancements (requested 2026-08-16; not implemented)

### 1. Live Jira Assign on modal submit

One human click on **Assign & comment** must do three things (not the current in-memory-only adapter):

1. Call Jira `setAssignee` for the selected QE (`lib/jira/client.mjs` already exists). The ticket is assigned to that person **and** the comment @mentions them so they see it.
2. Leave a Jira comment (Q3 = one comment: human prose + existing audit marker).
3. Comment **@mentions the new assignee and the actor** so both are notified. Assignee is also the Jira assignee. Modal chrome stays as it is (no template preview).

**Facts already on disk (do not re-discover):**

- Production write path already exists: `scripts/lib/assignment/mutation.mjs` calls `setAssignee` then `addComment`. Reconcile/reread is already specified in the page design.
- Today’s Jira comment is **not** the modal Note. It is a service-authored audit blob from `buildAssignmentComment` in `scripts/lib/assignment/comment.mjs`: a heading `Assignment audit` plus a fenced JSON marker (`customer-defect-triage/assignment/v1` with `commandId`, `payloadHash`, `selectedAccountId`).
- That marker is how reread proves the comment write. Do not drop it unless the plan replaces the reconcile contract.
- Mentions already have ADF helpers: `lib/jira/adf.mjs` `buildCommentPayload({ text, mentions })` / `normalizeMentions`. Jira notifies mentioned account IDs. Settled: mention **assignee + actor**.
- `:4319` today uses `createLocalAssignmentAdapter` (`0ffebe5b`). It updates memory only. Disk T15 and Jira stay unchanged. Replacing that adapter with the real writer is the live-wire.
- No Teams. No auto-assign. Escalated / rostered-QE-processed stay Assign-off.
- `createAssignmentCommand` calls `deps.appendOutcome(entry)` with one argument. Wrap `appendOutcome(journal, entry)` at the adapter.
- Modal already requires Acting as, Assign to, reason, and a non-blank Note.

**Comment body — settled (round 2):** one comment; do not change the Assign modal. Human line (ADF mentions, not plain text `@`):

`{@assignee}: the ticket is assigned to you by {@actor}. Reason: {Capacity}; {modal note}`

Then the existing `Assignment audit` JSON marker. Reuse modal reason + note. Service account remains the comment author.

### 2. AI proposal reason on the dashboard

The Live **AI proposal** cell is only `escape(row.proposal.copy)` in `static/render-live.mjs`. `proposalCopy` today:

| Case | Copy |
|---|---|
| accepted | `{qe} · {pct}%` |
| escalated | `Policy exception — no QE proposal` |
| rostered QE processed | `QE processing known — not proposal eligible` |
| missing_evidence | `Needs human review · no live ranking` |
| `unmapped_css` / `below_60_unmapped` | `No proposal · lizhu · {pct}% · {reason}` |
| other below-gate (CSS/domain hit) | `No proposal · {qe} · {pct}% < 90% gate` |

So Xiaoning → `yaolli` at 82% shows **no why** (no `css_mapped`, no “Xiaoning → yaolli”). Domain-only `yihu` at 64% is the same. `fallbackReason` is on the projection row after Stage 4 but is not rendered except when it is also `abstentionReason` for the two low-score tokens.

Page design still says only `accepted` has a non-null view `proposedQePOC`; below-gate copy may show the suggested name. That is why comparison after Assign can say `Human selected · No AI proposal` even when the column shows `No proposal · yaolli · 82% < 90% gate`. Fold a fix for that into the same plan if the grill wants the reason visible after assign.

**Settled why + ranker (Q4, Q9, Q11–Q13):**

- Same AI proposal cell. Always 1–2 sentences, above or below 90%.
- Propose a non-`lizhu` QE only when **CSS map and domain name that same QE**.
- CSS vs different domain QE → `lizhu`.
- `nwang` is never AI-proposed (no CSS map). Still on filter / Assign-to.
- Escalated / processed: keep today’s policy copy.
- Current assignee column unchanged.

Why sentences (verbatim):

| Case | Copy |
|---|---|
| Both hit same QE | `Current assignee is Xiaoning, so proposed to yaolli. Domain falls into selector/RWD.` |
| CSS only | `Current assignee is Xiaoning (yaolli), but no matching domain; fallback lizhu.` |
| Domain only | `Domain falls into export (yihu), but no CSS map; fallback lizhu.` |
| Unmapped CSS | `Current assignee is Jing Sun (unmapped CSS); fallback lizhu.` |
| CSS vs other domain | `Current assignee is Mengyuan (yaolli), but domain falls into panel stack (yatong); fallback lizhu.` |

## Deviations

- T15 ranking was an uncalibrated LLM pass. Stage 4 of this plan **replaced** those scores with the Meeting Note ranker overlay. Original bytes are in `projection.vibe.json`.
- Operations resume still stamps one ledger disposition for every fingerprint. Per-ticket ranking lives on `result.json` + the hour projection.
- `nwang` is live-roster only so Stage 4 historical gates stay on 12 names. `operator-directory.json` was **not** edited (Stage 6 `requireProductionDirectory` still matches the approved twelve). QE filter + Assign-to read `projection.roster`.
- Stage 1 extracted `static/render-latest-status.mjs`; Stage 2 extracted `static/render-filters.mjs`; Stage 3 extracted `static/render-assign-modal.mjs` + `static/assign-actions.mjs`. `app.js` is exactly 200 lines.
- Stage 2 official E2 is empty Live Yaoli (T15 had no live Yaoli proposed/assignee). After Stage 4, Live `qe=yaolli` is 10 CSS-mapped rows.
- Stage 3 reused existing override codes as the always-required assignment reason. Plan said Note was optional; user 2026-08-16 made the comment **required** — landed after Stage 4.
- The :4319 Assign wire is a **local in-memory adapter**, not the Jira writer. That keeps “no auto-assign / no Teams” and does not mutate T15 on disk. Modal submit is proven; Jira assignee is unchanged.
- Below-gate view rows still set `proposal.proposedQePOC` to null, so comparison copy can say `Human selected · No AI proposal` even when the AI proposal column shows `No proposal · yaolli · 82% < 90% gate`. Pre-existing view-model quirk; not fixed in this slice.
- Playwright chromium `triage-medium` / `triage-mobile` still fail on a pre-existing `getByText('BCDA-1')` strict-mode collision. Not a Stage 2/3/4 regression.
- Unmapped CSS uses reason `unmapped_css` (copy `No proposal · lizhu · 40% · unmapped_css`) rather than `below_60_unmapped`. Unknown assignee / history-only still uses `below_60_unmapped`.
- Ranker history prior is injectable (`historyPriors`) and capped at 0.55. The T15 overlay did not attach the Stage 4 processor ledger (weak; CSS + domain were enough for E1).
- `/api/operators` still lists 12 names. That is Acting as, not the QE roster.

## Awaiting human confirmation

- Ning Wang account `5c044c2fd8fae3561c1966c0` — change if wrong; live roster is already on that id.
- Unmapped CSS owners — optional; until named they go to `lizhu` + `unmapped_css`.
- Stages 1–4 E1 and Assign modal submit: exercised in-session. Formal `stage-done` not run.
- **Grill round 1 — settled 2026-08-16 (user answers):**
  1. Live Jira `setAssignee` + `addComment` on modal click: **yes**.
  2. “Tag assignee” = **Jira assignee field** (the ticket is assigned to them). “CC actor” = **CC wording + tag the actor** in the comment. Not a watcher. Not an @mention of the new assignee.
  3. Comment shape: **(a)** one comment, human prose + existing audit marker.
  4. AI proposal reason: **append why in the current AI proposal column**. Required for **every** ranked row, above or below the 90% gate.
  5. Sequence: **(a)** proposal-reason first, then Jira assign.
  6. First live Jira ticket: **`BCFR-5960`**.
- **Grill round 2 — settled 2026-08-16:**
  7. Always **@mention the assignee as well** so they see the assignment (revises “no assignee mention”).
  8. Comment template (modal UI unchanged): `{@assignee}: the ticket is assigned to you by {@actor}. Reason: {modal reason}; {modal note}` + audit marker.
  9. Why copy is 1–2 sentences (CSS assignee → QE **and** domain). Ranker must use **both**; missing CSS or missing domain → `lizhu`.
  10. Escalated / processed: **keep existing policy copy**.
- **Grill round 3 — settled 2026-08-16 (user: agree):**
  11. CSS vs different domain QE → **`lizhu`**.
  12. Why sentences: the four recommended, plus the conflict sentence above.
  13. `nwang` never AI-proposed: **OK**. Humans can still assign to `nwang`.
- **Grill closed.** Next session writes the plan. Do not implement in the same turn as the plan without approval.

## Gotchas & landmines

- Parent orchestrator; `implementer` for code; TDD; tests in `scripts/test/…` mirroring `scripts/lib/…`.
- `static/**` must not import `scripts/` (browser static root).
- Do not mutate `CANDIDATE_ORDER`, `OWNER_UNIVERSE`, `qe-candidate-universe.json`, or `gates/stage-4/approvals/final-eligible-roster.json`.
- Do not overwrite `promoted.json` / sealed shadow/canary (`11d7a013`).
- Do not change Current assignee column renderer. CSS→QE is ranker-only, not a column overlay and not filter rule (2).
- Completeness-green can notify; keep hours incomplete or skip outbox.
- Opening `/api/issues/BCFR-5960/assign` in the browser is GET. The route is POST-only (`ISSUE` in `scripts/lib/http/router.mjs`). GET 404 is expected even after the adapter is wired. Verify the live fix with the modal’s POST, or `curl -X POST` with `content-type: application/json` and `Origin: http://127.0.0.1:4319`.
- Journal `operator` query key is the command-actor filter, not the QE lens (`qe`).
- `hashAssignmentPayload` keys were **not** extended. Reason/note are outside the hash.
- `createAssignmentCommand` calls `deps.appendOutcome(entry)` (one argument). Wrap `appendOutcome(journal, entry)` at the adapter.
- Serve processes die after the 10h wrapper cap. Current PID **22401**.
- `app.js` is 200 lines — do not grow it; extract if needed.
- Rebuild T15 with `applyOwnershipToProjection(projection, { roster: loadLiveEligibleRoster(liveDoc) })`. Do not hand-edit proposal fields.
- `toPresentationRoster` uses `candidateName` as `displayName` (`yaolli`, `nwang`, …).
- Local assigns are in-memory. Restarting :4319 reloads disk T15 (Xiaoning still on `BCFR-5960`).

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
# NEW SESSION: grill is CLOSED. Write the plan, get approval, then implement.
# Plan: ~/.agents/templates/plan-template.md
# Stage A: CSS+domain same-QE ranker + why sentences in the AI cell. Rebuild T15.
# Stage B: live Jira setAssignee + comment mentions (template in Locked rules). First ticket BCFR-5960.
# Do not implement until the plan is approved.
# Do not edit sealed OWNER_UNIVERSE / CANDIDATE_ORDER / promoted.json (11d7a013).
# Page: http://127.0.0.1:4319/  (calibrated T15 + local assign, serve PID 22401)
```
