# QA Plan Orchestrator Drift Remediation — Verification Record

**Date:** 2026-07-19 (implementation) / 2026-07-21 (closure)
**Branch:** `claude/plan-1-qa-orchestrator-drift-ffa4bd` (implementation);
`claude/orchestrator-decomposition-plan-3b36a5` (closure verification)
**Plan baseline:** `c646522c` (drift-plan grill decisions)
**Plan status:** **`Completed`** — the blocker recorded below was resolved on 2026-07-20 by the
vitest `4.1.10` pin (issue #374) and confirmed by the fresh closing gate run in
[Closure verification](#closure-verification-2026-07-21).

> The sections between here and "Closure verification" are the **original 2026-07-19 record**,
> preserved unedited for provenance. The blocker they describe is historical.

## Summary

All five remediation workstreams are implemented and committed. Every plan gate is
green **except root `npm test`**, which fails nondeterministically in
`skills/qa-plan-gap-miner` subprocess tests. That failure is pre-existing (it is
present in the pre-change baseline captured before any edit in this branch) and
environmental, but per grill decision 6 it still blocks marking this plan
`Completed`, so the plan status has deliberately NOT been changed.

## Tool versions

| Tool | Version |
| --- | --- |
| node | v25.8.1 |
| npm | 11.11.0 |
| vitest (root, resolved) | 3.2.4 |
| vitest (root, declared) | ^3.1.1 |
| vitest (skill, declared) | ^3.1.1 (was ^4.1.4) |
| bash | GNU bash 3.2.57(1)-release (arm64-apple-darwin25) |
| git | 2.50.1 (Apple Git-155) |
| OS | Darwin 25.5.0 (14 CPU) |

## Commits

| Commit | Workstream | Files |
| --- | --- | --- |
| `791f3b3d` | WS2 — hermetic QPO consumer tests | 15 |
| `4ba89a4b` | WS3 — unify root and package-local execution | 17 |
| `ca7cb7c2` | WS1 — skill frontmatter + docs governance | 3 |
| `36a8d4d2` | WS4 — reconcile active contracts | 10 |
| `bb1efd10` | WS5 — CLI and phase-order recurrence guards | 2 |

Each is independently reversible, and each RED contract test landed in the same
commit as the GREEN correction that satisfies it.

## Gate results

| Gate | Command | Result |
| --- | --- | --- |
| Root suite | `npm test` | **FAIL** — 8519–8521 / 8522 pass; 1–3 `qa-plan-gap-miner` subprocess failures (see blocker) |
| Skill-local (from root) | `npm test --prefix "$REPO_ROOT/skills/qa-plan-orchestrator"` | PASS — 289 files, 3128 tests |
| Skill-local (from package) | `(cd skills/qa-plan-orchestrator && npm test)` | PASS — 289 files, 3128 tests |
| Capability discovery | `npx vitest run skills/qa-plan-orchestrator/scripts/test/capabilityDiscovery.test.mjs` | PASS — 46 tests |
| Coverage-contract smoke | `npx vitest run skills/qa-browser-test/scripts/test/coverageContractRealPlanSmoke.test.mjs` | PASS — 13 tests |
| Active docs contract | `npx vitest run skills/qa-plan-orchestrator/scripts/test/activeDocsContract.test.mjs` | PASS — 11 tests |
| Doc/ADR/source consistency | 7 contract suites (see below) | PASS — 51 tests |
| Isolation gate | `npm run test:isolation` | PASS |
| Mutable-state guards | `npx vitest run test-support/tests/` | PASS — 12 tests |
| `eval:sibling-retrieval` | `npm run eval:sibling-retrieval` | PASS (exit 0) |
| `eval:feature-decision` | `npm run eval:feature-decision` | PASS (exit 0) |
| `eval:phase2_5-integration` | `npm run eval:phase2_5-integration` | PASS (exit 0) |
| `eval:capability-acquisition` | `npm run eval:capability-acquisition` | PASS (exit 0) |
| `eval:capability-article` | `npm run eval:capability-article` | **RED BY DESIGN** — see below |

The seven doc/ADR/source consistency suites: `activeDocsContract`,
`skillFrontmatterContract`, `adrAmendmentContract`, `activeSourceContract`,
`phaseOrderContract`, `cliOptionParity`, `vitestConfigParity`.

### `eval:capability-article` — pre-existing RED by design

Exits 1 on two gates, both at their pinned values and unchanged by this work:

```
unsupported_confirmed        FAIL  18   threshold 0
misplaced_unconfirmed        FAIL  18   threshold 0
(6 other gates PASS)
baseline pin: PASS — 0 regression(s), 0 improvement(s)
```

`benchmarks/capability-article/README.md:262` documents this as deliberate
("`eval:capability-article` is RED by design … authorship debt in the article")
and explains why it is deliberately excluded from `npm test`. Its own regression
detector — the baseline pin — reports **0 regressions**, and no file under
`benchmarks/capability-article/` or `knowledge/domain/capability-matrix-*` was
touched by this branch (verified with `git diff --name-only c646522c..HEAD`).

The plan's acceptance criterion "all listed offline evaluations pass" cannot be
met for this one without either re-grounding the article (authorship work, out
of scope) or loosening `baseline.json` (forbidden by grill decision 2 and by the
benchmark's own README). It is recorded here as unchanged rather than passed.

## Fixture provenance and SHA-256

Verified with `node skills/qa-browser-test/scripts/refreshCoverageContractFixtures.mjs --check`
and independently recomputed with `shasum -a 256`:

| Fixture | SHA-256 |
| --- | --- |
| `coverage-contract-real-plans/BCIN-8337/qa_plan_final.md` | `3c75d534edafec9da8ba75960b3b155bdd0b07c2a69097cf496b2856d6696f89` |
| `coverage-contract-real-plans/BCIN-8171/qa_plan_final.md` | `3d791fe17ad69e95b700bf6e9be72ce2362022c91a2137641cd545087d03d4fe` |
| `seedNormalizer/BCDA-9155/objects_to_create.json` | `afd63841c2097f5f03c85a2ae23394f279043c39136fa56a06d9034689b2291c` |

**Source selection.** Several divergent copies of each plan existed across local
checkouts. Selection was decided mechanically rather than by preference: the
bytes chosen are the only ones that reproduce **every pin the smoke test already
asserted**, which identifies them as the artifact the shipped contract was
reviewed against. Recomputed pins came out identical to the previously asserted
figures, so no pin changed and no parser or coverage semantics were weakened to
preserve a number.

- BCIN-8337 — `output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md` from the
  primary checkout. An older `knowledge/raw/` copy (78 scenarios) was rejected.
- BCIN-8171 — the `worktree-from-main` copy. The primary checkout's copy has since
  been edited further (56 scenarios as of 2026-07-17) and no reviewed pin was ever
  computed from it; adopting it would have silently changed the contract.
- BCDA-9155 — not a regeneration: the identical bytes committed in `f812fe1a`,
  relocated with `git mv`. The SHA-256 is unchanged from that commit.

**Secret scan before commit.** No IP addresses, credentials, tokens or API keys.
The only hosts are `microstrategy.atlassian.net`, `strategyagile.atlassian.net`
and `www.figma.com`, which already appear in 29, 13 and 32 tracked files
respectively. Full snapshots were therefore committed; no redaction was needed.
A diff-wide scan for credential-shaped assignments over `c646522c..HEAD` returned
no matches.

**Refresh is manual.** `scripts/refreshCoverageContractFixtures.mjs` stages
candidates and prints a pin delta for review; writing into the committed fixture
directory requires an explicit `--apply`. No test writes fixtures or expectations.

## Mutable-output dependency scan

`knowledge/_catalog.json` remains generated and gitignored (`.gitignore:34`),
and is not tracked.

Three tests previously depended on developer-generated state. The static scanner
(`test-support/tests/testFixtureIsolation.test.mjs`) was run against the
pre-change tree and flagged exactly the five offending lines, then reports clean
on the current tree:

```
FLAGGED capabilityDiscovery.test.mjs        L225, L239  (join(REPO_ROOT,'knowledge','_catalog.json'))
FLAGGED coverageContractRealPlanSmoke.test  L35, L36    (join(REPO_ROOT,'output','qa-plan-orchestrator',…))
FLAGGED seedNormalizer.test.mjs             L9          ('..','..','..','..','output','qa-plan-orchestrator',…)
clean   coverageRepairContext.test.mjs                  (path strings used as validator data, never read)
```

The dynamic proof is `npm run test:isolation`, which re-runs the four affected
suites against a temp root holding the committed articles, a deliberately invalid
`_catalog.json`, no output tree, and temporary `FQPO_RUN_DIR` /
`FQPO_PARITY_MAP_DIR`. Real workspace directories are never renamed or hidden.

## Evidence that the drift was real

- `capabilityDiscovery.test.mjs` **passed alone and failed inside the full root
  suite** at baseline (Advanced Sort scored 0.2 against a History List reference
  instead of 0), because other suites rebuild the real `_catalog.json` mid-run.
  Building catalog state in memory from committed sources yields 0 deterministically.
- `coverageContractRealPlanSmoke.test.mjs` executed **zero** assertions before
  this work — the plan artifacts it read are absent here, and `it.skipIf` turned
  that into silent green. It now runs 13.
- `resolve('docs/adr/0021-…md')` resolved to an existing file from the repository
  root and to a **missing** path from `skills/qa-plan-orchestrator` — demonstrated
  directly, and the reason the two supported invocations disagreed.
- `npm test --prefix` exports `npm_config_prefix`; nvm refuses to load under it
  and returns 11, so `run.sh` exited 11 before doing anything. Five tests failed
  under that invocation and passed from the package directory. Pinned both ways by
  `npmPrefixIsolation.test.mjs`, which also asserts `run.sh` really does exit 11
  when the variable is reintroduced, so the guard cannot become vacuous.

## Blocker: root `npm test` is not fully green

**Symptom.** One to three tests fail per full run, always in
`skills/qa-plan-gap-miner`:

- `scripts/test/run.help.test.mjs` — `spawnSync` returns `status: null` (child
  killed by a signal)
- `scripts/test/run.missingFindings.test.mjs` — 30 s test timeout

Accompanied by `[vitest-worker]: Timeout calling "onTaskUpdate"` unhandled errors,
which alone make vitest exit non-zero even when every test passes.

**It is pre-existing.** The baseline full run — captured from an unmodified tree
at `c646522c` before any edit in this branch — failed
`run.help.test.mjs` twice with the identical `status: null` signature
(`scratchpad/baseline/root-npm-test.log`).

**It is environmental, not a code defect.** Both files pass in isolation
(`run.missingFindings` in 2.3 s against a 30 s limit) and the entire gap-miner
directory passes alone (24 files, 135 tests). They spawn `bash run.sh`, which
sources nvm — an expensive operation whose children get signal-killed when the
machine is saturated. Load average during these runs reached 132 on 14 CPUs, with
the interactive desktop session alone consuming ~140 % CPU.

**Attempted remedies, honestly reported.** Lowering the vitest worker cap from 6
to 4 changed nothing (reverted). Two runs with the new isolation gate excluded
came out clean, which looked like proof that nesting a test runner in the worker
pool caused the failures — **it was not proof**: a later run with the gate moved
entirely out of the pool failed the same way, and a direct `vitest run` with no
exclusions also failed. The gate was still restructured into a sequential
`npm test` step (`test:isolation`), because nesting a runner inside the pool is
the wrong shape regardless and is faster sequentially, but the causal claim was
withdrawn and the source comments corrected to say so.

**Run-by-run record.**

| Run | Invocation | Failures |
| --- | --- | --- |
| baseline (`c646522c`, pre-change) | `npm test` | `run.help` ×2, `capabilityDiscovery` ×1 |
| 1 | `npm test` (evals running concurrently) | `run.missingFindings` ×1 |
| 2 | `npm test` | `run.help` ×1 |
| 3 | `npm test` | `run.help` ×2, `run.missingFindings` ×1 |
| 4 | `npm test`, worker cap 4 | `run.help` ×2, `run.missingFindings` ×1 |
| 5 | `npm test`, lightweight nested gate | `run.missingFindings` ×1 |
| 6 | `npm test`, gate outside the pool | `run.help` ×2, `run.missingFindings` ×1 |
| — | `vitest run`, `test-support/**` excluded | none (797/797 files, 8496/8496 tests) |
| — | `vitest run`, isolation gate excluded | none (800/800 files, 8506/8506 tests) |
| — | `vitest run`, no exclusions | `run.help` ×1 |

The `capabilityDiscovery` baseline failure is fixed and has not recurred in any
run. No failure in any run is in `qa-plan-orchestrator` or `qa-browser-test`.

**Why it is out of Plan 1's scope.** The failing tests belong to a different
skill (`qa-plan-gap-miner`). Resolving it means either making those tests robust
to a saturated host — modifying another skill's tests, which this plan does not
authorize — or running the suite on an uncontended machine. Neither is a change
Plan 1 may make, and raising their timeout would be masking rather than fixing.

**Consequence.** Grill decision 6 states that an unrelated pre-existing failure
is separately triaged but still blocks Plan 1 completion. This document therefore
records the evidence, and the plan is **not** marked `Completed`. Plan 2 stays
locked.

## Supplementary evidence (not a gate)

No live capability canary was run. `npm run canary:capability-fetch` requires
real Tavily/Confluence credentials and network reach, and the plan explicitly
excludes it from the required gates. No credentials, secrets, webhook URLs or
GitHub Actions workflows were added by this branch (verified over
`c646522c..HEAD`).

## Behavior preservation

No production workflow, phase order, exit code, structured marker, artifact
contract, prompt or trust boundary was changed. The only production-source edits
are two policy comments and one remediation message whose replacement names a
reachable action; `run.sh` remains the phase-order authority and no shared phase
registry was introduced. No ADR rationale was rewritten — both corrections are
dated, append-only amendments, and contract tests assert they appear *after* the
text they supersede.

---

## Closure verification (2026-07-21)

The single blocker above — nondeterministic `qa-plan-gap-miner` subprocess failures under root
`npm test` — was resolved on 2026-07-20 outside this plan (TODOS.md issue #374: vitest pinned to
exact `4.1.10` across root, `qa-plan-orchestrator` and `qa-plan-gap-miner`; `maxWorkers: 6`
migrated to top level in all three configs; the strategy-knowledge subprocess fixture made
hermetic). This section records the **fresh** gate run executed before marking the plan `Completed`
and before any module-decomposition work began.

### Environment

| Tool | Version |
| --- | --- |
| node | v25.8.1 |
| npm | 11.11.0 |
| vitest (resolved, root and skill) | 4.1.10 |
| bash | GNU bash 3.2.57(1)-release (arm64-apple-darwin25) |
| git | 2.50.1 (Apple Git-155) |
| OS | Darwin 25.5.0 (14 CPU), load average 8.45 at run start |

Worktree `claude/orchestrator-decomposition-plan-3b36a5` at `e51f3150`. `node_modules` was absent in
this worktree and was installed fresh in the repository root and in `skills/qa-plan-orchestrator`,
`skills/qa-plan-gap-miner`, `skills/strategy-knowledge` before any gate ran.

### Gate results

| Gate | Command | Result |
| --- | --- | --- |
| Root suite | `npm test` | **PASS** (exit 0) — all four gates green |
| ├─ JavaScript (vitest) | `npm run test:vitest` | PASS — 809/809 files, 8701/8701 tests |
| ├─ Isolation gate | `npm run test:isolation` | PASS — 4 suites vs poisoned, output-free root |
| ├─ Bash (bats) | `npm run test:bash` | PASS — 85/85 |
| └─ Bash (cleanup-strays) | `npm run test:bash:cleanup` | PASS — 13 passed, 0 failed |
| Skill-local (from root) | `npm test --prefix "$REPO_ROOT/skills/qa-plan-orchestrator"` | PASS (exit 0) — 289 files, 3147 tests |
| Skill-local (from package) | `(cd skills/qa-plan-orchestrator && npm test)` | PASS (exit 0) — 289 files, 3147 tests |
| Targeted trio | `npx vitest run capabilityDiscovery.test.mjs coverageContractRealPlanSmoke.test.mjs activeDocsContract.test.mjs` | PASS (exit 0) — 3 files, 70 tests |
| `eval:sibling-retrieval` | `npm run eval:sibling-retrieval` | PASS (exit 0) |
| `eval:feature-decision` | `npm run eval:feature-decision` | PASS (exit 0) |
| `eval:phase2_5-integration` | `npm run eval:phase2_5-integration` | PASS (exit 0) |
| `eval:capability-acquisition` | `npm run eval:capability-acquisition` | PASS (exit 0) |
| `eval:capability-article` | `npm run eval:capability-article` | exit 1 — **accepted** under the regression contract |

The original record's counts were 8522 root tests and 3128 skill tests; the increases to 8701 and
3147 are tests added between 2026-07-19 and 2026-07-21 by unrelated merged work, not by this plan.

### `eval:capability-article` — regression contract satisfied

The plan's acceptance criteria now govern this evaluation by regression contract rather than by exit
code. All four required conditions hold:

```
unsupported_confirmed        FAIL  18.0000  threshold 0   <- exactly 18, unchanged
misplaced_unconfirmed        FAIL  18.0000  threshold 0   <- exactly 18, unchanged
fact_recall                  PASS  1.0000
article_selection_precision  PASS  1.0000
article_selection_recall     PASS  1.0000
article_fixture_verdicts     PASS  0.0000
fuse_guard_roles             PASS  0.0000
provenance_spoof_rejected    PASS  0.0000
baseline pin: PASS -- 0 regression(s), 0 improvement(s)
```

1. `unsupported_confirmed` is exactly 18. ✅
2. `misplaced_unconfirmed` is exactly 18. ✅
3. The committed baseline pin reports PASS with 0 regressions. ✅
4. All six expected-green gates pass. ✅

`baseline.json` was not touched. The article's authorship debt is unchanged and remains separate,
separately approved work.

### Conclusion

Every gate the plan requires is satisfied. The plan is marked `Completed` and the
module-decomposition plan (Plan 2) is unlocked.
