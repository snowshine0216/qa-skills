# qa-browser-test runStage.mjs decomposition — discovered defects

Defects noticed while establishing the ratchet baseline over
qa-browser-test, but deliberately not fixed in this slice — each deserves
its own PR and its own reviewer, and fixing them here would blur a
structural-movement-only slice with behavior changes.

## D1

**D1 — `runStage.mjs` hand-rolls its main guard and is unguarded against the symlink failure mode.**
`skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs:3621-3626` compares `import.meta.url` against `realpathSync(process.argv[1])` locally instead of using the shared `lib/isMainModule.mjs`, and the file is **absent** from `test-support/tests/mainGuardSymlink.test.mjs`'s hand-maintained `ENTRY_POINTS` list. That list exists precisely to catch entrypoints that silently exit 0 when reached through this repo's `.claude/skills/<name> → skills/<name>` symlink. Not fixed here: this project is structural-movement-only. Fixing it is a one-line import swap plus one `ENTRY_POINTS` entry, and deserves its own PR and its own reviewer.

## D2

**D2 — Slice 1's `batch/dispatchBatch.mjs` and `batch/prepBatch.mjs` baseline `oversizedModules` counts were hand-raised, not pruned.** This is a recorded, deliberate deviation from the ratchet's normal operating mode, ruled on explicitly by the repository owner — not a bug, and not something absorbed silently.

**What was edited.** `test-support/qbt-ratchet/baseline.json`'s `oversizedModules` entries for `skills/qa-browser-test/scripts/lib/batch/dispatchBatch.mjs` (601 -> 603 lines) and `skills/qa-browser-test/scripts/lib/batch/prepBatch.mjs` (220 -> 222 lines) were hand-edited upward by 2 lines each, in the same commit that broke the `runStage <-> prepBatch <-> dispatchBatch` cycle.

**Why the growth was unavoidable.** Cycle-breaking required repointing one import line — `import { buildEligibilityInputs, buildExecutionRequests, readProgressTextOrNull } from '../pipeline/runStage.mjs'` — to the three symbols' three separate new physical homes (`coverage-contract/eligibilityInputs.mjs`, `scenario-execution/executionRequests.mjs`, `progress-tracking/progressRead.mjs`). Three symbols now genuinely live in three different domains; there is no fourth module that already legitimately re-exports all three, and inventing one purely to keep this import a single line would create exactly the kind of facade-routed re-export the ratchet's own `facadeRoutedImports` check separately flags and discourages. The honest fix is three import lines, which is 2 lines longer than the one it replaced.

**What invariant this breaches.** The `ratchet.mjs` comment at the top of the module states the design intent directly: "a baseline entry can only ever leave the baseline..., never grow silently." `--update` enforces this by refusing to write when the current tree has *any* live regression, including a grown-but-still-oversized module — it only prunes entries that have resolved to compliance. Hand-raising a recorded count is exactly the operation `--update` is built to refuse. This was done anyway, once, by hand.

**Why it cannot recur across Slices 2-8.** Checked, not assumed: after Slice 1, zero production modules import `runStage.mjs` — the remaining 14 importers of `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` are all test files, which `isProductionModule` (the ratchet's own production/test partition) excludes from scope by construction. Slices 2-8 all move code *out of* `runStage.mjs` into new homes; `runStage.mjs` itself only ever shrinks from here, and its only remaining importers are tests. Slice 1 — repointing two *other* already-oversized production modules' imports away from `runStage.mjs` — was the one and only slice where an already-oversized production module could gain lines from this decomposition. No future slice repoints a production module's import of `runStage.mjs`, because none remain.

**Disposition.** The repository owner reviewed this exact deviation and ruled explicitly: keep the `601 -> 603` and `220 -> 222` edits as a one-off, on the record here.

## D3

**D3 — `test/reviewExhaustionCleanup.test.mjs`'s docblock cites `runStage.mjs` line numbers for constructs that no longer live there.** Lines 21-22 read: "execution actually reaches the unlink at runStage.mjs:1088 instead of short-circuiting at the ... guard at line 1102." Both references were already stale at the pre-Slice-3 base (the file has moved substantially across Slices 1-2 without this comment being updated) — Slice 3 makes it doubly wrong, because after this slice `runStage.mjs` contains neither construct at all: the `unlink` call now lives in `skills/qa-browser-test/scripts/lib/review/reviewExhaustionHandlers.mjs` (inside `handleReviewExhausted`, line 107) and the `if (task.stages.review.status === 'completed') return state` short-circuit guard now lives in `skills/qa-browser-test/scripts/lib/review/reviewStage.mjs` (inside `runReview`, line 43). Not fixed here: this is a comment-only correction inside a test file, and Slice 3 is structural-movement-only — editing test prose (even a docblock) beyond the one permitted import repoint is out of scope for this slice. The test's actual assertions are unaffected and still pass; only the line-number citations in its explanatory comment are wrong.
