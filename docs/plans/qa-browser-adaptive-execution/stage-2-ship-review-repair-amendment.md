# Stage 2 ship-review authority repair amendment

Status: **proposed; awaiting exact-scope approval**. Date: 2026-09-27. This amends only the approved Stage 2 implementation. The approved plan, G1 exception, and previous amendments retain their original bytes. The repaired-source evidence packet `pl-stage2-evidence-packet.md` SHA-256 `fe7d493d449cb296e8e4dfd0668c9dbc780ec905c11345cec32643a2e946a549` is historical for its 141-path source digest. The staged patch is uncommitted. No repair source or test is edited by this planning packet.

## Context

Two independent pre-landing reviews of `ship-owned.patch` SHA-256 `299e9f5e89d9b7face0ff0996ec20d5e1bbac76f20027a7283075899685ec534` reproduced three P1 failures in temporary runs. Their exact reproductions and source anchors are retained in the primary checkout at `output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/prelanding-safety/ship-prelanding-review.md`.

- **PL-R1:** `actionBudget.currentActionAuthority` trusts attempt-local checkpoint/receipt/response/ack files. It does not prove that the fresh checkpoint was accepted into `control/events.jsonl`. A forged second local checkpoint plus old response can authorize a second public browser call.
- **PL-R2:** `runCandidateTriage` catches a global behavioral scan error and records `BEHAVIORAL_TRIAGE_FAILED`, but leaves an earlier confirmed append-only finding visible to Stage 9, GitHub report-only output, and live progress.
- **PL-R3:** `runBehavioralTriage` reads `events.jsonl` without strict parsing. A malformed terminal line is silently skipped, so Stage 8 can publish or retain a candidate with invalid terminal authority.

The Stage 2 milestone, requirements R3/R4/R5, branch `codex/qbt-adaptive-execution-s2`, and integration target `codex/qbt-adaptive-execution` remain fixed. The original Stage-2-only G1 exception still requires exact ownership, TDD, independent reviews, fresh source/evidence acceptance, `ship`, and `stage-done`; it does not authorize this material repair without a separate decision.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Permit observation proof | Under the existing commit lock, strictly parse the controller journal and join the checkpoint's exact run/auxiliary/generation/sequence/digest to one accepted event within the receipt cursor before consuming a permit. Keep the current response/ack join and permit sequence freshness. | Trust attempt-local files or call checkpoint draining from inside the lock. | Medium: permit and fixture authority changes; the latter alternative also risks nested locks. |
| Stage 8 visibility | Write a durable `running` status before the scan, then atomically publish `succeeded` or `failed` in the existing `defect_candidates_triage.json.behavioral_triage` projection. A success binds the exact typed-store bytes and cursor; readers share one fail-closed status interpretation. | Infer health from `rejected_count` or delete old findings on error. | High: Stage 9, GitHub and live readers must agree; append-only evidence must be preserved. |
| Legacy status | A missing status field on a historical completed report remains readable unless that report records `BEHAVIORAL_TRIAGE_FAILED`. Present malformed/unknown status, running, failed, or success/store mismatch is partial with no reportable records. | Treat every old run as unavailable or every old report as successful. | Medium: compatibility and fail-closed behavior change together. |
| Terminal journal | Stage 8 reads the run event journal strictly before any behavioral append. A malformed nonempty line fails the whole behavioral scan and leaves the status failed. | Skip malformed lines or allow a partial candidate scan. | Low: Stage 8 behavioral discovery stops until the journal is repaired. |

## Assumptions and open questions

- No product behavior is left to implementers. `succeeded` means the Stage 8 behavioral scan completed, even if it emitted attributable per-source rejections and inconclusive downgrades; `rejected_count > 0` alone is not a global failure.
- `control/events.jsonl` is the append-only checkpoint authority. `checkpoint_receipt.current_decision_id` can lag a later parent tick and is not the current-response join. The exact response and ack still need same-generation identity and an evidence cursor at or beyond the accepted checkpoint event.
- A global Stage 8 failure does not erase or rewrite `behavioral_findings.jsonl`. Direct readers return `availability: partial`, `counts: null`, `records: []`, and a reason until a successful exact re-triage binds the current store. A report with no behavioral store can bind a null store digest and zero cursor.
- A fresh live projection includes `source_versions.behavioral_triage` bound to `defect_candidates_triage.json`. A persisted live snapshot is a point-in-time artifact: a status-only change invalidates its source binding for downstream current-source readers, and a fresh `readLiveProgress` projects the partial state. The Stage 8 status is also directly consulted by Stage 9/GitHub readers.
- The approved synthetic 12-call browser evidence remains historical and may be cited only if its artifact hashes still match. New source bytes require new public-entry, named, aggregate and full-run evidence, independent review, and human aggregate acceptance.

## Out of scope

Stage 3 effectiveness or rollout, planned coverage credit, C3 defect filing semantics, broad event-journal parser migration, new browser sandboxing, foreign QPO paths, protected-branch merge, or changing the original approval-bound plan and exception. A path beyond the exact list below requires a new reviewed ownership decision before editing.

## Numbered work items

1. **PL-R1 — journal-backed action permits (R3/R4/R5).** Writable production owners: `skills/qa-browser-test/scripts/lib/exploration/actionBudget.mjs`, especially `currentActionAuthority` and `consumeActionPermit`, and `skills/qa-browser-test/scripts/lib/execution-control/controllerRepository.mjs` for a strict `readControllerEvents` option. Writable tests: `skills/qa-browser-test/scripts/test/exploration/actionBudget.test.mjs`, `skills/qa-browser-test/scripts/test/exploration/publicExplorationIntegration.test.mjs`, and `skills/qa-browser-test/scripts/test/execution-control/auxiliaryActionCli.test.mjs`. RED: after one accepted checkpoint/action, stage only local checkpoint 2 and set `highest_contiguous_sequence:2` while leaving `event_cursor:1` and the journal at one accepted checkpoint; reuse the old `continue` response/ack with `evidence_cursor:1`. The current implementation accepts this. Assert the public action rejects before browser invocation and permit 2. Also test a malformed final journal line after a valid first checkpoint, a journaled checkpoint 2 without a new tick, and genuine checkpoint 2→tick→ack. GREEN: strictly parse the entire journal for this permit read (including the final line), require the exact accepted event (schema/type, run ID, auxiliary kind/ID, generation, sequence, identity and checkpoint digest) within the contiguous receipt cursor, and reject absent, malformed, conflicting, stale or future authority. Preserve the repository's default tolerant read for unrelated consumers. Validate current response/ack against that accepted observation without comparing the possibly stale receipt decision ID. Migrate synthetic positive fixtures to journaled checkpoints. Keep existing route-claim retry and lock order. Roll back by draining new charters, settling active attempts and retaining action/permit/controller history.

2. **PL-R23 — current Stage 8 status and strict terminal authority (R3/R4/R5).** Writable production paths: `skills/qa-browser-test/scripts/lib/defect-detection/candidateTriageRun.mjs`, `skills/qa-browser-test/scripts/lib/exploration/behavioralTriage.mjs`, `skills/qa-browser-test/scripts/lib/execution-control/liveProgress.mjs`, `skills/qa-browser-test/scripts/lib/execution-control/liveProgressRepository.mjs`, and `skills/qa-browser-test/scripts/lib/run-reporting/findingsSummaryArtifact.mjs`. The existing `eventsLogger.readEvents` strict option is consumed, not changed. Writable tests: `skills/qa-browser-test/scripts/test/defect-detection/candidateTriageRun.test.mjs`, `skills/qa-browser-test/scripts/test/defect-detection/githubIssuesStage.test.mjs`, `skills/qa-browser-test/scripts/test/exploration/behavioralTriagePersistenceReview.test.mjs`, `skills/qa-browser-test/scripts/test/exploration/behavioralReportValidation.test.mjs`, and `skills/qa-browser-test/scripts/test/execution-control/liveProgress.test.mjs`. RED: (a) retain a valid confirmed finding, remove clean-baseline evidence and inject `ENOTDIR` in the Stage 8 auxiliary scan; (b) append malformed JSON after an exact terminal event; (c) change only Stage 8 status from succeeded to failed while leaving store bytes unchanged. Assert `BEHAVIORAL_TRIAGE_FAILED`, retained append-only bytes, no reportable confirmed record in direct summary, GitHub report-only and fresh live projections, and a changed live status source version that invalidates the older persisted snapshot for current-source readers. GREEN: mark the report running before scan; strict-read the event journal; publish failed on global exception or succeeded with exact store digest/cursor after the completed scan; share a pure status gate across async summary and synchronous live readers. A valid repaired journal/source plus exact successful re-triage restores findings; ordinary per-source rejections still allow succeeded status while their downgraded findings remain inconclusive. Existing no-status legacy runs are compatible under the explicit rule above. Roll back by draining new behavioral production while retaining the status and typed store, with compatible readers in place.

The [structured index](stage-2-ship-review-repair-work-items.json) gives exact RED names, literal runners, contracts, evidence paths, dependencies, and path statuses. PL-R1 and PL-R23 have disjoint write ownership and may use separate implementers after approval. Their integration requires a joint reader/authority review before sealing evidence.

## Planning readiness reviews

Structural checker: `node /Users/xuyin/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qa-browser-adaptive-execution/stage-2-ship-review-repair-work-items.json --root /Users/xuyin/.codex/worktrees/e05d/qa-skills`.

### Cold implementer review

The independent report and finding dispositions are in [stage-2-ship-review-repair-review.md](stage-2-ship-review-repair-review.md). An open material finding blocks dispatch.

### Cross-stage contract review

The same report reconciles checkpoint/event/receipt/response identities and Stage 8/9/live authority against the approved Stage 2 contracts, prior amendments and G1 exception.

## Stage closure gate hook

The approved [Stage-2-only G1 exception](stage-2-g1-exception-proposal.md) replaces the CDT-specific hook for this stage. This repair creates no QBT hook or fabricated gate result. Its replacement controls remain exact owned paths, independent reviews, named and full gates, hash-bound source/evidence packet, explicit user acceptance, `ship` and `stage-done`.

## Stages

**Integration branch:** `codex/qbt-adaptive-execution`. **Stage branch:** `codex/qbt-adaptive-execution-s2`. This amendment is one repair within active Stage 2, not a new stage.

### Stage 2 repair — restore action and reporting authority

**Milestone:** A public exploration action requires an accepted new controller observation, and any failed behavioral triage or malformed terminal journal makes previous findings unavailable until successful re-triage.

**Files touched:** exactly the production and test paths in PL-R1 and PL-R23 above, plus this planning packet, index, review, and eventual approval receipt. The pre-existing staged owned projection is updated only after approved code changes; foreign QPO paths and this handoff remain unstaged.

**Work items:** PL-R1, PL-R23.

**Verification — automated (blocking)**

| ID | Check and literal command | Pass criterion |
|---|---|---|
| A1 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration/actionBudget.test.mjs skills/qa-browser-test/scripts/test/exploration/publicExplorationIntegration.test.mjs skills/qa-browser-test/scripts/test/execution-control/auxiliaryActionCli.test.mjs` | Named forged-local-checkpoint RED turns GREEN; public browser mock is never called and no second permit is consumed. |
| A2 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/defect-detection/candidateTriageRun.test.mjs skills/qa-browser-test/scripts/test/defect-detection/githubIssuesStage.test.mjs skills/qa-browser-test/scripts/test/exploration/behavioralTriagePersistenceReview.test.mjs skills/qa-browser-test/scripts/test/exploration/behavioralReportValidation.test.mjs skills/qa-browser-test/scripts/test/execution-control/liveProgress.test.mjs` | Named failure/status/journal RED cases turn GREEN; stale confirmed records are suppressed across readers and recover only after exact re-triage. |
| A3 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration skills/qa-browser-test/scripts/test/defect-detection skills/qa-browser-test/scripts/test/execution-control skills/qa-browser-test/scripts/test/run-reporting` | Zero failures in affected aggregate suites. |
| A4 | `npm run ratchet:qbt` | Exit 0; no newly silent failure path. |
| A5 | `git diff --check` | Exit 0. |
| A6 | `npm test` | Capture exact failure identities and compare with prior accepted Stage 2 baseline; no new attributable identity. A nonzero historical baseline remains a disclosed deviation, not a pass. |

Rerun the literal original Stage 2 A5/A6/A6b/A6c and FI-A1–A4 commands from the approved plan/final-integration packet on the final source. Seal a new source manifest, public-entry packet and full-run comparison in the primary checkout's `output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/` tree.

**Verification — eyeball (human, evidence pre-captured)**

| ID | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Public action and Stage 8 failure/recovery transcript | Open the new Stage 2 ship-review repair evidence packet in the primary checkout | Action 2 has no browser call before journal acceptance; old confirmed finding is visibly partial during failed triage; exact successful re-triage restores only valid evidence; planned credit stays false. | Primary `output/qa-browser-test-enhancement/BCIN-9446/runs/20260924-stage-2/reports/s2/ship-review-repair/evidence-packet.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Public action needs accepted new controller observation | A1, A3, E1 |
| Failed triage suppresses stale confirmed findings across consumers | A2, A3, E1 |
| Malformed terminal journal fails behavioral authority | A2, A3, E1 |
| Prior compatible behavior and truthful planned coverage remain | A3, A4, A6, E1 |

After tests and independent evidence review, request fresh aggregate human acceptance of the exact new packet before resuming `ship`. Then use `stage-done` into `codex/qbt-adaptive-execution`, refresh the handoff, and stop before Stage 3.
