# Stage 2 FI2 commit reconciliation amendment review

Status: **reviewed; no open material finding**. Date: 2026-09-24. Independent cold-implementer and cross-stage reviews were read-only; neither reviewer edited files.

The original two `commitConcurrency.test.mjs` failures were reproduced. A diagnostic run showed the first commit's reconciler synthesizing a sibling `scenario_end` with `reconciled:true` and no result digest; the sibling exact commit then failed. Reviewers required the amendment to fence both sibling terminal synthesis **and** sibling task/object status folds, bind commit-scoped filtering to a live same-run claim, keep the unfiltered v2 manifest guard before mutation, and coordinate rollback with FI2 receipts.

The reviewers also showed why a raw no-policy canonical result cannot safely be classified as historical: it may be about to enter a supported direct `commitUnit`. Attempts to preserve automatic raw-result synthesis through intent heuristics or a legacy marker left unsupported crash and policy-adoption windows. The final amendment makes an explicit user-approval choice: planned raw output remains pending until exact `commitUnit`; the older raw-only reconciler tests are in exact writable scope, while standalone-file reconciliation stays as it is.

The final cold review found no remaining material implementability issue. The final cross-stage review confirmed the exact order `frozen result → digest-bearing end → meta → immutable receipt → claim-bound reconcile`, external frozen/event/receipt proof under one lock, standalone preservation, unfiltered v2 guard and coordinated rollback. It also confirmed that the guarantee is limited to **reconciler-derived** planned status; the active object commit's separate pre-event manifest mirror is unchanged.

Approval covers only the three exact newly writable paths named in `stage-2-fi2-commit-reconcile-amendment.md` and the stated legacy raw-result recovery behavior. This review is planning evidence, not implementation GREEN or Stage 2 acceptance.
