# PL-R8 independent planning review

Date: 2026-09-29. Status: **ready for exact-scope human decision; no PL-R8 source/test edits authorized by this review**.

## Reviewed bytes and failure evidence

| Artifact | SHA-256 |
|---|---|
| `stage-2-ship-review-final-report-cli-amendment.md` | `a21b4ffbcbd07112f704e8afa995f3a21f9f3d454957c080b2bd2eeb48190310` |
| `stage-2-ship-review-final-report-cli-work-items.json` | `ba83aaa92a466d4483d11e43d6b8b65b9ada7e6828f07425068a78ca09735b37` |
| Primary `ship-review-lease-parity/full-failure-identity-diff.json` | `4a25ae8bf9bed12183dd29c9cb23bac34eb90dcffbff68f6e52122905165ed9e` |
| Primary `ship-review-lease-parity/r8-cli-red.log` | `a5e0a3c0ab8870edd7aecea5fb3db2f0a2e710bf1b53539f12e4d5f266601ac4` |
| Primary `ship-review-lease-parity/r8-discriminating-probe.json` | `33391a4ac99ae76e2c5f101292a04f4f481c47d32c85a4148fb23dc9` |

The `implementation-plan/v1` checker returned `ready:true`, `semanticReviewRequired:true`, `issues:[]`, `reviewItems:[]` on the final index. This structural result is supplementary to the reviews below.

## Cold implementer review

The reviewer verified that the flat legacy file has exactly nine public CLI tests and 318 lines. Its no-prior-summary resume fixture contradicts the approved PL-R4 exact-summary rule; the focused original test and the isolated full suite reproduce one new QBT identity. The public two-case probe confirms missing-prior rejection and successful exact-summary resume with two real CLI calls under a fixed clock. The six test-only writable paths are feasible and can keep each new module under 200 lines without product-code edits.

The first review requested a deletion-evidence clarification. The final amendment/index keep `qbt-stage2-source-manifest/v1` limited to present files, bind the removed legacy path and base blob in a separate `staged-deletions.json`, and require active/snapshot absence checks. The reviewer rechecked the final hashes above and found no open material implementation decision. No file was edited by the reviewer.

## Cross-stage contract review

The reviewer reconciled PL-R4's fail-closed Markdown resume, Stage 2 G1, all nine CLI cases, structured test layout, source/snapshot binding, historical full-suite identities, rollback and the nonprotected integration target. The sole material finding was the same deleted-path evidence ambiguity: a nonexistent test cannot be hashed as a present source file. The final packet resolves it with a separate deletion record and a detached snapshot that removes and verifies the old path before and after testing. The reviewer rechecked the final hashes above, reran structural readiness and found no remaining material cross-stage decision. No file was edited by the reviewer.

## Disposition

The bounded PL-R8 test migration is technically ready for a human ownership decision. Its expected GREEN retains public successful-resume coverage with real prior typed evidence, keeps the missing-summary path fail-closed, discovers the nine original CLI cases once, and removes the one new attributable QBT failure without altering production. The current 157-path PL-R7 source and 220-path staged patch are **not accepted for landing**: their completed isolated full test has one new attributable QBT identity. No commit, push, PR or merge occurred. Fresh source/evidence sealing and human aggregate acceptance remain required after any approved migration.
