# Plan: Ranker agreement, AI why, live Jira Assign

**Status:** Approved 2026-08-16. Implement Stage 1 only until Stage 1 closes.

## Context (required)

QE-lens Stages 1–4 plus the local Assign slice are on `codex/customer-defect-triage-s7-surface` (`336c18e1` handoff). Grill for the 2026-08-16 enhancements is **closed**. This plan is the gate before any code.

Facts on disk today:

- Ranker (`scripts/lib/proposal/ownership-rank.mjs`) proposes a non-`lizhu` QE from **either** CSS map (0.82) **or** domain (0.64). CSS wins when both fire, even if they name different people. Xiaoning + “Report dashboard” still proposes `yaolli` (`ownership-rank.test.mjs` lines 27–41).
- T15 hour `run-2026-08-15T15` (25 proposal-eligible rows) has **zero** CSS+domain agreement rows. Classified against the live signals: CSS-only 6, CSS-vs-domain 8, domain-only 4, unmapped CSS 6, neither 1. After the settled rule, every eligible T15 row proposes `lizhu`.
- AI cell is one escaped paragraph of `proposal.copy` (`static/render-live.mjs:104`). Below-gate `proposalCopy` (`scripts/lib/view/comment.mjs:54–71`) never emits a why sentence. `fallbackReason` is stored but only shown when it is also `unmapped_css` / `below_60_unmapped`.
- View `proposal.proposedQePOC` is **null** below gate (`comment.mjs:68`). After Assign, `comparisonCopy` (`static/state.mjs:73–78`) therefore says `Human selected · No AI proposal` even when the cell named a QE.
- `:4319` uses `createLocalAssignmentAdapter` (`scripts/lib/http/local-assignment.mjs`). Memory only. Disk T15 and Jira unchanged. GET `/api/issues/:key/assign` is POST-only (404 is expected).
- Production writer already exists: `executeAssignmentWrites` (`mutation.mjs:125`) calls `setAssignee` then `addComment`. Today’s comment is audit-only (`buildAssignmentComment` in `comment.mjs:71–73`). Mentions: `lib/jira/adf.mjs` `buildMentionNode` / `buildCommentPayload`. `buildCommentPayload` dumps mentions then one text blob — **not** the settled inline template. `adfToText` skips mention nodes; `parseMarker` still finds the JSON fence.
- `createAssignmentCommand` stores `assignmentReason` / `assignmentNote` but they are **outside** `hashAssignmentPayload` (`PAYLOAD_KEYS` in `command.mjs:10–14`). `appendOutcome(entry)` is one-arg; wrap `appendOutcome(journal, entry)` at the adapter.
- Acting as is the Stage 6 twelve (`operator-directory.json`). Assign-to / eligibility for humans must use the live 13 (`live-eligible-roster.json`, includes `nwang`). Sealed `CANDIDATE_ORDER` / `OWNER_UNIVERSE` / `promoted.json` stay untouched.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Agreement rule | Propose a non-`lizhu` QE only when CSS map **and** domain name **that same** QE. CSS-only, domain-only, CSS-vs-other-domain, unmapped CSS → `lizhu`. `nwang` is never `proposedQePOC` (no CSS map; extra guard if domain hits `nwang`) | Keep today’s CSS-wins 0.82 | Low in code; **high on the board** — T15 Yaoli live list of 10 CSS-mapped rows goes away |
| Fallback score / reason | Agreement: still 0.82, `below_threshold`, `fallbackReason` null. Disagreement / CSS-only / domain-only: `lizhu` @ **0.40** with new reasons `css_only`, `domain_only`, `css_domain_conflict`. `unmapped_css` and `below_60_unmapped` unchanged | Keep 0.82 on the cell while proposing `lizhu` | Low |
| Why storage | Ranker emits structured `proposalWhy: { case, sentence, cssDisplayName, cssQe, domainLabel, domainQe }`. `applyOwnershipToProjection` copies it. View keeps a one-line headline and puts `sentence` on `proposal.why` | Bake the sentence only into `copy` | Low |
| Why render | Same AI proposal cell, second `<p class="proposal-why">`. No new column. Modal chrome unchanged | Single concatenated `<p>` | Low |
| Why sentences | Verbatim grill table. Domain phrases from the map below. CSS short names from the CSS map (Xiaoning, Mengyuan, Nshen, Qiong, Irene, Menglu). Unmapped uses the Jira display name (`Jing Sun`) | Free-form LLM prose | Low |
| Multiple domain hits | Name the first match in `LIVE_CANDIDATE_ORDER` (skip `nwang` as a proposed person). Example: `BCVE-9836` haystack hits `sxiong,xuyin,yihu,miyan` → phrase for `sxiong` | Join every hit | Low |
| Neither CSS nor domain | Keep `below_60_unmapped`. Why: `No CSS map and no matching domain; fallback lizhu.` | Reuse the domain-only sentence | Low |
| T15 both-hit row | **None today.** Agreement sentence is proven by A1 fixtures only (Xiaoning + `SelectorBackend` / `RWD`). Do not hand-edit T15 summaries to invent a both-hit | Overlay a fake T15 row | None if we stay fixture-only |
| Comparison after Assign | For ranked (non-policy) rows, view `proposal.proposedQePOC` carries the **suggested** QE even below gate. `comparisonCopy` then says `AI proposed · Human assigned` / `Human assigned a different QE`. Escalated / processed stay null | Leave the “No AI proposal” quirk | Low; updates `triage.test.mjs` + Playwright `Human selected · No AI proposal` fixture |
| Live serve default | Stage 1 keeps `createLocalAssignmentAdapter`. Stage 2 adds `createJiraAssignmentAdapter` and a separate T15 live-serve constructor. Default `:4319` does **not** silently write Jira until Stage 2 restart | Flip `:4319` to Jira in Stage 1 | High — accidental assigns |
| Comment ADF | New `buildAssignmentNarrative` interleaves mention nodes: `{@assignee}: the ticket is assigned to you by {@actor}. Reason: {label}; {note}` then the existing `Assignment audit` fence. Do **not** use `buildCommentPayload` (wrong mention placement). Reason label is the modal label (`Capacity`, not `capacity`) | Plain-text `@name` | Medium if Jira stops notifying |
| Recovery comment | Same narrative + `RECOVERY_MARKER` so a repaired comment still notifies | Audit-only recovery | Low |
| Eligibility on live write | `requireEligible` uses **live** roster (13, includes `nwang`). Acting-as snapshot still uses the approved twelve. `hashAssignmentPayload` keys unchanged | Sealed 12 — would reject Assign-to `nwang` | Medium |
| Snapshot after live write | On completed command, patch the in-memory projection the same way the local adapter does (assignee + command). Do **not** rewrite disk T15 | Wait for the next hour rebuild | Low |

### Domain phrases (why sentences)

| QE | Phrase |
|---|---|
| `yaolli` | selector/RWD |
| `sxiong` | grids/auth |
| `xuyin` | report |
| `pchen` | viz |
| `xuezhang` | transaction |
| `yihu` | export |
| `bizhu` | workflow |
| `yatong` | panel stack |
| `lizhu` | collaboration |
| `shuanwang` | BI Web |
| `bxu` | application / content group |
| `miyan` | iOS / cache |
| `nwang` | library-web-mobile (never a proposed QE) |

## Assumptions & open questions (required)

- Assumed the grill’s T15 consequence is accepted: after Stage 1, QE=`yaolli` live is no longer the 10 Xiaoning/Mengyuan/Nshen rows (Current assignee is still those CSS accounts; filter rule (2) is exact `accountId`). Those rows move to QE=`lizhu` as fallbacks.
- Assumed Ning Wang `5c044c2fd8fae3561c1966c0` is still correct.
- Assumed Stage 6 operator-directory approval (`docs/handoffs/evidence/s6/E2/operator-directory.json`) plus `lib/jira` env (`getJiraConfig`) are enough for Stage 2 live writes.
- Assumed first live ticket remains `BCFR-5960` even after it becomes a `lizhu` / `css_only` row (Assign stays on; that is a human override of a below-gate fallback, so `overrideReason` stays null).
- Open (does **not** block Stage 1): durable command-store path under `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`. Stage 2 uses an in-process `Map` plus the existing mutation receipts unless a file store already exists at implement time.
- Open (does **not** block): unmapped CSS owners still unnamed → `lizhu` + `unmapped_css`.

## Out of scope (required)

- Auto-assign. Teams / Feishu.
- Editing sealed Stage 4 `OWNER_UNIVERSE`, `CANDIDATE_ORDER`, `qe-candidate-universe.json`, `gates/stage-4/approvals/final-eligible-roster.json`, `promoted.json` (`11d7a013`).
- Adding `nwang` to `operator-directory.json`.
- Changing the Current assignee **column** (still Jira as-is, including CSS names and null).
- Changing Assign modal chrome (no template preview).
- Extending `hashAssignmentPayload` keys.
- Counting below-gate rows on the Stage 3 **AI proposed** card (still `inTriage` / `accepted` only).
- Formal `/stage-done` / stage PRs unless asked. Fast-forward only; never squash.
- Rollback / Jenkins / Stage 7 write-gate.

---

## Stages (required for multi-stage work)

**Integration branch:** `codex/customer-defect-triage-s7-surface` — keep this worktree. Separate commits per stage. No new Stage-4 seal.

### Stage 1 — CSS+domain agreement + why in the AI cell

**Milestone:** Live ranking proposes a non-`lizhu` QE only when CSS and domain name that same person. Every ranked (non-policy) row shows the settled 1–2 sentence why in the existing AI proposal cell. T15 is rebuilt. Escalated / rostered-QE-processed copy is unchanged. Sealed 12-name universe is unchanged. `:4319` still does not write Jira.

**Branch:** `codex/customer-defect-triage-s7-surface`

**Files touched:** `scripts/lib/proposal/ownership-rank.mjs`, new `scripts/lib/proposal/proposal-why.mjs`, `scripts/lib/proposal/apply-ownership.mjs`, `scripts/lib/view/comment.mjs`, `static/render-live.mjs`, `static/state.mjs` (comparison only), tests under `scripts/test/proposal/` and `scripts/test/view/`, T15 `projection.json` via `applyOwnershipToProjection` (keep `projection.vibe.json`)

**Implementation notes (TDD; parent orchestrates, `implementer` writes):**

1. Red: rewrite `ownership-rank.test.mjs` so Xiaoning + report is `lizhu` / `css_domain_conflict` (or `css_only` if the haystack no longer hits `xuyin` in the fixture). Add both-hit (Xiaoning + SelectorBackend/RWD → `yaolli` @ 0.82), CSS-only, domain-only, `nwang` domain-only → `lizhu`. Keep unmapped Jing Sun and history-cap tests.
2. Green: `decide()` requires `css.mappedQe` ∈ `domainOwners` and that name is not `nwang`. Extract why builders so `ownership-rank.mjs` stays under 200 lines.
3. `proposalCopy` keeps the headline; sets `why` from `row.proposalWhy.sentence`; for ranked non-policy rows sets `proposedQePOC` to the suggested QE. Policy / processed / missing-evidence branches unchanged (no why).
4. `render-live.mjs` second paragraph when `row.proposal.why` exists. Do not grow `app.js` (already 200).
5. Rebuild T15 only through `applyOwnershipToProjection(projection, { roster: loadLiveEligibleRoster(liveDoc) })`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Agreement ranker + why sentences | `npx vitest run skills/customer-defect-triage/scripts/test/proposal/ownership-rank.test.mjs skills/customer-defect-triage/scripts/test/proposal/apply-ownership.test.mjs skills/customer-defect-triage/scripts/test/proposal/proposal-why.test.mjs` | Exit 0; Xiaoning+SelectorBackend → `yaolli` 0.82 + both-hit sentence; Xiaoning+no domain → `lizhu` + CSS-only sentence; Jing Sun → `unmapped_css` sentence; domain-only export → `lizhu` + domain-only sentence; Mengyuan+panel stack → conflict sentence; `nwang` never `proposedQePOC`; sealed inputs not imported |
| A2 | View headline + why + comparison | `npx vitest run skills/customer-defect-triage/scripts/test/view/triage.test.mjs skills/customer-defect-triage/scripts/test/view/page-state.test.mjs` | Exit 0; ranked row `proposal.why` is the sentence; `proposal.proposedQePOC` is the suggested QE; escalated/processed copy has no why; after completed assign with a suggested QE, comparison is not `Human selected · No AI proposal` |
| A3 | Stage 4 universe untouched | `npx vitest run skills/customer-defect-triage/scripts/test/owner/roster-policy.test.mjs skills/customer-defect-triage/scripts/test/owner/candidate-universe.test.mjs` | Exit 0; `CANDIDATE_ORDER` still exact 12; no `nwang` in the sealed universe |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | CSS-only why | http://127.0.0.1:4319/ — `BCFR-5960` (Xiaoning, no domain hit) | Headline names `lizhu`. Second line exactly: `Current assignee is Xiaoning (yaolli), but no matching domain; fallback lizhu.` Current assignee column still `Xiaoning Cui`. No Jira write | `docs/handoffs/evidence/s7/qe-lens/E6-why-css-only.png` |
| E2 | Conflict why | same board — `BCDA-11122` (Mengyuan, panel stack → `yatong`) | Second line exactly: `Current assignee is Mengyuan (yaolli), but domain falls into panel stack (yatong); fallback lizhu.` | `docs/handoffs/evidence/s7/qe-lens/E6-why-conflict.png` |
| E3 | Unmapped + domain-only + policy | `BCVE-9510` (Jing Sun); `BCED-6369` (Ran Yu / report); `BCDA-10857` (processed) | Jing Sun: `Current assignee is Jing Sun (unmapped CSS); fallback lizhu.` `BCED-6369`: `Domain falls into report (xuyin), but no CSS map; fallback lizhu.` `BCDA-10857`: still `QE processing known — not proposal eligible` with no why | `docs/handoffs/evidence/s7/qe-lens/E6-why-unmapped-domain-policy.png` |
| E4 | Yaoli filter after rebuild | QE=`yaolli` then QE=`lizhu` | Yaoli list is **not** the old 10 CSS-mapped rows. Those rows appear under `lizhu`. `nwang` still in the QE dropdown. Mobile 375px: why wraps, no overlap with Assign | `docs/handoffs/evidence/s7/qe-lens/E6-yaolli-lizhu-filter.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Non-`lizhu` only when CSS and domain agree | A1 |
| Settled why sentences on ranked rows | A1, A2, E1, E2, E3 |
| T15 rebuilt; Yaoli CSS-only list gone | E1, E4 |
| Escalated / processed copy unchanged | A2, E3 |
| Sealed 12-name universe unchanged | A3 |
| `:4319` still local / no Jira | E1 (Current assignee stays Xiaoning on disk reread) |

### Stage 2 — Live Jira Assign + mention comment

**Milestone:** One **Assign & comment** click on `BCFR-5960` sets the Jira assignee and posts one comment that ADF-mentions assignee and actor in the settled template, then the existing audit marker. Modal UI is unchanged. Escalated / processed stay Assign-off. No Teams. GET assign remains 404.

**Branch:** `codex/customer-defect-triage-s7-surface`

**Files touched:** `scripts/lib/assignment/comment.mjs`, new `scripts/lib/assignment/narrative.mjs`, `scripts/lib/assignment/mutation.mjs` (call site only if needed), new `scripts/lib/http/jira-assignment.mjs`, `scripts/lib/http/local-assignment.mjs` (keep; add live T15 options), tests under `scripts/test/assignment/` and `scripts/test/http/`

**Implementation notes:**

1. Red: narrative tests — ADF paragraph has mention `id`s for selected + actor in that order; `adfToText` still contains `Assignment audit` and the JSON `marker`; `findValidMarker` still matches. Adapter tests with fake Jira: `setAssignee` then `addComment` once; invalid body 400; wrap `appendOutcome`.
2. Green: `buildAssignmentComment` becomes narrative + existing fence. Recovery uses the same narrative + `RECOVERY_MARKER`.
3. `createJiraAssignmentAdapter` calls `createAssignmentCommand` with live roster as `rosterPolicy`, approved operator directory, `getJiraConfig` / `setAssignee` / `addComment` / `getIssue` / `getAllIssueComments`, and `appendOutcome: (entry) => { journal = appendOutcome(journal, entry) }`. After `completed`, patch the in-memory snapshot like the local adapter.
4. Restart `:4319` with the live constructor only for this stage’s E1. Fixture server stays local.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Narrative ADF + marker parse | `npx vitest run skills/customer-defect-triage/scripts/test/assignment/comment.test.mjs skills/customer-defect-triage/scripts/test/assignment/narrative.test.mjs` | Exit 0; comment ADF has two `mention` nodes (assignee then actor); reason label `Capacity`; note included; `findValidMarker` still finds `customer-defect-triage/assignment/v1`; payload hash keys unchanged |
| A2 | Writer order + adapter validation | `npx vitest run skills/customer-defect-triage/scripts/test/assignment/reconcile.test.mjs skills/customer-defect-triage/scripts/test/http/jira-assignment.test.mjs skills/customer-defect-triage/scripts/test/http/local-assignment.test.mjs` | Exit 0; fake Jira `setAssignee` then one `addComment`; local adapter tests still pass; missing note/reason still 400; GET not registered |
| A3 | Modal chrome unchanged | `npx vitest run skills/customer-defect-triage/scripts/test/view/page-state.test.mjs` | Exit 0; Assign dialog still Acting as / Assign to / reason / required Note; no template preview node |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Live `BCFR-5960` | Restart `:4319` with the Jira adapter. Open http://127.0.0.1:4319/ `BCFR-5960`. Acting as `xuyin`, Assign to `yaolli`, reason Capacity, note `stage-2 live wire`. Submit | Modal chrome identical to E5. Live region `Assigned BCFR-5960`. Current assignee becomes `yaolli` (not Xiaoning). Jira issue assignee is Yaoli; one new service comment: mention Yaoli, mention Xue Yin, text `the ticket is assigned to you by` + `Reason: Capacity; stage-2 live wire`, then `Assignment audit` JSON. No Teams. GET `/api/issues/BCFR-5960/assign` still 404 | `docs/handoffs/evidence/s7/qe-lens/E7-live-assign-bcfr-5960.png` plus Jira comment screenshot `E7-jira-comment.png` |
| E2 | Policy still blocked | `BCFR-5847` (escalated) and `BCDA-10857` (processed) | Assign still off. No new Jira comments on those keys | `docs/handoffs/evidence/s7/qe-lens/E7-assign-still-off.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| `setAssignee` + one comment on click | A2, E1 |
| ADF mentions assignee and actor in the settled template | A1, E1 |
| Audit marker still reconciles | A1, A2 |
| Modal unchanged | A3, E1 |
| Escalated / processed stay Assign-off | E2 |
| No Teams; GET still 404 | E1 |

---

## Next command after approval

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
# Stage 1 only. Parent orchestrator; spawn implementer. TDD.
# Do not start Stage 2 (Jira writes) in the same breath.
# Do not edit sealed OWNER_UNIVERSE / CANDIDATE_ORDER / promoted.json.
```
