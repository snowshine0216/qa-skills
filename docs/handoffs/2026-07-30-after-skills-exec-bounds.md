# Next-session prompts — copy one verbatim

Background for all of them: `docs/handoffs/2026-07-30-skills-exec-bounds.md` (PR #510,
merged). It supersedes prompt 2 of `2026-07-30-next-prompts.md`, which is now done for the
four concentrated areas. Ranked by value.

---

## 1. Finish the bounds — the last 55 sites (the cheapest real win)

> `test-support/childTimeouts.mjs` holds four MEASURED bounds and
> `lib/spawnTimeoutBudget.mjs` resolves them through an import, so this is now mechanical
> work with a proven recipe. **55 unbounded exec sites remain in 21 files across 12
> skills.** Read `docs/handoffs/2026-07-30-skills-exec-bounds.md` first — its five method
> traps each cost a wrong measurement or a wrong bound.
>
> The sites, worst first:
>   skills/confluence/scripts/test/run_confluence_publish.test.mjs (8, bash)
>   skills/daily-update/scripts/test/build_spawn_manifest_cli.test.mjs (8, node)
>   skills/qa-plan-gap-miner/scripts/test/run.backfill.test.mjs (6, bash)
>   skills/strategy-knowledge/.../{cmd-fuse (5), cmd-compile.fuseEmit (2),
>     fuse.integration (2), cmd-promote (2), cmd-compile.capabilityGuard (1)} — all node
>   skills/ocu-sanity-test/scripts/test/run.smoke.test.mjs (3, node)
>   skills/qa-summary/scripts/test/{planner-artifacts/phase1.mainguard (3),
>     review/phase4_refactor_loop (2)} — node
>   skills/fix-tracker/scripts/test/cli.smoke.test.mjs (2, node — one is the async `spawn`)
>   skills/ready-defects/scripts/test/{check_resume (2), orchestrate (2)} — execSync
>   skills/strategy-object-inventory/scripts/test/{cli.smoke, migrate-v1-to-v2,
>     realInventoryRegression} (1 each)
>   skills/{analyze-job-report,jenkins,library-language-users} (1 each)
>
> By class: **33 node, 15 bash, 7 template-literal `execSync` one-offs.** The bounds
> already cover every one of these classes, so DO NOT re-measure — apply
> `NODE_TIMEOUT_MS`, `BASH_TIMEOUT_MS`, `SMALL_BINARY_TIMEOUT_MS` and import them from
> `test-support/childTimeouts.mjs` (never restate the number; the gate resolves the import).
>
> **RUN THIS PRE-CHECK FIRST, because it is the mistake the last session made.** For each
> file, `grep -oE '\}, *[0-9_]{5,}\)|timeout: *[0-9_]{5,}' <file>` and compare the largest
> hit to the bound you are about to apply. A bound BELOW a test's own declared budget
> contradicts the author's statement of what the child needs — that is how
> `ORCHESTRATOR_TIMEOUT_MS = 115000` killed two tests at 115010ms and 115008ms. When it
> happens, the BUDGET moves up to make room for the bound, never the reverse. (As of the
> merge none of these 21 files hits it, but re-check: the files may have moved.)
>
> Then read the gate and fix what it reports by RAISING budgets to
> `sum + SETUP_HEADROOM_MS`. **Never lower a measured bound to make a budget fit.** The
> gate's own message tells you the number it needs (`needs >= Nms`); use that, not one you
> compute separately, or the two can disagree and the gate is what fails the build.
>
> The 7 `execSync` template-literal sites need care the others do not: `execSync(cmd, opts)`
> takes options as its SECOND argument, and several of these pass none at all, so the edit
> adds an argument rather than a property. `ready-defects/check_resume.test.mjs` is the
> clearest example.
>
> TRAP FROM LAST TIME: a codemod that inserts the import must check whether the file
> ALREADY imports the name. `runReportCli.test.mjs` did, and the duplicate import was a
> SyntaxError — caught only because the tool re-parsed its own output before writing. Any
> codemod here must re-parse before writing.
>
> VERIFY per skill (`npx vitest run skills/<name>` is the floor), plus
> `npx vitest run lib test-support` for the gate and `npm run ratchet:qbt`. The gate must
> report **0 findings repo-wide** and `test-support/spawnBudgetExemptions.json` must stay
> **empty** — it was emptied in #510 and nothing new belongs in it.
>
> Effort: S-M. No measurement, no new invariants, and each skill verifies independently, so
> this can be shipped skill by skill rather than as one change.

---

## 2. Bounding decays on every merge, and no gate reports it

> **The property "0 unbounded exec sites in this tree" is not stable, and #510 proved it on
> its own merge.** `origin/main` #509 added one new
> `spawnSync(process.execPath, ...)` to
> `skills/qa-plan-orchestrator/scripts/test/trace/runReportCli.test.mjs` — a file that
> branch had already taken to zero — and **the gate stayed green**, because an unbounded
> spawn is precisely what its `UNBOUNDED-SPAWN` limit does not model. It was caught by
> re-running an ad-hoc inventory script, by hand, because the merge happened to be noticed.
>
> So today the repo has an invariant nothing enforces: every child a test starts carries a
> measured bound. Every merge can silently break it, and the tool that exists to catch
> budget defects is structurally blind to this one.
>
> Build the check. The honest shape is a gate test that FAILS on an unbounded exec-family
> call in any `.test.mjs`, with an explicit allowlist for the sites not yet done (prompt 1's
> 55, shrinking to zero) — the same ratchet shape
> `test-support/spawnBudgetExemptions.json` uses, including its anti-rot rule that a stale
> entry fails the build.
>
> The scanner already exists in prototype: `lib/spawnBudget/` has the AST plumbing
> (`plainCalleeName`, `promisifiedExecAliases`, `objectConstants`, `arrayConstants`) and the
> family table lives in `spawnCost.mjs`'s `SPAWN_CALL_ATTEMPTS`. What a real gate needs
> beyond the prototype:
>   - the same `AMBIGUOUS`/unresolvable honesty the budget gate has — a call whose options
>     argument cannot be resolved must be REPORTED, not assumed bounded
>   - production `.mjs` must stay OUT of scope, deliberately: a timeout on a real
>     `jira`/`confluence`/`agent-browser` call is a product behaviour change. ~38 such
>     sites exist and are not defects.
>   - `UNBOUNDED-SPAWN` in `lib/spawnTimeoutBudget.mjs`'s KNOWN LIMITS block stops being a
>     limit of the SYSTEM once this lands, though it remains a limit of that module. Update
>     the wording so the two gates' division of labour is stated, or the next reader will
>     re-litigate it.
>
> TDD, fixtures first, in `lib/tests/`. Effort: M. This is the highest-value item here
> because it converts a property that currently depends on someone remembering into one the
> build enforces.

---

## 3. The two tests a bound cannot fix

> Both were bounded correctly in #510 and both are still cost problems. Neither is a
> renumbering job; both change what the tests assert, which is why #510 left them alone.
>
> **`skills/defects-analysis/scripts/test/orchestrate.integration.test.mjs`** — its `bash
> orchestrate.sh` children measured **65283ms IDLE**, 246918ms at 3x and **515901ms at 6x**.
> The file takes **228 seconds** for four tests. It is bounded at 120000 (its own declared
> budget) with budgets at 125000, which is the best available, and it still fails under
> load — it failed under load before this change too.
>
> **`skills/fix-script-failure/scripts/test/iteration-loop.test.mjs`** — `runCycle` starts
> FOUR bash children and one test calls it three times, so the honest worst case is a
> **725000ms** budget. The bound cannot be lowered: this file's children measured 67134ms at
> 6x, so 60000 is if anything tight for it.
>
> The question for both is whether the assertion needs a whole pipeline per test. Candidates:
> one cycle per test sharing a `beforeAll` fixture; a cheaper stub for the inner spawns
> (`TEST_SPAWN_OUTPUT_MODE=materialize` already exists and iteration-loop already uses it);
> or moving the full-pipeline case out of the default suite. **Do not change test semantics
> to make them faster without proving the same regressions are still caught** — these are
> integration tests and their value is exactly that they run the real thing.
>
> Same shape as prompt 5 below (`createStrategyTestRepoFixture`). Worth doing all three
> together as one "what do integration fixtures cost" pass.

---

## 4. Contention at 6x — now with better evidence

> Supersedes prompt 4 of `2026-07-30-next-prompts.md`, which is still worth reading for its
> A/B method. #510 added a real A/B on the same 58 files at 6x:
>
> | arm | failed | worst single test |
> | --- | --- | --- |
> | unbounded (pre-#510) | **52** / 454 | **1000768ms** (16.7 min) |
> | bounded (post-#510) | **31** / 454 | 120006ms |
>
> Two facts that change the framing of the older prompt:
>
> **`spawnSync` has NO effective ceiling.** vitest's `testTimeout` is a timer on the worker
> thread that `spawnSync` blocks, so it cannot fire until the child returns. That is why the
> unbounded arm shows a 16.7-minute test against a declared 120000ms budget. A declared
> `timeout:` is the ONLY thing that caps these children. Any reasoning about "the test
> budget will catch it" is wrong for every synchronous site in this repo.
>
> **Bounds and budgets are not independent knobs.** The probe measured node's 6x maximum at
> 9512ms, and node children still hit the 20000 bound in the bounded arm — because raising
> budgets lets tests survive longer, which puts more work in flight and raises contention.
> A bound measured on the unbounded tree is not automatically safe on the bounded one. If
> you re-measure, measure on the CURRENT tree.
>
> The levers are unchanged and none is a drive-by: `MAX_ATTEMPTS` (2, in
> `test-support/spawnResilient.mjs`, multiplies every declared budget by 1.5 if raised),
> `maxWorkers: 6` against 14 cores (so three concurrent runs already oversubscribe), and
> whether the repo should cap workers adaptively. The 31 remaining 6x failures are the
> honest target for this work, and they are all `status:null`/killed-child shaped rather
> than arithmetic.

---

## 5. `createStrategyTestRepoFixture` runs 13 children per TEST — **DONE 2026-07-30**

**Landed.** The helper builds one template per recipe per worker and hands each caller an
APFS clone: 117 -> 48 git/cp children across the four callers, with the isolation proved by
`skills/qa-browser-test/scripts/test/testHelpers.test.mjs` and two negative controls. Full
writeup, including the three pieces of dead fixture setup found and deliberately left alone,
is in `TODOS.md` under "The third file of that family". Two corrections to the prompt below:
**four** test files use the helper, not five, and `IMPORTED-HELPER` is **left open** — the
new gate does NOT see these execs either, because it too declines to follow an imported
helper; what changed is that they are now bounded inside the helper.

> Unchanged from `2026-07-30-next-prompts.md` prompt 5, and now clearly one of a family of
> three with the two files in prompt 3 above.
>
> `skills/qa-browser-test/scripts/test/testHelpers.mjs`'s `createStrategyTestRepoFixture`
> issues 8 execs (`git init`, 3x `git config`, `cp -R` of `bin` AND `lib` at 2.2MB,
> `git add .`, `git commit`) from a `beforeEach`, so it runs once PER TEST.
> `runStageKnowledgeSave.test.mjs` adds 4 more (`cp -R` of two `scripts` trees totalling
> 6.7MB) plus a CLI spawn: 13 children per test. Five test files use it.
>
> Worth asking whether `beforeAll` + per-test temp dirs, or a cached template copied with
> `cp -Rc` / APFS clone, gets the same isolation for a fraction of the cost. Do not change
> test semantics to make it faster without proving isolation still holds.
>
> Note this helper is ALSO the live example of `IMPORTED-HELPER`, the one budget-gate limit
> #510 did not retire: it is imported, so the gate does not follow it, so its 8 execs are
> invisible to the budget arithmetic even once prompt 1 bounds them. Prompt 2's new gate
> would see them; the budget gate still would not.

---

## 6. The six product questions that need an owner, not a refactor

> Unchanged — none has been touched across four sessions, which is itself the signal that
> they need a decision rather than another engineering pass:
>
> - #448 — should the review-exhaustion prompt consume reviewer spawn budget?
> - #450 — should Stage 1 reject an empty-string `run_dir`?
> - #452 — is fix A1 inside `runFinalReport` worth keeping?
> - #453 — should the dropped-seed fall-through still report "output missing"?
> - #455 — should `executionContractV3.test.mjs`'s "mode off never reads the sidecar"
>   fixture be strengthened from `{ garbage: true }` to unparseable JSON?
> - #461 — should `--object-result-path` be removed? Parsed into `opts.objectResultPath`,
>   read by NOTHING, absent from `reference/cli-flags.md`. Preserved deliberately because
>   removing a CLI option is a contract change.

---

## Also still open

- **The 51 `deferred` ratchet paths** (frozen; largest `progressApprovalStage.mjs` 730,
  `progressStore.mjs` 629, `dispatchBatch.mjs` 603; `reconcileFromDisk` 195 the largest
  function). Method: `docs/handoffs/2026-07-29-relocated-batch-complete.md`.
- **The 2 baselined cycles.**
- **BCIN-8194 Phases 5, 6, 7.**
- **`IMPORTED-HELPER`** — an imported helper is still not followed by the budget gate. Only
  the imported *const* half was resolved in #510. See prompt 5 for why it matters.
- **`origin/main` moved mid-session in four consecutive sessions** (#503, #505, #506, then
  #509 during the merge itself). Merge and re-verify before shipping, every time — and note
  that prompt 2 above exists because one of those merges silently broke an invariant.
