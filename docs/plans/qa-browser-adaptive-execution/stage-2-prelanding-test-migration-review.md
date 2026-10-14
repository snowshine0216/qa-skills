# Stage 2 pre-landing test migration — independent planning review

Status: **reviewed; no open material finding**. Date: 2026-09-26. Two independent reviewers assessed the exact [amendment](stage-2-prelanding-test-migration-amendment.md) SHA-256 `f92d942e8a7cddb77ddf596e2f714a1ee468bb9900db7b549b11c8d624eefad4` and [work-item index](stage-2-prelanding-test-migration-work-items.json) SHA-256 `f3863e7b941673759aa3744be0f360c428fca2cc850c4c9ce2b6e6b62c1238cd`. The parent ran the installed structural checker on the revised index: `ready:true`, `issues:[]`, `reviewItems:[]`; this result is structural only.

## Cold implementer review

The first review reproduced the current RED command: 15 tests discovered, 12 passed and exactly three failed in the two requested test files. It found two material specification gaps. The original draft described deleting `scenario_end` after a complete commit as a receipt-before-terminal crash, even though meta, usage and planned receipt had already published. It also planned to reverse the post-completion staged-screenshot assertion while retaining a title that described a pre-copy rejection.

The revised plan injects `_appendUnitEndEvent` failure on the first commit after the evidence receipt and before terminal/meta/usage publication, then retries and counts one exact terminal. It renames the post-completion case to `replays pinned screenshot despite later staged replacement` and keeps pre-copy replacement coverage in the unchanged PL-S2 owned test. The independent cold re-review found no remaining material execution decision or unowned required path on the exact revised hashes. No source/test file was edited by either reviewer.

## Cross-stage contract review

The independent cross-stage reviewer traced `commitUnit` receipt and terminal order, pin-manifest replay, Stage 8 frozen manifest/policy/bindings/dispatch/account/prerequisite authority, and Stage 9/final report consumption. The proposed fixture binds the canonical frozen manifest digest to policy, bindings and candidate execution while retaining the original report-only and C3 isolation assertions. The reviewer found no material contract issue, extra production owner or missing consumer on the exact revised hashes. No file was edited.

## Decision boundary

This is a test-only ownership expansion for exactly `behavioralCandidateEvidence.test.mjs` and `behavioralReport.test.mjs`. It does not approve their implementation. The Stage-2-only G1 exception requires user approval of these exact amendment/index/review hashes before either test file is changed. Fresh GREEN, full repository gate and aggregate Stage 2 evidence acceptance remain separate.
