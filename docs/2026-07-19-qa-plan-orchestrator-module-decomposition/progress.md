# Module decomposition — progress record

**Merged:** batches 1–4 + Workstream 0 landed on `main` as `edc32a86`
([PR #380](https://github.com/xuyin_mstr/qa-skills/pull/380), released **v0.15.42.0**).
**Current branch:** `claude/qpo-decomposition-batches-5-9` — directory restructure stage 1.
**Worktree:** `.claude/worktrees/orchestrator-decomposition-plan-3b36a5`

This file is the authoritative, committed progress record. A scratch copy lives at
`.superpowers/sdd/progress.md` but that path is gitignored — trust this file and `git log`.

## Measured progress

| | Files | Modules > 200 lines | Functions > 50 lines |
| --- | ---: | ---: | ---: |
| Start (2026-07-21) | 125 | 36 | 63 |
| After Batch 2 | 154 | 19 | 51 |
| After Batch 3 | 204 | **13** | **30** |
| After Batch 4 | 229 | **8** | **25** |

Batches closed: **1, 2, 3, 4**. Outstanding: **5, 6, 7, 8, 9**.

Regenerate at any time:

```bash
node test-support/qpo-ratchet/cli.mjs                 # regression gate
node test-support/qpo-ratchet/cli.mjs --close-batch batch-N   # absolute gate for one batch
node test-support/qpo-ratchet/cli.mjs --report        # full inventory as JSON
```

## Directory restructure — stage 1 DONE (2026-07-21)

`scripts/lib/` held **190** `.mjs` files at a single level and `scripts/test/` held **295** — the
decomposition caused most of that growth. Stage 1 grouped them **by domain** (CLAUDE.md: "group by
feature/domain, not by technical layer") into 24 subdirectories, with test paths mirroring source
paths exactly. Commits `5b2d418e` (move), `2bae11d6` (ratchet baseline/assignment remap — both files
are path-keyed), `b9c00dcf` (merged three test files that were colocated in `lib/`).

Map: `directory-map.md`. Verified: root `npm test` 906 files / 9745 tests, ratchet exit 0,
`--close-batch batch-1..4` exit 0, all five evals held, one snapshot moved as a pure rename with zero
content diff and zero orphans.

**Deliberate deviation:** no `phaseDrivers/` domain. The five phase-driver entrypoints and their 65
tests stay at root — `run.sh:170` invokes `lib/runPhase.mjs` as the operator contract, the ratchet's
`CENTRAL_ENTRYPOINTS` hardcodes those paths, and Batch 8 will decompose `runPhase.mjs` into modules
that need real domain homes anyway. Revisit after Batch 8.

**Three test files were living in `lib/`**, each with a same-named but different-content counterpart
in `test/`, and both copies were running (the vitest config excludes only `node_modules`). Merged and
de-duplicated: 368 → 365 files, test count unchanged at 3748, so nothing was silently dropped.

Remaining stages, one skill at a time: `qa-browser-test` (76 lib / 146 test), `strategy-knowledge`
(34/49), `defects-analysis` (32 test), `qa-summary` (29 lib).

## Prerequisite — drift-remediation Plan 1 is CLOSED

Marked `Completed` in `d549a7d5` after a fresh full gate run. Its blocker (nondeterministic
`qa-plan-gap-miner` subprocess failures under root `npm test`) was resolved on 2026-07-20 by the
vitest `4.1.10` pin (#374) and confirmed green here. Post-closure `git status --porcelain` was empty.

## Plan corrections applied before implementation (`d549a7d5`)

1. **`eval:capability-article` regression contract** replaced the unsatisfiable "all evaluations
   pass" language in **both** plans. It exits 1 by design; that is accepted **only** when
   `unsupported_confirmed` is exactly 18, `misplaced_unconfirmed` is exactly 18, the baseline pin
   reports PASS with zero regressions, and all six expected-green gates pass. Anything else is a
   blocker. `benchmarks/capability-article/baseline.json` is never to be loosened.
2. **Dependency protection moved from Batch 9 into Workstream 0.3** as an AST import-graph ratchet
   run after every extraction.
3. **Batch 6.0 added:** extract draft-path resolution out of `runPhase.mjs` into a leaf **before**
   decomposing `runPhase4_5.mjs`, which today statically imports `resolvePreviousDraftPath` from the
   central dispatcher.
4. **Batch acceptance tightened:** a batch cannot close while an assigned violation is noncompliant;
   moving a violation requires a machine-readable reassignment naming the receiving batch in the
   same commit. No prose escape hatch.
5. **Size-checker contract tightened** to a real JavaScript AST with an explicit RED-test list and
   fail-closed behavior on a parse error in an in-scope production file.

## Workstream 0 — the ratchet and the compatibility oracle

`test-support/qpo-ratchet/` (`npm run ratchet:qpo`), built test-first, 202 tests:

- **Size:** acorn-based AST measurement. `acorn@8.17.0` added as an explicit root devDependency via
  the required `ctx7` documentation flow — not a transitive parser.
- **Dependencies:** import graph covering static imports, re-exports, and relative dynamic imports;
  Tarjan SCC cycle detection; domain-to-entrypoint reverse-dependency detection.
- **Committed baselines:** `baseline.json` (shrinks only) and `assignments.json` (every violation →
  exactly one batch).
- **Modes:** `check` (regressions), `--update` (prunes resolved entries, **refuses** to absorb a
  regression), `--close-batch <id>` (absolute limits for one batch), `--report`, `--help`.

Verified live: exit 1 on a regression, `--update` refused and left the baseline byte-identical,
exit 2 on an unknown flag, exit 0 on a clean tree.

**Compatibility oracle:** 8 `scripts/test/cliMatrix.*.test.mjs` suites pinning exit codes,
structured markers, marker **order**, and which **stream** each marker uses, for `runPhase.mjs`,
`refine.mjs`, `runPhase2_5.mjs`, `runPhase4_5.mjs`, `run-eval-orchestrator.mjs`,
`canary-capability-fetch.mjs`, `generateFixture.mjs`, `costTrackerHook.mjs`. `runPhase4_5.mjs`
received its first-ever subprocess coverage. Proven to bite: patching a `SPAWN_MANIFEST` emission
from stdout to stderr turned the relevant tests RED, and reverting turned them GREEN.

### Review findings fixed in Workstream 0

The ratchet review found 2 Critical / 3 Important, all fixed in `038ddd94`:

- **C1** duplicate `path::name` function keys collapsed in a `Map`, hiding a 55 → 199-line growth.
- **C2** `findCycles` enumerated every elementary cycle and OOM-crashed (`n=24, outdeg=3` killed the
  process). Replaced with Tarjan SCC — 6 elementary cycles collapse to 1 canonical SCC over the
  **same 8 modules**; no module dropped out of the cycle set.
- **I3** `unresolvableDynamic` was measured but ungated, so rewriting `await import('./runPhase.mjs')`
  as `const p = './runPhase.mjs'; await import(p)` deleted a real edge and let `--update` prune the
  resulting "resolved" cycle permanently.
- **I4** a `?query`/`#hash` suffix silently dropped an edge.
- **I5** the failure-report text was never asserted.

Also removed two tool-authored NUL bytes in `importGraph.mjs` that made git treat it as binary.

The oracle review found 4 Important, all fixed in `abaa66b6`: a stream-blind marker helper used at
six unprotected sites; a source-pin test that went vacuous under the exact mutation it targeted; a
canary test whose offline guarantee rested on a host accident (`delete QA_SKILLS_HOME` fell back to
`~/.qa-skills/.env`, safe here only because that file has a trailing-space typo in its name); and a
missing directory-symlink case.

## Batch 1 — leaf modules (CLOSED, reviewed)

Ten modules. `--close-batch batch-1` exits 0.

`parityMapStore` 246→184 · `evalFixtures` 238→190 · `featureTypeRouting` 236→137 ·
`capabilityDraftPersistHelpers` 219→142 · `costTrackerHook` 203→164 · `artifactLookup` 213→121 ·
`buildQaPlanFeishuCard` 239→130 · `finalPlanSummary` 230→72 · `xmindmarkConverter` 204→71 ·
`phaseDescriptions/phase4a` 222→77.

**Review: 0 Critical.** The reviewer independently re-proved byte-identity well beyond the
implementer's claim — phase4a across 3,780 argument combinations, xmindmark across 8,842 fuzz cases,
pure surfaces across 1,723 cases, artifact writers across 60 cases: **zero mismatches**. Export
surfaces diffed programmatically, 10/10 clean. `costTrackerHook` survived 52 real subprocess
invocations with zero non-zero exits. No snapshot, golden, or fixture file changed.

Fixed in `14626f95`: two new leaves (`parityShardSchema.mjs`, `parityMapStore.mjs`) imported names
through the `featureTypeRouting.mjs` **facade** rather than their physical home
`referenceHashing.mjs` — latent breakage for Batch 9. Proved by deleting the facade names and
showing both still resolve. An acorn AST sweep audited all 22 touched modules; the rest are clean.
Also restored a `finalPlanSummary` side-effect ordering that the extraction had inverted.

## Batch 2 — capability-evidence domain (CLOSED, review outstanding)

`--close-batch batch-2` exits 0. 24 new leaf modules across both halves.

`capabilityFetchRunner` 555→147 · `capabilityHttpFetch` 352→199 · `capabilityFetchHelpers` 222→137 ·
`canary-capability-fetch` 218→145 · `ensureCapabilityEvidence` 456→193 · `capabilityDiscovery`
345→191 · `capabilityDraftPersist` 298→106 · `capabilityPromptExcerpts` function 58→~20.

Trust boundary (ADR 0025) re-verified: the runner remains the sole writer and hasher of grounding
bytes, and Tavily stays excluded from `GROUNDING_TOOLS`. `eval:capability-article` held its
four-condition contract exactly (18 / 18 / 0 regressions / six gates PASS).

**Batch 2 has NOT been code-reviewed yet.** That review is the next required step.

### Constraint discovered in Batch 2 — read before touching these files

`capabilityDiscovery.mjs` sits inside the **pre-existing** `runPhase.mjs` ↔ `refine.mjs` cycle,
closed via `featureKeywordBag.mjs`'s dynamic import of `runPhase.mjs`. Extracting its scorer into a
new leaf would add a member to that cycle, which the ratchet correctly rejects. Batch 2 therefore
kept the scorer and the discovery-halt-or-fetch decision inline and trimmed comments instead.

**Those seams become available only after Batch 6.0 / 7 / 8 break the cycle.** Anything touching
`featureKeywordBag.mjs`, `capabilityDiscovery.mjs`, `runPhase*.mjs`, `refine.mjs`, or
`buildXfAuditorInputs.mjs` must check this cycle first.

## Batch 3 — spine and validation contracts (CLOSED, review outstanding)

`--close-batch batch-3` exits 0. Split by the contract each validator enforces, never by helper type.

**3A** (`525546fd`..`f8ba6c2f`, 9 commits): `contextRules` 483→43 facade + 7 leaves ·
`spineCompletenessContract` 335→115 + 3 leaves · `sibling/ranker` 324→149 + 2 leaves ·
`spineResolverInputs` 323→173 + 3 leaves · `finalizeSpineContract` 206→177 + 1 leaf ·
`sibling/hydrate` 81 + 1 leaf · `coverageLedger` 167 · `spineCoverageValidator` 174 ·
`preRequisitesValidator` 76. No snapshot moved, no defects, no seam blocked by the cycle.

**3B** (`cd1665d0`..`505ecf9f`, 25 commits): **`qaPlanValidators.mjs` 2,704 → 94 lines**, now a pure
re-export facade with all 42 original public exports verified intact via an `Object.keys` diff.
Two near-misses were caught by RED tests during extraction (a wrongly-assumed-contiguous range and a
missed interstitial constant) and fixed before committing — no drift landed in any commit.

QPO suite after Batch 3: **364 files / 3688 tests** passing. All three evals exit 0.

**Batch 3 has NOT been code-reviewed yet**, and neither has Batch 2. Both reviews are outstanding.

## Batch 4 — workflow state and runtime configuration (CLOSED, review outstanding)

`--close-batch batch-4` exits 0. Nine commits (`14ed6969`..`89c6b1de`).

Round-trip fixtures first (`14ed6969`): `workflowState.stateRoundTrip.test.mjs` captures
loadState+saveState byte output (fixed system clock) for a legacy-shaped and a current-shaped
task.json/run.json, pinning the exact bytes before any migration logic moved.

`workflowState.mjs` **893 → 57 lines** (`f2864670`), 8 leaves: `workflowStateDefaults.mjs`
(defaultTask/defaultRun + advisory/bypass-log growth; `defaultTask` split via a
`buildRoundAndAttemptDefaults()` helper) · `runtimeInputNormalization.mjs` (env/CLI parsing +
eval-fixture provenance) · `requestRequirementBuilders.mjs` + `requestRequirements.mjs`
(`buildRequestRequirements` 133→~14 lines, split into per-category builders, same order/content)
· `requestModel.mjs` (applyRequestModel/buildRequestFulfillmentModel) · `phaseOrder.mjs`
(PHASE_ORDER/isPhasePast/getNextPhaseRound) · `draftDiscovery.mjs` (syncTaskDraftState/
classifyReportState) · `runStateIO.mjs` (loadState/saveState). All 34 original named exports
verified via `Object.keys` diff. `artifactLookup.mjs` repointed to `lib/json-io.mjs`'s physical
home instead of workflowState.mjs's facade (`71e2f3ae`), per the known-Batch-9 item this closed
early.

`run-eval-orchestrator.mjs` **723 → 88 lines** (`f7ec22ab`, then `89c6b1de`), 9 leaves split
along eval-policy-vs-subprocess-execution: `evalOrchestratorPaths.mjs`, `evalOrchestratorArgs.mjs`,
`evalCaseLoader.mjs`, `evalCaseRunnerDispatch.mjs` (the actual subagent fan-out + spawn-manifest
retry), `evalOrchestratorReport.mjs`, `evalOrchestratorState.mjs`, `evalLegacyRunner.mjs` (the
legacy subprocess spawn), `evalOrchestratorCliSteps.mjs`. `runEvalOrchestratorCli` (136 lines)
needed two passes — `--close-batch` caught that the first split (52-80 physical lines, comments
counted) still exceeded 50; the second pass extracted a `runEvalOrchestratorPipeline` covering
the entire post-arg-parsing flow, leaving the CLI function at ~22 lines (dep-resolution, hard
guard, argv/--help only). All 9 original exports verified via `Object.keys` diff; the CLI-matrix
subprocess suite (pins hard-guard-before-`--help`, exit codes, marker order/stream) passed
unchanged both times.

`evalPhaseRunner.mjs` **274 → 106 lines** (`a53b1448`): `evalPhaseSubprocess.mjs` (spawnPhaseOnce
+ spawn-manifest wait/retry) · `evalPhaseResult.mjs` (result/payload shaping + usage sidecar).
`runEvalPhaseCase` 66→~35 lines via `writeCaseResult`/`buildErrorCasePayload` helpers.
`defaultExecutePhase`'s `buildExecutionResult` wrap was kept verbatim even though it looked
redundant against `runEvalPhase`'s own wrap — not simplified away mid-extraction.

`runtimeEnv.mjs` **270 → 112 lines** (`f7a078d8`, preceded by a characterization-test commit
`8d37478e` — this module had zero direct unit coverage before Batch 4): `sourceCommandRegistry.mjs`
(SOURCE_COMMANDS + checkSourceFamily/blockedEntry/runCommand) · `runtimeSetupReport.mjs`
(markdown rendering) · `repoRootDiscovery.mjs`. `buildRuntimeSetup` 52→~14 lines via
`buildSetupEntries`/`writeRuntimeSetupArtifacts` helpers.

`generateFixture.mjs` **379 → 105 lines** (`0a6a46f3`), split along fixture-manifest-planning-
vs-filesystem-copying: `fixtureSkillRoot.mjs` (shared, avoids a plan↔skillRoot import cycle) ·
`fixtureRunValidation.mjs` (assertCanonicalRunReady + Defect-noise detection) ·
`fixtureManifestPlan.mjs` (buildRepoGoldenPath/buildPhaseSnapshotPlan) ·
`fixtureSnapshotWriter.mjs` (createBaselineSnapshot/createPhaseSnapshots). The deliberately
different main guard (unconditional `process.exit(1)`, no `error.code` check, D1 symlink
silent-no-op) was left untouched, not harmonised with runPhase.mjs/refine.mjs. A `fileExists`
drift (one draft used `readFile` instead of `stat`, which would have changed directory/
permission-error behavior) was caught and fixed before committing.

Two dead/unused helpers (`zeroTokens` in the eval-orchestrator family, `PHASE_IDS` in the
fixture family) were carried forward verbatim rather than quietly dropped — same principle as
D3: dead-code removal is a separate, separately-justified change, not something that rides
along inside a structural commit.

QPO suite after Batch 4: **229 files / no regressions** in the ratchet; qa-plan-orchestrator's
own suite is **366 files / 3696 tests** passing (up from 364/3688 — one new test file
(`workflowState.stateRoundTrip.test.mjs`) plus `runtimeEnv.test.mjs`'s characterization
coverage). All three required evals (`feature-decision`, `sibling-retrieval`,
`phase2_5-integration`) exit 0, ALL GATES PASSED. `node test-support/qpo-ratchet/cli.mjs
--close-batch batch-4` exits 0.

**Batch 4 has NOT been code-reviewed yet.**

## Batch 4 — workflow state and runtime configuration (CLOSED, review outstanding)

`--close-batch batch-4` exits 0. 10 commits, `14ed6969`..`a20a931a`, 22 new leaves.

`workflowState` 893→57 · `run-eval-orchestrator` 723→88 · `generateFixture` 379→105 ·
`evalPhaseRunner` 274→106 · `runtimeEnv` 270→112. All five oversized functions resolved
(`buildRequestRequirements` 133→14, `runEvalOrchestratorCli` 136→22, `defaultTask` 57→20,
`runEvalPhaseCase` 66→35, `buildRuntimeSetup` 52→14).

State round-trip fixtures for legacy and current `task.json`/`run.json` shapes were added **before**
any migration logic moved, per the plan. `artifactLookup.mjs` was repointed off the
`workflowState.mjs` facade to `lib/json-io.mjs`. Two dead helpers (`zeroTokens`, `PHASE_IDS`) were
carried forward verbatim rather than dropped, per the no-behavior-change-inline rule.

## Batch 2 + 3 review — PASS, 0 Critical

The reviewer generated its own evidence rather than trusting the reports: all 20 facades' export
sets diffed old-vs-new (identical; `qaPlanValidators` exactly 42, `contextRules` 18); **431,724
differential fuzz cases** across all 39 callable `qaPlanValidators` exports comparing return values
*and* thrown error class + message — zero mismatches; the **pre-batch test suite run unmodified
against post-batch code** (257 files / 2766 tests, all passing); and a control-flow census across
`lib/` (`.catch` 22→22, `process.exit` 22→22, `Promise.all` 14→14, `throw` 149→149, `finally` 3→3)
showing no sequential→parallel conversion. SSRF guard byte-identical and now better covered (14
disallowed cases incl. CGNAT, `0.0.0.0/8`, IPv6 ULA/link-local). ADR-0025 boundary intact:
`GROUNDING_TOOLS` remains ONE shared constant, so it cannot drift.

It also caught that the review range I supplied excluded Batch 2A, and widened the baseline itself.

## Facade-routed imports — now checked automatically

The same defect recurred in three consecutive batches: a module importing a name through a
compatibility facade instead of its physical home, which breaks the moment Batch 9 drops the facade.

`500ec145` adds an AST check to the ratchet that resolves, for every import, whether the name is
physically declared in the source module or only re-exported by it (following `export * from` chains
transitively and reporting unresolvable chains rather than passing them). New instances now fail the
run; `--update` refuses to absorb one.

**The check found 127 instances — not the 7 manual review had found.** All fixed in `8787e774`,
with import bindings verified byte-identical across 27 files. Proven end to end: a deliberate
facade-routed import makes the ratchet exit 1 naming file, line, name and physical home; reverting
returns exit 0.

`70f91aee` also pinned ~35 operator-facing halt-text templates that no test asserted (proven by
mutation: changing one message left the whole suite green before, and fails exactly one test after),
and deduplicated a triplicated regex-escape class onto the existing `escapeRegex`.

## Known work for Batch 9

**STATUS: DONE (batch 9, 2026-07-22).** All three items below are resolved — see the batch-9 report
and `final-module-map.md` for the full writeup.

~~These still import through the `featureTypeRouting.mjs` facade and must be repointed to
`referenceHashing.mjs` before it can be dropped: `capabilityDiscovery.mjs`,
`capabilityDraftPersist.mjs`, `decisionContext.mjs`, `routingHalt.mjs`.~~ — by batch 9, both
`capabilityDiscovery.mjs` and `capabilityDraftPersist.mjs` already imported `referenceHashing.mjs`
directly (fixed in an earlier batch, verified via the ratchet's `facadeImportAnalysis.mjs` reporting
zero production-scope facade-routed imports before batch 9 touched anything); `decisionContext.mjs`
and `routingHalt.mjs` were never actually routing through the facade for these names — they import
`resolveFeatureDecision`/`validateDecisionCompleteness`, which are physically declared in
`featureTypeRouting.mjs` itself, not re-exported. The remaining real facade surface (the
`referenceHashing.mjs`/`declarationParser.mjs` re-export block) was removed in batch 9; ~13 TEST
files that imported through it were repointed to the physical home.

~~Separately, `artifactLookup.mjs` reaches `lib/json-io.mjs` through `workflowState.mjs`'s
`fileExists`/`readJson` facade~~ — **resolved in Batch 4** (`71e2f3ae`): repointed to
`lib/json-io.mjs`'s physical home directly. `workflowState.mjs` itself (the remaining facade file)
was deleted outright in batch 9 — every consumer by then was a test file, none production.

~~Also revisit: `cli.mjs`'s `pruneBaseline` does not handle duplicate `path::name` function entries as
robustly as `diffSized` does (harmless today, fails loud rather than silent).~~ — fixed in batch 9:
`pruneBaseline` now prunes by the full `path::name::lines` value (a multiset subtract), matching
`diffSized`'s own duplicate-safety. New test: `test-support/tests/qpoRatchetBaselinePruning.test.mjs`.

## Process notes for every remaining batch

- After resolving violations a batch **must** run `--update` to prune the baseline, then
  `--close-batch <id>` to prove absolute compliance. Plain `check` gates only regressions and will
  pass a function that shrank from 150 to 62 lines while the limit is 50 — that trap bit Batch 1.
- Import from a name's **physical home**, never through a compatibility facade.
- Facades stay until Batch 9.
- Record behavioral defects in `discovered-defects.md`, unfixed, in their own commit.

## Discovered defects

Four recorded unfixed in `discovered-defects.md`. **D1 is the significant one:** every
`import.meta.url` main guard silently no-ops when invoked through a symlink (file *or* directory),
exiting 0 with no output. `run.sh:4` uses logical `pwd`, which preserves symlink spelling, and feeds
it to `PHASE_BIN` at `:170` — so a symlinked skill install would make **every phase a silent,
success-reporting no-op**.
