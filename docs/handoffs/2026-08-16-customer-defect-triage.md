# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) via [QE-lens / calibrate plan](../superpowers/plans/2026-08-15-customer-defect-triage-qe-lens-calibrate.md). **Next work is Stage 2** (QE filter + remove recorded-operator masthead). Stage 1 Latest Status modal is implemented and Close-dismiss is verified.

## Acceleration directive — start here in every session

**Implement Stage 2** of [docs/superpowers/plans/2026-08-15-customer-defect-triage-qe-lens-calibrate.md](../superpowers/plans/2026-08-15-customer-defect-triage-qe-lens-calibrate.md). Parent stays orchestrator; spawn `implementer` for the code. TDD. Do not start Stage 3 until Stage 2 A1/E1 can be shown (prefer landing 2 and 3 in the same session once 2 is green — Assign breaks after masthead removal). Do not auto-assign. Do not send Teams. Do not edit sealed Stage 4 `OWNER_UNIVERSE` / `CANDIDATE_ORDER` / `promoted.json` (`11d7a013`).

Commit the staged Stage 1 tree **before** writing Stage 2, or keep Stage 1 as one commit and Stage 2 as the next. Fast-forward only; never squash.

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
| Recorded operator masthead | **Remove in Stage 2.** Assign identity is a per-click modal (Stage 3) |
| No Teams / no auto-assign | Still in force |
| Ranker (Stage 4) | Meeting Note ownership + CSS→QE + history. Score &lt; 0.60 → `lizhu` + reason. Still no `accepted` without 0.90 and 0.85 |
| `nwang` | Live roster only (`5c044c2fd8fae3561c1966c0`). Do **not** rewrite the sealed 12-name Stage 4 universe |

## Stage status

- Plan: `docs/superpowers/plans/2026-08-15-customer-defect-triage-qe-lens-calibrate.md`
- Dashboard-fix plan: implemented (six-card strip + attention + stale tab)
- Campaign Stage 6 closed (PR #717). Stage 7 shadow/canary approved.
- QE-lens **Stage 1 — Latest Status modal**: implemented. A1 14/14. E1 captured. Close dismiss verified. **Not committed. No stage PR. No `stage-done`.**
- Next: **Stage 2 — QE lens filter and masthead removal**
  - Milestone (verbatim): “The corner recorded-operator control is gone. The filter row has one **QE** dropdown (`All` + live roster names). Picking a person shows every row that matches **at least one** of: proposed QE is that person, **or** Jira Current assignee is that person, **or** that person left a rostered QE comment. Those matches sort proposed → current-assignee → comment-only → updated → priority.”
- After that: Stage 3 Assign identity modal → Stage 4 live `nwang` + ownership ranker on :4319
- Integration: `codex/customer-defect-triage` (worktree `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills` on `codex/customer-defect-triage-s7-surface`)

## Branch + PR

- Branch: `codex/customer-defect-triage-s7-surface` at **`65e091ff`** plus **staged uncommitted Stage 1**.
- Staged (not committed): Latest Status modal + Close-dismiss fix + E1 evidence + this handoff.
- Integration: `origin/codex/customer-defect-triage` last fast-forwarded to `ebfc1585`. Fast-forward only; never squash.
- QE-lens implementation PR: **none yet**.
- Sealed skeleton: `11d7a013`. Do not amend.

## Environment & ports

- Page: http://127.0.0.1:4319/ — T15 projection `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/hours/run-2026-08-15T15/projection.json`. Serve PID **12595**. Restart after `scripts/lib/**/*.mjs` or `static/**` edits. Static must not import `scripts/`.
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
- A1 command: `npx vitest run skills/customer-defect-triage/scripts/test/view/page-state.test.mjs` (14 passed after Close fix)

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

Eyeball Latest Status: `BCDA-10857` has text (True Origin Forward Booking Trend); `BCFR-5960` does not (`latestStatus: null`). Today no Live row is assigned to Yaoli’s Jira account — Stage 2 Yaoli filter will match proposed-to-Yaoli **or** commented-by-Yaoli.

## Done (with evidence)

- [x] Dashboard strip, attention queue, stale tab, dated-summary wiring.
- [x] T15 `--proposal-needed` stop/resume. No Teams, no Assign.
- [x] Below-gate copy `No proposal · {qe} · {pct}% < 90% gate` (`9a0782bb`).
- [x] Grill + plan written and revised (OR filter; Current assignee column untouched).
- [x] **Stage 1 Latest Status modal** — link only when text exists; page `<dialog>` shows the text; empty slot has no link and no `—`.
  - A1: `npx vitest run skills/customer-defect-triage/scripts/test/view/page-state.test.mjs` → **14/14**.
  - E1: `docs/handoffs/evidence/s7/qe-lens/E1-latest-status.png` (`BCDA-10857` modal open).
  - Empty: `docs/handoffs/evidence/s7/qe-lens/E1-empty-status.png` (`BCFR-5960`).
  - Mobile: `docs/handoffs/evidence/s7/qe-lens/E1-mobile.png`.
  - Close dismiss: `docs/handoffs/evidence/s7/qe-lens/E1-close-dismissed.png` (browser: `open: false`, `display: none`).
- [x] Close-button bug fixed (flex only on `[open]`; `:not([open]) { display: none }`; `data-action="close-latest-status"`).

## Remaining (ordered)

- [ ] **Commit staged Stage 1** (modal + Close fix + evidence + this handoff). Do not include Stage 2 in that commit.
- [ ] **Stage 2** Remove `#recorded-operator` from `static/render-shell.mjs`. Add one **QE** filter (`All` + live roster) with OR inclusion + sort. **Do not change** the Current assignee column. Update `scripts/lib/view/query.mjs` / `constants.mjs`, `static/state.mjs`, `static/render-live.mjs`, page-state + triage + query tests, and browser journeys that focus `#recorded-operator`.
  - A1: `npx vitest run skills/customer-defect-triage/scripts/test/view/triage.test.mjs skills/customer-defect-triage/scripts/test/view/page-state.test.mjs`
  - E1: `docs/handoffs/evidence/s7/qe-lens/E2-qe-filter.png` — pick `yaolli` then `All`.
- [ ] **Stage 3** Assign modal (Acting as / Assign to / required reason + optional note). Persist on command + append-only outcomes journal. Escalated still blocked. Land soon after Stage 2 — Assign is broken once the masthead is gone.
- [ ] **Stage 4** Live roster + `nwang`. Deterministic ownership ranker. Rebuild hour projection onto :4319. Sealed 12-name universe unchanged.
- [ ] Fast-forward integration when a stage is ready (never squash). QE-lens PR: none yet.
- [ ] Rollback / Jenkins / Stage 7 write-gate / Feishu rotation — only if asked.

## Deviations

- T15 ranking was an uncalibrated LLM pass. Stage 4 of this plan **replaces** those scores.
- Operations resume still stamps one ledger disposition for every fingerprint. Per-ticket ranking lives on `result.json` + the hour projection.
- `nwang` is live-roster only so Stage 4 historical gates stay on 12 names.
- Stage 1 extracted `static/render-latest-status.mjs` so `render-live.mjs` stays ≤200 lines (199).
- Stage 1 modal CSS added `max-height: calc(100vh - 2rem)` + body scroll after mobile E1 clipped the title on a 2154-character Latest Status.
- Close did not dismiss: unconditional `dialog.status-modal { display: flex }` overrode UA `display: none`. Flex is now only on `[open]`.

## Awaiting human confirmation

- Ning Wang account `5c044c2fd8fae3561c1966c0` — change if wrong before Stage 4 live-roster approval.
- Unmapped CSS owners — optional; until named they go to `lizhu`.
- Stage 1 E1: exercised in-session (open + Close). Formal `stage-done` not run. Proceed to Stage 2.

## Gotchas & landmines

- Parent orchestrator; `implementer` for code; TDD; tests in `scripts/test/…` mirroring `scripts/lib/…`.
- `static/**` must not import `scripts/` (browser static root).
- Do not mutate `CANDIDATE_ORDER`, `OWNER_UNIVERSE`, `qe-candidate-universe.json`, or `gates/stage-4/approvals/final-eligible-roster.json`.
- Do not overwrite `promoted.json` / sealed shadow/canary (`11d7a013`).
- Do not change Current assignee column renderer. CSS→QE is ranker-only (Stage 4), not a column overlay and not filter rule (2).
- Completeness-green can notify; keep hours incomplete or skip outbox.
- Browser journeys still look for `#recorded-operator` — Stage 2 **must** update `scripts/test/browser/customer-defect-triage.spec.mjs` and `scripts/test/browser/journeys.mjs`.
- Assign today requires recorded operator; after Stage 2 that path is broken until Stage 3 lands.
- Stage 1 is staged on `65e091ff`. Commit it first so Stage 2 is a separate slice.
- Serve processes die after the 10h wrapper cap; restart with the snippet above.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
# 1) Commit the already-staged Stage 1 (modal + Close + evidence + handoff).
# 2) Read docs/superpowers/plans/2026-08-15-customer-defect-triage-qe-lens-calibrate.md Stage 2.
# 3) Implement Stage 2 only (QE filter + remove #recorded-operator). TDD. Spawn implementer.
# Page: http://127.0.0.1:4319/  (T15 projection, serve PID 12595)
```
