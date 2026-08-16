# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) via [QE-lens / calibrate plan](../superpowers/plans/2026-08-15-customer-defect-triage-qe-lens-calibrate.md). **QE-lens Stages 1–4 plus the local Assign slice are implemented.** Next session: **grill → plan → implement** the 2026-08-16 enhancements (live Jira assign + comment mentions + AI proposal reason on the board). Do **not** implement until grill consensus and a written plan are approved. Do **not** auto-assign. Do **not** send Teams.

## Acceleration directive — start here in every session

**Plan approved. Stage 1 (plus CSS OR-map / `mapped to:` wording) and Stage 2 live Assign are implemented.** Path: `docs/superpowers/plans/2026-08-16-customer-defect-triage-assign-why.md`. `:4319` PID **32638** is the **Jira** adapter. Assign refresh-then-writes Jira `updated` (so reassign is not 409 on the comment bump) and appends `snapshot.journal`. Further Assign clicks write Jira. No Teams. No auto-assign. Do not edit sealed Stage 4 `OWNER_UNIVERSE` / `CANDIDATE_ORDER` / `promoted.json` (`11d7a013`).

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
| Ranker (Stage 1 + OR-map amendment) | CSS person maps to a **QE set**. Propose a non-`lizhu` QE only when domain hits **one of that set**. Xiaoning → `bizhu` or `yaolli`. Nshen → `pchen` or `yihu`. wjiang / Irene → `bxu` or `yatong` or `xuyin`. Mengyuan → `miyan` or `xuezhang` or `yaolli`. Qiong/Menglu stay `sxiong`. CSS-only / domain-only / set-vs-other-domain / unmapped CSS → `lizhu`. `nwang` never AI-proposed. Still no `accepted` without 0.90 and 0.85 |
| AI proposal **why** | Same cell, second paragraph. Parenthetical is `mapped to: {qe or OR-list}`, not bare `(yaolli)`. Both-hit names the agreed QE and that QE’s domain phrase. |
| Live Assign (Stage 2, landed) | Modal click: Jira `setAssignee` + one comment. Comment **mentions assignee and actor**. Template: `{@assignee}: the ticket is assigned to you by {@actor}. Reason: {modal reason}; {modal note}`. Then the existing audit marker. Do **not** change the Assign modal chrome. Proven on `BCFR-5960` comment `984674`. |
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
- Stage 1 + OR-map + Stage 2 landed on this branch (**uncommitted**). `:4319` PID **31826** is rebuilt T15 + **Jira** adapter.
- Integration: `codex/customer-defect-triage` (worktree `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills` on `codex/customer-defect-triage-s7-surface`)

## Branch + PR

- Branch: `codex/customer-defect-triage-s7-surface` (see `git log -1`; do not treat a stale SHA in this line as authority).
- Integration: `origin/codex/customer-defect-triage` last fast-forwarded to `ebfc1585`. Fast-forward only; never squash.
- QE-lens implementation PR: **none yet**.
- Sealed skeleton: `11d7a013`. Do not amend.

## Environment & ports

- Page: http://127.0.0.1:4319/ — T15 `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/hours/run-2026-08-15T15/projection.json`. Vibe backup: `projection.vibe.json`. Serve PID **31826** with **`createT15JiraServeOptions`**. Assign writes Jira. Disk T15 is not rewritten. Restart after `scripts/lib/**/*.mjs` or `static/**` edits.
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

## T15 snapshot after Stage 1 agreement rebuild (2026-08-16)

25 proposal-eligible rows. All `human_review_required` / `lizhu` @ 0.40. Why cases: css_only 6, css_domain_conflict 8, domain_only 4, unmapped_css 6, below_60_unmapped 1. Cards unchanged: All 25 / Escalated 4 / Needs AI or human schedule 5 / AI proposed **0** / Needs Human review **0** / No progress 28.

QE=`yaolli` live: **empty**. QE=`lizhu` live includes the old Xiaoning/Mengyuan/Nshen/Irene/Qiong CSS-mapped tickets plus unmapped CSS. Current assignee column still CSS names.

QE list includes `nwang`. `/api/operators` is still the Stage 6 twelve (Acting as). `projection.roster` is 13.

Eyeball Latest Status unchanged: `BCDA-10857` has text; `BCFR-5960` does not.

`BCFR-5960` Assign is still on. Disk T15 current assignee is still Xiaoning Cui. GET `/api/issues/BCFR-5960/assign` stays 404 (POST-only). Local adapter only.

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
- [x] **Plan written and approved** — `docs/superpowers/plans/2026-08-16-customer-defect-triage-assign-why.md`.
- [x] **Stage 1 — CSS+domain agreement + why** (uncommitted). Parent re-ran A1 23/23, A2 54/54, A3 15/15. T15 rebuilt via `applyOwnershipToProjection`. 25 eligible rows: css_only 6, css_domain_conflict 8, domain_only 4, unmapped_css 6, below_60_unmapped 1. Zero non-`lizhu` proposals. Zero `nwang` proposals.
  - `BCFR-5960` Xiaoning → `lizhu` / `css_only` / exact CSS-only sentence. Current assignee still Xiaoning Cui.
  - `BCDA-11122` Mengyuan → exact conflict sentence (panel stack / yatong).
  - `BCVE-9510` Jing Sun → exact unmapped sentence.
  - `BCED-6369` (no-progress view; not default live) → exact domain-only report/xuyin sentence.
  - E1 `docs/handoffs/evidence/s7/qe-lens/E6-why-css-only.png` + `E6-row-BCFR-5960.png`
  - E2 `docs/handoffs/evidence/s7/qe-lens/E6-why-conflict.png` + `E6-row-BCDA-11122.png`
  - E3 `docs/handoffs/evidence/s7/qe-lens/E6-why-unmapped-domain-policy.png` + row shots `E6-row-BCVE-9510.png`, `E6-row-BCED-6369.png`, `E6-row-BCDA-10857.png`, `E6-row-BCVE-9108.png`
  - E4 Yaoli live empty: `E6-yaolli-filter.png`. Those 10 CSS-mapped tickets now under QE=`lizhu`: `E6-lizhu-filter.png`. Mobile: `E6-why-mobile.png`, `E6-yaolli-lizhu-filter.png`. QE list still includes `nwang`.
  - GET `/api/issues/BCFR-5960/assign` still 404. No Jira write.
- [x] **CSS OR-map + `mapped to:` wording** (after Stage 1). Xiaoning → bizhu|yaolli; Nshen → pchen|yihu; wjiang/Irene → bxu|yatong|xuyin; Mengyuan → miyan|xuezhang|yaolli. Parent re-ran ranker/view/universe **105/105** then the extra both-hit domain-phrase test. T15 rebuilt.
  - `BCFR-5960`: `Current assignee is Xiaoning (mapped to: bizhu or yaolli), but no matching domain; fallback lizhu.`
  - `BCDA-11122`: Mengyuan mapped to miyan, xuezhang or yaolli vs panel stack (yatong).
  - `BCVE-9883`: Nshen mapped to pchen · viz (82%).
  - `BCIN-8640`: Irene mapped to xuyin · report (82%).
- [x] **Stage 2 live Jira Assign** on `BCFR-5960`. POST 200 `completed`. Jira assignee **Yaoli Li**. Comment `984674` by Xue Yin mentions yaolli then xuyin, text `Reason: Capacity; stage-2 live wire`, plus `Assignment audit` v1 marker. Comparison: `Human assigned a different QE` (suggested lizhu, selected yaolli). Escalated `BCFR-5847` still Assign-off. GET assign 404. Disk T15 still Xiaoning Cui.
  - `docs/handoffs/evidence/s7/qe-lens/E7-live-assign-bcfr-5960.png`
  - `docs/handoffs/evidence/s7/qe-lens/E7-jira-comment.txt`
  - `docs/handoffs/evidence/s7/qe-lens/E7-assign-still-off.png`
- [ ] Commit Stage 1 + OR-map + Stage 2 as separate commits (or one slice if you prefer). Fast-forward only. QE-lens PR: none yet.
- [ ] Switch `:4319` back to `createT15ServeOptions` if you do not want more live Jira writes.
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
- Stage 1 T15 has **zero** CSS+domain agreement rows. QE=`yaolli` live is empty (no proposed-to-Yaoli, no Jira-assignee-Yaoli, no leftover Yaoli-only comments on the live 25). The old 10 Xiaoning/Mengyuan/Nshen tickets are QE=`lizhu` fallbacks. Current assignee column still shows the CSS names.
- `BCED-6369` domain-only why is on **No progress ≥14 days** (`inTriage: false`, stale), not the default live 25.
- `BCDA-10857` is escalated **and** processed, so the AI cell is `Policy exception — no QE proposal` (escalated wins). Processed-without-escalation copy was eyeballed on `BCVE-9108`.
- View `proposal.proposedQePOC` is now the suggested QE for ranked rows. `comparisonCopy` was not edited; it starts working once that field is set. Playwright `BCDA-42` still has null suggested QE.
- For `both`, why `domainQe` is the **agreed** QE (not `primaryDomainOf`). `BCVE-9836` proposes `yihu` and says export, even though the haystack also hits report.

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
- Confirm the new `mapped to:` sentences and the live `BCFR-5960` Jira comment (`984674`). `:4319` is still Jira-wired.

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
- Serve processes die after the 10h wrapper cap. Current PID **31826** (**Jira** adapter).
- `app.js` is 200 lines — do not grow it; extract if needed.
- Rebuild T15 with `applyOwnershipToProjection(projection, { roster: loadLiveEligibleRoster(liveDoc) })`. Do not hand-edit proposal fields.
- `toPresentationRoster` uses `candidateName` as `displayName` (`yaolli`, `nwang`, …).
- Disk T15 `BCFR-5960` current assignee is still Xiaoning. Memory + Jira are Yaoli. Restarting `:4319` reloads Xiaoning from disk until the next hour rebuild, then Jira reread will show Yaoli if ingest runs.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
# Stage 1 + OR-map + Stage 2 are in (uncommitted).
# Page: http://127.0.0.1:4319/  (T15 + Jira assign, PID 31826)
# Jira BCFR-5960 is now Yaoli Li; comment 984674.
# Do not edit sealed OWNER_UNIVERSE / CANDIDATE_ORDER / promoted.json (11d7a013).
```
