# Close-out — parity recall residual follow-up (autodev, plan mode)

Date: 2026-07-14 · Branch: `autodev/parity-recall-residual-followup` · PR: #334 (base `main`, **not merged**)

## Workflow-completeness audit (item 001)

| Gate | Artifact | Verdict |
|------|----------|---------|
| spec | `items/001-spec.md` | ⏭️ user-provided (plan mode) |
| grill | — | ⏭️ pre-skipped (plan mode; user authored) |
| plan | `items/001-plan.md` | ⏭️ user-provided |
| branch | feature branch cut | ✅ |
| impl | Tasks 1–7 commits | ✅ (7 task commits + 1 fix commit) |
| drift | `items/001-drift.md` | ✅ PASS |
| ship | `items/001-ship.md` | ✅ PASS (PR #334; gh-create fallback documented) |
| verify | `items/001-verify.md` | ✅ PASS (non-web end-to-end smoke + full suite) |
| review | `items/001-review.md` | ✅ PASS (consolidated adversarial review) |
| pr-review | `items/001-pr-review.md` | ✅ PASS (after 1 fix round; blockers re-reproduced) |
| fix | commit `8b0c5422` | ✅ all findings resolved |
| merge | — | ⛔ **GATED on operator approval** (protected branch `main`) |

All required verdict files present. Loop-exit contract satisfied: verify PASS + review PASS + pr-review PASS.

## What shipped (deterministic contract layer, plan Tasks 1–7)

Judge-trust repeatability + golden-information firewall, fully TDD, all green. See PROGRESS.md for the
per-task commit table. Full suite `npx vitest run` → **6795 passed / 10 failed**; the 10 are inherited
from the concurrent article rewrite (zero in this delivery).

## Honest residual (design G6 / plan branch outcome #3) — OPEN

The overall BCIN-8337 recall residual is **NOT closed** by this PR. Certification (deterministic ≥0.70 or
trusted combined ≥0.70) requires the live acceptance cycle, which is deferred:

- **Task 8** — live three-trial calibration dispatch (six real judge requests). Turnkey: manifests,
  receipts, three-trial scoring, and the diagnostic are all landed and green.
- **Task 9** — coverage round-1 `object-type` axes: **BLOCKED** by active concurrent ownership of
  `knowledge/domain/capability-matrix-advanced-sort.md` (owner removed the machine-liftable
  `## Capability matrix` stanza block). Paused per the plan.
- **Tasks 10/11** — fresh recall dispatch + dated acceptance record. Depends on 8/9.

## Decisions a reviewer should know (unknowns ledger)

1. **Ship via `gh pr create`, not `/ship`** — protects the "commit only explicit paths" constraint against
   `/ship`'s broad git/VERSION/CHANGELOG operations while the worktree is actively co-edited.
2. **No VERSION bump** on the branch — operator bumps at merge (avoids speculative conflict).
3. **Task 9 paused, not overwritten** — the capability article is under live foreign ownership; editing it
   would clobber the owner's consolidation.
4. **Four contract-interpretation deviations** (contract_valid folds cross-trial equality; calibration-JSON
   digest over loaded object; malformed_result_file → malformed_verdict bucket; round-2 telemetry validated
   at the CLI I/O boundary) — all reviewed and confirmed correct/design-compliant.

## Next (operator)

Review PR #334; decide merge (do not auto-merge `main`). To run the live acceptance later, follow
HANDOFF.md "Remaining".
