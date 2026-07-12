# Item 001 — Implementation notes (deviations from 001-plan.md)

- **Test-invocation cwd mismatch for `refine.runSmoke.test.mjs` (and its 3 sibling
  subprocess-smoke files) — conservative.** The plan's global "Test runner" line says
  `cd skills/qa-plan-orchestrator && npx vitest run <path>`. That invocation produces
  FALSE FAILURES for `refine.runSmoke.test.mjs`, `refine.runNoop.test.mjs`,
  `refine.spineResolve.test.mjs`, and `refine.spineMalformed.test.mjs` — all four use
  `resolve('skills/qa-plan-orchestrator/scripts/lib/refine.mjs')` (from `node:path`) to
  build the subprocess binary path for `spawnSync`, which only resolves correctly when
  `process.cwd()` is the repo root. The skill's own local `vitest.config.js` (and its
  locally-installed vitest 4.1.4) sets `root`/cwd to the skill directory when invoked
  with `cd skills/qa-plan-orchestrator && npx vitest run ...`, so `resolve()` produces a
  doubled path (`.../qa-plan-orchestrator/skills/qa-plan-orchestrator/scripts/lib/refine.mjs`)
  and the subprocess dies with `MODULE_NOT_FOUND`. I confirmed this predates item 001 by
  reverting `refine.runSmoke.test.mjs` to its committed (pre-Task-5) state and reproducing
  the identical failure with the plan's literal command; running the same unmodified file
  from the repo root (`npx vitest run skills/qa-plan-orchestrator/scripts/test/refine.runSmoke.test.mjs`,
  using the repo-root `vitest.config.js` + its vitest 3.2.4) passes cleanly. I used the
  repo-root invocation for every test run in this item that touches one of those four
  files (Task 5 Steps 2/6, Task 7 Step 1), and for the plain unit-test files continued to
  use the plan's literal `cd skills/qa-plan-orchestrator && npx vitest run <path>` command
  (those files don't spawn subprocesses via a repo-root-relative path, so both invocations
  agree). No source or test file content differs from what the plan specifies — only the
  shell invocation used to obtain a truthful pass/fail signal. Flagging this so a future
  `cd skills/qa-plan-orchestrator && npm test` run isn't misread as a regression this item
  introduced.

- **`tests/qa_plan_refine_arm_flag.sh` needed an added `HOME` override beyond the plan's
  verbatim script — conservative.** `run.sh` unconditionally sources `~/.nvm/nvm.sh` near
  the top (`export NVM_DIR="$HOME/.nvm"; [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"`).
  In this environment, sourcing nvm.sh re-prepends the real, nvm-managed `node` onto
  `PATH` ahead of the test's `node` stub, so the plan's `PATH="${TMP}:${PATH}"` override
  (as written) gets silently defeated — the REAL node runs `refine.mjs` and throws an
  uncaught `ENOENT` on the (deliberately absent) `qa_plan_final.md`, instead of the stub
  recording `ALLOW=...`/`ARGS=...`. I added `FAKE_HOME="${TMP}/fakehome"; mkdir -p
  "${FAKE_HOME}"` and pass `HOME="${FAKE_HOME}"` in `run_case()`'s env — pointing `HOME`
  at a directory with no `.nvm` makes the `[ -s "$NVM_DIR/nvm.sh" ]` guard false, so the
  source line no-ops and the PATH-based stub the plan already specified actually takes
  effect. This is a test-harness fix only; `run.sh`'s `--refine` arm logic, the bash
  test's assertions, and its 3 case matrix are all exactly as the plan specifies.

## Orchestrator triage (2026-07-12)

- Deviation 1 (test-invocation cwd) — **→ triage: accepted.** Test-harness invocation only; no source/test content differs from the plan. Impl author reproduced the failure on the unmodified pre-item-001 file, confirming it is pre-existing, not introduced here. The four subprocess-smoke files must be run from the repo root; folded into the item's ship/verify commands.
- Deviation 2 (`HOME` override in `qa_plan_refine_arm_flag.sh`) — **→ triage: accepted.** Test-harness fix only; the `run.sh` `--refine` arm logic and the bash assertions are exactly as planned. Needed because `run.sh` sources `~/.nvm/nvm.sh`, which re-prepends real `node` ahead of the stub.
