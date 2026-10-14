# Stage 2 FI2 commit reconciliation amendment

Status: **proposed; not approved**. Date: 2026-09-24. This adds existing `skills/qa-browser-test/scripts/lib/unit-commit/reconciler.mjs`, proposed focused `skills/qa-browser-test/scripts/lib/unit-commit/reconcileTerminalAuthority.mjs`, and existing regression test `skills/qa-browser-test/scripts/test/unit-commit/reconciler.test.mjs` to exact FI2 writable scope. Previously approved `atomicUnitCommit.mjs` and `plannedActiveReceipt.test.mjs` are companion caller/test owners. `commitConcurrency.test.mjs` remains a read-only RED/GREEN gate. Original approval-bound files retain their hashes.

## Context

The isolated FI-integration `npm test` snapshot found two new failures in `commitConcurrency.test.mjs`, both reproduced in the active worktree. During the first planned unit's `commitUnit`, its result is frozen and its digest-bearing end is appended under the commit lock. `reconcileFromDisk(runDir,{locked:true})` then sees a sibling's prewritten canonical result before that sibling has committed. It synthesizes the sibling's digestless `scenario_end` (`reconciled:true`) and may fold its raw status into `task.json` or the objects manifest. The sibling commit cannot append its exact same-key end and fails `PLANNED_TERMINAL_EVENT_INVALID`. A diagnostic two-unit run preserved this exact event order under `/tmp`; no production files were edited.

The same conflict is reachable externally: stage-entry `reconcileFromDisk(runDir)` can run between a direct canonical output and its `commitUnit`. FI2's approved per-generation receipt contract requires an exact digest-bearing end for **every** planned commit, including no-policy direct output. No durable fact distinguishes a new direct raw result from the old reconciler's no-policy raw-result fallback. Retaining default synthetic planned ends would keep the race. This amendment therefore makes an explicit, fail-closed recovery decision: **raw planned canonical results do not gain reconciler-derived terminal or status authority.** Their exact `commitUnit` must validate and publish terminal authority. This changes the older no-policy fallback tested in `reconciler.test.mjs`; the user must approve that behavior together with the new path ownership. The existing active object commit's pre-event manifest mirror remains a separate Stage 1 boundary and is not claimed as changed here.

The reconciler has a grandfathered QBT baseline of 411 lines; its `reconcileFromDisk` function baseline is 200 lines. The proposed helper contains the new authority predicate under 200 lines. Neither grandfathered baseline may grow; no ratchet assignment may be added.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Reconciler status authority | Only verified frozen result + exact digest-bearing terminal event + per-generation planned receipt may drive **reconciler-derived** planned task/object status; raw result or self-hashed event alone stays pending | Preserve implicit digestless synthetic planned ends | Medium: affects legacy raw-output recovery, but prevents FI2 commit conflict and premature reconciler credit |
| Commit-scoped reconcile | Pass active unit identity and live same-run commit claim; only that unit's result enters planned transforms during its commit | Reconcile every sibling result seen on disk | Low interface cost, high correctness risk if reverted |
| Commit write order | Append exact end, write meta and immutable planned receipt, **then** reconcile task/object projections under the same commit claim | Reconcile before receipt, granting status if receipt publication later fails | Medium: moves one existing call without changing Stage1 result-before-event order |
| External legacy behavior | Default external reconcile stops synthesizing planned `scenario_end`/`object_end` from raw canonical results; explicit `commitUnit` is the recovery action | Guess whether a raw result is historical, pending, or changed from old meta | Medium: old raw-only cases require an explicit commit |
| Module layout | Focused `reconcileTerminalAuthority.mjs`; keep existing reconciler baselines fixed | Grow the 411-line reconciler or add unowned helpers | Low with exact paths |

## Assumptions and open questions

- The approved FI2 exact planned receipt contract is unchanged: `atomicUnitCommit` always freezes the final result, appends a digest-bearing end and writes an immutable per-generation receipt. Legacy historical generations without a receipt remain readable but contribute zero to exploration `T`.
- This amendment does **not** delete raw result files, existing events, task states or old reports. A raw result awaiting exact commit receives no new **reconciler-derived** status; existing persisted status is not demoted simply because raw bytes are ambiguous. The active object commit's existing pre-event mirror is outside this scoped change.
- No open product behavior choice remains after the explicit fail-closed decision above. This later scoped amendment, if approved, overrides only the older reconciler's automatic planned raw-result synthesis, not the original FI2 receipt contract.

## Out of scope

Standalone-file reconciliation, exploration booking/admission, rewriting historical event logs, planned verdict schema changes, Stage 3, shipping and integration.

## Numbered work item

1. **FI2-C — require exact planned terminal authority in reconciliation** (R4/R5). Exact new writable owners are the three paths in the opening paragraph. RED: the unchanged `commitConcurrency.test.mjs` discovers two failures; first `PLANNED_TERMINAL_EVENT_INVALID`, second spawned commit exit 1. In the already approved `plannedActiveReceipt.test.mjs`, add named REDs for (a) two prewritten canonical results: first exact commit does not synthesize or fold **sibling** task/object status; second exact commit creates one digest-bearing end/receipt; (b) no-policy direct raw canonical output, external reconcile before commit, then exact commit succeeds; (c) old meta with changed new raw result does not promote status without a verified receipt; (d) a forged digest-bearing end matching root bytes but lacking frozen result/receipt cannot promote status; (e) a v2-shaped raw result with missing manifest still triggers `V2_MANIFEST_REQUIRED` before mutation; (f) wrong-run and expired commit claims cannot activate scoped suppression; (g) an active commit whose planned receipt write conflicts leaves task status pending, while an exact successful commit projects status only after receipt. Update only the now-invalid raw-result synthesis expectations in newly approved `reconciler.test.mjs`; assert raw planned status remains pending and a subsequent explicit `commitUnit` supplies the exact end where that test's fixture supports it. GREEN: `atomicUnitCommit` first freezes final result, appends the exact terminal event, writes meta and immutable planned receipt, **then** calls `reconcileFromDisk` with active identity and live claim while still holding the commit lock. The existing result-before-event order and object mirror boundary remain; no reconciler-derived planned status is written before receipt. The helper validates the claim with `withCommitLock(...,{claim})`. External `reconcileFromDisk` holds the commit lock across source enumeration, FI2 `readOrRepairPlannedReceipt` validation/repair and status projection, using its locked variants; this avoids a result change between proof and write. It always runs the v2 manifest guard on the **unfiltered** raw scenario IDs first. Under an active commit claim, only that unit's result is eligible for planned task/object/event transforms; all siblings remain pending. On external reconcile, only a planned result with verified frozen bytes, exact terminal event and receipt **matching the current canonical bytes** is eligible for new reconciler-derived status projection; there is no synthetic planned end. Standalone-file behavior remains. Both concurrent planned units finish with one exact event and receipt, no lost run usage or premature sibling credit.

Rollback retains this safe fence for as long as FI2 exact receipts are active. To revert it, drain in-flight planned and auxiliary units, roll back FI2 receipt admission and this reconciler change together, and preserve all stored event/result/receipt artifacts without rewriting them.

## Verification

| ID | Literal command | Pass condition |
|---|---|---|
| FI2-C-A1 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/commitConcurrency.test.mjs skills/qa-browser-test/scripts/test/unit-commit/plannedActiveReceipt.test.mjs` | Nonzero discovered tests; all pass; concurrent exact events/receipts; raw sibling pending; no-policy stage-entry before direct commit cannot poison it; forged matching-digest event or failed receipt write grants no reconciler status |
| FI2-C-A2 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/unit-commit/atomicUnitCommit.test.mjs skills/qa-browser-test/scripts/test/unit-commit/reconciler.test.mjs` | Existing commit cases and updated explicit raw-result recovery expectations pass; v2 manifest guard remains fail-closed |
| FI2-C-A3 | `npm run ratchet:qbt` | Exit 0; reconciler 411-line/function 200-line baselines do not grow; new helper <=200, no new cycle/facade assignment |
| FI2-C-A4 | `git diff --check` | Exit 0 |

Eyeball: none; this is an event and planned-status authority fix. Coverage map: concurrent and direct exact commits FI2-C-A1; legacy recovery and manifest guard FI2-C-A2; source quality FI2-C-A3/A4.

## Review and approval boundary

Independent cold-implementer and cross-stage review must find no material gap. The Stage-2-only G1 exception binds exact writable paths, and this amendment changes the previously tested no-policy raw-result reconciliation fallback; user approval of both scope and behavior is required before these paths are edited. The later GREEN/full gate and Stage 2 evidence acceptance are separate.
