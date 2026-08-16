# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) via [QE-lens / calibrate plan](../superpowers/plans/2026-08-15-customer-defect-triage-qe-lens-calibrate.md). **Next work is Stage 4** (live roster + `nwang` + ownership ranker on :4319). After Stage 4 is green, fix the live Assign 404 and make the modal comment required. Do **not** do those two fixes before Stage 4.

## Acceleration directive — start here in every session

**Implement Stage 4 first.** Do not start the Assign 404 fix or the required-comment modal fix until Stage 4 A1/A2/E1 can be shown. Parent stays orchestrator; spawn `implementer` for the code. TDD. Do not auto-assign. Do not send Teams. Do not edit sealed Stage 4 `OWNER_UNIVERSE` / `CANDIDATE_ORDER` / `promoted.json` (`11d7a013`). `nwang` is live-roster only (`5c044c2fd8fae3561c1966c0`).

Keep Stages 1–3 as separate commits; Stage 4 is the next slice; the two Assign fixes are a slice **after** Stage 4. Fast-forward only; never squash.

## Locked user rules — do not re-litigate

| Rule | Meaning |
|---|---|
| Escalated ⇒ no human or AI assign | Includes scheduled `BCFR-5847` |
| Rostered QE comments ⇒ not proposal-eligible | `BCDA-10857` / `BCVE-9108` stay Assign-off |
| Affected Customers | Live Jira overlay. No prefix. v2 body-free |
| Latest Status | Overlay only. Link + modal when text exists; **no link and no “—” when empty**. Close must hide the dialog |
| Current assignee **column** | **No change.** Show Jira as-is (null stays null / Unassigned). No QE overlay |
| QE filter | **One** dropdown (`All` + live roster). Inclusion is **OR**: proposed QE **or** exact Jira Current assignee **or** rostered QE commenter. Sort: proposed → current-assignee → comment-only → updated → priority |
| “Current assignee” in that filter | Not a dropdown. Read-only match on the existing column’s `accountId` |
| Recorded operator masthead | **Removed.** Assign identity is a per-click modal (Acting as / Assign to / required reason + **required comment**) |
| Assign modal **comment** | **Required after Stage 4.** Empty and whitespace-only are invalid. **Assign & comment** is highlighted / enabled only after a non-blank comment is entered (plus Acting as, Assign to, and reason). Today the Note field is still optional — do not change this until Stage 4 is done |
| No Teams / no auto-assign | Still in force |
| Ranker (Stage 4) | Meeting Note ownership + CSS→QE + history. Score &lt; 0.60 → `lizhu` + reason. Still no `accepted` without 0.90 and 0.85 |
| `nwang` | Live roster only (`5c044c2fd8fae3561c1966c0`). Do **not** rewrite the sealed 12-name Stage 4 universe |

## Stage status

- Plan: `docs/superpowers/plans/2026-08-15-customer-defect-triage-qe-lens-calibrate.md`
- Dashboard-fix plan: implemented (six-card strip + attention + stale tab)
- Campaign Stage 6 closed (PR #717). Stage 7 shadow/canary approved.
- QE-lens **Stage 1 — Latest Status modal**: `9247975f`. A1 + E1 done. No stage PR. No `stage-done`.
- QE-lens **Stage 2 — QE lens filter and masthead removal**: `5814649c`. A1 47/47. E1 captured. No stage PR. No `stage-done`.
- QE-lens **Stage 3 — Assign identity modal, reason, audit**: `176854e8`. A1 32/32. E1 modal captured. No live assign posted. No stage PR. No `stage-done`.
- Next: **Stage 4 — Live roster + `nwang` + ownership ranker on the page**
  - Milestone (verbatim): “Live ranking uses the Meeting Note tables (not T15 vibe scores). `nwang` is selectable on the live roster. Scores &lt; 0.60 propose `lizhu` with `below_60_unmapped`. :4319 shows the new copy. Stage 4 sealed 12-person universe and `promoted.json` are unchanged.”
- After Stage 4: **Assign live-wire + required comment** (not in the original four-stage plan; user-ordered 2026-08-16)
- Integration: `codex/customer-defect-triage` (worktree `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills` on `codex/customer-defect-triage-s7-surface`)

## Branch + PR

- Branch: `codex/customer-defect-triage-s7-surface` at **`176854e8`**.
- Integration: `origin/codex/customer-defect-triage` last fast-forwarded to `ebfc1585`. Fast-forward only; never squash.
- QE-lens implementation PR: **none yet**.
- Sealed skeleton: `11d7a013`. Do not amend.

## Environment & ports

- Page: http://127.0.0.1:4319/ — T15 projection `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/hours/run-2026-08-15T15/projection.json`. Serve PID **17473**. Restart after `scripts/lib/**/*.mjs` or `static/**` edits. Static must not import `scripts/`.
- Current T15 snippet is **read-only**: `createTriageServer({ readProjection })` with **no** `assignmentAdapter`. That is why Assign is 404 today.
- Restart serve (from worktree root) — **still read-only until the post-Stage-4 Assign fix**:

```bash
# if 4319 is down:
node --input-type=module -e '
import { readFile } from "node:fs/promises"
import { createTriageServer } from "./skills/customer-defect-triage/scripts/lib/http/server.mjs"
const path = "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/hours/run-2026-08-15T15/projection.json"
const server = createTriageServer({
  readProjection: async () => JSON.parse(await readFile(path, "utf8")),
})
server.listen(4319, "0.0.0.0", () => process.stdout.write("up " + process.pid + " T15\n"))
'
```

- Production-shaped serve (has the `assignmentAdapter` slot): `skills/customer-defect-triage/scripts/lib/http/serve.mjs` → `createTriageServer({ readProjection, assignmentAdapter: runtime.assignmentAdapter })`.
- Fixture write path to copy: `skills/customer-defect-triage/scripts/test/browser/fixture-server.mjs`.
- Production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`
- T15 run: `runs/run-2026-08-15T15/`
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

Unmapped CSS (Jing Sun, Jian Li, Junjuan Qian, Sergio, Yixin Yang, Mingkang Fan, Mengru Gao) → `lizhu` + reason until named.

## T15 snapshot (replace in Stage 4; do not treat as truth)

Vibe-ranked 17 keys, all `human_review_required` / `below_threshold`. Completeness incomplete, `notified: false`. Cards: All 25 / Escalated 4 / Needs AI or human schedule 5 / AI proposed **0** / Needs Human review **0** / No progress 28. AI proposed card stays 0 because Stage 3 counts `inTriage` only — **out of scope** to change that in this plan.

Eyeball Latest Status: `BCDA-10857` has text (True Origin Forward Booking Trend); `BCFR-5960` does not (`latestStatus: null`).

QE filter on T15:

- Live `qe=yaolli`: **0 rows**. Yaoli comment-only tickets (`BCFR-4734`, `BCIN-9182`) are stale-only → No progress view.
- Live `qe=xuyin`: 6 proposed first then comment-only `BCIN-9114`.
- Current assignee column still shows CSS names.

Stage 3 E1: `BCFR-5960` Assign is enabled (attention / policy allowed). Escalated `BCFR-5847` and processed `BCDA-10857` stay Assign-off.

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

## Remaining (ordered)

- [ ] **Stage 4 first** — Live roster + `nwang`. Deterministic ownership ranker (Meeting Note + CSS→QE + history). Rebuild hour projection onto :4319. Sealed 12-name universe unchanged.
  - A1: `npx vitest run skills/customer-defect-triage/scripts/test/proposal/ownership-rank.test.mjs skills/customer-defect-triage/scripts/test/owner/candidate-universe.test.mjs`
  - A2: `npx vitest run skills/customer-defect-triage/scripts/test/owner/roster-policy.test.mjs`
  - E1: `docs/handoffs/evidence/s7/qe-lens/E4-calibrated.png`
- [ ] **After Stage 4 — Assign 404 on :4319.** Confirmed 2026-08-16:
  - `GET http://127.0.0.1:4319/api/issues/BCFR-5960/assign` → `404 {"error":"not_found"}` (route is **POST-only**; a browser address-bar hit will stay 404 even after the adapter is wired).
  - `POST` with `content-type: application/json` and matching Origin also → `404 {"error":"not_found"}` because the T15 snippet does not pass `assignmentAdapter`, so `createMutationHandlers` returns `null` and `dispatchMutation` never matches (`scripts/lib/http/router.mjs`, `scripts/lib/http/mutations.mjs`).
  - Fix: wire an `assignmentAdapter` on the :4319 serve the same way `scripts/lib/http/serve.mjs` and `scripts/test/browser/fixture-server.mjs` do. Do **not** invent a GET assign route. Restart serve after the wire. Prove with a modal submit on `BCFR-5960` (not by opening the URL in the address bar).
- [ ] **After Stage 4 — Assign modal comment is required.** Today `syncAssignSubmit` enables **Assign & comment** on actor + target + reason only (`static/assign-actions.mjs`). `assignBody` treats `assignmentNote` as optional (`trim() || null` in `static/state.mjs`). Required: non-empty comment after trim; whitespace-only is invalid; the button is highlighted / enabled only once the comment is present (plus the other three fields). TDD in `page-state.test.mjs` / assign-actions tests. Update Stage 3 journeys that submit with only a reason.
- [ ] Fast-forward integration when a stage is ready (never squash). QE-lens PR: none yet.
- [ ] Rollback / Jenkins / Stage 7 write-gate / Feishu rotation — only if asked.

## Deviations

- T15 ranking was an uncalibrated LLM pass. Stage 4 of this plan **replaces** those scores.
- Operations resume still stamps one ledger disposition for every fingerprint. Per-ticket ranking lives on `result.json` + the hour projection.
- `nwang` is live-roster only so Stage 4 historical gates stay on 12 names.
- Stage 1 extracted `static/render-latest-status.mjs`; Stage 2 extracted `static/render-filters.mjs`; Stage 3 extracted `static/render-assign-modal.mjs` + `static/assign-actions.mjs`. `app.js` is exactly 200 lines.
- Stage 2 official E2 is empty Live Yaoli (T15 has no live Yaoli proposed/assignee). xuyin + no-progress Yaoli prove sort / comment-only.
- Stage 3 reused existing override codes as the always-required assignment reason. Plan said Note was optional; user 2026-08-16 made the comment **required** — implement that **after** Stage 4.
- Stage 3 did **not** POST a live assign on T15 (read-only serve). Fixture Playwright covers the write path.
- Playwright chromium `triage-medium` / `triage-mobile` still fail on a pre-existing `getByText('BCDA-1')` strict-mode collision. Not a Stage 2/3 regression.

## Awaiting human confirmation

- Ning Wang account `5c044c2fd8fae3561c1966c0` — change if wrong before Stage 4 live-roster approval.
- Unmapped CSS owners — optional; until named they go to `lizhu`.
- Stages 1–3 E1: exercised in-session. Formal `stage-done` not run.
- Assign 404 + required comment: logged, **not** started. User ordered them after Stage 4.

## Gotchas & landmines

- Parent orchestrator; `implementer` for code; TDD; tests in `scripts/test/…` mirroring `scripts/lib/…`.
- `static/**` must not import `scripts/` (browser static root).
- Do not mutate `CANDIDATE_ORDER`, `OWNER_UNIVERSE`, `qe-candidate-universe.json`, or `gates/stage-4/approvals/final-eligible-roster.json`.
- Do not overwrite `promoted.json` / sealed shadow/canary (`11d7a013`).
- Do not change Current assignee column renderer. CSS→QE is ranker-only (Stage 4), not a column overlay and not filter rule (2).
- Completeness-green can notify; keep hours incomplete or skip outbox.
- **Do not “fix” Assign 404 or required comment during Stage 4.** Those are the next slice after Stage 4 E1.
- Opening `/api/issues/BCFR-5960/assign` in the browser is GET. The route is POST-only (`ISSUE` in `scripts/lib/http/router.mjs`). GET 404 is expected even after the adapter is wired. Verify the live fix with the modal’s POST, or `curl -X POST` with `content-type: application/json` and `Origin: http://127.0.0.1:4319`.
- Journal `operator` query key is the command-actor filter, not the QE lens (`qe`).
- `hashAssignmentPayload` keys were **not** extended. Reason/note are outside the hash.
- `createAssignmentCommand` calls `deps.appendOutcome(entry)` (one argument). Wrap `appendOutcome(journal, entry)` at the adapter.
- Serve processes die after the 10h wrapper cap. Current PID **17473**.
- `app.js` is 200 lines — Stage 4 must not grow it; extract if needed.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
# Implement Stage 4 ONLY (live roster + nwang + ownership ranker). TDD. Spawn implementer.
# Do not edit sealed OWNER_UNIVERSE / CANDIDATE_ORDER / promoted.json (11d7a013).
# Do NOT fix Assign 404 or required-comment until Stage 4 A1/A2/E1 are shown.
# Page: http://127.0.0.1:4319/  (T15 projection, serve PID 17473)
```
