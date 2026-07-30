# Six open product questions — decision brief

**Date:** 2026-07-30
**Source:** `docs/handoffs/2026-07-30-after-skills-exec-bounds.md` §6, "The six product questions
that need an owner, not a refactor".
**Purpose:** make each question cheap to answer. This brief changes no production behaviour.

---

## Read this first: the numbers are PRs, not issues

`#448 #450 #452 #453 #455 #461` are **merged pull requests**, not issues. `gh issue view <n>`
resolves to the PR of the same number, which is why they have looked like live issues:

| # | Title | State | Merged |
| --- | --- | --- | --- |
| 448 | refactor(qa-browser-test): decompose runReview, 176 -> 41 lines | **MERGED** | 2026-07-28 |
| 450 | refactor(qa-browser-test): decompose runInit, 169 -> 22 lines | **MERGED** | 2026-07-28 |
| 452 | refactor(qa-browser-test): decompose runFinalReport into five collaborators | **MERGED** | 2026-07-28 |
| 453 | refactor(qa-browser-test): decompose runDependencyClassification under the ratchet | **MERGED** | 2026-07-28 |
| 455 | Decompose generateCoverageExecutionManifest under the qa-browser-test ratchet | **MERGED** | 2026-07-28 |
| 461 | refactor(qa-browser-test): decompose parseArgs under the ratchet | **MERGED** | 2026-07-29 |

**There is no open issue tracking any of the six.** They exist only in merged PR bodies, in
code comments, in pinning tests, and in the handoff chain. Nothing will resurface them
automatically — if they are not decided here, the only mechanism keeping them alive is a human
re-reading a handoff. That is precisely why four sessions have passed them over.

---

## The table

| # | Question | Recommendation | Still live? | One-way door? | Effort |
| --- | --- | --- | --- | --- | --- |
| 448 | Should the review-exhaustion prompt consume reviewer spawn budget? | **Narrow it** — count only `subagent === 'qa-test-reviewer'` | Yes | No | XS — 1 line + 1 test |
| 450 | Should Stage 1 reject an empty-string `run_dir`? | **Tighten** — reject `''` at the boundary | Yes | No | XS — 1 line + 1 test |
| 452 | Is fix A1 inside `runFinalReport` worth keeping? | **Keep as-is** | Yes | No | Zero (keep) / S (delete) |
| 453 | Should the dropped-seed fall-through still report "output missing"? | **Fix it** — early-return so only the seed-drop entry is written | Yes | No | S — 3 lines + 1 test |
| 455 | Strengthen the "mode off never reads the sidecar" fixture? | **Close as already resolved**; optionally rename the stale test | **No — already covered** | No | Zero (close) / XS (rename) |
| 461 | Should `--object-result-path` be removed? | **Remove it** via the existing `cliRemovedFlags` precedent | Yes | **Yes (nominally)** — but blast radius is provably zero | S — table move + message + test |

Only **#461** is a contract change, and only **#455** should be closed rather than decided.

---

## Where the handoff is wrong or incomplete

Three of its six one-line descriptions do not survive contact with the code.

1. **#450 understates the cost.** The handoff says an empty `run_dir` "passes Stage 1 and only
   fails later at `assertStrategyTestRunUsable`". True, but it omits *how*: `bindStrategyTestRun`
   resolves `''` against the repo root **before** anything stores it
   (`lib/strategy-test/runBinding.mjs:30`), so the two guards that explicitly reject `''`
   (`lib/strategy-test/runBinding.mjs:41`,
   `skills/qa-browser-test/scripts/lib/pipeline/stageResumeGuards.mjs:33`) never fire, and the
   operator-facing error names the **checkout root** rather than an empty path. Meanwhile
   `stages.init.status = 'completed'` has been persisted and a live strategy-test run tree has
   been orphaned. It is not a clean late failure; it is a persisted bad state.

2. **#455 is no longer a coverage question.** The handoff still asks whether the fixture should
   be strengthened. PR #455 already added three stronger tests elsewhere that pin the exact
   behaviour, and they pass today. What remains is a stale test *name*, not a gap. Details below.

3. **#461's "read by NOTHING" is correct, and there is more:** the flag is also absent from the
   CLI's own usage string and from `SKILL.md`, and a 2026-05-04 plan already **decided to drop
   it**. It survived by oversight, not by design. Full hit list below.

The other three (#448, #452, #453) are described accurately.

---

## 448 — Should the review-exhaustion prompt consume reviewer spawn budget?

**Where it lives**

- `skills/qa-browser-test/scripts/lib/review/reviewSpawnBudget.mjs:28` — the counting line
- `skills/qa-browser-test/scripts/lib/pipeline/stageLimits.mjs:8` — `MAX_SPAWN_ATTEMPTS = 3`
- `skills/qa-browser-test/scripts/lib/review/reviewSpawnDispatch.mjs:86` — emitter 1, `subagent: 'qa-test-reviewer'`
- `skills/qa-browser-test/scripts/lib/review/reviewExhaustionHandlers.mjs:37` — emitter 2, `subagent: 'orchestrator'`
- `skills/qa-browser-test/scripts/lib/review/reviewSpawnBudget.mjs:36`, `:55` — enforcement
- `skills/qa-browser-test/scripts/lib/review/reviewStage.mjs:80`, `:85` — call sites
- Pinning test: `skills/qa-browser-test/scripts/test/review/reviewSpawnBudget.test.mjs:43`
- Rationale comment: `skills/qa-browser-test/scripts/lib/review/reviewSpawnBudget.mjs:20-27`

**What the code does today — verified**

Yes, it consumes budget. `reviewSpawnAttempts` filters on `kind === 'spawn' && e.stage === 'review'`
with **no** subagent narrowing, and the review stage is the only stage with two emitters under one
stage name. So asking the operator what to do about an exhausted review permanently reduces the
reviewer's own retry allowance (3 → 2).

The module's own comment states this is deliberate and unresolved:

> "…it is deliberately NOT narrowed to `subagent === 'qa-test-reviewer'` here, because tightening
> a retry budget is a product decision, not a refactor."

**One fact the handoff does not record, and it bounds the damage:** spawn events are
idempotency-deduped on `stage::subagent::attempt`
(`skills/qa-browser-test/scripts/lib/unit-commit/eventsLogger.mjs:99`), and the prompt's `attempt`
is `task.review_iteration`. Re-entering the prompt at the same iteration appends nothing new, and
`retry_batch` resets `review_iteration` to 0 (`reviewExhaustionHandlers.mjs:49`). The realistic
total charge is therefore **one** unit, not one per prompt.

**Options**

- **A. Keep as-is.** An operator prompt keeps costing one reviewer retry.
- **B. Narrow the filter** to `e.subagent === 'qa-test-reviewer'` at `reviewSpawnBudget.mjs:29`.

**Costs**

- A: zero work. Retains a conflation the module's own header calls out as wrong in principle
  (`:8-10`: an attempt counted here is "the reviewer not answering at all", which an operator
  prompt is not).
- B: one line, plus flipping `reviewSpawnBudget.test.mjs:43` (currently named "COUNTS the
  operator-choice prompt, which shares the review stage name"). No other test observes it —
  `runStageReviewLoop.test.mjs:362` asserts nothing about the events log. Not a contract change;
  the budget is internal. Risk is a *looser* budget, i.e. at most one extra reviewer dispatch.

**Recommendation: B (narrow it).** The counter is documented as measuring "the reviewer failed to
answer", and an operator answering a prompt is not that.

**Reversibility:** trivially reversible — one line, internal, fully test-pinned.

---

## 450 — Should Stage 1 reject an empty-string `run_dir`?

**Where it lives**

- `skills/qa-browser-test/scripts/lib/pipeline/strategyTestBegin.mjs:73` — the guard
- `skills/qa-browser-test/scripts/lib/pipeline/initStage.mjs:27`, `:41`, `:49`, `:57` — the accept path
- `lib/strategy-test/runBinding.mjs:30`, `:41`, `:80` — where `''` becomes the repo root, then fails
- `skills/qa-browser-test/scripts/lib/object-provisioning/depClassifierDispatch.mjs:47` — first stage that catches it
- Pinning test: `skills/qa-browser-test/scripts/test/pipeline/strategyTestBegin.test.mjs:161`

**What the code does today — verified**

The guard is `if (!payload?.ok || typeof payload.run_dir !== 'string')`. `typeof '' === 'string'`,
so `''` passes.

What happens next is the part the handoff omits. `bindStrategyTestRun` rewrites the value before
storage — `isAbsolute('')` is false, so `resolve(repoRoot, '')` yields **`repoRoot`**, an absolute
path to a directory that exists. Consequences:

- Both existing empty-string defences are bypassed, because neither ever sees `''`.
- Every truthiness guard downstream passes, because `repoRoot` is truthy.
- `stages.init.status = 'completed'` is persisted, and `initStage.mjs:27` short-circuits `init`
  on re-run — so the run cannot repair itself by re-running Stage 1.
- The strategy-test child process has already created a real, `active` run tree that is now
  **orphaned** and never finalized.
- Failure surfaces one stage later as `RUN_NOT_ACTIVE`, in a message naming the checkout root —
  reading like an ordinary missing-run error rather than a bad binding.

**Can it actually happen?** Not from the shipped CLI. `run_dir` is a template literal over a
`runId` that `validateRunId` (`lib/strategy-test/runnerPaths.mjs:16`) has already rejected if
empty. This is a boundary guard against future regression, not a live bug.

**Options**

- **A. Keep as-is** (documented, not endorsed — which is what the test currently says).
- **B. Tighten** to `typeof payload.run_dir !== 'string' || payload.run_dir === ''`, reusing the
  existing error message.

**Costs**

- A: zero work. Keeps a one-way door open: if the guard is ever reached, the run persists bad
  state and needs manual `bin/strategy-test-run rebind` plus a hand hunt for the orphaned tree.
- B: one line, plus flipping the single test at `strategyTestBegin.test.mjs:161`. Nothing else
  breaks — the `it.each` table at `:146` already covers absent/non-string/null, and
  `lib/strategy-test/tests/runBinding.test.mjs:67` is unaffected. Not an external contract change:
  this validates the output of a subprocess this repo owns. Neither file is size-ratchet
  constrained.

**Recommendation: B (tighten).** One line converts a persisted, manually-repaired failure into a
clean, re-runnable one. The fact that it is currently unreachable is the argument *for* doing it
cheaply now rather than after a regression makes it reachable.

**Reversibility:** trivially reversible.

---

## 452 — Is fix A1 inside `runFinalReport` worth keeping?

**What fix A1 is** (the handoff never says): roadmap item **A1, "Manifest identity authority"** —
`docs/superpowers/plans/2026-07-23-qa-browser-test-friction-fixes-roadmap.md:29`. It exists
because a v2 run with a frozen manifest of 244 browser units and a drifted `task.scenarios`
projection of 190 reported its denominators off the projection, silently losing 54 units from
status and from the final report. The specific bullet at issue is "All denominators come from
manifest browser units".

**Where it lives**

- `skills/qa-browser-test/scripts/lib/run-reporting/finalReportScenarios.mjs:125-135` — the comment and the call
- `skills/qa-browser-test/scripts/lib/run-reporting/plannedScenarios.mjs:17` — the helper
- `skills/qa-browser-test/scripts/lib/run-reporting/finalReportStage.mjs:78-81` — the driver feeding it
- Call-site tests (added by #452): `skills/qa-browser-test/scripts/test/run-reporting/finalReportScenarios.test.mjs:203`, `:210`, `:219`
- Function tests: `skills/qa-browser-test/scripts/test/run-reporting/finalReportBuilder.test.mjs:12-42`
- The test that *claims* to pin it but does not: `skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs:199`

**What the code does today — verified**

The handoff's claim holds. `stageDispatch.mjs:89` runs `reconcileBeforeStage` unconditionally, and
`stageEntryReconcile.mjs:20` skips only `init` and `reconcile` with no env override.
`reconcileFromDisk` already materializes the projection against the frozen manifest
(`unit-commit/reconciler.mjs:344`) and persists it (`:409`). By the time the tally reads
`task.scenarios`, it is already manifest-complete, and `materializeProjection` is idempotent.

All three manifest kinds are no-ops on this path: v1 returns `taskScenarios` by identity, v3 is an
explicit pass-through (`coverage-contract/manifestReconcile.mjs:118`), v2 was already materialized.
Nothing mutates `task.scenarios` between the reconcile and the tally. **So fix A1 here is dead on
every real path** — pure defence-in-depth.

**Important scoping fact:** `coverage-contract/manifestPersist.mjs:43` also says "fix A1". That is
the *same roadmap item* but a *different bullet* (freeze-time seeding) and a different call site.
Removing the report's denominator call does **not** touch it, nor the five other live consumers of
fix A1 elsewhere in the tree.

**Options**

- **A. Keep as-is.** ~5 lines of redundant-but-correct defence, now properly pinned.
- **B. Delete the call site** (`finalReportScenarios.mjs:135` plus `plannedScenarios.mjs`), and
  delete the three call-site tests that pin it.

**Costs**

- A: zero work. Carries a small maintenance cost: a future reader must re-derive that it is
  redundant, exactly as this brief did.
- B: ~5 lines across 2 files, plus deleting 3 tests. The risk is asymmetric and unbounded: the
  redundancy holds *only while* `shouldReconcileOnEntry` keeps skipping just `init`/`reconcile`.
  Adding one stage to that skip list — a plausible future performance change — silently restores
  the 244-vs-190 undercount, in the final report, with no test to catch it.

**Recommendation: A (keep as-is).** Deleting five lines saves nothing measurable and removes the
last independent check on the exact bug it was written for. #452 already converted its real
problem — that it was unpinned — into three tests that bite.

**Reversibility:** trivially reversible either way. Keeping costs nothing and forecloses nothing.

---

## 453 — Should the dropped-seed fall-through still report "output missing"?

**Where it lives**

- `skills/qa-browser-test/scripts/lib/object-provisioning/depClassifierResume.mjs:75-91` — the fall-through
- `skills/qa-browser-test/scripts/lib/object-provisioning/depClassifierResume.mjs:40-55` — `completeFromOutput`, the seed verdict
- `skills/qa-browser-test/scripts/lib/object-provisioning/depClassifierSpawnBudget.mjs:35-39` — the false message
- `skills/qa-browser-test/scripts/lib/object-provisioning/depClassifierSpawnBudget.mjs:44-45` — the sibling comment stating the intent this defeats
- `skills/qa-browser-test/scripts/lib/pipeline/stageLimits.mjs:8` — the cap (3)
- O3 characterization: `skills/qa-browser-test/scripts/test/object-provisioning/dependencyClassificationStageOrdering.test.mjs:16-17` and `depClassifierResume.mjs:84-87`
- Pinning test: `skills/qa-browser-test/scripts/test/object-provisioning/dependencyClassificationStageOrdering.test.mjs:151-170`

**What the code does today — verified**

Below the cap, `droppedSeedOutcome` is `exhausted: false`, so `reportOutcome` writes its debug entry
and **returns** instead of throwing. `completeFromOutput` then returns `null`, control falls out of
the `if (output)` block, and execution reaches the missing-output report at `depClassifierResume.mjs:90`.
Two problem entries, seed-drop first. At or above the cap the outcome is `exhausted: true` and
`reportOutcome` throws, so line 90 is never reached — the double entry is a below-cap-only effect.

The second entry reads:

> `dependency_classification output missing after spawn attempt 1. Missing: objects_to_create.json`

**The claim that this is false is CONFIRMED, and it is false twice over.** The branch is reachable
only from inside `if (output)`, where `output` is a non-null `readObjectsManifest`, which the
repository returns only when one of the two artifacts is really on disk
(`object-provisioning/objectsRepository.mjs:96-103`). Worse, in the canonical layout the artifact is
a **directory** named `objects_to_create/`, so the literal filename in the message can be wrong
even about the name. The sibling builder's own comment
(`depClassifierSpawnBudget.mjs:44-45`) says the seed-drop path "Deliberately never says
`Missing: objects_to_create.json` — on this path the manifest is present and readable, it is its
CONTENTS that are unusable." The fall-through defeats that intent.

Mitigating: `debugAppend` is a no-op unless `DEBUG_MODE` is on, so this is debug-log-only. It never
reaches stderr or the final report.

**Options** (sizes measured against the real control flow)

- **A. Keep as-is.**
- **B. Early-return** — collapse `depClassifierResume.mjs:76-88` to
  `if (output) return await completeFromOutput(state, runDir, spawnCount, output)`. `completeFromOutput`
  has already written its own entry and already throws at the cap, so behaviour is otherwise identical.
  **Smallest fix; no signature change, no new import, no pure module touched.**
- **C. Guard with `existsSync`.** Strictly worse — `output` is already the authoritative signal, and a
  naive filename check misses the canonical directory layout.
- **D. Make the message conditional.** Largest blast radius — changes a pure function's signature and
  still emits two entries for one failure.

**Costs**

- A: zero work. An operator debugging a seed drop reads a false statement that the manifest is missing,
  pointing them at the wrong failure.
- B: three lines deleted plus a comment. Breaks exactly one test —
  `dependencyClassificationStageOrdering.test.mjs:165-166`, which asserts both entries and their order.
  Notably it makes the below-cap path **consistent with** the at-cap path, whose test (`:210-225`)
  already asserts the `Missing: objects_to_create.json` text is absent. Debug-only, so no operator-visible
  contract outside the debug log.

**Recommendation: B (early-return).** It is the smallest change, it deletes code rather than adding
it, and it makes two paths agree that already disagree.

**Reversibility:** trivially reversible.

---

## 455 — Strengthen the "mode off never reads the sidecar" fixture?

**This one should be closed, not decided.** The coverage gap it describes no longer exists.

**Where it lives**

- The weak test: `skills/qa-browser-test/scripts/test/coverage-contract/executionContractV3.test.mjs:512-519`
- The three strong tests #455 added: `skills/qa-browser-test/scripts/test/coverage-contract/manifestGenerationOrdering.test.mjs:298`, `:309`, `:318`, with the corrupt fixture at `:295-296`
- Their explanatory comment: `manifestGenerationOrdering.test.mjs:272-285`
- The guard under test: `skills/qa-browser-test/scripts/lib/coverage-contract/manifestV3Dispatch.mjs:22-25`
- `readJson`'s ENOENT-only fallback: `lib/json-io.mjs:148-156`

**What the code does today — verified**

The weak test still has `{ garbage: true }`; #455 never touched that file. But the three tests it
added in `manifestGenerationOrdering.test.mjs` call the **same function**, in the **same mode**,
against the **same sidecar path**, with a strictly stronger fixture (`'{ this is not json'`) and a
strictly stronger assertion (`toEqual` including `reason`, versus `toMatchObject` without). Deleting
the `mode === 'off'` early return leaves the old test green and kills the new one; the converse is
false.

So the old test carries **no unique weight**. Its only remaining defect is that its *name* claims a
negative its fixture cannot discriminate, in a different file from the tests that can, with no
pointer between them (the cross-reference exists only in the reverse direction).

For completeness: strengthening the fixture *would* still pass — the `off` branch returns before any
read — but the local `writeSidecar` helper applies `JSON.stringify`, so it cannot carry unparseable
text. The edit would need a direct `writeFileSync` at the call site.

**Options**

- **A. Close as resolved.** No code change.
- **B. Close, and rename the stale test** to what it actually asserts, adding a one-line pointer to
  the three discriminating tests.
- **C. Strengthen the fixture in place** (needs a direct `writeFileSync`, bypassing the helper).
- **D. Delete the weak test as covered.**

**Costs** — all test-only, no production behaviour, no contract. A is free. B is a rename plus a
comment. C duplicates coverage that already exists. D loses the `off` row of an otherwise complete
mode table in that describe block, which is the one thing the weak test is genuinely good for.

**Recommendation: B.** Close the question, and spend two minutes killing the misleading name so the
next reader does not re-discover the same vacuity a third time.

**Reversibility:** trivially reversible; test-only.

---

## 461 — Should `--object-result-path` be removed?

**The "read by NOTHING" claim is CONFIRMED.** Every hit in the repo, excluding `node_modules` and
`output/`:

*Production (1 site — the only writer):*
- `skills/qa-browser-test/scripts/lib/pipeline/cliFlagTable.mjs:36` — `'--object-result-path': { key: 'objectResultPath', coerce: raw }`, with the "nothing reads it" comment at `:32-35`

*Tests (1 site — asserts only that it parses):*
- `skills/qa-browser-test/scripts/test/pipeline/cliArgs.test.mjs:162-169` — case C14, "still parsed, though nothing reads it"

*Docs, plans, handoffs (no code):*
- `docs/superpowers/plans/2026-05-04-qa-browser-test-per-unit-rework.md:2219` — **"Drops `--object-result-path` (deterministic — `objects/<name>/result.json`)"**
- `docs/superpowers/plans/2026-04-26-qa-browser-test-finding-capture-enforcement-plan.md:373, 392, 405, 435, 465, 473`
- `docs/superpowers/specs/2026-04-26-qa-browser-test-finding-capture-enforcement-design.md:151`
- `docs/handoffs/2026-07-29-parseargs-decomposition.md:73, 84, 86, 137`; `2026-07-29-relocated-batch-complete.md:120`; `2026-07-29-runprofilecollection-decomposition.md:116`; `2026-07-29-runv3execution-decomposition.md:79`; `2026-07-29-next-prompts.md:135`; `2026-07-30-next-prompts.md:176`; `2026-07-30-after-skills-exec-bounds.md:213`

**No production reader of `opts.objectResultPath` exists.** Three further absences the handoff does
not record, all of which weaken the "it is a contract" argument:

1. **Absent from `skills/qa-browser-test/reference/cli-flags.md`** (grep exits 1) — as the handoff says.
2. **Absent from the CLI's own usage string.** `write-object-meta` dispatches to `handleCommitUnit`
   (`pipeline/directVerbs.mjs:28`), whose usage message
   (`unit-commit/runStageSubCommands.mjs:148`) lists `--agent-name`, `--agent-runtime`,
   `--fallback-used`, `--attempt`, `--generation`, `--parallel` — and not this flag.
3. **Absent from `SKILL.md`.** The orchestrator's Stage 5 instructions
   (`skills/qa-browser-test/SKILL.md:422`, `:488`) never pass it.

So no documented caller, anywhere, has ever been told to use it. And
`docs/superpowers/plans/2026-05-04-...:2219` shows the per-unit rework **already decided to drop
it** — it survived by oversight.

**Do not confuse the flag with the field.** `object_result_path` as a *JSON field* is still live:
`skills/qa-browser-test/scripts/lib/unit-commit/legacyMeta.mjs:49` (a `@deprecated`,
test-fixture-only writer) and `skills/qa-browser-test/scripts/lib/object-provisioning/zeroFindingsPrompt.mjs:22`,
which reads legacy meta files. **Removing the flag does not touch the field** — nothing wires
`opts.objectResultPath` into `legacyMeta`'s `fields`.

**There is an established removal precedent.** `skills/qa-browser-test/scripts/lib/pipeline/cliRemovedFlags.mjs`
exists for exactly this: `--findings-count` was removed in the per-unit rework and now fails loudly
with exit 2 (`:16`, `:34-39`). Its header (`:5-7`) explains why silent deletion is the wrong move —
"Unknown flags are silently ignored by the parser", so a caller still passing the flag would have
its value dropped on the floor.

**Options**

- **A. Keep as-is.** Dead code plus a test asserting it stays dead.
- **B. Delete the `VALUE_FLAGS` entry only.** *Not recommended* — the flag becomes silently ignored
  and its value is mis-parsed as a positional. This is the failure mode `cliRemovedFlags.mjs:5-7`
  was written to prevent.
- **C. Move it to `cliRemovedFlags.mjs`'s `REMOVED` table** with its own message, so it exits 2 with
  an explanation. Add a deprecation note to `reference/cli-flags.md`.
- **D. Keep it and document it** in `cli-flags.md` — i.e. decide it is a real supported option and
  give it a reader.

**Costs**

- A: zero work; the dead branch and its comment persist indefinitely.
- C: delete one line from `cliFlagTable.mjs`, add one entry to `REMOVED`, and add a third message
  branch to `exitOnRemovedFlag` (which is currently a binary if/else, so this is a small refactor,
  ~5 lines). Replace test C14 with an exit-2 assertion. Add a note to `cli-flags.md`. Nothing else
  in the repo, `run.sh`, `SKILL.md`, or the usage string passes the flag, so **no in-repo caller
  breaks**.
- D: the most work and the least justified — there is no consumer to write, because the path is
  deterministic (`objects/<name>/result.json`), which is exactly why the 2026-05-04 plan dropped it.

**Recommendation: C (remove it via the `cliRemovedFlags` precedent).** It is dead, undocumented in
every operator-facing surface, and a shipped plan already intended its removal. The precedent makes
removal loud rather than silent, which is the only property that made "contract change" worrying.

**Reversibility: this is the one-way door of the six — nominally.** Removing a CLI option can break
an out-of-repo caller this repo cannot see, and that is why it was preserved twice. But the
evidence bounds the risk to near zero: the flag appears in no reference doc, no usage string, no
skill instruction, and no script. Any external caller passing it would have to have learned it by
reading the source. Under option C such a caller gets a clear exit-2 message rather than silent
misbehaviour, and reverting is a one-line re-add.

---

## Verification

This branch adds one markdown file and modifies no `.mjs`.

```
$ git status --porcelain      # before the doc commit
(clean)

$ npx vitest run lib test-support
 RUN  v4.1.10 /Users/.../worktrees/qa-browser-ratchet-runreview-fe0422

 Test Files  207 passed (207)
      Tests  3037 passed (3037)
   Duration  337.90s
exit 0

$ npm run ratchet:qbt
> node test-support/qpo-ratchet/cli.mjs --scope qbt
OK — no ratchet regressions, all violations assigned.
RATCHET_EXIT=0
```

Both green, zero failures. The tree is exactly as it was found, plus this file.
