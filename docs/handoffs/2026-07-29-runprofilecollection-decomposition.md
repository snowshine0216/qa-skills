# Handoff — `runProfileCollection` decomposition, and what is left

## Goal

Bring `skills/qa-browser-test/scripts/lib/environment/profileCollectionStage.mjs`'s only baselined
function, `runProfileCollection`, under the qa-browser-test line-count ratchet. This is the
**twelfth** function-level decomposition, after `runTestPlan` (#460) and `parseArgs` (#461).

Read `docs/handoffs/2026-07-29-runtestplan-decomposition.md` first — its finding 1 (classify probe
outcomes by failing-test IDENTITY, never by count) is what every round in this batch depends on.

## Branch + PR

Branch `claude/qbt-ratchet-profilecollection-4e2b18`, cut from merged `main` at `e15c3fbd`. The
worktree at `.claude/worktrees/qa-browser-ratchet-runreview-fe0422` was **reused**.

| PR | What | State |
| --- | --- | --- |
| [#479](https://github.com/xuyin_mstr/qa-skills/pull/479) | **`runProfileCollection`** — 72 → 35 lines across 3 collaborators | open |

## Done (with evidence)

- [x] **`runProfileCollection`: 72 → 35 AST lines; the module 87 → 63.** Baseline entry pruned
      (**5 pure deletions, 0 additions**) and the orphaned `assignments.json` entry removed via
      `validateAssignments(...).assignedButNotAViolation`. `relocated` is now **2** paths;
      `deferred` untouched at **51**.
- [x] **Three collaborators, all under `environment/`**: `profileCollectionResume` (28),
      `profilePromptGuard` (34), `profileSnapshot` (60). **No function exceeds 10 lines.**
      `oversizedFunctions` 38 → 37; `oversizedModules` unchanged at 44; cycles still 2;
      `reverseDeps` and `unresolvableDynamic` both empty.
- [x] **11 new tests.** Five probe rounds — 14 pre-split, 15 post-split, 15 re-run post-merge,
      then 2+2 isolated re-probes to settle a contradiction (see finding 4). Every revert re-read
      and confirmed byte-identical against `git show HEAD:<path>`.
- [x] **No comment citations broke.** All three references to `runProfileCollection`
      (`stageDispatch.mjs:36`, `runStage.mjs:46`, `reviewStage.mjs:36`) name the export, whose name
      is unchanged. **No line-neutrality proof is claimed, because no comment was edited.**
- [x] **Suite**: **6,883 total with the four contended `(bash)` suites excluded, 2 real failures**
      in the same 1 pre-existing file (`lib/tests/qaSkillDocumentationDiagrams.test.mjs`). The
      exclusion is stated rather than silent — those four fail under load from other worktrees and
      pass in isolation (`prepBatch` 27/27 twice). Both ratchets exit 0.

## The findings this pass produced

### 1. Eight of eleven behaviours were unpinned before this pass

`runStageProfiles.test.mjs` covers the four happy paths, so this stage *looked* well tested.
Attributing each pre-split probe's real failures by name showed otherwise — these bit **only**
because of the new characterization file:

- the `completed` short-circuit, both that it exists and that it returns the **identical** state
- **both resume guards** — that an in_progress stage completes when `profiles_snapshot.json`
  exists, and that it falls through and re-dispatches when it does not
- that the empty-profile skip is **persisted** via `saveState`, not merely returned
- **all three rungs** of the `runDefault` precedence chain (cliDefault > registry default > first
  profile name)

Only the skip branch, the skip-confirm throw, and `needsPrompt` were already covered.

### 2. The `?? { strategy_objects: [], standalone_files: [] }` fallback is inert

Dropping it did not bite, and the reason is not a coverage gap: `extractProfilesNeeded`
(`profilesStageBuilder.mjs:11`) already guards with
`Array.isArray(objectsToCreate?.strategy_objects)`, so `null` and the empty shape produce an
identical manifest. Verified by calling `buildProfilesManifest` both ways rather than by reading.

**Preserved, not deleted** — it is defensive depth duplicating a guard the callee owns, and
removing it is a behaviour decision rather than a refactor's. Recorded as equivalence probe S14.
This is the same shape as #461's `startIdx` finding: a mutation that does not bite is sometimes an
equivalence, not a hole, and the two are only distinguishable by going and checking.

### 3. The resume check's status-before-artifact order was unpinned

Disarming the status test in `resolveProfileCollectionResume` left the whole suite green. Every
other case either returns earlier in the driver (`completed`) or has no snapshot on disk
(`in_progress` without one, `pending`). The only discriminating state is a **PENDING stage with a
leftover `profiles_snapshot.json`** — plausible on a reset or re-run — where the guard is what
stops the stage completing off a snapshot it never wrote this round. Nothing built it. Pinned by
Q3b, then confirmed to flip `NO_BITE -> BIT`.

### 4. `runProfileCollection` has TWO production call sites

`STAGE_HANDLERS` in `stageDispatch.mjs`, **and** `runStage.mjs:46`'s own
`run-stage profile_collection` subcommand, which calls it directly for subprocess testing and
bypasses the handler table entirely. The exported name is therefore load-bearing in a way a
`STAGE_HANDLERS`-only grep would miss. Noted in the module header.

## Gotchas & landmines

### Contention corrupts NON-bash files too, and a probe round is only trustworthy at flake=0

Rounds Q and R disagreed on two probes in OPPOSITE directions. Round R ran while I had separately
invoked the suite (my error), and round Q carried flake counts up to 14. Re-probing both alone,
with `flake=0`, settled it: one was a real gap and the other a real equivalence, and BOTH earlier
verdicts were wrong. The `(bash)` allowlist only filters the files that fail *most* readily —
under enough load, ordinary test files time out as well and are counted as real. **Treat any probe
with a nonzero flake count as provisional, and never run a suite while a round is in flight.**

### The contended-`(bash)` set is worse than #460/#461 recorded

Runs during this pass saw **15 concurrent vitest processes** from other worktrees and up to **10**
simultaneous `(bash)` failures spanning `batch/{commit,dispatch,prep}Batch` and
`runStageEnsureLanesAuthed`. `prepBatch` failed even in a `--no-file-parallelism` group, then
passed 27/27 twice when run alone. **Never read a `(bash)` failure as a regression without an
isolated re-run.** The identity-based harness classification handles this automatically; the plain
suite output does not.

## Remaining (ordered)

- [ ] **The `relocated` batch — now 2 paths**, largest first:
      - `coverage-contract/v3ExecutionDispatch.mjs :: runV3Execution` — 59 (mod 135)
      - `pipeline/knowledgeSaveStage.mjs :: runKnowledgeSave` — 52 (mod 64)

      Neither module is baselined, so each is exactly one function entry to prune.
- [ ] **Should the contended `(bash)` suites be serialised or given a longer timeout?** (#460,
      #461, and worse here.) They make every probe round on this repo unreliable by default.
- [ ] **Should `--object-result-path` be removed?** (#461.) Parsed, read by nothing.
- [ ] **The 51 `deferred` paths** and **the 2 baselined cycles.** Frozen.
- [ ] The open product questions from #448 / #450 / #452 / #453 / #455.
- [ ] **BCIN-8194 Phases 5, 6, 7.**

## Next command to run

```
npx vitest run skills/qa-browser-test lib test-support
```

Expect **2 real failures across 1 file** (`lib/tests/qaSkillDocumentationDiagrams.test.mjs`,
pre-existing — do not fix it), out of **6,883 total** once the four contended `(bash)` suites are
excluded. Any additional `(bash)` failures are contention; re-run those files alone before
believing them.
