# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md). **Next work is the QE-lens / calibrate plan**, not more T15 vibe ranking and not Stage 7 write-gate.

## Acceleration directive — start here in every session

**Implement** [docs/superpowers/plans/2026-08-15-customer-defect-triage-qe-lens-calibrate.md](../superpowers/plans/2026-08-15-customer-defect-triage-qe-lens-calibrate.md) starting at **Stage 1**. Parent stays orchestrator; spawn `implementer` for each stage. TDD. Do not start Stage 2+ until Stage 1 A1/E1 can be shown. Do not auto-assign. Do not send Teams. Do not edit sealed Stage 4 `OWNER_UNIVERSE` / `CANDIDATE_ORDER` / `promoted.json` (`11d7a013`).

## Locked user rules — do not re-litigate

| Rule | Meaning |
|---|---|
| Escalated ⇒ no human or AI assign | Includes scheduled `BCFR-5847` |
| Rostered QE comments ⇒ not proposal-eligible | `BCDA-10857` / `BCVE-9108` stay Assign-off |
| Affected Customers | Live Jira overlay. No prefix. v2 body-free |
| Latest Status | Overlay only. **Stage 1:** link + modal when text exists; **no link and no “—” when empty** |
| Current assignee **column** | **No change.** Show Jira as-is (null stays null / Unassigned). No QE overlay |
| QE filter | **One** dropdown (`All` + live roster). Inclusion is **OR**: proposed QE **or** exact Jira Current assignee **or** rostered QE commenter. Sort: proposed → current-assignee → comment-only → updated → priority |
| “Current assignee” in that filter | Not a dropdown. Read-only match on the existing column’s `accountId` |
| Recorded operator masthead | **Remove.** Assign identity is a per-click modal (Stage 3) |
| No Teams / no auto-assign | Still in force |
| Ranker (Stage 4) | Meeting Note ownership + CSS→QE + history. Score &lt; 0.60 → `lizhu` + reason. Still no `accepted` without 0.90 and 0.85 |
| `nwang` | Live roster only (`5c044c2fd8fae3561c1966c0`). Do **not** rewrite the sealed 12-name Stage 4 universe |

## Stage status

- Plan to execute: `docs/superpowers/plans/2026-08-15-customer-defect-triage-qe-lens-calibrate.md` (grill settled; last revisions: OR filter, Current assignee column untouched)
- Dashboard-fix plan: implemented (six-card strip + attention + stale tab)
- Just closed: Stage 6 (PR #717). Stage 7 shadow/canary approved. Prod hours T13 (no rank) and T15 (`--proposal-needed`) driven
- Next: **Stage 1 — Latest Status modal**
  - Milestone (verbatim): “Live rows with Latest Status text show a “Latest status” link; the modal shows that text; rows without text have no link and no “—”.”
- After that: Stage 2 QE filter + masthead removal → Stage 3 Assign identity modal → Stage 4 live `nwang` + ownership ranker on :4319
- Integration: `codex/customer-defect-triage` (worktree `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills` on `codex/customer-defect-triage-s7-surface`)

## Branch + PR

- Branch: `codex/customer-defect-triage-s7-surface` at **`9a0782bb`** plus this handoff/plan commit.
- Integration: `origin/codex/customer-defect-triage` last fast-forwarded to `ebfc1585` (metric strip). Surface is **ahead** (`9a0782bb` = T15 handoff + below-gate proposal copy). Fast-forward only; never squash.
- No implementation PR for the QE-lens plan yet.
- Sealed skeleton: `11d7a013`. Do not amend.

## Environment & ports

- Page: http://127.0.0.1:4319/ — T15 projection `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/hours/run-2026-08-15T15/projection.json`. Last serve PID `60020`. Restart after `scripts/lib/**/*.mjs` or `static/**` edits. Static must not import `scripts/`.
- Production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`
- T15 run: `runs/run-2026-08-15T15/` (spawn-manifest, result, report, `ranking/scored.json`, `ranking/decisions.json`)
- Run lease **released**
- Meeting Note (ranker tables): https://microstrategy.atlassian.net/wiki/spaces/CQT/pages/4877648545/Meeting+Note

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

Eyeball Latest Status: `BCDA-10857` has text; `BCFR-5960` does not.

## Done (with evidence)

- [x] Dashboard strip, attention queue, stale tab, dated-summary wiring.
- [x] T15 `--proposal-needed` stop/resume. No Teams, no Assign.
- [x] Below-gate copy `No proposal · {qe} · {pct}% < 90% gate` (`9a0782bb`).
- [x] Grill + plan written and revised (OR filter; Current assignee column untouched).

## Remaining (ordered)

- [ ] **Stage 1** Latest Status modal (plan A1/E1).
- [ ] **Stage 2** Remove `#recorded-operator`. Add **QE** filter with OR + sort. Do not change the Current assignee column.
- [ ] **Stage 3** Assign modal (Acting as / Assign to / required reason + note). Persist on command + append-only outcomes journal. Escalated still blocked.
- [ ] **Stage 4** Live roster + `nwang`. Deterministic ownership ranker. Rebuild hour projection onto :4319. Sealed 12-name universe unchanged.
- [ ] Fast-forward integration when a stage is ready (never squash).
- [ ] Rollback / Jenkins / Stage 7 write-gate / Feishu rotation — only if asked.

## Deviations

- T15 ranking was an uncalibrated LLM pass. Stage 4 of this plan **replaces** those scores.
- Operations resume still stamps one ledger disposition for every fingerprint. Per-ticket ranking lives on `result.json` + the hour projection.
- `nwang` is live-roster only so Stage 4 historical gates stay on 12 names.

## Awaiting human confirmation

- Ning Wang account `5c044c2fd8fae3561c1966c0` — change if wrong before Stage 4 live-roster approval.
- Unmapped CSS owners — optional; until named they go to `lizhu`.
- none for Stage 1–3 product rules (grill closed).

## Gotchas & landmines

- Parent orchestrator; `implementer` for code; TDD; tests in `scripts/test/…` mirroring `scripts/lib/…`.
- `static/render-live.mjs` must not import `scripts/` (browser static root).
- Do not mutate `CANDIDATE_ORDER`, `OWNER_UNIVERSE`, `qe-candidate-universe.json`, or `gates/stage-4/approvals/final-eligible-roster.json`.
- Do not overwrite `promoted.json` / sealed shadow/canary (`11d7a013`).
- Do not change Current assignee column renderer.
- Completeness-green can notify; keep hours incomplete or skip outbox.
- Browser journeys still look for `#recorded-operator` — Stage 2 must update those tests.
- Assign today requires recorded operator; after Stage 2 that path is broken until Stage 3 lands. Prefer finishing 2 and 3 in the same session if both are in scope.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
# Read docs/superpowers/plans/2026-08-15-customer-defect-triage-qe-lens-calibrate.md
# Implement Stage 1 only (Latest Status modal). TDD. Spawn implementer for the code.
# Page: http://127.0.0.1:4319/  (T15 projection)
```
