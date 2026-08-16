# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) via [QE-lens / calibrate plan](../superpowers/plans/2026-08-15-customer-defect-triage-qe-lens-calibrate.md). **Next work is Stage 3** (Assign identity modal). Stage 2 QE filter + masthead removal is implemented and eyeball-verified.

## Acceleration directive — start here in every session

**Implement Stage 3** of [docs/superpowers/plans/2026-08-15-customer-defect-triage-qe-lens-calibrate.md](../superpowers/plans/2026-08-15-customer-defect-triage-qe-lens-calibrate.md). Parent stays orchestrator; spawn `implementer` for the code. TDD. Assign is broken on the live page without the masthead unless `localStorage` still has a recorded operator — Stage 3 replaces that with a per-click modal. Do not auto-assign. Do not send Teams. Do not edit sealed Stage 4 `OWNER_UNIVERSE` / `CANDIDATE_ORDER` / `promoted.json` (`11d7a013`).

Keep Stage 2 as its own commit; Stage 3 is the next slice. Fast-forward only; never squash.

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
| Recorded operator masthead | **Removed in Stage 2.** Assign identity is a per-click modal (Stage 3) |
| No Teams / no auto-assign | Still in force |
| Ranker (Stage 4) | Meeting Note ownership + CSS→QE + history. Score &lt; 0.60 → `lizhu` + reason. Still no `accepted` without 0.90 and 0.85 |
| `nwang` | Live roster only (`5c044c2fd8fae3561c1966c0`). Do **not** rewrite the sealed 12-name Stage 4 universe |

## Stage status

- Plan: `docs/superpowers/plans/2026-08-15-customer-defect-triage-qe-lens-calibrate.md`
- Dashboard-fix plan: implemented (six-card strip + attention + stale tab)
- Campaign Stage 6 closed (PR #717). Stage 7 shadow/canary approved.
- QE-lens **Stage 1 — Latest Status modal**: committed as `9247975f`. A1 + E1 done. No stage PR. No `stage-done`.
- QE-lens **Stage 2 — QE lens filter and masthead removal**: implemented. A1 47/47. E1 captured. **No stage PR. No `stage-done`.**
- Next: **Stage 3 — Assign identity modal, reason, audit**
  - Milestone (verbatim): “Assign opens a modal (Acting as, Assign to, required reason + optional note). The row shows a concise reason. The command and an append-only outcomes journal both record actor, target, reason, proposal (if any), and time. Escalated still cannot assign.”
- After that: Stage 4 live `nwang` + ownership ranker on :4319
- Integration: `codex/customer-defect-triage` (worktree `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills` on `codex/customer-defect-triage-s7-surface`)

## Branch + PR

- Branch: `codex/customer-defect-triage-s7-surface` at **`9247975f`** plus **this Stage 2 commit**.
- Integration: `origin/codex/customer-defect-triage` last fast-forwarded to `ebfc1585`. Fast-forward only; never squash.
- QE-lens implementation PR: **none yet**.
- Sealed skeleton: `11d7a013`. Do not amend.

## Environment & ports

- Page: http://127.0.0.1:4319/ — T15 projection `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/hours/run-2026-08-15T15/projection.json`. Serve PID **15280**. Restart after `scripts/lib/**/*.mjs` or `static/**` edits. Static must not import `scripts/`.
- Restart serve (from worktree root):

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

- Production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`
- T15 run: `runs/run-2026-08-15T15/`
- Run lease **released**
- Meeting Note (ranker tables): https://microstrategy.atlassian.net/wiki/spaces/CQT/pages/4877648545/Meeting+Note
- Stage 2 A1: `npx vitest run skills/customer-defect-triage/scripts/test/view/triage.test.mjs skills/customer-defect-triage/scripts/test/view/page-state.test.mjs` → **47/47**
- Stage 3 A1: `npx vitest run skills/customer-defect-triage/scripts/test/assignment/command.test.mjs skills/customer-defect-triage/scripts/test/view/page-state.test.mjs`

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

QE filter on T15 (live roster `accountId` values, labels are display names):

- Live `qe=yaolli`: **0 rows**. No live row is proposed-to or assigned-to Yaoli. The two Yaoli roster comments (`BCFR-4734`, `BCIN-9182`) are stale-only and appear on **No progress ≥14 days**, not Live.
- Live `qe=xuyin`: 6 proposed first (`BCVE-9909`, `BCFR-5851`, `BCDA-9931`, `BCDA-10775`, `BCED-6647`, `BCIN-8640`) then comment-only `BCIN-9114`.
- Current assignee column still shows CSS names (Xiaoning / Mengyuan / Irene). CSS→QE is not a filter remapping.

Stage 3 E1 target on T15: `BCFR-5960` is in the attention section and Assign-capable once identity exists; most other live rows are `not_active_triage` and stay Assign-off.

## Done (with evidence)

- [x] Dashboard strip, attention queue, stale tab, dated-summary wiring.
- [x] T15 `--proposal-needed` stop/resume. No Teams, no Assign.
- [x] Below-gate copy `No proposal · {qe} · {pct}% < 90% gate` (`9a0782bb`).
- [x] Grill + plan written and revised (OR filter; Current assignee column untouched).
- [x] **Stage 1 Latest Status modal** — `9247975f`.
  - A1 was 14/14 at land; page-state is now 18/18 after Stage 2 tests.
  - E1: `docs/handoffs/evidence/s7/qe-lens/E1-latest-status.png` (`BCDA-10857` modal open).
  - Empty: `docs/handoffs/evidence/s7/qe-lens/E1-empty-status.png` (`BCFR-5960`).
  - Mobile: `docs/handoffs/evidence/s7/qe-lens/E1-mobile.png`.
  - Close dismiss: `docs/handoffs/evidence/s7/qe-lens/E1-close-dismissed.png`.
- [x] **Stage 2 QE filter + masthead removal**
  - A1: `npx vitest run skills/customer-defect-triage/scripts/test/view/triage.test.mjs skills/customer-defect-triage/scripts/test/view/page-state.test.mjs` → **47/47** (29 + 18).
  - Masthead `#recorded-operator` gone. One filter `select[name="qe"]` with All + 12 live roster names.
  - E1 Yaoli live (empty, as T15 data): `docs/handoffs/evidence/s7/qe-lens/E2-qe-filter.png`.
  - xuyin live (proposed above comment-only): `docs/handoffs/evidence/s7/qe-lens/E2-qe-filter-xuyin.png`.
  - Yaoli no-progress (comment-only `BCIN-9182`, `BCFR-4734`): `docs/handoffs/evidence/s7/qe-lens/E2-yaolli-no-progress.png`.
  - Mobile: `docs/handoffs/evidence/s7/qe-lens/E2-qe-filter-mobile.png`.
  - All restores 25 live rows + attention/other sections. Latest Status still opens on `BCDA-10857`. Summary and journal still render; journal keeps its own operator filter.
  - Filter value is roster `accountId`; label is `displayName`. Rule (1) matches source `proposedQePOC` even when `proposalCopy` nulls it (`human_review_required`).
  - When `qe` is set, `attentionRows`/`otherRows` are empty so the board is one list sorted proposed → assignee → comment-only.
  - `OPERATOR_KEY` localStorage hydrate kept for Stage 3 last-used. `#recorded-operator` change handler removed.
  - Browser journeys: keyboard focus is `form.filters select[name="qe"]`; `needs-human-review` uses `recordOperator` init-script.

## Remaining (ordered)

- [ ] **Stage 3** Assign modal (Acting as / Assign to / required reason + optional note). Persist on command + append-only outcomes journal. Escalated still blocked. Land now — Assign on :4319 is disabled without the masthead unless localStorage already has an operator.
  - A1: `npx vitest run skills/customer-defect-triage/scripts/test/assignment/command.test.mjs skills/customer-defect-triage/scripts/test/view/page-state.test.mjs`
  - E1: `docs/handoffs/evidence/s7/qe-lens/E3-assign-modal.png` — `BCFR-5960` (Assign on).
- [ ] **Stage 4** Live roster + `nwang`. Deterministic ownership ranker. Rebuild hour projection onto :4319. Sealed 12-name universe unchanged.
- [ ] Fast-forward integration when a stage is ready (never squash). QE-lens PR: none yet.
- [ ] Rollback / Jenkins / Stage 7 write-gate / Feishu rotation — only if asked.

## Deviations

- T15 ranking was an uncalibrated LLM pass. Stage 4 of this plan **replaces** those scores.
- Operations resume still stamps one ledger disposition for every fingerprint. Per-ticket ranking lives on `result.json` + the hour projection.
- `nwang` is live-roster only so Stage 4 historical gates stay on 12 names.
- Stage 1 extracted `static/render-latest-status.mjs` so `render-live.mjs` stays ≤200 lines.
- Stage 1 modal CSS added `max-height: calc(100vh - 2rem)` + body scroll after mobile E1 clipped the title on a 2154-character Latest Status.
- Close did not dismiss: unconditional `dialog.status-modal { display: flex }` overrode UA `display: none`. Flex is now only on `[open]`.
- Stage 2 extracted `static/render-filters.mjs` so `render-live.mjs` stays 179 lines.
- Plan E1 said pick `yaolli` on Live. T15 Live has no Yaoli proposed/assignee matches; Yaoli comment-only tickets are stale-only. Official E2 is the empty Live Yaoli list; xuyin + no-progress Yaoli are the sort / comment-only proof.
- Playwright chromium `triage-medium` / `triage-mobile` still fail on a pre-existing `getByText('BCDA-1')` strict-mode collision (issue-key + key-trail). Not a Stage 2 regression; do not “fix” by changing the Current assignee / key-trail renderers unless asked.

## Awaiting human confirmation

- Ning Wang account `5c044c2fd8fae3561c1966c0` — change if wrong before Stage 4 live-roster approval.
- Unmapped CSS owners — optional; until named they go to `lizhu`.
- Stage 1 E1 and Stage 2 E1: exercised in-session. Formal `stage-done` not run. Proceed to Stage 3.

## Gotchas & landmines

- Parent orchestrator; `implementer` for code; TDD; tests in `scripts/test/…` mirroring `scripts/lib/…`.
- `static/**` must not import `scripts/` (browser static root).
- Do not mutate `CANDIDATE_ORDER`, `OWNER_UNIVERSE`, `qe-candidate-universe.json`, or `gates/stage-4/approvals/final-eligible-roster.json`.
- Do not overwrite `promoted.json` / sealed shadow/canary (`11d7a013`).
- Do not change Current assignee column renderer. CSS→QE is ranker-only (Stage 4), not a column overlay and not filter rule (2).
- Completeness-green can notify; keep hours incomplete or skip outbox.
- Stage 6 command already has `recordedOperator` — Stage 3 keeps the field, changes only how it is collected (modal + last-used localStorage).
- `assignControls` still disables Assign when `!operator`. Until Stage 3, live Assign stays off unless `customer-defect-triage.recorded-operator.v1` is set.
- Journal `operator` query key is the command-actor filter, not the removed masthead and not the QE lens (`qe`).
- Serve processes die after the 10h wrapper cap; restart with the snippet above. Current PID **15280**.
- `render-live.mjs` is 179 lines; Stage 3 modal HTML should be a new extract (do not push it back over 200).

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
# Implement Stage 3 only (Assign identity modal + reason + outcomes journal). TDD. Spawn implementer.
# Page: http://127.0.0.1:4319/  (T15 projection, serve PID 15280)
# E1 target: BCFR-5960
```
