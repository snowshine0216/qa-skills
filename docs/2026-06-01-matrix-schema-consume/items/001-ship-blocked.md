# 001 — /ship steps 8+9 review: blockers (pre-push)

Source: /ship step 8 (pr-review-toolkit:code-reviewer + silent-failure-hunter) + step 9 (adversarial).
Routed to a pre-push fix round before the PR opens (ship.md → "/ship review can demand fixes before push").

## P0 (must fix before landing)
- **F1 — chapter-gate is dead code.** `runStage.runExecution` picks scenarios with a bare `testable.find(...)`; never calls `selectNextUnblockedScenario`. Matrix runs would dispatch chapter-2+ before chapter-1 passes — the gate (spec §6, Phase D2) does nothing. (code-reviewer #1)
- **F2 — `updateEntryStatus` matrix branch is unsafe.** Returns early before `isValidStatus` (accepts typo statuses) AND silently returns unchanged manifest on unknown id, while sister `updateObjectCreated` throws. Reconciler uses the silent one → build can hang with no signal. (code-reviewer #2 + silent-failure-hunter P0)
- **F3 — partial pages skipped on resume.** reconciler sets `created:true` for status `"partial"`; `pageDone` keys on `created===true`; partial objects never retry though the result-format comment says failed/partial keep `created:false`. (code-reviewer #3)

## P1 (fix this round — robustness/silent-failure, high-confidence)
- **F4** — `parseMatrix` `chapters || []` silently empties; a sub-object-v1 file with no `chapters` should throw, not produce a 0-page silent skip. (silent-failure-hunter P1)
- **F5** — `parseMatrix.validateStructure` doesn't validate chapter→page references; a chapter listing a missing page id makes `testPlanBuilder.formatMatrixInventory` throw a raw TypeError. Validate refs. (code-reviewer P1 #5)
- **F6** — page with empty `objectIds` → `pageDone` always false → infinite re-dispatch. Treat zero-object pages as done/skip. (adversarial #1)
- **F7** — `selectNextUnblockedScenario` rebuilds `scenariosFromMatrix(model)` per call (O(n²)). Precompute once. (code-reviewer P1 #4 / adversarial #2)
- **F8** — reconciler `for (const o of result.objects || [])` should guard `Array.isArray`; a present-but-non-array `objects` throws, a null silently skips. (silent-failure-hunter note)
- **F9** — init gate: matrix with `objects: []` throws raw `parseMatrix` "exactly 1 dashboard"; surface a clean validation error. (adversarial #3)

## Accepted nits (note in PR; not this round)
- Bare `catch { sidecarOk=false }` swallows non-ENOENT (low risk; behavior correct for the common case).
- Ambiguous dual-key input (`objects[]` + `strategy_objects[]`) — matrix wins, legacy dropped. Add a one-line warning (cheap; fold into F-round if trivial).
- Zero-scenario-chapter gate edge — latent, fixture-safe.

## Confirmed clean by review
- Legacy `strategy_objects[]` path untouched (guarded by `isSubObjectV1()`).
- No input-argument mutation (spread used throughout).
- `buildOrderWithinPage` topo-sort cycle handling correct; `updateObjectCreated` throws on unknown id (tested).
