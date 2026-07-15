# Item 001 — Final PR-review gate (PR #343, qa-browser-test coverage-contract v2)

**Verdict: PASS**

Last look before merge. Confirmed the 4 ship/whole-branch fixes landed correctly in the fully-assembled tree, verified the ship-phase fixes do not interact badly with the task-phase code, confirmed the documented deferrals are genuinely non-blocking in the SHIPPED live path, and confirmed the feature's core guarantee holds in the integrated code. No new blocking finding. I did not re-litigate the locked design or re-report already-fixed findings.

## Fix commits — all present and correct in the final tree

- **`bd74edba` (Stage-3 `buildTestPlanPromptV2` dispatch).** Present. `runTestPlan` now captures `generateCoverageExecutionManifest`'s return (`coverageManifest`) and branches: v2 → `buildTestPlanPromptV2`/`buildRewritePromptV2`; v1 (`coverageManifest === null`) → the byte-identical pre-existing `buildTestPlanPrompt`/`buildRewritePrompt`. Purely additive — the v1 arm is unchanged. `buildRewritePromptV2` reuses `buildTestPlanPromptV2` verbatim for the base and prepends the feedback framing, so a v2 rewrite never loses manifest ground truth. Subprocess test `runStageTestPlanV2Dispatch.test.mjs` asserts the emitted planner prompt carries a real manifest `check_id` + unit-id anchors and never the v1 `## Manual Execution` marker. Green.
- **`f8450bf0` (atomic write + fail-loud stale resume + non-silent corrupt status).** Present, all three parts correct:
  - Manifest + `carried_results.json` now persist via `writeJsonAtomic` (`runStage.mjs:702,705`). The shared helper writes `${target}.${pid}.${nonce}.tmp` in the target's own dir with `wx` exclusive-create + fsync + rename — no cross-lane temp collision, and the manifest is a single-writer per-run file regardless.
  - The old unconditional `if (existing) return existing` early-out is gone; every resume re-derives `buildManifest`+`freezeManifest` from current inputs and `assertManifestNotStale` throws on `content_hash` divergence. Unchanged-input resume hashes identically and returns the on-disk file verbatim. The throw fires **before** any write, so a stale resume leaves the run dir byte-for-byte untouched (regression-tested).
  - `showStatus.loadCoverageSummary` now distinguishes ENOENT (→ `null`, genuine v1) from present-but-unparseable (→ `{status:'error'}` → `Coverage: ERROR`). Imports (`readFileSync`, `existsSync`) are present.

## Final-diff-only interactions — checked, clean

- **Re-derive-on-resume does not double-generate or leak.** On a fresh run `existing` is null and the single write path runs once; on resume the fresh derivation is compared and the existing file returned verbatim (no second write, `carried_results.json` untouched). No path writes twice.
- **`freezeManifest` is deterministic** — `buildManifest` bakes in no timestamp/uuid/random (verified by inspection; only plan/objects/env/policy inputs), so legitimate unchanged resumes never spuriously throw "stale" and wedge the pipeline. Empirically confirmed by the unchanged-resume test.
- **Fail-loud leaves no bad state** — the stale throw precedes all I/O.

## Deferrals — confirmed non-blocking in the shipped live path

- **Dormant carry-forward/resume/batching.** `planCheckResume`, `batchSecondaryCanaries`, `planCheckExecutionOrder`, `planScratchCleanup`, `reconcileChecksById` have **zero** live invocation sites. `carryForwardResults`'s only live caller (`runStage.mjs:700`) passes `[]`, so the dangerous false-pass direction is unreachable. `canCarryForwardCheck`'s only caller is the dormant `planCheckResume`. (Minor doc nit: the disposition says these have "no live caller"; `canCarryForwardCheck` is technically *called* — but only from a dormant function, so the safety conclusion is unchanged.)
- **v2 checkbox reconciliation unwired.** `validateProjection` contains no checkbox-checked-state references — the gate is structural only, so stale `[ ]` boxes can neither wedge a v2 run nor flip a result.
- **v2→v1 mid-run downgrade / `handleReviewExhausted` unlink swallow.** Both fail loud or are inert after stage completion — never a data-corruption or false-green path.

## Core guarantee — holds in assembled code

- **Non-waivable gate.** `runReview` calls `runCoverageGate` FIRST on every entry; `gate && !gate.ok` → `handleGateViolation` resets test_plan+review (bounded by `MAX_SPAWN_ATTEMPTS`, never by the rewrite budget). The waiver path is reachable only after `decideReviewExhaustion` independently re-checks `gateOk` — two barriers.
- **No unexecuted-yet-green master value.** `computeBaseStatus`: a declared master check with no result gives `isPass=false` → `exhaustive(master)` fails AND `hasScopeGap` is true → `partial`, never `pass`. A waiver is a qualification only and never lifts `fail`/`partial`.

## Findings

### Critical
None.

### Important
None.

### Minor
- **Empty-checks vacuous pass** (`statusAggregate.mjs`, `computeBaseStatus`) — a manifest with zero checks aggregates to `pass`. Unreachable for a real v2 plan (an `Iterates:` declaration always yields ≥1 master check) and independently caught by the structural gate. Already documented as the Task 8 minor; non-blocking.
- **Doc-accuracy nit** — `items/001-review.md` lists `canCarryForwardCheck` among functions with "no live caller yet"; it is invoked, but only inside the dormant `planCheckResume`. Cosmetic; the dormancy/safety claim stands.

## Assessment

Both fix commits (`bd74edba`, `f8450bf0`) are present in the final tree, correctly integrated, additive, and v1-preserving; every fix carries a RED→GREEN regression test and all pass. The ship-phase changes compose cleanly with the task-phase code: the atomic write is collision-safe and single-writer, the re-derive-on-resume is deterministic and side-effect-free on the happy path, and the fail-loud throw precedes all I/O so it can never corrupt a run dir. The documented deferrals are genuinely dormant or fail-loud — none is reachable-and-harmful in the shipped live path, and the false-pass carry-forward direction is provably unreachable (only ever called with empty prior results). The feature's core guarantee is intact in the assembled code: a declared master value cannot silently go unexecuted-yet-green, and a deterministic gate violation cannot be waived (two independent barriers). Full `skills/qa-browser-test` suite: **1980/1980 green** (156 files) when run from the repo-root cwd. This PR is merge-ready.
