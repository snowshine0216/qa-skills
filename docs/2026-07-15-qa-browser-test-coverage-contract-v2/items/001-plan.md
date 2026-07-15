# qa-browser-test coverage-contract v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan. Dispatch ONE fresh implement subagent per Task, IN ORDER (Task 1 → Task 10). The tasks are sequential and interdependent (grammar → Stage-2 bindings → immutable manifest → v2 projection → gate/review → journal/result → scheduler → reporting → agent mirrors → e2e). Steps use checkbox (`- [ ]`) syntax for tracking. Do not start Task N+1 until Task N's Done-when checklist and per-task verification pass.

**Goal:** Make qa-browser-test consume `Applies to:` / `Iterates:` under an explicit, immutable, content-addressed **coverage execution manifest**, executing every declared value exhaustively in the master mode, honest fixture-group parity canaries in secondary modes, with a stable evidence-backed per-check progress record — so no coverage is silently dropped, delegated to a human, or inferred from a weighted score.

**Architecture:** A new deterministic module cluster under `scripts/lib/coverage-contract/` owns identity, master selection, fixture groups, typed dependencies, check IDs, hashes, and expected counts. `test_progress.md` becomes a validated *projection* of that manifest. Stage 2 emits exact `(source, dimension, value) → fixture` bindings; a deterministic hard gate proves coverage before Stage 3; the LLM reviewer judges only qualitative execution quality; a per-unit append-only check journal owns granular progress and fingerprint-gated resume.

**Tech Stack:** Node 22+ ESM, pure functions, `node:crypto` (SHA-256) for content-address + check IDs, vitest (run from repo root), no new runtime deps.

## Global Constraints

- **This is a FAITHFUL EXPANSION of a LOCKED design. Do not redesign.** The 10 task boundaries, their file targets, decisions D1–D10, ADR 0024's 12 decisions, the Locked domain contract, and the Out-of-scope list are frozen. If something looks wrong, add a note to "Flags for human" and keep the locked decision as-is.
- **Authoritative inputs (read before implementing any task; do not re-litigate):**
  - Spec / full task list / verification pins / out-of-scope: `docs/superpowers/specs/2026-07-15-qa-browser-test-applies-iterates-consumption-plan.md` (byte-identical copy at `docs/2026-07-15-qa-browser-test-coverage-contract-v2/items/001-spec.md`).
  - ADR: `docs/adr/0024-qa-browser-test-v2-authoritative-manifest-master-mode-and-secondary-fixture-parity.md` (12 accepted decisions).
  - Glossary (use these exact terms): `CONTEXT.md` — "Coverage execution manifest", "Execution unit ID", "Master mode", "Secondary fixture group", "Secondary parity canary", "Iteration fixture binding", "Iteration check", "Check journal", "Artifact-ready dependency", "Unsupported execution unit", "pass_with_parity", "Coverage contract version".
- **Code style:** ESM; pure functions; immutability (`const`/spread, never mutate args); modules < 200 lines; functions < 50 lines; early returns. Shared code in `lib/`; skill-specific in `skills/qa-browser-test/`. `scripts/lib/coverage-contract/` is a *code-organization* subdirectory, NOT a skill directory.
- **TDD throughout:** every task writes the FIRST failing test first (path under `skills/qa-browser-test/scripts/test/`, mirroring source path), watches it fail, writes the minimal code, watches it pass, then refactors. Test files live in `scripts/test/`, NEVER colocated with source.
- **Test paths mirror source:** `scripts/lib/coverage-contract/foo.mjs` → `scripts/test/coverage-contract/foo.test.mjs`; `scripts/lib/foo.mjs` → `scripts/test/foo.test.mjs`.
- **NUL-byte gate** on every authored file: `tr -cd '\000' < <file> | wc -c` must print `0`.
- **v1 isolation:** every v2 behavior is gated on `coverage_contract_version: 2`. In-flight v1 runs keep their existing parser/writer/result path byte-for-byte. Never auto-migrate a partially executed v1 run.
- **Anti-fuzzy:** no fuzzy matching of fixtures, dimensions, values, Surface coordinates, or modes anywhere. Deduplication is by exact membership only.

**Test commands (determined against this repo — there is NO `package.json` under `skills/qa-browser-test`, so `cd skills/qa-browser-test && npm test` is NOT runnable; use these instead):**
- **Skill-scoped suite:** `npx vitest run skills/qa-browser-test` (run from repo root).
- **Single test file:** `npx vitest run skills/qa-browser-test/scripts/test/<file>.test.mjs` (from repo root).
- **Repo-wide regression:** `npm test` (from repo root — runs `vitest run` + bats + cleanup).

---

## Locked decisions recap (do not revisit — pointers only)

- **D1** Contract authority = immutable `coverage_execution_manifest.json`; Markdown is a validated projection.
- **D2** Separate source-scenario identity (`scenario-NN`) from execution-unit identity (`<source-id>--<verbatim-surface>--<verbatim-mode>`).
- **D3** Stage 2 owns exact `covers_iterates[]` + `(source, dimension, value) → fixture` bindings; deterministic completeness gate.
- **D4** Master mode is exhaustive across all browser surfaces (authoring default when declared, else consumption).
- **D5** Secondary modes = one parity canary per `(surface, mode, reusable fixture)` group + `secondary_required` + operator promotions; omitted checks are `conditional`.
- **D6** Failure widens: secondary-canary failure → full group; master-value failure → matching secondary diagnostic, then full group on its failure.
- **D7** Stable `check_id` (SHA-256 over contract version + exact tuple) + append-only attempt-fenced check journals; Markdown/result are derived.
- **D8** Deterministic hard gate for completeness; LLM reviewer for qualitative quality only.
- **D9** After 3 failed rewrite rounds: operator chooses another 3-round batch / proceed-at-risk (qualitative-only waiver) / stop; non-interactive stops; deterministic failures never waivable.
- **D10** Explicit `coverage_contract_version: 2`; v1 in-flight never auto-migrated.

Status precedence (D8/D11): `fail` > `blocked` > `partial` > `pass_with_parity` > `pass`. Retry caps: transient automation error ≤2 immediate retries after the initial attempt; assertion mismatch gets 1 clean-baseline confirmation then stays `fail`/`flaky`; executor dispatch cap = 3 total (`MAX_SPAWN_ATTEMPTS`, `runStage.mjs:60`). Lane cap = 5 (`resolveLaneCount`, clamp 1–5).

### Ground-truth code anchors (verified at HEAD)

| Concern | Location |
|---|---|
| `parseIteratesLine` / `parseMatrixLine` (currently module-private) | `scripts/lib/parseQaPlan.mjs:72-98` |
| `parseQaPlan` emits `scenario.matrix[]` + `scenario.iterates[]` | `scripts/lib/parseQaPlan.mjs:157-249` |
| Browser allowlist + `expandMatrix` (returns `execution: 'browser'|'manual'`) | `scripts/lib/matrixExpansion.mjs:5-18` |
| Stage-2 dep-classifier prompt/schema/manifest | `scripts/lib/depClassifierBuilder.mjs:32-199` |
| Stage-3 planner prompt (v1 template, Manual Execution section) | `scripts/lib/testPlanBuilder.mjs:289-385` |
| `parseTestProgress` (v1 sections: Status/Uses/Steps/Expected/Notes) | `scripts/lib/parseTestProgress.mjs:37-181` |
| Review rubrics (6 criteria, weights sum 100, `coverage_completeness`=25) | `scripts/lib/reviewRubrics.mjs:10-75` |
| `parseReviewResult` (returns `null` on unparseable) | `scripts/lib/reviewRubrics.mjs:142-176` |
| Review prompt builder | `scripts/lib/reviewPromptBuilder.mjs:4-21` |
| Stage handlers + dispatch (`runDependencyClassification` @445, `runTestPlan` @618, `runReview` @695, `STAGE_HANDLERS` @1740, `main` @1756) | `scripts/lib/runStage.mjs` |
| Review loop / rewrite quota (`iteration >= 3` @714, reset @745-747, `MAX_SPAWN_ATTEMPTS=3` @60) | `scripts/lib/runStage.mjs` |
| `depends_on` eligibility gate (`.every(dep => statusById.get(dep)==='pass')`) | `scripts/lib/runStage.mjs:1395` |
| Per-scenario dispatch + batch manifests | `scripts/lib/scenarioRunner.mjs:293-359` |
| Result reconcile (`steps_pass`) | `scripts/lib/reconciler.mjs:35,221`, `scripts/lib/progressReconciler.mjs:81` |
| Progress-md writers (checkbox-by-scenario, not by check) | `scripts/lib/progressMdWriter.mjs:89` (`updateScenarioStepBoxes`) |
| Status renderer | `scripts/lib/showStatus.mjs:36-216` |
| Final / repro report builders | `scripts/lib/finalReportBuilder.mjs`, `scripts/lib/reproReportBuilder.mjs` |
| Stage order enum | `scripts/lib/workflowState.mjs:21-32` |
| Atomic per-unit commit (reuse pattern for check journal) | `scripts/lib/atomicUnitCommit.mjs:20` (`commitUnit`) |
| Event logger (reuse for `artifact_ready`) | `scripts/lib/eventsLogger.mjs` |
| Agent-contract test pattern (byte-identical mirror + clause presence) | `scripts/test/agentTestPlannerManualExecutionClause.test.mjs` |
| Agents to mirror | `.claude/agents/{qa-test-planner,qa-reviewer,qa-scenario-executor,qa-dep-classifier}.agent.md` + identical `.github/agents/…` |

---

## Task 1 — Shared grammar plus structured diagnostics

**Goal:** Extract the declaration grammar into a pure, reusable module and add line-numbered malformed-declaration diagnostics for v2 validation — without changing `parseQaPlan`'s lenient output.

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/planGrammar.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/parseQaPlan.mjs` (import grammar from the new module; delete the local `parseMatrixLine`/`parseIteratesLine` at lines 72-98; keep behavior byte-identical)
- Test: `skills/qa-browser-test/scripts/test/planGrammar.test.mjs`
- Regression: existing `skills/qa-browser-test/scripts/test/parseQaPlan.test.mjs` must stay green unchanged.

**Interfaces:**
- Produces (consumed by Tasks 2, 3, 5):
  - `parseIteratesLine(text) -> { dimension: string, values: string[] } | null` (split on FIRST `=`; values split on `;`, trimmed, empties dropped; malformed → `null`).
  - `parseMatrixLine(text) -> Array<{ surface: string, mode: string }>` (surface opaque, split only on first `/`).
  - `collectDeclarationDiagnostics(markdownText) -> Array<{ line: number, kind: 'malformed_iterates'|'malformed_matrix'|'empty_member'|'duplicate_matrix_tuple', text: string }>` (1-indexed line numbers; QPO-vocabulary-agnostic).

- [ ] **Step 1: Write the failing test** — `scripts/test/planGrammar.test.mjs`: assert `parseIteratesLine('Iterates: metric-data-type = Date; String; Char')` → `{ dimension: 'metric-data-type', values: ['Date','String','Char'] }`; `parseIteratesLine('Iterates: bad')` → `null`; `parseMatrixLine('Applies to: Library-Report/authoring; BIWeb-Dashboard/consumption')` → `[{surface:'Library-Report',mode:'authoring'},{surface:'BIWeb-Dashboard',mode:'consumption'}]`; `collectDeclarationDiagnostics` returns one `{line, kind:'malformed_iterates'}` for a plan whose scenario has `- Iterates: x =` (zero values) and one `duplicate_matrix_tuple` when a matrix repeats `Library-Report/authoring`.
- [ ] **Step 2: Run test to verify it fails** — `npx vitest run skills/qa-browser-test/scripts/test/planGrammar.test.mjs` → FAIL with "Cannot find module './planGrammar.mjs'" (or export-not-found).
- [ ] **Step 3: Write minimal implementation** — create `planGrammar.mjs` exporting `parseIteratesLine`, `parseMatrixLine` (moved verbatim from `parseQaPlan.mjs:72-98`, including `APPLIES_TO_RE`/`ITERATES_RE`) plus `collectDeclarationDiagnostics` (walk lines, reuse `indentLevel`-style detection or a local minimal scanner keyed on `Applies to:` / `Iterates:` prefixes; flag lines where the strict parse returns null or the member list has an empty entry or a duplicate matrix tuple within one scenario).
- [ ] **Step 4: Rewire `parseQaPlan.mjs`** — import `parseIteratesLine`, `parseMatrixLine` from `./planGrammar.mjs`; delete the local definitions; leave everything else untouched.
- [ ] **Step 5: Run tests to verify pass** — `npx vitest run skills/qa-browser-test/scripts/test/planGrammar.test.mjs skills/qa-browser-test/scripts/test/parseQaPlan.test.mjs` → PASS (grammar new tests green AND parseQaPlan regression green, proving byte-identical extraction).
- [ ] **Step 6: Refactor** — confirm `planGrammar.mjs` < 200 lines, each function < 50 lines, no arg mutation; diagnostics use `const` + `map`/`filter`, no `push` into shared state where a `reduce`/`flatMap` reads cleaner. NUL-byte gate on both authored files.
- [ ] **Step 7: Commit** — `git add skills/qa-browser-test/scripts/lib/planGrammar.mjs skills/qa-browser-test/scripts/lib/parseQaPlan.mjs skills/qa-browser-test/scripts/test/planGrammar.test.mjs && git commit -m "feat(qa-browser-test): extract plan grammar module with v2 structured diagnostics (Task 1)"`

**Per-task verification:** `npx vitest run skills/qa-browser-test/scripts/test/planGrammar.test.mjs skills/qa-browser-test/scripts/test/parseQaPlan.test.mjs` green; `tr -cd '\000' < skills/qa-browser-test/scripts/lib/planGrammar.mjs | wc -c` → `0`.

**Done-when:** grammar module exports the three functions; `parseQaPlan` imports them and its existing test suite is unchanged and green; malformed/empty/duplicate declarations produce line-numbered diagnostics; no QPO-vocabulary coupling.

---

## Task 2 — Stage-2 fixture coverage and exact bindings

**Goal:** Extend the Stage-2 dependency classifier to declare `covers_iterates[]` per object and emit exact `(source_scenario_id, dimension, value, fixture_name)` bindings, and add a pure completeness/referential-integrity validator that hard-fails before Stage 3 when any declared value is unbound.

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/depClassifierBuilder.mjs` (both the from-scratch prompt @47-116 and the audit prompt @119-181; add `covers_iterates[]` to the object schema examples and a top-level `iteration_fixture_bindings[]`)
- Create: `skills/qa-browser-test/scripts/lib/coverage-contract/fixtureCoverage.mjs`
- Modify (mirror pair): `.claude/agents/qa-dep-classifier.agent.md` and `.github/agents/qa-dep-classifier.agent.md` (byte-identical; add binding clause)
- Test: `skills/qa-browser-test/scripts/test/coverage-contract/fixtureCoverage.test.mjs`
- Test: `skills/qa-browser-test/scripts/test/depClassifierBuilder.test.mjs` (extend existing)
- Test: `skills/qa-browser-test/scripts/test/agentDepClassifierBindingsClause.test.mjs`

**Interfaces:**
- Consumes: `parseIteratesLine` (Task 1) to know each source scenario's exact declared members; `parseQaPlan` output (`scenario.iterates[]`).
- Produces (consumed by Task 3):
  - `validateFixtureCoverage(parsedPlan, objectsToCreate) -> { ok: boolean, missing: Array<{source_scenario_id, dimension, value}>, dangling: Array<{binding, reason}> }`. `ok` iff every `(source, dimension, value)` member declared in the plan has exactly one binding whose named fixture exists in `objectsToCreate` AND that fixture's `covers_iterates[]` advertises that exact `(dimension, value)`. One fixture may cover many values/surfaces (many-to-one allowed). No fuzzy matching.

- [ ] **Step 1: Write the failing test** — `scripts/test/coverage-contract/fixtureCoverage.test.mjs`: a `parsedPlan` with `scenario-01` declaring `Iterates: metric-data-type = Date; String; Char` plus an `objectsToCreate` whose one strategy object has `covers_iterates: [{dimension:'metric-data-type', values:['Date','String','Char']}]` and `iteration_fixture_bindings` mapping all three values → that object name yields `{ ok: true, missing: [], dangling: [] }`. Removing the `Char` binding yields `{ ok: false, missing: [{source_scenario_id:'scenario-01', dimension:'metric-data-type', value:'Char'}] }`. A binding to a non-existent fixture name yields a `dangling` entry.
- [ ] **Step 2: Run test to verify it fails** — `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/fixtureCoverage.test.mjs` → FAIL (module missing).
- [ ] **Step 3: Write minimal implementation** — `coverage-contract/fixtureCoverage.mjs` exporting `validateFixtureCoverage`: build the set of declared `(source,dimension,value)` members from `parsedPlan.scenarios[].iterates`; build a lookup of fixture-name → `covers_iterates`; for each member find its binding in `objectsToCreate.iteration_fixture_bindings`, verify the named fixture exists and advertises the exact member; collect `missing`/`dangling` via `filter`/`flatMap`. Pure, no I/O.
- [ ] **Step 4: Run test to verify it passes** — `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/fixtureCoverage.test.mjs` → PASS.
- [ ] **Step 5: Extend the classifier prompts (failing test first)** — add to `scripts/test/depClassifierBuilder.test.mjs`: assert `buildDepClassifierPrompt(...)` output text contains `covers_iterates` and `iteration_fixture_bindings` and instructs one binding per exact `(source_scenario_id, dimension, value)`. Run → FAIL. Then edit `depClassifierBuilder.mjs` schema example blocks (from-scratch @82-111 and audit @171-177) to add `covers_iterates` on strategy objects/standalone files and a top-level `iteration_fixture_bindings[]`, plus a Rules clause "every `Iterates:` member declared in the plan MUST appear in exactly one binding; do not invent a fixture or defer a value to a human." Run → PASS.
- [ ] **Step 6: Mirror the agent files (failing test first)** — `scripts/test/agentDepClassifierBindingsClause.test.mjs` (model on `agentTestPlannerManualExecutionClause.test.mjs`): assert `.claude` and `.github` `qa-dep-classifier.agent.md` are byte-identical AND both contain `covers_iterates` and `iteration_fixture_bindings`. Run → FAIL. Add an identical `## Iteration fixture bindings (v2)` section to both agent files. Run → PASS.
- [ ] **Step 7: Refactor + NUL gate** — module < 200 lines, functions < 50; NUL-byte gate on every authored/edited file.
- [ ] **Step 8: Commit** — `git add ... && git commit -m "feat(qa-browser-test): Stage-2 covers_iterates + exact fixture bindings with completeness gate (Task 2)"`

**Per-task verification:** `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/fixtureCoverage.test.mjs skills/qa-browser-test/scripts/test/depClassifierBuilder.test.mjs skills/qa-browser-test/scripts/test/agentDepClassifierBindingsClause.test.mjs` green.

**Done-when:** `validateFixtureCoverage` proves exact per-value coverage (missing → `ok:false`); the classifier prompt and both mirrored agent files instruct `covers_iterates`/bindings; unbound or dangling declared values are detectable before Stage 3.

---

## Task 3 — Immutable coverage execution manifest

**Goal:** Deterministically generate the content-addressed `coverage_execution_manifest.json` before Stage 3 from the parsed plan, validated fixture bindings, environment/build identity, and run-local coverage policy — owning source/unit/check IDs, master modes, unsupported units, typed dependencies, fixture groups, canaries, conditional diagnostics/expansions, hashes, and expected counts.

**Files (all new small modules, each < 200 lines, under `scripts/lib/coverage-contract/`):**
- Create: `executionUnitId.mjs`, `checkId.mjs`, `masterMode.mjs`, `fixtureGroups.mjs`, `typedDependencies.mjs`, `manifestBuilder.mjs`, `manifestFreeze.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs` (wire manifest generation into the boundary between `runDependencyClassification` @445 and `runTestPlan` @618 — generate + freeze + write `coverage_execution_manifest.json` to `runDir` when the run is v2; carry forward only fingerprint-compatible prior results)
- Tests (mirroring): `scripts/test/coverage-contract/{executionUnitId,checkId,masterMode,fixtureGroups,typedDependencies,manifestBuilder,manifestFreeze}.test.mjs`

**Interfaces:**
- Consumes: `parseQaPlan` output; `validateFixtureCoverage` (Task 2); grammar (Task 1).
- Produces (consumed by Tasks 4, 5, 6, 7, 8):
  - `buildExecutionUnitId(sourceId, surface, mode) -> string` = `` `${sourceId}--${surface}--${mode}` `` (surface has no `/`/space, filesystem-safe).
  - `buildCheckId({ contractVersion, sourceId, unitId, dimension, value }) -> string` = hex SHA-256 of the canonical joined tuple (order-independent content, so reordering values does not change it; content change does).
  - `selectMasterMode(scenario, policy) -> { mode: string, reason: string }` (authoring when the scenario declares a browser authoring row; else its available browser consumption mode; `policy.overrides[sourceId]` wins with a persisted `reason`).
  - `buildSecondaryGroups(units, bindings, policy) -> Array<{ surface, mode, fixture, canaryCheckId, requiredCheckIds[], conditionalCheckIds[] }>` (one canary per `(surface, mode, fixture)`; P1<P2<P3, source order breaks ties; include `secondary_required` + operator promotions; the rest are `conditional`).
  - `buildTypedDependencies(manifestUnits) -> Array<{ from, to, type: 'requires_artifact'|'requires_pass' }>` (authoring→consumption default `requires_artifact`; acyclic).
  - `buildManifest({ parsedPlan, objectsToCreate, envBuildIdentity, policy, contractVersion: 2 }) -> manifest object` with `coverage_contract_version: 2`, `source_scenarios[]`, `execution_units[]` (browser + unsupported), `checks[]`, `fixture_groups[]`, `dependencies[]`, `expected_counts{}`, and `content_hash`.
  - `freezeManifest(manifest) -> { ...manifest, content_hash }` (SHA-256 of canonical-serialized manifest sans `content_hash`); `carryForwardResults(newManifest, priorResults) -> results[]` keeping only exact fingerprint-compatible entries.

- [ ] **Step 1 (executionUnitId): failing test** — assert `buildExecutionUnitId('scenario-04','Library-Report','authoring') === 'scenario-04--Library-Report--authoring'`. Run → FAIL. Implement 1-line function. Run → PASS.
- [ ] **Step 2 (checkId): failing test** — assert `buildCheckId` is a 64-char hex string, is stable across value reordering of unrelated members, and differs when `value` changes. Run → FAIL. Implement with `createHash('sha256')` from `node:crypto`. Run → PASS.
- [ ] **Step 3 (masterMode): failing test** — a scenario with `matrix:[{surface:'Library-Report',mode:'authoring'},{surface:'Library-Report',mode:'consumption'}]` → `selectMasterMode` returns `{mode:'authoring', reason:'declared authoring'}`; a consumption-only scenario → `{mode:'consumption',...}`; a `policy.overrides['scenario-01']={mode:'consumption',reason:'operator'}` wins. Run → FAIL → implement → PASS.
- [ ] **Step 4 (fixtureGroups): failing test** — three secondary units sharing `(Library-Report, consumption, FixtureA)` with priorities P2,P1,P3 → one group whose `canaryCheckId` is the P1 unit's check, and the others `conditionalCheckIds`; a `secondary_required` behavior stays in `requiredCheckIds`. Run → FAIL → implement → PASS.
- [ ] **Step 5 (typedDependencies): failing test** — an authoring unit and a consumption unit for the same fixture chain → one `{from:authoringUnitId,to:consumptionUnitId,type:'requires_artifact'}` edge; assert acyclicity is validated (a synthetic cycle throws). Run → FAIL → implement → PASS.
- [ ] **Step 6 (manifestBuilder): failing test** — feed a small parsed plan (authoring + consumption, one non-browser surface, `Iterates: metric-data-type = Date; String; Char`, duplicate declaration) + matching bindings; assert `manifest.coverage_contract_version === 2`, `expected_counts.source_scenarios`, `expected_counts.browser_units`, `expected_counts.unsupported_units`, `expected_counts.master_units`, `expected_counts.secondary_units`, `expected_counts.checks` are exact; the duplicate `(source,dimension,value)` produces ONE check (dedup by exact membership, first-order preserved) plus a `warnings[]` entry; the non-browser surface becomes an `unsupported` execution unit (never dispatched/pass/hidden). Run → FAIL → implement `manifestBuilder.mjs` composing Steps 1-5 → PASS.
- [ ] **Step 7 (manifestFreeze): failing test** — `freezeManifest` is deterministic (same input → same `content_hash`); `carryForwardResults` drops a prior result whose fixture/env/build/contract fingerprint differs and keeps an exactly-matching one. Run → FAIL → implement → PASS.
- [ ] **Step 8 (runStage wiring): failing subprocess test** — add `scripts/test/coverage-contract/manifestWiring.test.mjs`: run the manifest-generation path against a temp run dir seeded with a v2 parsed plan + `objects_to_create.json` (real temp dir via `mkdtempSync`), assert `coverage_execution_manifest.json` is written with `coverage_contract_version: 2` and a `content_hash`, and that a v1 run (no `Iterates:`, no bindings) does NOT write a v2 manifest. Run → FAIL → wire `buildManifest`/`freezeManifest` into `runStage.mjs` at the pre-Stage-3 boundary, gated on v2 detection → PASS.
- [ ] **Step 9: Refactor + NUL gate** — each module < 200 lines, functions < 50; no arg mutation; NUL-byte gate on all authored files.
- [ ] **Step 10: Commit** — `git commit -m "feat(qa-browser-test): immutable content-addressed coverage execution manifest (Task 3)"`

**Per-task verification:** `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract` green; manifest is byte-stable across reruns of the same inputs (assert `content_hash` equality); v1 inputs produce no v2 manifest.

**Done-when:** `coverage_execution_manifest.json` is generated deterministically before Stage 3 for v2 runs, owns all identities/counts/deps/groups/hashes, dedups exact-duplicate declarations to one check with a warning, classifies non-browser rows as unsupported units, and is never mutated in place (regeneration only).

---

## Task 4 — Version-2 Markdown projection and parser compatibility

**Goal:** Project the immutable manifest into a v2 `test_progress.md` (source/unit identity, Surface coordinate/mode, coverage depth, typed dependencies, fixture binding, check IDs, setup/check sections), teach `parseTestProgress` to read v2 sections without contaminating `Uses`, and make progress writers/reconciler update checkboxes by `check_id` — while keeping v1 parsing/writing byte-compatible.

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/testPlanBuilder.mjs` (add a v2 template branch; rename the `## Manual Execution` section to `## Unsupported Execution Units` in the v2 projection only — v1 path unchanged; add per-unit `**Check IDs:**` and split `**Setup:**` vs `**Checks:**`)
- Modify: `skills/qa-browser-test/scripts/lib/parseTestProgress.mjs` (recognize v2 sections; preserve v1 `SECTION_KEYS` path unchanged)
- Modify: `skills/qa-browser-test/scripts/lib/progressMdWriter.mjs` (add `updateCheckBoxById`)
- Modify: `skills/qa-browser-test/scripts/lib/progressReconciler.mjs` (reconcile by `check_id`, never first-N)
- Modify: `skills/qa-browser-test/templates/test_progress.md` (document the v2 sections)
- Tests: `scripts/test/testPlanBuilder.test.mjs` (extend), `scripts/test/parseTestProgress.test.mjs` (extend), `scripts/test/progressMdWriter.test.mjs` (extend), `scripts/test/progressReconciler.test.mjs` (extend or create)

**Interfaces:**
- Consumes: manifest (Task 3).
- Produces (consumed by Tasks 5, 6, 8):
  - `buildTestPlanPromptV2(manifest, parsedPlan, envInfo, opts) -> string` (or a v2 branch inside `buildTestPlanPrompt`) rendering unit sections keyed by `execution_unit_id`, each with `**Coverage depth:** master|secondary`, `**Fixture:** <name>`, `**Depends on:** <unitId> (requires_artifact|requires_pass)`, `**Setup:**` checkbox list, `**Checks:**` list where each check line carries its `check_id`.
  - `parseTestProgress` output gains, for v2, `scenario.checks: [{ check_id, status, done }]` and `scenario.setup_steps: [...]` distinct from `steps`, WITHOUT changing v1 output shape.
  - `updateCheckBoxById(md, checkId, status) -> md` (updates exactly the line carrying `checkId`).

- [ ] **Step 1: Write the failing test (projection)** — `scripts/test/testPlanBuilder.test.mjs`: given a Task-3 manifest, `buildTestPlanPromptV2(...)` output contains `coverage_contract_version: 2`, an execution-unit heading containing `scenario-04--Library-Report--authoring`, a `**Checks:**` block whose lines include the manifest `check_id`s, an `## Unsupported Execution Units` section, and `**Depends on:**` with `requires_artifact`. Also assert the existing v1 `buildTestPlanPrompt` output is unchanged (snapshot of the Manual Execution section). Run → FAIL.
- [ ] **Step 2: Implement the v2 projection** — add the v2 branch in `testPlanBuilder.mjs` (do not touch the v1 code path). Run → PASS.
- [ ] **Step 3: Write the failing test (parser)** — `scripts/test/parseTestProgress.test.mjs`: a v2 `test_progress.md` parses to scenarios with `checks[]` (each `{check_id, status}`) and `setup_steps[]`, and `Uses` is NOT polluted by check lines; a representative v1 `test_progress.md` parses byte-identically to today (regression assertion). Run → FAIL.
- [ ] **Step 4: Implement v2 parsing** — extend `parseTestProgress.mjs` with v2 section recognition (new `**Checks:**`/`**Setup:**` keys handled only when `coverage_contract_version: 2` marker present), leaving `SECTION_KEYS` and the v1 branch untouched. Run → PASS.
- [ ] **Step 5: Write the failing test (writer/reconciler)** — `scripts/test/progressMdWriter.test.mjs`: `updateCheckBoxById(md, '<sha>', 'pass')` ticks only the line carrying that `check_id` and leaves siblings `[ ]`; `scripts/test/progressReconciler.test.mjs`: reconcile ticks checks by `check_id` from the journal, NEVER the first N boxes. Run → FAIL.
- [ ] **Step 6: Implement writer + reconciler-by-id** — add `updateCheckBoxById` to `progressMdWriter.mjs`; make `progressReconciler.mjs` reconcile v2 checks by `check_id`. Run → PASS.
- [ ] **Step 7: Update the template + refactor** — document v2 sections in `templates/test_progress.md`; keep v1 legend intact. NUL-byte gate all authored files.
- [ ] **Step 8: Commit** — `git commit -m "feat(qa-browser-test): v2 Markdown projection + check-id reconcile, v1 byte-compatible (Task 4)"`

**Per-task verification:** `npx vitest run skills/qa-browser-test/scripts/test/testPlanBuilder.test.mjs skills/qa-browser-test/scripts/test/parseTestProgress.test.mjs skills/qa-browser-test/scripts/test/progressMdWriter.test.mjs skills/qa-browser-test/scripts/test/progressReconciler.test.mjs` green; v1 regression assertions pass.

**Done-when:** v2 `test_progress.md` projects manifest identity/depth/deps/fixtures/check-IDs and a `## Unsupported Execution Units` section; parser reads v2 checks/setup without polluting `Uses`; checkboxes update by `check_id`; every v1 path is byte-compatible.

---

## Task 5 — Deterministic plan gate and qualitative review

**Goal:** Validate the v2 Markdown against the immutable manifest with a deterministic hard gate (non-waivable), replace weighted completeness with qualitative reviewer criteria, fail closed on missing/unparseable review output, and implement the `review_exhausted` operator choices with an audited proceed-at-risk waiver.

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/coverage-contract/coverageValidator.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/reviewRubrics.mjs` (replace `coverage_completeness` with `iteration_execution_quality` + `mode_projection_quality`; keep weights summing to 100)
- Modify: `skills/qa-browser-test/scripts/lib/reviewPromptBuilder.mjs` (inject source declarations + manifest as ground truth)
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs` `runReview` @695 (run the deterministic gate first; fail-closed on `parseReviewResult` null; `review_exhausted` choices; audited waiver of qualitative findings only)
- Modify (mirror pairs): `.claude/agents/{qa-test-planner,qa-reviewer}.agent.md` + `.github/agents/…`
- Tests: `scripts/test/coverage-contract/coverageValidator.test.mjs`, `scripts/test/reviewRubrics.test.mjs` (extend), `scripts/test/reviewExhaustion.test.mjs`, agent-clause tests

**Interfaces:**
- Consumes: manifest (Task 3), v2 projection + parser (Task 4).
- Produces (consumed by Tasks 6, 8):
  - `validateProjection(manifest, parsedTestProgress, parsedSourcePlan) -> { ok, violations: Array<{ kind: 'missing_unit'|'missing_check'|'wrong_fixture'|'bad_dependency'|'count_mismatch'|'unresolved_oracle'|'projection_parity', detail }> }` — deterministic, exhaustive, non-waivable when `ok:false`.
  - review rubric set with `iteration_execution_quality` and `mode_projection_quality`; `scoreReview` weights still sum to 100.
  - waiver record `{ operator, timestamp, findings[], manifest_hash, review_hash }` persisted when proceed-at-risk is chosen.

- [ ] **Step 1: Write the failing test (gate)** — `scripts/test/coverage-contract/coverageValidator.test.mjs`: a projection missing one manifest `check_id` → `{ok:false, violations:[{kind:'missing_check',...}]}`; a wrong fixture name → `wrong_fixture`; exact-match projection → `{ok:true, violations:[]}`. Run → FAIL.
- [ ] **Step 2: Implement `coverageValidator.mjs`** — compare manifest units/checks/fixtures/deps/counts against `parseTestProgress` v2 output; collect violations via `flatMap`. Pure. Run → PASS.
- [ ] **Step 3: Write the failing test (rubrics)** — `scripts/test/reviewRubrics.test.mjs`: `buildRubrics()` includes `iteration_execution_quality` and `mode_projection_quality`, does NOT include `coverage_completeness`, and the weights sum to exactly 100. Run → FAIL.
- [ ] **Step 4: Implement rubric change** — edit `RUBRICS` in `reviewRubrics.mjs` (drop `coverage_completeness`, add the two qualitative criteria, rebalance weights to sum 100). Run → PASS.
- [ ] **Step 5: Write the failing test (fail-closed + exhaustion)** — `scripts/test/reviewExhaustion.test.mjs`: (a) `parseReviewResult('no json here')` is `null` and the review handler treats null as ERROR, not PASS; (b) after 3 failed rewrite rounds a non-interactive run STOPS (no auto-proceed); (c) a deterministic gate violation is never waivable even with proceed-at-risk; (d) proceed-at-risk records a waiver with `manifest_hash`+`review_hash`. Prefer a subprocess smoke test (`spawnSync(process.execPath, ['scripts/lib/runStage.mjs', ...])` on a temp run dir) so the main guard executes; unit-test the pure decision helper directly where possible. Run → FAIL.
- [ ] **Step 6: Implement the review-loop change** — in `runReview` (@695): call `validateProjection` first and fail closed (non-waivable) on `ok:false`; treat `parseReviewResult(...) === null` as an error (currently it silently continues); replace the `iteration >= 3` auto-proceed (@714) with the `review_exhausted` operator prompt (another 3-round batch / proceed-at-risk / stop), non-interactive → stop; persist the waiver record. Inject manifest + source declarations via `reviewPromptBuilder`. Run → PASS.
- [ ] **Step 7: Mirror agents (failing test first)** — clause tests for `qa-test-planner` and `qa-reviewer` (byte-identical mirror + v2 clauses: reviewer judges only qualitative quality, planner cannot originate/rename contract entries). Run → FAIL → add identical clauses to `.claude` + `.github` copies → PASS.
- [ ] **Step 8: Refactor + NUL gate + commit** — `git commit -m "feat(qa-browser-test): deterministic coverage gate + qualitative review + audited exhaustion (Task 5)"`

**Per-task verification:** `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/coverageValidator.test.mjs skills/qa-browser-test/scripts/test/reviewRubrics.test.mjs skills/qa-browser-test/scripts/test/reviewExhaustion.test.mjs` green; deterministic violation is non-waivable; unparseable review is an error.

**Done-when:** structural completeness is a deterministic hard gate; the LLM reviewer scores only qualitative criteria (weights sum 100); missing/unparseable review output errors; review exhaustion offers three choices (non-interactive stops); proceed-at-risk waives only qualitative findings and records hashes.

---

## Task 6 — Check journal, evidence, and result schema

**Goal:** Add an append-only, attempt/generation-fenced per-unit check journal and an atomic mark-check boundary; extend `result.json` with `check_results[]`, fixture/contract fingerprints, coverage depth, and artifact evidence (preserving aggregate `steps_total`/`steps_pass` for v1 readers); enforce evidence sufficiency/redaction before terminal transitions; and implement fingerprint-gated resume, invalidation, order-dependent unit replay, and typed retry classification.

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/coverage-contract/checkJournal.mjs`, `skills/qa-browser-test/scripts/lib/coverage-contract/checkResult.mjs`, `skills/qa-browser-test/scripts/lib/coverage-contract/retryClassifier.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs` (emit per-check results; fingerprint-gated resume; `resume_scope: unit` replay)
- Modify: `skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs` (atomic mark-check commit boundary, reusing its commit pattern @20)
- Modify: `skills/qa-browser-test/scripts/lib/showStatus.mjs` (surface check statuses in `--json`)
- Reuse: existing evidence redaction (do NOT reimplement — locate and reuse the redaction helper used by product-defect evidence; wire it as the pre-terminal guard)
- Tests: `scripts/test/coverage-contract/{checkJournal,checkResult,retryClassifier}.test.mjs`, `scripts/test/scenarioRunnerV2.test.mjs` + a subprocess smoke test

**Interfaces:**
- Consumes: manifest check IDs (Task 3); check-id reconcile (Task 4).
- Produces (consumed by Tasks 7, 8):
  - `appendCheckEvent(journal, { check_id, status, attempt, generation, evidence }) -> journal'` — append-only; statuses `pending | in_progress | pass | fail | blocked | flaky | invalidated | conditional`; attempt/generation-fenced (a stale generation append is rejected).
  - `deriveCheckResults(journal, manifest) -> check_results[]` for `result.json`, plus fixture/contract/env/build fingerprints and `coverage_depth`; aggregate `steps_total`/`steps_pass` preserved.
  - `classifyRetry(error) -> 'transient'|'assertion'` and caps: transient ≤2 immediate retries after the initial attempt; assertion → 1 clean-baseline confirmation then stays `fail`/`flaky`; total dispatch cap = 3 (`MAX_SPAWN_ATTEMPTS`).
  - `canCarryForwardCheck(prev, cur) -> boolean` (true only when check/fixture/env/build/contract fingerprints match; order-dependent units declare `resume_scope: unit` and replay fully).

- [ ] **Step 1: Write the failing test (journal)** — `checkJournal.test.mjs`: appends are ordered and immutable; a value `fail` is non-blocking (later checks may still run); a shared setup `fail` blocks remaining checks; an append with a stale `generation` is rejected. Run → FAIL → implement `checkJournal.mjs` → PASS.
- [ ] **Step 2: Write the failing test (result schema)** — `checkResult.test.mjs`: `deriveCheckResults` yields one entry per manifest check with its terminal status + evidence pointer; `result.json` still carries `steps_total`/`steps_pass` for v1 readers; `coverage_depth` present. Run → FAIL → implement `checkResult.mjs` → PASS.
- [ ] **Step 3: Write the failing test (retry)** — `retryClassifier.test.mjs`: a transient automation error classifies `transient` (≤2 immediate retries); an assertion mismatch classifies `assertion` (1 clean-baseline confirmation, stays `fail`/`flaky`, never silently `pass`); total attempts never exceed 3. Run → FAIL → implement `retryClassifier.mjs` → PASS.
- [ ] **Step 4: Write the failing test (resume)** — `scenarioRunnerV2.test.mjs`: redispatch resumes at the first incomplete check; a passed check carries forward only under matching fingerprints; a fingerprint change invalidates it; an order-dependent unit (`resume_scope: unit`) replays fully. Run → FAIL.
- [ ] **Step 5: Implement scenarioRunner + atomic mark-check** — wire journal emission, fingerprint-gated resume, and the atomic mark-check commit boundary (extend `atomicUnitCommit.mjs`); enforce redaction before any terminal transition (reuse the existing redaction helper). Run → PASS.
- [ ] **Step 6: Subprocess smoke test** — `spawnSync(process.execPath, [...])` exercising a mark-check commit against a temp run dir to prove the CLI boundary and journal file are written. Run → PASS.
- [ ] **Step 7: Refactor + NUL gate + commit** — `git commit -m "feat(qa-browser-test): check journal, check_results schema, typed retry + fingerprint resume (Task 6)"`

**Per-task verification:** `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/checkJournal.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/checkResult.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/retryClassifier.test.mjs skills/qa-browser-test/scripts/test/scenarioRunnerV2.test.mjs` green.

**Done-when:** granular per-check progress lives in an attempt-fenced append-only journal; value failures are non-blocking, setup failures block; terminal checks require redacted evidence; `result.json` gains `check_results[]`+fingerprints+depth while keeping aggregate counts; resume reuses passes only under matching fingerprints and replays order-dependent units.

---

## Task 7 — Scheduler: artifact readiness, parity batching, and expansion

**Goal:** Emit/consume `artifact_ready` with a scratch fingerprint; gate `requires_artifact` and `requires_pass` independently; run master checks sequentially within shared units (value parallelism only with explicit fixture isolation); batch compatible secondary canaries by fixture group without merging identities; and activate matching secondary diagnostics after master failure and full group expansion after secondary failure/flakiness — retaining the five-lane default/cap and three-total-dispatch retry cap.

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/coverage-contract/scheduler.mjs` (typed-dependency eligibility + parity batching + expansion, pure)
- Create: `skills/qa-browser-test/scripts/lib/coverage-contract/scratchLifecycle.mjs` (scratch clone/fingerprint/cleanup-after-terminal, pure decisions; I/O at the edge in runStage)
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs` (replace/extend the `depends_on`-pass-only gate @1395 with typed-dependency eligibility; wire expansion)
- Modify: `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs` (`buildScenarioBatchManifest` @337 groups compatible secondary canaries by fixture group without merging IDs)
- Modify: `skills/qa-browser-test/scripts/lib/eventsLogger.mjs` (emit/consume `artifact_ready` with scratch fingerprint)
- Tests: `scripts/test/coverage-contract/scheduler.test.mjs`, `scripts/test/coverage-contract/scratchLifecycle.test.mjs`, extend `scripts/test/scenarioRunner*.test.mjs`

**Interfaces:**
- Consumes: manifest fixture groups + typed dependencies (Task 3); journal statuses (Task 6).
- Produces (consumed by Task 8):
  - `isUnitEligible(unit, journalStatuses, events) -> boolean` — `requires_artifact` satisfied by an `artifact_ready` event with the expected scratch fingerprint (even if a later authoring value assertion failed); `requires_pass` requires producer full pass.
  - `batchSecondaryCanaries(groups, laneCount) -> waveRequests[]` — batches compatible canaries sharing surface/mode/fixture/readiness/scratch-safety; each manifest-owned check/unit still reported independently (no merged identity).
  - `activateAfterFailure(manifest, failedCheck) -> checkIds[]` — master-value failure → matching secondary diagnostic; secondary-canary failure/flaky → full fixture-group conditional set.

- [ ] **Step 1: Write the failing test (typed deps)** — `scheduler.test.mjs`: a consumption unit with `requires_artifact` becomes eligible once an `artifact_ready` event with the matching scratch fingerprint exists, even though the producer's later value check `fail`ed; a `requires_pass` edge stays blocked until producer full pass; a missing/mismatched fingerprint keeps it blocked. Run → FAIL → implement `isUnitEligible` → PASS.
- [ ] **Step 2: Write the failing test (batching)** — canaries across three fixture groups batch into ≤5 lane requests, each request keeping distinct `execution_unit_id`s/journals (assert no ID merge). Run → FAIL → implement `batchSecondaryCanaries` (extend `buildScenarioBatchManifest`) → PASS.
- [ ] **Step 3: Write the failing test (expansion)** — a failed secondary canary → `activateAfterFailure` returns its whole group's conditional check IDs; a failed master value → returns the matching secondary diagnostic check ID; that diagnostic's failure → full group. Run → FAIL → implement → PASS.
- [ ] **Step 4: Write the failing test (scratch)** — `scratchLifecycle.test.mjs`: master checks within a shared unit are serialized; value parallelism is allowed only when the manifest proves isolated snapshots/scratch; cleanup happens only after the chain is terminal (evidence retained). Run → FAIL → implement `scratchLifecycle.mjs` → PASS.
- [ ] **Step 5: Wire into runStage** — replace the `depends_on`-pass gate @1395 with typed-dependency eligibility (keeping the 5-lane cap via `resolveLaneCount` and the 3-total-dispatch cap `MAX_SPAWN_ATTEMPTS`); emit `artifact_ready` on producer save. Add a runStage-level test (temp dir) proving `artifact_ready` unblocks a consumer. Run → PASS.
- [ ] **Step 6: Refactor + NUL gate + commit** — `git commit -m "feat(qa-browser-test): typed-dependency scheduler, parity batching, failure expansion (Task 7)"`

**Per-task verification:** `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/scheduler.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/scratchLifecycle.test.mjs` green; lane cap stays 5, dispatch cap stays 3.

**Done-when:** `requires_artifact` and `requires_pass` gate independently; secondary canaries batch by fixture group without merging identity; failure automatically widens diagnostics/expands groups; master checks serialize within shared units; five-lane and three-dispatch caps preserved.

---

## Task 8 — Three-level progress and final reporting

**Goal:** Report the three denominators (source scenarios, logical units, checks) plus dispatch batches, setup steps, full master checks, parity canaries, conditional/activated checks, and evidence-backed statuses; implement strict status aggregation including `pass_with_parity`, `partial`, unsupported coverage, scoped filters, and review-waived qualification; and link evidence per dimension/value in the final/repro/status reports.

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/showStatus.mjs` (three-level counts + check statuses)
- Create: `skills/qa-browser-test/scripts/lib/coverage-contract/statusAggregate.mjs` (pure precedence + `pass_with_parity` logic)
- Modify: `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs` and `skills/qa-browser-test/scripts/lib/reproReportBuilder.mjs` (link evidence per dimension/value)
- Modify: `skills/qa-browser-test/scripts/lib/workflowState.mjs` if a status enum value must be added (`pass_with_parity`)
- Modify: `skills/qa-browser-test/templates/test_progress.md` / report templates as needed
- Tests: `scripts/test/coverage-contract/statusAggregate.test.mjs`, extend `scripts/test/showStatus.test.mjs`, `scripts/test/finalReportBuilder.test.mjs`, `scripts/test/reproReportBuilder.test.mjs`

**Interfaces:**
- Consumes: manifest (Task 3), check journal/results (Task 6), activation (Task 7).
- Produces:
  - `aggregateStatus(manifest, checkResults) -> { status: 'fail'|'blocked'|'partial'|'pass_with_parity'|'pass', counts: {...}, review_waived: boolean }`. Precedence `fail > blocked > partial > pass_with_parity > pass`. Plain `pass` requires exhaustive required browser coverage; `pass_with_parity` = exhaustive master + all required secondary canaries pass; any required unsupported unit or explicit filter → `partial`; a review waiver stays a visible qualification.

- [ ] **Step 1: Write the failing test (aggregate)** — `statusAggregate.test.mjs`: exhaustive master + all required canaries pass → `pass_with_parity`; a required unsupported unit present → `partial`; any check `fail` → `fail` (precedence beats parity); a review waiver sets `review_waived: true` without changing the base status. Run → FAIL → implement `statusAggregate.mjs` → PASS.
- [ ] **Step 2: Write the failing test (status render)** — `showStatus.test.mjs`: `--json` output separately reports `source_scenarios`, `browser_units`, `unsupported_units`, `setup_steps`, `master_checks`, `parity_canaries`, `conditional_activated`, and per-check statuses. Run → FAIL → extend `showStatus.mjs` → PASS.
- [ ] **Step 3: Write the failing test (reports)** — `finalReportBuilder.test.mjs` / `reproReportBuilder.test.mjs`: the report prompt/section links evidence per dimension/value (each check's evidence pointer appears against its `(dimension, value)`); `pass_with_parity` and `partial` render distinctly from `pass`. Run → FAIL → implement → PASS.
- [ ] **Step 4: Refactor + NUL gate + commit** — `git commit -m "feat(qa-browser-test): three-level reporting + strict status aggregation with pass_with_parity (Task 8)"`

**Per-task verification:** `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/statusAggregate.test.mjs skills/qa-browser-test/scripts/test/showStatus.test.mjs skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs skills/qa-browser-test/scripts/test/reproReportBuilder.test.mjs` green.

**Done-when:** reports separately count source/units/checks/canaries/conditional-activated with evidence per value; `pass_with_parity`, `partial`, and unsupported coverage aggregate under the fixed precedence; review waiver remains visible.

---

## Task 9 — Agent mirrors, SKILL.md, glossary, and operator UX

**Goal:** Update the planner, reviewer, and executor agents in both `.claude/agents/` and `.github/agents/` with identical v2 clauses; update `skills/qa-browser-test/SKILL.md` (stage table, retry/resume, status, unsupported, review-exhaustion); and pin clause parity with agent-contract tests. (The `qa-dep-classifier` agent was mirrored in Task 2 and reviewer/planner clauses added in Task 5 — this task consolidates and completes the executor agent and SKILL.md, and adds the parity tests that were not already added.)

**Files:**
- Modify (mirror pairs, byte-identical): `.claude/agents/qa-scenario-executor.agent.md` + `.github/agents/qa-scenario-executor.agent.md` (v2: reports each manifest-owned check independently; per-check evidence; typed retry semantics; never marks unsupported units pass)
- Verify/extend: `.claude/agents/{qa-test-planner,qa-reviewer,qa-dep-classifier}.agent.md` + `.github/…` carry the v2 clauses added in Tasks 2/5
- Modify: `skills/qa-browser-test/SKILL.md` (stage table, `coverage_contract_version`, unsupported-vs-manual, review exhaustion, `pass_with_parity`)
- Tests: `scripts/test/agentScenarioExecutorV2Clause.test.mjs` (+ ensure Task 2/5 clause tests exist for the other agents), `scripts/test/skillMdV2.test.mjs`

**Interfaces:** none (documentation/contract parity only).

- [ ] **Step 1: Write the failing test (executor mirror)** — `agentScenarioExecutorV2Clause.test.mjs` (model on `agentTestPlannerManualExecutionClause.test.mjs`): `.claude` and `.github` `qa-scenario-executor.agent.md` are byte-identical AND both contain a `## Coverage contract v2` section mentioning per-check reporting, `check_id`, and "unsupported" units never marked pass. Run → FAIL.
- [ ] **Step 2: Implement executor clause** — add the identical v2 section to both executor agent files. Run → PASS.
- [ ] **Step 3: Write the failing test (SKILL.md)** — `skillMdV2.test.mjs`: `SKILL.md` mentions `coverage_contract_version`, "Unsupported execution unit", "pass_with_parity", and the review-exhaustion three-choice behavior. Run → FAIL.
- [ ] **Step 4: Implement SKILL.md updates** — update the stage table and the retry/resume/status/unsupported/review-exhaustion prose. Run → PASS.
- [ ] **Step 5: Consolidate parity tests** — confirm the Task-2 (`qa-dep-classifier`) and Task-5 (`qa-test-planner`, `qa-reviewer`) clause tests exist and are green; add any missing byte-identical-mirror assertion.
- [ ] **Step 6: NUL gate + commit** — `git commit -m "docs(qa-browser-test): v2 agent mirrors + SKILL.md + clause parity tests (Task 9)"`

**Per-task verification:** `npx vitest run skills/qa-browser-test/scripts/test/agentScenarioExecutorV2Clause.test.mjs skills/qa-browser-test/scripts/test/skillMdV2.test.mjs` green; all four agent mirror pairs assert byte-identical.

**Done-when:** planner/reviewer/executor/dep-classifier agents carry identical v2 clauses in both `.claude` and `.github`; SKILL.md documents the v2 stage semantics; agent-contract tests pin the parity.

---

## Task 10 — End-to-end fixtures and real-plan smoke

**Goal:** Prove the whole pipeline on an inline fixture and, guarded, on the real BCIN-8337/BCIN-8171 plans — source parse → fixture binding → immutable manifest → planner projection → hard gate → review → journal → result/reconcile/report — including canary pass, canary-triggered full expansion, master-failure targeted diagnostics, retry/resume after Date passes and String crashes, review exhaustion choices, and v1 isolation.

**Files:**
- Create: `skills/qa-browser-test/scripts/test/fixtures/coverage-contract-v2/inline_qa_plan.md` (authoring+consumption; multiple browser surfaces; one non-browser row; a duplicate declaration; a reusable object covering `Date; String; Char`; a typed artifact dependency), plus a matching `objects_to_create.json` fixture with `covers_iterates` + bindings
- Create: `skills/qa-browser-test/scripts/test/coverageContractE2E.test.mjs`
- Create: `skills/qa-browser-test/scripts/test/coverageContractRealPlanSmoke.test.mjs` (guarded: `existsSync` skip when the real plan artifacts are absent)

**Interfaces:** none new — this task only composes Tasks 1–9.

- [ ] **Step 1: Write the failing e2e test** — `coverageContractE2E.test.mjs` drives, against a temp run dir: `parseQaPlan` → `validateFixtureCoverage` (ok) → `buildManifest`/`freezeManifest` → v2 projection → `validateProjection` (ok) → seed a check journal where `Date` passes and `String` crashes → assert (a) `Date` is journaled/ticked independently by `check_id`; (b) redispatch resumes from `String` preserving `Date` only under an unchanged fingerprint; (c) a secondary-canary failure activates its fixture group; (d) a master-value failure activates the matching secondary diagnostic; (e) `aggregateStatus` returns `pass_with_parity` on the clean path and `fail` when a check fails; (f) a v1 fixture (no `Iterates:`) never produces a v2 manifest and reconciles on the v1 path. Run → FAIL.
- [ ] **Step 2: Make it pass** — fix any integration gaps surfaced (do not weaken assertions; if a real defect appears in Tasks 1–9 code, fix it there). Run → PASS.
- [ ] **Step 3: Write the guarded real-plan smoke** — `coverageContractRealPlanSmoke.test.mjs`: `it.skipIf(!existsSync(planPath))` for each of `output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md` and `output/qa-plan-orchestrator/BCIN-8171/qa_plan_final.md`; when present, assert the numeric manifest pins in the Whole-feature verification section below. (These artifacts are ABSENT at HEAD in this worktree — the test must SKIP cleanly, not fail.) Run → PASS (skipped when absent).
- [ ] **Step 4: Full skill suite + repo suite** — `npx vitest run skills/qa-browser-test` then `npm test`. Both green.
- [ ] **Step 5: NUL gate all fixtures + commit** — `git commit -m "test(qa-browser-test): v2 coverage-contract e2e + guarded real-plan smoke (Task 10)"`

**Per-task verification:** `npx vitest run skills/qa-browser-test/scripts/test/coverageContractE2E.test.mjs skills/qa-browser-test/scripts/test/coverageContractRealPlanSmoke.test.mjs` green (real-plan cases skip when artifacts absent).

**Done-when:** the inline e2e proves the full v2 chain and all named failure/resume/expansion/exhaustion behaviors; the real-plan smoke asserts the numeric pins when artifacts exist and skips cleanly otherwise; v1 isolation is demonstrated.

---

## Whole-feature verification (reproduces the approved spec's Verification pins 1–10)

Run from the repository root.

1. **Skill suite green** — `npx vitest run skills/qa-browser-test`.
   (Spec wrote `cd skills/qa-browser-test && npm test`; that is NOT runnable — there is no `package.json` under the skill. This command is the faithful equivalent. See Flags for human.)
2. **Repo regression green** — `npm test` (runs `vitest run` + bats + cleanup).
3. **BCIN-8337 manifest pins (guarded — artifact currently absent at HEAD):** with `output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md` present, `buildManifest` asserts: 77 source scenarios; 244 browser execution units + 3 unsupported units; 48 declaring scenarios and 54 exact deduplicated dimension/value members; 143 master-mode + 101 secondary-mode logical browser units under the default policy; every master unit/value has an exact fixture binding and `check_id`; the secondary canary count is derived only after validated fixture grouping (never estimated from source count). Command: `npx vitest run skills/qa-browser-test/scripts/test/coverageContractRealPlanSmoke.test.mjs`.
4. **BCIN-8171 manifest pins (guarded):** with the BCIN-8171 plan present, assert: 59 source scenarios; 62 browser + 5 unsupported logical units; 20 declaring scenarios (22 declaration lines), 73 raw members and 70 exact deduplicated members; duplicate-declaration warnings do NOT duplicate checks. Same command as pin 3.
5. **Granular progress pin:** `coverageContractE2E.test.mjs` proves `Date` PASS is journaled/ticked independently by `check_id`; a crash during `String` redispatches from `String` and preserves `Date` only under an unchanged fingerprint.
6. **Failure pins:** e2e proves a value failure continues remaining checks; a setup failure blocks them; a canary failure activates its fixture group; a master failure activates matching secondary diagnostics.
7. **Review pins:** `reviewExhaustion.test.mjs` proves a structural defect is non-waivable; the qualitative quota prompts three choices; non-interactive exhaustion stops; waiver hashes are persisted.
8. **Compatibility pins:** a representative v1 `test_progress.md` parses/reconciles byte-identically (`parseTestProgress.test.mjs` regression); no v2 result is merged into a v1 run (`coverageContractE2E.test.mjs` v1-isolation case).
9. **Repo hygiene:** `git diff --check` clean, and every referenced repository file path exists (the e2e/smoke tests reference only real paths).
10. **NUL-byte gate on every authored file:** for each new/edited file `f`, `tr -cd '\000' < f | wc -c` → `0`. One-liner: `for f in $(git diff --name-only origin/main...HEAD); do [ -f "$f" ] && n=$(tr -cd '\000' < "$f" | wc -c); [ "$n" -ne 0 ] && echo "NUL in $f"; done; echo done`.

---

## Flags for human (non-blocking — locked decisions kept as-is)

1. **Verification pin 1 command is not runnable as written.** The spec's `cd skills/qa-browser-test && npm test` cannot run — there is no `package.json` (and no `test` script) under `skills/qa-browser-test`; the repo runs vitest from the root. This plan uses `npx vitest run skills/qa-browser-test` (skill-scoped) and `npm test` (repo-wide) as the faithful equivalents. The locked pin text is preserved above; only the executable command was substituted. Consider correcting the spec/ADR verification line in a follow-up.
2. **Real-plan smoke artifacts are absent at HEAD in this worktree.** `output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md` and `output/qa-plan-orchestrator/BCIN-8171/qa_plan_final.md` do not exist in this checkout (though MEMORY notes prior regen runs produced BCIN-8337 numbers). The spec already says "when artifacts exist", so pins 3–4 are guarded (`it.skipIf`). If the human wants pins 3–4 to actually execute, the BCIN plans must be regenerated/placed at those paths before Task 10; otherwise the numeric manifest assertions (77/244/3/48/54/143/101 and 59/62/5/20/22/73/70) remain unexercised by CI.
3. **Stage-number vocabulary differs between the spec and the code.** The spec's task prose says "Stage 2" (dep classification), "Stage 3" (planner), "Stage 5" (review), "Stage 6" (execution). The runtime `STAGE_ORDER` enum (`workflowState.mjs:21`) and `SKILL.md`'s human stage table use different ordinals (e.g. object creation is "Stage 5" there; execution is `execution`/"Stage 6"). This plan anchors each task to the actual handler function names (`runDependencyClassification`, `runTestPlan`, `runReview`, execution/scheduler paths) to avoid ambiguity. No decision changed — flagging so an implementer does not "fix" a perceived numbering mismatch.
4. **`matrixExpansion.mjs` still emits `execution: 'manual'`.** ADR 0024 renames non-browser rows from "manual execution" to "Unsupported execution unit". This plan keeps `matrixExpansion.mjs` lenient (its `'manual'` label unchanged) and relabels to "unsupported" at the v2 projection/manifest layer (Tasks 3, 4, 8), leaving the v1 Manual Execution section byte-identical. If the human prefers renaming the primitive label itself, that is a larger v1-affecting change and is intentionally out of scope here.
