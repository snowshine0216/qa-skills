# Stage 2 ship-review repair planning readiness review

Review date: 2026-09-27. Exact reviewed inputs:

| Artifact | SHA-256 |
|---|---|
| `stage-2-ship-review-repair-amendment.md` | `895d97b7822712105965c499f2bac407ecaf1c045d38b6ec4243942e4cbe9de9` |
| `stage-2-ship-review-repair-work-items.json` | `bb26369bb8fc17b636933ac3c95427fb2e7c782412d03f09637187546a1cb08e` |

The installed `implementation-plan` checker returned `ready:true`, `semanticReviewRequired:true`, `issues:[]`, `reviewItems:[]` on the final index. It establishes structural readiness only. Independent reviewers separately traced current owners, source behavior, test discovery, contracts, consumers and rollback. Both were read-only and made no source or plan edits.

## Cold implementer review

| Issue | Work item | Concrete finding and source | Materiality / authority | Disposition and resolution evidence |
|---|---|---|---|---|
| CR-1 | PL-R1 | `controllerRepository.parseJournal` silently drops malformed final JSONL; a permit reader using default `readControllerEvents` could accept an earlier checkpoint despite a corrupt tail. `controllerRepository.mjs:13-23`. | Material; Stage 2 repair plan owner. | **Resolved.** Final packet grants exact writable ownership of `controllerRepository.mjs`, specifies strict permit-only read including final line, retains default tolerant behavior for other callers and adds malformed-tail RED. |
| CR-2 | PL-R1 | Proposed forged receipt cursor 2 with old response cursor 1 would be rejected by existing `actionBudget.currentActionAuthority` before reaching the missing journal join. `actionBudget.mjs:40-44`. | Material; Stage 2 repair plan owner. | **Resolved.** Final RED fixes `highest_contiguous_sequence:2` while receipt/event and old response evidence cursors stay 1. Current source accepts that forged local checkpoint; new test must fail before GREEN. |

The cold re-review found no remaining material execution decision in PL-R1 or PL-R23. PL-R23's Stage 8 status writer, strict event read, direct readers and retained append-only history trace to named existing owners.

## Cross-stage contract review

| Issue | Work item | Concrete finding and source | Materiality / authority | Disposition and resolution evidence |
|---|---|---|---|---|
| XR-1 | PL-R1 | The original index promised corrupt-journal refusal but default `readControllerEvents` skipped a malformed final line; the reader was outside writable scope. `controllerRepository.mjs:13-23`. | Material; Stage 2 repair approval. | **Resolved.** The final PL-R1 owner, strict option, malformed-tail RED and tolerant default are explicit. Checkpoint event identity, receipt cursor, response/ack joins and commit-lock order remain compatible. |
| XR-2 | PL-R23 | `liveProgressRepository.collectLiveProgressInputs` versioned `behavioral_findings.jsonl` but not Stage 8 status. A status-only transition could leave a persisted live snapshot with confirmed rows and no version signal. `liveProgressRepository.mjs:185-197`. | Material; Stage 2 repair approval. | **Resolved.** Final PL-R23 binds `source_versions.behavioral_triage` to fixed `defect_candidates_triage.json` path/raw digest, specifies current-source validation, and adds status-only succeeded→failed RED with unchanged store bytes. Fresh live reads project partial; older persisted snapshots are stale for current-source consumers. |

The cross-stage re-review found no further material ownership or contract blocker. It reconciled the Stage 2 G1 boundary, prior PL-S1/S4 behavior, checkpoint and parent identities, Stage 8/9/live consumers, C3 separation, legacy status, exact test paths and rollback.

## Decision boundary

**Planning ready; implementation not yet approved.** The original Stage-2-only G1 exception requires explicit user approval of this exact amendment, index and review before either bounded TDD slice edits source or tests. The accepted 141-path evidence packet remains historical. Changed source requires a new full evidence packet and fresh aggregate human acceptance before `ship` or `stage-done`.
