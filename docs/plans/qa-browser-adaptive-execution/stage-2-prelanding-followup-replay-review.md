# Stage 2 follow-up pointer replay — independent planning review

Status: **reviewed; no open material finding**. Date: 2026-09-26. Two independent reviewers assessed the exact [amendment](stage-2-prelanding-followup-replay-amendment.md) SHA-256 `7f8692b4f60259d8ef9651fda9f011082d035ee2d07635ea74b2961043aae5ef` and [work-item index](stage-2-prelanding-followup-replay-work-items.json) SHA-256 `8db5692f7ab53d434ff25418ca95d4058184fdffba46d438e67b720fac15ec93`. The parent reran the installed checker: `ready:true`, `issues:[]`, `reviewItems:[]`. This is structural readiness only.

## Cold implementer review

The first review found two material execution gaps. A valid accepted checkpoint paired with a forged shape-compatible follow-up proposal could inherit a legacy pointer receipt because the draft did not require independently deriving the selected action, rationale and lineage. The stated fixture also left the seed reservation outstanding, which would block the follow-up lane before the intended pointer crash. The revised plan recomputes the follow-up proposal from the retained accepted checkpoint and frozen prior charter for **new and legacy** missing-receipt recovery, compares it with the stored decision and pointer-bound charter, and adds forged-proposal REDs. It books and terminally settles the seed before follow-up admission. The independent cold re-review found no remaining material implementation decision or unowned required path on the exact revised hashes. No source/test file was edited by the reviewer.

## Cross-stage contract review

The first cross-stage review found pointer fields mislabeled as parent-decision schema fields, incomplete checkpoint authority negatives, a source-loss claim untested for follow-ups, and a one-time re-emission assertion inconsistent with FI1. The revised index labels `parent_decision_id` and `reservation_identity` as `qbt-exploration-commit/v1` pointer fields. The amendment and index require contiguous accepted event/receipt proof at exact generation, run, source fingerprint, scope, cursor and event digest; they remove both seed risk/oracle source bytes and lease evidence after pointer commit, then restore them; they expect one identical request **per advance** until booking. The independent cross-stage re-review found no material mismatch with FI1, PL-S3, booking, receipt, reservation or rollback contracts on the exact revised hashes. No source/test file was edited.

## Decision boundary

This amendment adds one prospective production owner, `charterAdmission.mjs`, and changes follow-up replay behavior in PL-S3's existing owners. The existing Stage-2-only G1 approval does not grant this new path or behavioral change. Obtain user approval of these exact amendment/index/review hashes before implementation. Later RED/GREEN, full repository verification and fresh Stage 2 evidence acceptance are separate.
