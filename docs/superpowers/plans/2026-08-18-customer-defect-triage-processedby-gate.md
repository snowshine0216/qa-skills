# Plan: Live processedBy, 80% gate, BCSA Assign-A

## Context (required)

Continue [docs/handoffs/2026-08-18-customer-defect-triage.md](docs/handoffs/2026-08-18-customer-defect-triage.md). Filters/date/layout already shipped as **v0.17.1.9** on `origin/main` (`5a6d6310e`). This worktree (`cdt/live-filters-and-install`) is leftover from that ship. Next code starts a **new branch from `origin/main`**.

Locked and still in force: no auto-assign, no Teams, no rewrite of sealed Stage 4 `promoted.json` / `OWNER_UNIVERSE` / `CANDIDATE_ORDER` / `eligible-roster.json`. Current assignee **column** stays Jira-as-is. Production output stays at `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`. launchd `QA_SKILLS_HOME` is the primary checkout; after merge, `git pull` then restart `:4319` (or wait `:00`/`:30`).

### Remaining item 1 — hour ingest still uses the sealed 12

`refresh-hour.mjs` already fetches `LIVE_SOURCE_PROJECTS` (six, including BCSA) and ranks with `loadLiveEligibleRoster`. Ingest does **not** get that roster:

```241:245:skills/customer-defect-triage/deploy/refresh-hour.mjs
  const ingest = createDefaultIngest({
    fetchCompleteIssues: captureFetch(fetchCompleteIssues, captured),
    fetchStaleIssues: captureFetch(fetchStaleIssues, captured),
    jiraConfig: getJiraConfig(),
  })
```

`createDefaultIngest` then loads sealed `gates/stage-4/approvals/final-eligible-roster.json` (12 QEs, no `nwang`, no BCSA). `processedByOf` requires `rosterPolicy.approved` (`ingest.mjs:45`). Raw `loadLiveEligibleRoster(...)` has no `approved` and would still return `[]`. Ning’s account `5c044c2fd8fae3561c1966c0` is absent from the sealed 12, so `rosterEligibilityAt` is `ineligible` and the board prints **No rostered QE comment**.

Live hour `run-2026-08-18T11-13` (47 rows, 5 BCSA):

| Key | Assignee | Comments | Today | After this plan |
|---|---|---|---|---|
| **BCSA-5391** | Menglu Xia | includes **Ning Wang** | `processedBy []`, nwang @ 0.82 below-gate | Stage 1: `processedBy` nwang; Assign off; not AI-proposed |
| **BCSA-5409** | Menglu Xia | Jira Integration only — **no nwang comment** | same below-gate nwang @ 0.82 | Stage 1: still empty `processedBy`; Stage 2: **accepted** `nwang · 82%` |
| BCSA-4944 / 5184 / 5302 | CSS / unmapped | no nwang | lizhu @ 0.40 `domain_only` | stay below-gate; Stage 3 makes Assign-to lizhu legal |

The handoff named BCSA-5409 as the processedBy proof ticket. On disk that key has no Ning comment. **Proof ticket is BCSA-5391.**

### Remaining item 2 — product call (answered)

Assigning anyone except nwang on a BCSA key throws `Selected account is not roster-eligible` (`assignment/command.mjs:52`) → HTTP 500 (`router.mjs`). Assign-to lists all 13. Only nwang’s `issueRestrictions.projects` includes `BCSA`.

**Chosen: A** — add `BCSA` to every live candidate’s `issueRestrictions`. Dropdown stays 13. Ranking unchanged (Ning owns Auth/login/sec-auth; nwang AI-proposed only on CSS+domain both-hit).

Side effect of A + Stage 1: after Stage 3, **any** of the 13 commenting on BCSA becomes `processedBy`, not only nwang.

### New ask — confidence gate 80

Sealed Stage 4 still means: `accepted` requires calibrated `proposalConfidence >= 0.90` **and** accepted-set Wilson lower bound `>= 0.85` (`precision.mjs:1-2`, `decision.mjs:57`, `stage4/proposal.mjs:28-29`, stage-trust A3/E2 literals). Do **not** reseal that.

Live hour never uses that path. `rankOwnership` always emits `disposition: 'human_review_required'` and labels both-hit `below_threshold` at raw `CSS_RAW = 0.82` (`ownership-rank.mjs:61-68,107`). Copy is `No proposal · nwang · 82% < 90% gate` (`view/comment.mjs:72-73`). The **AI proposed** card counts `disposition === 'accepted'` only (`lifecycle/summaries.mjs:43`) — currently **0**.

Live both-hit at 0.82 today: `BCIN-8640`, `BCSA-5409`, `BCVE-9836`, `BCED-6593`, `BCSA-5391`, `BCVE-9908`. After Stage 1, `BCSA-5391` drops (processed). The 80% live gate is what turns the remaining both-hits into **AI proposed**.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Where 80% applies | **Live overlay only.** New `LIVE_CONFIDENCE_THRESHOLD = 0.80`. `rankOwnership` emits `accepted` when both-hit confidence `>= 0.80`. Copy says `< 80% gate`. Sealed `CONFIDENCE_THRESHOLD = 0.9`, `decideProposal`, `evaluate-proposals` CLI floor, stage-trust A3/E2 strings, and Stage 4/7 design docs stay 0.90 / 0.85 | Also reseal Stage 4 at 0.80 (new cohort, re-run A3/A4/E2, invalidate Stage 5+ exact-HEAD) | High if we later reseal — do not start from a half-edited `decision.mjs` |
| 0.85 Wilson bound | Unchanged. Live ranker has never used it | Lower it with the 80% ask | High (seal + calibration math) |
| Assign eligibility | **A** — every live candidate `issueRestrictions.projects` includes `BCSA`. Document-level `projects` stays the sealed five (`loadLiveEligibleRoster` calls `requireExactSourceScope`) | B — filter Assign-to to nwang on BCSA | Medium (JSON + ingest meaning of “rostered on BCSA”) |
| A × processedBy | After Stage 3, any of the 13 commenting on BCSA is `processedBy`. Stage 1 alone still only credits nwang on BCSA | Keep comment-credit nwang-only while Assign allows all 13 | Low until Stage 3 lands |
| How live roster becomes `approved` | `approveEligibleRoster({ policy: loadLiveEligibleRoster(doc), approval })` in a new `approveLiveEligibleRoster` helper. `approveEligibleRoster` uses `policy.candidates` as-is and does **not** call sealed `loadEligibleRoster` | A one-off `{ ...live, approved: true }` stamp | Low |
| Who gets the live roster | **Only** `refresh-hour.mjs` `createDefaultIngest`. Stage 7 `operationsHandlers.mjs` and default `createDefaultIngest` stay sealed 12 / five | Flip the ingest default | High — would leak nwang/BCSA into sealed run-once |
| processedBy proof ticket | **BCSA-5391** (has Ning’s comment). 5409 is the 80% accept proof (no Ning comment) | Force 5409 as the ingest proof | None — 5409 cannot prove comment credit |
| Live Assign during Stage 3 | **No live Jira write.** Prove lizhu+BCSA with fake Jira. Do not assign a real BCSA ticket | Live assign on 4944 | Medium — leftover Jira assignee/comment |
| Branch | New integration `cdt/live-processedby-gate` from `origin/main`. Do not keep shipping on `cdt/live-filters-and-install` | Continue this worktree’s branch | Low |

## Assumptions & open questions (required)

- Assumed “80” is **0.80**, not “change `CSS_RAW` to 0.80”.
- Assumed both-hit at 0.82 should become **`accepted`** (AI proposed card + `nwang · 82%` copy), not merely reworded “< 80% gate” while still `human_review_required`.
- Assumed the 0.85 statistical bound is **not** part of this ask.
- Assumed `approveEligibleRoster`’s `approvedBy: 'xuyin'` check is acceptable for the live overlay stamp (same approver string the sealed path already requires). No new file under `gates/stage-4/`.
- Assumed Ning account `5c044c2fd8fae3561c1966c0` is still correct.
- Assumed after Stage 3 we will **not** live-assign a BCSA ticket unless asked.
- Open questions: none blocking. Assign A is decided.

## Out of scope (required)

- Auto-assign. Teams / Feishu.
- Editing sealed Stage 4 `OWNER_UNIVERSE`, `CANDIDATE_ORDER`, `qe-candidate-universe.json`, `eligible-roster.json`, `promoted.json`, `final-eligible-roster.json`.
- Changing `decideProposal`, `evaluate-proposals` CLI floor, `stageTrust/stage4.mjs` A3, or Stage 4/7 design 0.90 / 0.85 text.
- Adding `nwang` to `operator-directory.json` (Acting as stays 12).
- Changing the Current assignee **column**.
- Filtering the Assign-to dropdown (option B).
- Recalibrating `CSS_RAW` / `DOMAIN_RAW` / history priors.
- launchd plist / timer changes.
- Formal `/stage-done` unless asked. Fast-forward only; never squash.

---

## Stages (required for multi-stage work)

**Integration branch:** `cdt/live-processedby-gate` from `origin/main`. Worktree: this one, reset onto the new branch after approval (`git checkout -B cdt/live-processedby-gate origin/main`). Stage branches `cdt/live-processedby-gate-s1` … `-s3`. Parent orchestrates; each bounded slice is an `implementer`. TDD: failing test first.

After approval, persist this plan at `docs/superpowers/plans/2026-08-18-customer-defect-triage-processedby-gate.md` and refresh the handoff.

### Stage 1 — Live roster into hour ingest

**Milestone:** Hour ingest derives `processedBy` from the approved live 13-name roster. A nwang comment on `project: 'BCSA'` appears in `processedBy`. The same comment against the sealed 12-name roster stays empty + complete. Stage 7 / default `createDefaultIngest` still loads sealed Stage 4. After the next hour rebuild, BCSA-5391 shows Ning as a rostered processor and Assign is off.

**Branch:** `cdt/live-processedby-gate-s1`

**Files touched:** `scripts/lib/owner/liveRoster.mjs` (add `approveLiveEligibleRoster`); `deploy/refresh-hour.mjs` (pass `rosterPolicy` into `createDefaultIngest` only); tests in `scripts/test/owner/`, `scripts/test/operations/ingest.test.mjs`, `scripts/test/deploy/refresh-hour.test.mjs`. Do not edit sealed roster JSON.

**Implementation notes (TDD; implementer writes):**

1. Red: nwang comment + `issueContext.project === 'BCSA'` + approved live policy → `processedBy[0].accountId === '5c044c2fd8fae3561c1966c0'`. Same evidence + sealed `approveEligibleRoster(loadEligibleRoster(eligible-roster.json))` → `[]` and `processingEvidenceStatus: 'complete'`. `createDefaultIngest` without `rosterPolicy` still uses Stage 4 approval (existing test stays).
2. Green: `approveLiveEligibleRoster(doc)` = `approveEligibleRoster({ policy: loadLiveEligibleRoster(doc), approval: { decision, approvedBy: 'xuyin', approvedAt, rosterPolicyHash, rosterPolicyVersion, eligibleAccountIds } })`. Hash via existing `hashRosterPolicy`.
3. `refresh-hour.mjs` `createDefaultIngest({ …, rosterPolicy: approveLiveEligibleRoster(liveRosterDoc) })`. Ranking call already uses `loadLiveEligibleRoster`; leave it. Extract the helper so `refresh-hour.mjs` (already 300 lines) does not grow a ceremony.
4. `refresh-hour.test.mjs` source-text: ingest call contains `rosterPolicy` / `approveLiveEligibleRoster`. Do not assert Stage 7 handlers.
5. Keep `liveRoster.mjs` < 200 lines.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | nwang+BCSA live vs sealed empty | `npx vitest run skills/customer-defect-triage/scripts/test/owner/processed-by.test.mjs skills/customer-defect-triage/scripts/test/owner/candidate-universe.test.mjs skills/customer-defect-triage/scripts/test/operations/ingest.test.mjs` | Exit 0; live nwang/BCSA comment in `processedBy`; sealed path `[]` + complete; `CANDIDATE_ORDER` still 12 without nwang |
| A2 | Hour wires live roster into ingest | `npx vitest run skills/customer-defect-triage/scripts/test/deploy/refresh-hour.test.mjs` | Exit 0; source contains live-roster ingest injection; still `LIVE_SOURCE_PROJECTS`; still no `EXACT_SOURCE_PROJECTS` hour fetch |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | BCSA-5391 after hour rebuild | From primary: `git pull` if this stage is already on disk, then `node skills/customer-defect-triage/deploy/refresh-hour.mjs` (or wait `:00`/`:30`). Open http://127.0.0.1:4319/?project=BCSA — `BCSA-5391` | Processing is **QE processing known** / Ning in processedBy. Assign **off**. Current assignee still Menglu Xia. `BCSA-5409` still **No rostered QE comment** (no Ning comment). Sealed `gates/stage-4/approvals/final-eligible-roster.json` bytes unchanged | `docs/handoffs/evidence/cdt-bcsa/s5/E1-processedby-5391.json` (row slice) + `E1-processedby-5391.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| nwang comment on BCSA is `processedBy` | A1, E1 |
| Sealed 12 / five path unchanged | A1, E1 (seal file bytes) |
| Hour ingest (not only ranking) uses live roster | A2 |
| BCSA-5409 stays empty (no Ning comment) | E1 |
| Assign off on 5391; Current assignee column untouched | E1 |

### Stage 2 — Live confidence gate 80%

**Milestone:** Live both-hit rows with raw confidence `>= 0.80` are `accepted` (`yaolli · 82%` / `nwang · 82%`). The AI proposed card counts them. Remaining below-gate copy says `< 80% gate`. CSS-only / domain-only / unmapped stay `human_review_required` at 0.40. Sealed evaluate-proposals still requires `--threshold 0.90`. `decideProposal` still rejects `0.8999`.

**Branch:** `cdt/live-processedby-gate-s2`

**Files touched:** `scripts/lib/proposal/precision.mjs` (`LIVE_CONFIDENCE_THRESHOLD`); `scripts/lib/proposal/ownership-rank.mjs`; `scripts/lib/view/comment.mjs`; tests in `scripts/test/proposal/ownership-rank.test.mjs`, `apply-ownership.test.mjs`, `scripts/test/view/triage.test.mjs`, `scripts/test/browser/customer-defect-triage.spec.mjs`. No `decision.mjs`, no `stage4/`, no `stageTrust/`.

**Implementation notes:**

1. Red: Menglu+BCSA / Xiaoning+SelectorBackend → `disposition: 'accepted'`, `abstentionReason: null`, confidence still `0.82`. Domain-only / css_only stay review @ 0.40. `proposalCopy` accepted → `nwang · 82%`. Below-gate fixture `0.62` → `No proposal · xuyin · 62% < 80% gate`. `decideProposal({ confidence: 0.8999, lowerBound: 0.85, ranking: valid })` still `below_threshold`.
2. Green: `export const LIVE_CONFIDENCE_THRESHOLD = 0.8` next to the sealed `0.9` (do **not** change `CONFIDENCE_THRESHOLD`). `rankOwnership` sets `accepted` only when `proposalWhy.case === 'both'` **and** `proposalConfidence >= LIVE_CONFIDENCE_THRESHOLD`; otherwise keep today’s `human_review_required`. `withoutNwang` still blocks domain-only nwang.
3. `proposalCopy` formats the gate from `LIVE_CONFIDENCE_THRESHOLD` (`< ${Math.round(LIVE_CONFIDENCE_THRESHOLD * 100)}% gate`), not a second literal.
4. Keep `CSS_RAW = 0.82`. Do not retune scores.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Live both-hit accepts; fallbacks do not | `npx vitest run skills/customer-defect-triage/scripts/test/proposal/ownership-rank.test.mjs skills/customer-defect-triage/scripts/test/proposal/apply-ownership.test.mjs` | Exit 0; Xiaoning+RWD and Menglu+BCSA/login → `accepted` @ 0.82; css_only / domain_only / unmapped_css still `human_review_required`; domain-only nwang still lizhu |
| A2 | Copy 80% + sealed 90% untouched | `npx vitest run skills/customer-defect-triage/scripts/test/view/triage.test.mjs skills/customer-defect-triage/scripts/test/proposal/decision.test.mjs skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs` | Exit 0; below-gate copy contains `< 80% gate` and not `< 90% gate`; `decideProposal` still accepts at 0.9/0.85 and rejects 0.8999 |
| A3 | Sealed universe still 12 | `npx vitest run skills/customer-defect-triage/scripts/test/owner/candidate-universe.test.mjs` | Exit 0; no nwang in `CANDIDATE_ORDER` |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | AI proposed card + BCSA-5409 | Rebuild hour. http://127.0.0.1:4319/?project=BCSA — `BCSA-5409`. Also default board summary strip | `BCSA-5409` headline `nwang · 82%` (not `< 90% gate`). Why sentence unchanged (Menglu → nwang / sec auth). **AI proposed** count is **> 0** (the live both-hits minus 5391). `BCSA-5391` still processed / Assign off. `BCSA-4944` still `No proposal · lizhu · 40% · domain_only` | `docs/handoffs/evidence/cdt-bcsa/s5/E2-gate80-5409.png` + `E2-ai-proposed-strip.png` |
| E2 | Non-BCSA both-hit | http://127.0.0.1:4319/ `BCIN-8640` or `BCVE-9836` | Same accept treatment (`xuyin · 82%` / `yihu · 82%`). Current assignee column still the CSS name | `docs/handoffs/evidence/cdt-bcsa/s5/E2-gate80-bcin-8640.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Both-hit `>= 0.80` is `accepted` | A1, E1, E2 |
| AI proposed card counts those rows | E1 |
| Below-gate copy is 80%, not 90% | A2, E1 (`4944`) |
| Fallbacks stay review @ 0.40 | A1, E1 |
| Sealed 0.90 decide / 12-name universe unchanged | A2, A3 |

### Stage 3 — Assign A: every live QE is BCSA-eligible

**Milestone:** Every live candidate’s `issueRestrictions.projects` includes `BCSA`. Assigning lizhu (or any of the 13) to a BCSA key no longer throws. Assign-to still lists 13. Sealed `eligible-roster.json` still has no BCSA. Ranking still proposes nwang only on both-hit. Current assignee column unchanged. No live Jira write in this stage.

**Branch:** `cdt/live-processedby-gate-s3`

**Files touched:** `config/live-eligible-roster.json` (add `"BCSA"` to the first 12 `issueRestrictions.projects`; leave document `projects` as the five); `scripts/test/owner/candidate-universe.test.mjs`; `scripts/test/http/jira-assignment.test.mjs` (and/or a small live-roster eligibility test). No ranking files. No sealed roster JSON.

**Implementation notes:**

1. Red: `findEligibleCandidate(approveLiveEligibleRoster(doc), LIZHU, now, { project: 'BCSA', issueKey: 'BCSA-4944' })` is non-null. Fake-Jira assign lizhu → BCSA-4944 completes (200), no throw. Sealed `loadEligibleRoster(eligible-roster.json)` lizhu still ineligible for BCSA. `loadLiveEligibleRoster` still accepts the document (`requireExactSourceScope` on top-level five).
2. Green: JSON only on the live file. `mappingEvidenceSha256` does not include `issueRestrictions`, so hashes stay valid.
3. After this JSON change, a **rebuild** will also credit **any** of the 13 commenting on BCSA as `processedBy`. Jian Chen on 5391 is **not** on the 13 — still ignored. Add a test that a non-roster account on BCSA stays out of `processedBy`.
4. Do not filter the dropdown. Do not change `defaultAssignTarget`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | All 13 live-eligible on BCSA; sealed 12 not | `npx vitest run skills/customer-defect-triage/scripts/test/owner/candidate-universe.test.mjs skills/customer-defect-triage/scripts/test/owner/roster-policy.test.mjs` | Exit 0; every live candidate `issueRestrictions.projects` includes `BCSA`; live document `projects` still the five; sealed `eligible-roster.json` has no `BCSA`; `CANDIDATE_ORDER` still 12 |
| A2 | lizhu assign on BCSA does not 500 | `npx vitest run skills/customer-defect-triage/scripts/test/http/jira-assignment.test.mjs` | Exit 0; fake Jira `setAssignee` for lizhu on `BCSA-4944` (or equivalent) completes; nwang on BCSA still completes; invalid body still 400 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Assign-to on a BCSA row | http://127.0.0.1:4319/?view=no-progress&project=BCSA — open Assign on `BCSA-4944`. Do **not** submit | Assign is **on**. Assign-to lists all 13 including lizhu and nwang. Current assignee column still Cheng Qi. No new Jira comment | `docs/handoffs/evidence/cdt-bcsa/s5/E3-assign-bcsa-4944-modal.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Every live QE is BCSA-eligible | A1, A2 |
| lizhu+BCSA no longer throws / 500 | A2 |
| Dropdown still 13 | E1 |
| Sealed roster has no BCSA | A1 |
| No live Jira write | E1 |
| Ranking / Current assignee unchanged | E1, A1 (no ranker files) |

---

## Install sequence (after the last stage merges)

```bash
git -C /Users/xuyin/Documents/Repository/qa-skills pull origin main
# then restart :4319, or wait for launchd :00/:30
# VERSION bump to 0.17.1.10 on the integration PR (ship skill)
```

Do not restart launchd without the pull — it only reloads files already on the primary disk.
