# Stage 2 Stage 8 source-authority repair amendment

Status: **proposed; awaiting exact-scope approval**. Date: 2026-09-28. This adds two bounded repairs to the approved Stage 2 plan. The original plan, PL-R23 and PL-R4 amendments, and their approval-bound bytes remain unchanged. PL-R4 is implemented and independently reviewed within its five owners, but its new source has not been accepted or landed. The last user-accepted packet SHA-256 `302068fab2c4115d5d699ec58b91f8f040f6c09412875bfc6a50cdcada8cff41` is historical for its 144-path source. Ship is held before commit, push, PR, or merge.

## Context

Two independent read-only reviews of the exact 199-path staged candidate reproduced Stage 8 defects:

1. `behavioralTriage.inspectAuxiliary` checks a frozen manifest, canonical result, terminal receipt and run identity but never requires the Stage 2 exploration commit pointer. A public `runBehavioralTriage` reproduction with `manifest.subtype='exploration'`, no `exploration/commits/<auxId>.json`, no charter, and self-consistent result/receipt published one valid behavioral candidate. The source contract makes the pointer the admission authority; a non-exploration legacy auxiliary must still work. The review is in primary `output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-final-report/final-silent-failure-review.md`.
2. `behavioralTriage.inspectScenario` reads only `scenarios/<id>/result.json` and current `meta.attempt`. If generation 1 committed a behavioral candidate, generation 2 later committed a result without one, and Stage 8 first runs after generation 2, the prior committed candidate disappears from the scan. A public `runCandidateTriage` reproduction reported `finding_count:0` with no failure. The contract says Stage 8 scans valid committed scenario attempts. The review is in primary `output/.../ship-review-final-report/final-prelanding-review.md`.

Current `behavioralTriage.mjs` is exactly 200 lines and owns both discovery paths. The existing immutable per-attempt `committed_result.json`, planned-active receipt, exact terminal event, policy/manifest/dispatch authority, and exact settled exploration charter proof supply source authority without a new schema. See the [structured index](stage-2-ship-review-stage8-work-items.json) for exact owners and commands. The integration target stays `codex/qbt-adaptive-execution`; the stage branch stays `codex/qbt-adaptive-execution-s2`.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Exploration candidate admission | For an auxiliary whose frozen subtype is `exploration` **or whose exploration commit path exists**, require the existing exact settled charter/booking/terminal authority before treating its behavioral candidate as valid. File existence dominates a rewritten subtype; existing JSON `null`, malformed or empty pointer bytes count as present and fail closed. True non-exploration auxiliaries without a pointer retain the legacy path. | Trust only the self-consistent terminal receipt, or require pointers for every auxiliary kind. | Medium: Stage 8 source validity and previously stored finding dispositions change; broad gating would break Stage 1 readiness/diagnosis/reprobe evidence. |
| Scenario generation source | Enumerate each positive committed attempt from immutable attempt directories plus `scenario_end` events. Prefer generation-specific `attempts/<g>/committed_result.json` with exact receipt and terminal proof. Stage 8 scans all valid generations, even when the current canonical result has no candidates. | Scan only the mutable current result, or treat an event alone as enough to reconstruct a missing result. | Medium: typed store source paths and historical source downgrades change; partial reads need exact per-generation errors. |
| Legacy scenario fallback | Keep the existing canonical `result.json` + `meta.attempt` read only for the current generation when no frozen result/receipt exists, requiring its exact terminal event and dispatch authority. Never use mutable canonical bytes to prove an earlier generation. | Reject every pre-FI canonical-only run. | Low for new runs, high for historical reports and fixtures. |
| Missing or conflicting evidence | A missing, malformed or digest-conflicting pointer, receipt, frozen result or terminal event rejects the attributable source; a previously stored confirmed finding from that exact **execution identity** becomes inconclusive. New unadmitted sources with no prior scope are omitted after an attributable failure. Do not turn a per-source rejection into a global Stage 8 failure or invalidate another generation that happens to share an old canonical path. | Silently omit a prior source or retain its old confirmed disposition. | High: silent omission, cross-generation invalidation or stale confirmation would make Stage 9/final reporting unsound. |
| Module boundary | Move auxiliary and scenario source inspection into focused `scripts/lib/exploration/` modules, leaving `behavioralTriage.mjs` as the merge/orchestration owner. Export the existing exact terminal proof from `admissionControl.mjs` for exploration only. | Expand the already-200-line triage module or duplicate charter proof. | Low: imports/tests change, stored schemas do not. |

## Assumptions and open questions

- `exactExplorationCommitAuthority` plus the existing `admissionControl` exact terminal receipt composition is the trust anchor for **settled** exploration outcomes. It proves the pointer, charter, policy/manifest digests, reservation, unique booked dispatch, attempt actor, result hash and terminal receipt. It must be called only for exploration or pointer-present auxiliaries; no live lease is required after terminal settlement.
- Each Stage 2 exploration charter is fixed to generation 1 by `charterPublication.mjs` and the pointer's reservation identity. `auxiliaryLifecycle` uses that published generation; a settled budget cannot prepare generation 2 under the same pointer. Thus R5A validates the one canonical committed result per charter. The actor's `attempts/1/result.json` is not a separate committed historical outcome. A future generation-2 charter retry needs a new pointer/reservation contract and is outside this amendment.
- Call the existing `exactTerminalReceipt` with `String(result.generation)`, because its pointer/receipt joins compare the generation argument as a string. For an invalid exploration source, distinguish a **prior exact sourceKey** from merely another valid source with the same fingerprint: only the prior exact source is emitted invalid for downgrade. A new unadmitted source is omitted after its failure even if another source supplies a valid scope for the same fingerprint.
- Scenario generation enumeration follows the established positive-integer `attempts/` directory plus exact terminal-event union pattern in `budgetSource.mjs`. When an immutable result exists, use `readOrRepairPlannedReceipt` and rehash the result after receipt verification to avoid a read-time byte swap. A missing receipt is repaired only when frozen bytes and generation-scoped timing proof suffice. If no frozen result exists, **do not call** that repair helper: only the current `meta.attempt` may take the canonical-only legacy fallback, with exact terminal and dispatch proof. An earlier generation without frozen bytes fails closed.
- Historical current-generation canonical-only results remain readable with exact terminal/dispatch authority. An earlier generation without immutable bytes cannot be reconstructed from the mutable current result. Its missing evidence is an attributable failure, and any old typed source at that path is downgraded rather than silently retained.
- The canonical-only fallback requires the current `meta.attempt`, no **new immutable proof markers** (`attempts/<g>/committed_result.json` and `attempts/<g>/planned_active_receipt.json`), one unique `scenario_end` with `stage:'execution'` and exact result digest, and exact generation-specific dispatch/policy authority. Older managed runs may have `attempts/<g>/result.json` or scratch files before immutable proof existed; those do not disable the fallback. Frozen branch receipt verification must independently check the execution stage because `readExactTerminalEvent` checks kind/unit/generation/digest but not stage. If both new immutable proof markers are deleted, current canonical-only legacy and a damaged new run become observationally identical; this compatibility limit is explicit and does not claim resistance to deletion of all local proof.
- A failed historical generation carries `(scenarioId,generation)` out of source inspection. Stage 8 filters prior finding sources by that identity before invoking the existing path-based `invalidStoredSources`; this downgrades only the matching generation even when older typed records for several attempts use the same canonical `result.json` path. A valid frozen source for the same sourceKey replaces the old canonical path with the immutable path on exact re-triage.
- Apply the same generation filter to missing stored scenario paths before constructing invalid prior sources; ordinary non-scenario missing paths retain the existing path-based reader. A generation-specific failure never adds a shared old canonical path to an unscoped global failure set.
- The prior PL-R4 source remains staged and independently reviewed; both new work items are serial because they share `behavioralTriage.mjs`. No source or test edit for these new items begins before exact-scope approval.
- No open material product question remains, subject to independent cold and cross-stage review of this packet.

## Out of scope

Changing C3 filing, parent confirmation authority, planned coverage credit, charter publication/booking semantics, Stage 3 effectiveness, physical browser sandboxing, foreign QPO paths, protected-branch merge, or broad legacy auxiliary migration. A path beyond the exact GREEN owner lists below requires another reviewed ownership decision before editing.

## Numbered work items

1. **PL-R5A — require admitted exploration outcome authority (R3/R4/R5).** Writable production: `skills/qa-browser-test/scripts/lib/exploration/behavioralTriage.mjs`, proposed `behavioralAuxiliarySources.mjs`, `skills/qa-browser-test/scripts/lib/exploration/admissionControl.mjs` to export its existing exact terminal proof, and `admissionAuthority.mjs` to make pointer-file existence authoritative even for JSON `null`. Writable tests: proposed `behavioralExplorationAdmission.test.mjs` and `fixtures/behavioralExplorationAdmissionFixture.mjs`, plus `admissionControlAuthority.test.mjs` for the pointer-presence regression under `scripts/test/exploration/`. RED: public Stage 8 accepts a candidate from `subtype:'exploration'` without pointer/charter, and also accepts a pointer-present auxiliary whose subtype was rewritten and pointer file contains `null`. GREEN: both are rejected as `BEHAVIORAL_SOURCE_AUTHORITY_INVALID` before candidate publication; a settled, fully admitted exploration outcome is accepted; no-pointer legacy readiness/diagnosis/reprobe auxiliary remains accepted. Preserve append-only prior source downgrades. The exact terminal helper is exported without changing its existing callers.
2. **PL-R5B — scan every committed scenario generation (R3/R4/R5).** Depends on PL-R5A's triage seam. Writable production: `behavioralTriage.mjs` and proposed `behavioralScenarioSources.mjs` in `scripts/lib/exploration/`. Writable tests: proposed `behavioralCommittedAttempts.test.mjs` and existing `fixtures/behavioralTriageReviewFixtures.mjs` under `scripts/test/exploration/`. RED: generation 1 has an exact immutable committed result with a behavioral candidate, generation 2 has an exact pass without candidates, and Stage 8 first runs after generation 2; current code records no finding. GREEN: the generation 1 source is appended with its immutable path and exact generation identity; a missing/corrupt historical frozen source produces an attributable rejection and downgrades only a prior source with that generation, even if another stored generation shares the canonical path. Canonical-only current-generation legacy fixtures remain readable under the explicit limit above. Both items use the exact index contracts and are implemented serially.

## Planning readiness reviews

Run `node /Users/xuyin/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qa-browser-adaptive-execution/stage-2-ship-review-stage8-work-items.json --root /Users/xuyin/.codex/worktrees/e05d/qa-skills`. The companion [readiness review](stage-2-ship-review-stage8-review.md) must record independent cold-implementer and cross-stage contract findings and resolved dispositions on exact hashes. Structural checker success alone is not semantic approval.

## Stage closure gate hook

The approved [Stage-2-only G1 exception](stage-2-g1-exception-proposal.md) replaces the CDT-specific closure hook for this stage. This packet adds no fabricated QBT hook. Exact ownership, RED/GREEN, independent reviews, named/aggregate/full gates, source/evidence hashes, fresh aggregate human acceptance, `ship`, and `stage-done` remain required.

## Stages

**Integration branch:** `codex/qbt-adaptive-execution`. **Stage branch:** `codex/qbt-adaptive-execution-s2`. This amendment remains inside active Stage 2.

### Stage 2 repair — only admitted and exact committed sources enter Stage 8

**Milestone:** Stage 8 cannot publish a behavioral candidate from an unadmitted exploration outcome, and it does not lose an earlier valid committed scenario attempt when a later attempt becomes current.

**Files touched:** exactly the existing/proposed paths in PL-R5A and PL-R5B above, plus this amendment/index/review/eventual approval receipt. The existing staged PL-R4 and foreign QPO/handoff paths remain separately owned.

**Work items:** PL-R5A then PL-R5B.

**Verification — automated (blocking)**

| ID | Literal command | Pass criterion |
|---|---|---|
| R5-A1 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration/behavioralExplorationAdmission.test.mjs skills/qa-browser-test/scripts/test/exploration/admissionControlAuthority.test.mjs skills/qa-browser-test/scripts/test/exploration/behavioralTriageAuthorityReview.test.mjs` | Unadmitted/subtype-rewritten REDs turn GREEN; settled exploration and true legacy auxiliary controls pass. |
| R5-A2 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration/behavioralCommittedAttempts.test.mjs skills/qa-browser-test/scripts/test/exploration/behavioralTriagePersistenceReview.test.mjs skills/qa-browser-test/scripts/test/unit-commit/plannedActiveReceipt.test.mjs` | Earlier committed candidate RED turns GREEN; missing-source downgrade, receipt proof and canonical-only legacy controls pass. |
| R5-A3 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration skills/qa-browser-test/scripts/test/defect-detection skills/qa-browser-test/scripts/test/execution-control skills/qa-browser-test/scripts/test/run-reporting` | Zero failures in affected aggregate suites. |
| R5-A4 | `npm run ratchet:qbt` | Exit 0; extracted modules stay within size/cycle budget. |
| R5-A5 | `git diff --check` | Exit 0. |
| R5-A6 | `npm test` | Fresh isolated full run; exact identities compared with accepted historical baselines, no new attributable identity. Nonzero historical baseline remains a disclosed deviation. |

Rerun the original Stage 2 A5/A6/A6b/A6c and FI-A1–A4 gates, PL-R4 focused/aggregate gates, refresh the FI3 public-entry packet and source manifest, independently audit all evidence, and request fresh aggregate human acceptance before shipping.

**Verification — eyeball (human, evidence pre-captured)**

| ID | What to inspect | How to get there | Good result | Evidence artifact |
|---|---|---|---|---|
| R5-E1 | Public Stage 8 admitted/missing-pointer and prior-attempt transcript | Open primary `output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-stage8/evidence-packet.md` | Unadmitted exploration is rejected, settled admitted exploration is retained, gen-1 committed candidate survives gen-2 pass, corrupt/missing source downgrades a prior confirmed finding, and planned credit stays false. | Primary `output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-stage8/evidence-packet.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Exploration candidate needs the committed pointer and exact settled authority | R5-A1, R5-A3, R5-E1 |
| Earlier committed scenario candidate survives later attempts | R5-A2, R5-A3, R5-E1 |
| Source loss fails closed without corrupting legacy auxiliaries or planned coverage | R5-A1–A6, refreshed FI3 packet, R5-E1 |

After TDD, independent code review, final gates, source/evidence audit and fresh human acceptance, resume `ship` and `stage-done` only into `codex/qbt-adaptive-execution` and stop before Stage 3.
