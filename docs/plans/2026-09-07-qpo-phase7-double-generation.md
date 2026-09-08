# Plan: Stop QPO from generating the plan twice after Phase 7 refuses

**Status:** Draft for implementation. Grounded in BCIN-9123 run `20260907T005828Z-c6dd8937` and `improvement_suggestions.md` items 2, 6, and 7 (the double-generation cluster). Other improvement items are listed as follow-ups, not this plan.

Parent stays orchestrator. Each authorized stage is one `implementer` slice (TDD). On Grok the child inherits this session’s model and thinking effort. Modules < 200 lines; functions < 50; no shared mutable state.

## Context (required)

BCIN-9123 simplified QPO wrote a full v5 + Phase 5b r1 plan, then Phase 7 refused (`phase-7 refuses promotion: clarification is unresolved`). `--resume` then ran a **second** Phase 5b review/refactor (r2: 16 min / 42,808 tokens) because r1 had left `review_transition.self_loop` on disk. Wall clock 7h 53m; the second generation is what this plan stops.

Three independent defects composed into that loop:

1. **Phase 5b announces complete on `return phase5b`.** `postValidatePhase5b` always prints `PHASE_5B_COMPLETE` (`skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase5b.mjs:199`) even when `decideReviewTransition` is `self_loop`. Phase 5a already forbids that: `decidePhase5aCompletion` does not announce complete on self_loop and throws `Phase5aReviewReturn` so `run.sh` never enters 5b (`phase5aCompletionPolicy.mjs:11-18`, `postValidatePhase5a.mjs:127-132`). `run.sh` is sequential (`run_phase phase5b` then `run_phase phase7` at lines 844-848 / 886-893). A 5b self_loop therefore walks into Phase 7 in the **same** invocation. On the next `--resume`, `decidePhaseLifecycle` reopens 5b because `review_transition.nextPhase === 'phase5b'` (`phaseLifecycle.mjs:31-32`).

2. **Executable-core is a Phase 7 surprise.** `claimsFromProposals` marks in-scope claims unresolved unless they have closed `trigger_action`, `affected_property`, `expected_transition`, `observable_oracle` (`closedClaims.mjs:9-11, 104-109`). The analyzer prompt only asks Ticket-03 gaps/contradictions (`analysisPrompt.mjs:21-27`). BCIN-9123 asked 16 items; all were accepted. `reopenClarificationHalt` then built a packet whose `keepAskedItems` was empty and refused with the same `clarification is unresolved` string (`publication.mjs:56-58, 84-88`) — no second workbook, no way back except hand-appending cores after the plan existed.

3. **Covering bytes fight Phase 5b oracles.** `joinCoverings` requires exact `renderTriggerAction` / `renderExpected` (`coveringJoin.mjs:65-77`; expected is `${label}: ${relation} ${referent}` plus extras, `expectedProjection.mjs:46-53`). Untyped operator `other_payload` strings (e.g. `can't understand this question, what does it main?`) become extras. Writing those bytes onto P0 leaves failed 5b CP01/CP02/CP10; restoring human oracles then broke join. The run ended with 11 P3 “Clarification covering” scenarios still carrying overlay-stub wording in `qa_plan_final.md`. `validateCheckpointDeltaOwnership` already forbids `accept` while rows are open (`checkpointDeltaContract.mjs:87-88`) but **permits** `return phase5b` + open rows, and 5b still printed COMPLETE.

`improvement_suggestions.md` items that are the same cluster: **2** (skip no-op 5b refactor), **6** (do not put other_payload in indent-8 leaves), **7** (do not pass 5b while CP rows are open). Items 1, 3–5, 8–10 are follow-ups.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| 5b self_loop stops the pipeline | Mirror 5a: do **not** print `PHASE_5B_COMPLETE` on `self_loop`; throw a `Phase5bReviewReturn` that re-dispatches the next 5b review round and exits 0 via `SPAWN_MANIFEST` so `run.sh` never reaches phase7 | Only skip phase7 inside `run.sh` if `review_transition.action === self_loop` | Low if only run.sh: node tests would still print COMPLETE. Medium after dashboard keys on `PHASE_5B_COMPLETE` |
| Missing cores before v5-draft | After workbook ingest, run `claimsFromProposals`. Unresolved in-scope claims **re-open clarification** with synthesized `requirement_gap` items for the missing executable-core properties. Unique source-closed cores (one valid closing_candidate) are appended without asking. v5-draft is unreachable until every in-scope claim is resolved or out_of_scope | Auto-synthesize all four cores from design/Jira without asking | High: silently invents oracles (the BCIN-9123 overlay stubs). Asking is slower but matches Ticket-03 |
| Covering occupancy | `renderExpected` **drops untyped extras** (raw string / `{statement}` other_payload). Covering is `${label}: ${relation} ${referent}` only. v5-draft writes one covering action/expected pair per in-scope claim (P3 “Clarification covering” or a sibling step). 5b CP02 does not treat those pairs as overlay stubs when they equal `renderExpected`. Product P0/P1 leaves stay human oracles | Relax `joinCoverings` to claim_key HTML comments | High: sidecars and automation-requirements already hash expected bytes (`expected_sha256`) |
| 5b COMPLETE only on `accept` | Combined with row 1: open P5B-CP* cannot reach Phase 7. No extra Phase 7 check needed | Also fail-closed in `assertPublicationClosure` if latest 5b delta has open rows | Low to add later as a belt |

## Assumptions & open questions (required)

- Simplified and comprehensive both use `postValidatePhase5b` and sequential `run.sh` 5b→7 (comprehensive is 5b→6→7). The 5a mirror must work on both generators; comprehensive Phase 6 also must not start on 5b self_loop.
- Ticket-03 / `qa-clarification/v1` stay: observation never closes; presence-only expected text is a gap; extra properties without implication are dropped.
- Operator will answer a **second** clarification workbook when cores are not unique-source-closed. That is cheaper than regenerating the plan.
- BCIN-9123 itself is finalized; this plan does not re-run it. Proof is unit/integration tests plus a fixture that replays the 5b-self_loop→7 refuse sequence.
- No implementation-blocking questions remain. The four table rows are what to scrutinise.

## Out of scope (required)

- Re-resolving invalid coverage spines (`improvement_suggestions` #1) and capability-stanza validation (#5).
- Full-plan delta-patch / prompt cache (#3).
- Spawn `.usage.json` rollup (#4).
- Unit/E2E automation-suggestion dedup (#8).
- Phase 0 Confluence/Figma preflight split (#9).
- Feishu SDK / `tenant_access_token` / wiki compile bytes (#10), except Phase 7 must not be entered while 5b is self-looping (covered by Stage 1).
- Changing Ticket-03 property grammars or workbook layout.
- Re-opening BCIN-9123.

---

## Stages (required for multi-stage work)

**Integration branch:** `fix/qpo-phase7-double-generation` — long-lived; worktree survives every stage.
Stage sub-branches are `fix/qpo-phase7-double-generation-s1`, `-s2`, `-s3`. Each is PR'd into the integration branch and closed with `/stage-done`. The integration branch PRs to `main` once, at the end.

### Stage 1 — Phase 5b self_loop must not enter Phase 7

**Milestone:** A Phase 5b post-validate whose checkpoint delta disposition is `return phase5b` does not print `PHASE_5B_COMPLETE`, does not run Phase 7 in that invocation, and the next `--resume` re-enters Phase 5b only.

**Branch:** `fix/qpo-phase7-double-generation-s1`

**Files touched:**
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/phase5bCompletionPolicy.mjs` (new; mirror `phase5aCompletionPolicy.mjs`)
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase5b.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/spawn/runSpawnPhase.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/spawn/dispatchPhase5bReviewReturn.mjs` (new; mirror `dispatchPhase5aReviewReturn.mjs`)
- `skills/qa-plan-orchestrator/scripts/test/postValidate/phase5bCompletionPolicy.test.mjs` (new)
- `skills/qa-plan-orchestrator/scripts/test/spawn/runSpawnPhase.test.mjs` (extend)
- existing `postValidatePhase5b` tests

**Implementation notes:**
- `decidePhase5bCompletion({ transition })`: `accept` → `{ announceComplete: true }`; `self_loop` → `{ announceComplete: false, dispatchNextRound: true }`.
- `postValidatePhase5b` prints `PHASE_5B_COMPLETE` only on `announceComplete`. On `dispatchNextRound` throw `Phase5bReviewReturn`.
- `runSpawnPhase` catches it like 5a and calls `runReviewRefactorRound({ phaseId: 'phase5b', ... })`, which emits `SPAWN_MANIFEST` and exits 0 so `run.sh` never reaches `run_phase phase7`.
- Skip no-op refactor when the review log is findings-only and reconcile would apply 0 overrides: seed the next draft as a byte copy of the current draft (`seedOutputDraftCopy` already exists) and do not spawn `qa-refactor`. That is `improvement_suggestions` #2, implemented here because it is the same 5b loop.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | 5b self_loop does not announce complete | `npx vitest run skills/qa-plan-orchestrator/scripts/test/postValidate/phase5bCompletionPolicy.test.mjs` | exit 0; a `self_loop` fixture expects `announceComplete: false` |
| A2 | 5b accept still announces complete | same file | `accept` fixture expects `announceComplete: true` |
| A3 | spawn path re-dispatches 5b, does not continue | `npx vitest run skills/qa-plan-orchestrator/scripts/test/spawn/runSpawnPhase.test.mjs` | exit 0; `Phase5bReviewReturn` caught and `runReviewRefactorRound` called with `phaseId: 'phase5b'` |
| A4 | findings-only + 0 overrides skips refactor spawn | new or extended 5b review-loop test | `qa-refactor` not dispatched; output draft sha256 equals input draft |
| A5 | clarification suite still green | `npx vitest run skills/qa-plan-orchestrator/scripts/test/clarification/` | exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Sequential run.sh 5b→7 | Read the A3 fixture log / captured stdout | After 5b self_loop the captured stdout has `SPAWN_MANIFEST:` and no `--- Phase 7:` from the same invocation | `output/verification/qpo-double-generation/s1/stdout-self-loop.txt` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| `return phase5b` does not print `PHASE_5B_COMPLETE` | A1, E1 |
| Same invocation does not run Phase 7 | A3, E1 |
| Next resume is 5b, not 7 | A3 |
| `accept` still completes 5b | A2 |
| Findings-only 5b does not spawn a rewrite | A4 |

### Stage 2 — Executable cores must close before v5-draft

**Milestone:** After clarification ingest, every in-scope claim is either out_of_scope or has closed executable-core properties. If not, the run halts with a **non-empty** workbook (`packet.items.length > 0`) and v5-draft does not run. Unique source-closed cores are appended without asking.

**Branch:** `fix/qpo-phase7-double-generation-s2`

**Files touched:**
- `skills/qa-plan-orchestrator/scripts/lib/clarification/publication.mjs` (`reopenClarificationHalt`)
- `skills/qa-plan-orchestrator/scripts/lib/clarification/missingCores.mjs` (new; pure)
- `skills/qa-plan-orchestrator/scripts/lib/clarification/analysisPrompt.mjs` (require cores per in-scope group)
- clarification phase ingest/complete path (the post-ingest check that currently proceeds to v5 with unresolved cores)
- `skills/qa-plan-orchestrator/scripts/test/clarification/missingCores.test.mjs` (new)
- `skills/qa-plan-orchestrator/scripts/test/clarification/publication.test.mjs` (the empty-packet refuse case becomes “emit missing-core items”)

**Implementation notes:**
- Pure `missingCoreProposals(claims)`: for each `unresolved` executable claim, one `requirement_gap` per missing EXECUTABLE_CORE property, same `coverage_coordinates` / `affected_property` field / `trigger_ref_hashes` as the claim identity (empty hashes stay empty so they merge).
- Unique source-closed: if `classifyGroup` is `closed` for a synthesized proposal, append it to `candidate_claims.json` and do not ask.
- `reopenClarificationHalt`: if `keepAskedItems` is empty **and** claims are still unresolved, union `missingCoreProposals` into the packet. Never refuse `clarification is unresolved` with `items.length === 0` while unresolved claims exist.
- Analyzer prompt: add one Ticket-03-compatible rule: “For every in-scope claim, emit the four executable-core properties or an applicability not_applicable.” Do not require extras.
- Gate placement: the existing clarification complete path, **before** `phase_v5_analyze` / comprehensive phase 3. Phase 7 `assertPublicationClosure` stays as the last belt; it should no longer be the first time cores are required.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Empty keepAskedItems + unresolved cores emits items | `npx vitest run skills/qa-plan-orchestrator/scripts/test/clarification/publication.test.mjs` | exit 0; fixture matching BCIN-9123 (16 accepted extras, 0 cores) throws `ClarificationUnresolvedHalt` with `packet.items.length > 0`, not `clarification is unresolved` |
| A2 | Unique closed cores merge, no new `trc_*` | `npx vitest run skills/qa-plan-orchestrator/scripts/test/clarification/missingCores.test.mjs` | exit 0; claim keys equal the pre-append set |
| A3 | `affected=null` does not invent a name slug | same file | resolved `affected_property` stays `null` |
| A4 | Full clarification suite | `npx vitest run skills/qa-plan-orchestrator/scripts/test/clarification/` | exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Synthesized workbook items | Fixture packet JSON from A1 | Each missing core is one question; `implicated_property` in `{trigger_action, affected_property, expected_transition, observable_oracle}`; no duplicate of the original 16 | `output/verification/qpo-double-generation/s2/missing-core-packet.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Unresolved cores cannot reach v5-draft | A1 |
| Reopen packet is non-empty | A1, E1 |
| Unique source-closed cores merge | A2 |
| Null-affected claims do not mint `trc_*` | A3 |

### Stage 3 — Covering join is a 5b gate; other_payload is not an oracle

**Milestone:** `joinCoverings` runs in Phase 5b post-validate on the current draft. Untyped `other_payload` does not appear in `renderExpected`. A 5b `accept` draft that fails joinCoverings cannot print `PHASE_5B_COMPLETE`. Product P0/P1 expected lines may stay human prose; covering occupancy is a dedicated pair whose expected equals core `renderExpected`.

**Branch:** `fix/qpo-phase7-double-generation-s3`

**Files touched:**
- `skills/qa-plan-orchestrator/scripts/lib/clarification/expectedProjection.mjs` (`extraClauses`)
- `skills/qa-plan-orchestrator/scripts/test/clarification/expectedProjection.test.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase5b.mjs` (call `joinCoverings` after executable-steps)
- `skills/qa-plan-orchestrator/scripts/lib/reviewContracts/clarificationCoveringContract.mjs` (new)
- v5-draft prompt / simplified generator references — one covering pair per in-scope claim
- `skills/qa-plan-orchestrator/references/review-rubric-phase5b.md` — CP02 does not fail dedicated covering pairs that match `renderExpected`
- coveringJoin tests (expected without extras)

**Implementation notes:**
- `extraClauses`: skip values that are a non-empty string or `{ statement }` only. Grammar-valid extras (comparison with `relation`+`target`, permissions with `effect`+`role`, …) still append.
- 5b validator: load proposals+decisions, `claimsFromProposals`, `joinCoverings({ planText: afterContent, ... })`. Failures are `owner: phase5b` blocking validation (same channel as executable-steps). Disposition `accept` + join failure → no COMPLETE.
- v5-draft: instruct a `- Clarification covering` subcategory with one `* <P3> Covering <claim_key>` per in-scope claim; action = `renderTriggerAction`; expected = core `renderExpected`. Do not replace P0 persist leaves.
- Do not require 5b to rewrite covering pairs. Rubric one-liner: those pairs are the publication projection.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | other_payload string is not in `renderExpected` | `npx vitest run skills/qa-plan-orchestrator/scripts/test/clarification/expectedProjection.test.mjs` | exit 0; comparison `{ statement: "can't understand…" }` yields `Save Filter As: appear standalone filter` with no extra clause |
| A2 | joinCoverings still exact on core bytes | `npx vitest run skills/qa-plan-orchestrator/scripts/test/clarification/coveringJoin.test.mjs` | exit 0 |
| A3 | 5b accept + missing covering fails post-validate | new postValidatePhase5b test | exit 0; throws; no `PHASE_5B_COMPLETE` |
| A4 | 5b accept + covering pairs + human P0 passes join | same | `{ ok: true }` |
| A5 | clarification + 5b suites | `npx vitest run skills/qa-plan-orchestrator/scripts/test/clarification/ skills/qa-plan-orchestrator/scripts/test/postValidate/` | exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Fixture plan after A4 | Open the temp draft the test writes | P0 persist leaf is human prose; P3 Covering `trc_*` expected is `Label: relation referent` with no other_payload sentence | `output/verification/qpo-double-generation/s3/covering-vs-p0.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| other_payload is not a covering oracle | A1, E1 |
| joinCoverings is a 5b gate | A3 |
| Human P0 and covering pairs can coexist | A4, E1 |
| 5b accept cannot COMPLETE a non-joining draft | A3 |

---

## Follow-ups (not this plan)

From `improvement_suggestions.md`, left for later PRs:

| # | Item | Why later |
|---|---|---|
| 1, 5 | Invalid spine re-resolve; capability stanza ids | 3h idle on BCIN-9123, different subsystem (`phase2_5`) |
| 3 | Delta-patch / prompt cache | Large generator change; 87% of tokens but not the double-generation cause |
| 4 | Spawn usage rollup | Telemetry only |
| 8 | Dedup unit/e2e tables | Plan bloat; helps #3 |
| 9 | Preflight before phase0 | Infra / operator login |
| 10 | Feishu SDK + wiki compile bytes | Phase 7 notify; Stage 1 already keeps 7 off the self_loop path |
