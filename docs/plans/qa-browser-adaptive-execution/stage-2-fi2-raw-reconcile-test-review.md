# Stage 2 FI2 raw-result reconciliation test review

Status: **reviewed; no open material finding**. Date: 2026-09-26. Independent cold-implementer and cross-stage reviews of `stage-2-fi2-raw-reconcile-test-amendment.md` were read-only; neither reviewer edited files.

The reviewers confirmed that the six current failures are older fixture expectations of raw planned-result auto-reconciliation, not proof that raw files should regain terminal authority. The cross-stage reviewer executed the literal RED command: 76 discovered tests, six failures exactly—two each in `prepBatch.test.mjs`, `dispatchBatch.test.mjs` and `runStageReconcileCli.test.mjs`. The cold reviewer found the explicit `commitUnit` and public object commit transitions implementable within the three exact test paths, preserving zero-spawn/all-or-none batch assertions. Managed-output admission and standalone reconciliation remain covered by the same suites.

A different possible hardening—rejecting an exact prepared attempt output that appears before its start—is disclosed in the amendment as separate scope. It does not justify treating an arbitrary canonical raw file as a committed result and is not required to migrate these six tests.

This is planning review only. The three test paths are outside current writable FI ownership; user approval is required before editing. Later GREEN/full-gate/evidence acceptance remain separate.
