# QA Plan Orchestrator Production-Module Decomposition Plan

**Date:** 2026-07-19  
**Status:** Approved, blocked on drift-remediation completion  
**Scope:** Decompose all `qa-plan-orchestrator` production modules exceeding 200 lines and functions exceeding 50 lines  
**Prerequisite:** `docs/2026-07-19-qa-plan-orchestrator-drift-remediation/plan.md` completed with all gates green

## Objective

Bring every `qa-plan-orchestrator` production module below 200 lines and every production function below 50 lines while preserving public imports, CLI behavior, state transitions, artifact bytes, prompts, validation decisions, error codes, and side-effect ordering.

This is a structural refactor only. Any behavioral defect discovered during extraction is recorded separately and fixed in a dedicated TDD change after the affected extraction is stable.

## Why This Is Separate

The drift-remediation plan first establishes deterministic tests and authoritative contracts. Beginning a large refactor while root tests depend on mutable catalogs and output artifacts would make failures impossible to classify. This plan therefore starts from a reproducible green baseline and treats that baseline as its compatibility oracle.

## Baseline Inventory

The original audit counted 34 oversized non-test modules under `scripts/lib`. A scope-complete scan of
`skills/qa-plan-orchestrator/scripts/**/*.mjs` also includes the top-level production eval runner and
capability canary, producing 36 planning-time oversized-module items. The regenerated inventory in Workstream 0 is the
authority; acceptance never relies on a fixed historical count.

Production scope means every `.mjs` file under `skills/qa-plan-orchestrator/scripts/`, recursively, except:

- `scripts/test/**` and `*.test.mjs`;
- committed test fixtures;
- generated outputs;
- `node_modules`;
- benchmark-only code outside `scripts/` (covered by its own benchmark gates).

The largest/highest-risk modules include:

| Domain | Representative modules | Current scale |
| --- | --- | ---: |
| Central orchestration | `runPhase.mjs`, `refine.mjs` | 2,935 / 1,012 |
| Validation | `qaPlanValidators.mjs`, `contextRules.mjs` | 2,704 / 483 |
| Prompt/workflow | `promptBuilders.mjs`, `workflowState.mjs` | 971 / 893 |
| Capability evidence | `capabilityFetchRunner.mjs`, `ensureCapabilityEvidence.mjs`, `capabilityHttpFetch.mjs` | 555 / 449 / 352 |
| Phase drivers | `phase4aShards.mjs`, `runPhase2_5.mjs`, `runPhase4_5.mjs` | 501 / 446 / 337 |
| Spine/sibling | `spineCompletenessContract.mjs`, `spineResolverInputs.mjs`, `sibling/ranker.mjs` | 335 / 323 / 324 |
| Top-level production entrypoints | `run-eval-orchestrator.mjs`, `canary-capability-fetch.mjs` | 723 / 218 |
| Supporting production | fixture generation, runtime env, finalization, metadata, notification, XMind | 202–379 |

The first implementation task must regenerate and commit the exact complete inventory. From it, derive a
**violation set** containing only modules over 200 lines or containing at least one function over 50 lines.
Assign every violation-set item to exactly one batch and fail if any violation is unassigned. Compliant
inventory items remain visible for dependency analysis but are neither grandfathered nor required to be
decomposed. Planning-time counts are not permanent acceptance criteria.

## Architectural Target

### Composition entrypoints

`runPhase.mjs`, `refine.mjs`, `runPhase2_5.mjs`, and `runPhase4_5.mjs` become thin composition roots. They may:

- resolve dependencies;
- call pure domain services;
- perform explicit I/O at named boundaries;
- translate typed results into process output or exit behavior.

They must not retain large parsers, validators, renderers, or state transformations.

### Pure domain modules

Pure modules accept complete data through parameters and return new values. They do not read environment variables, clocks, files, process state, or network resources and do not log.

Target domains include:

- phase routing and transition decisions;
- QA-plan parsing and validation contracts;
- spine validation/accounting;
- capability evidence classification and receipt validation;
- prompt-section rendering;
- fixture and metadata transformation;
- sibling ranking and provenance decisions.

### I/O adapters

Filesystem, network, spawning, process/env, and time access remain isolated in small adapters. Entry points pass these adapters as dependencies where tests need control.

### Compatibility facades

Existing module paths and named exports remain available while consumers migrate. The original file should re-export extracted functions or compose them. Remove a facade only after `rg` proves no consumer needs it and a compatibility test demonstrates the removal is safe.

## Non-Negotiable Constraints

- TDD for every extraction.
- No behavior changes mixed into structural commits.
- No mutation of function arguments or shared module state.
- No mutable-state classes.
- No new duplicated clients, env loading, output resolution, or notification code.
- Production modules must end at 200 lines or fewer.
- Production functions must end at 50 lines or fewer.
- Prompt and final-plan byte snapshots remain stable unless a separate approved behavior change explicitly supersedes them.
- No GitHub Actions workflow changes.

## Workstream 0 — Establish the Refactor Ratchet

### 0.1 Regenerate the inventory

Create a machine-readable baseline listing every production `.mjs` file under `skills/qa-plan-orchestrator/scripts/` with:

- line count;
- exported symbols;
- direct internal imports;
- broad side-effect category (`pure`, `filesystem`, `network`, `spawn`, `process/env`, `mixed`);
- functions exceeding 50 lines.

Exclude tests, fixtures, generated files, and `node_modules`.

### 0.2 Add size guards (RED, then ratchet)

Add a repository test and checker that:

- fails any new production module above 200 lines;
- fails growth of an existing oversized module;
- removes a module from the grandfathered baseline as soon as it reaches compliance;
- fails if a compliant module regresses;
- performs function-size measurement using a real JavaScript AST, not brace-count heuristics.

If an AST dependency is required, add it as an explicit development dependency after resolving its
official library ID and fetching its current documentation through the required `ctx7` CLI flow. Do
not rely on a transitive parser dependency that happens to be present in `node_modules`.

The final state has an empty oversized-module/function baseline and enforces the hard limits directly.

Define the AST metric in the checker contract before implementation:

- module lines are physical source lines, including comments and imports, excluding only the final trailing newline;
- function span runs from the first line of its declaration/signature through the closing body line;
- multiline signatures, callbacks, arrow functions, object methods, and nested functions are measured independently;
- comments inside a function count toward its span because they contribute to local comprehension cost;
- generated files and test fixtures are excluded by the production-scope rules above.

#### Size-checker contract (binding)

The checker is itself built test-first. Before it measures any production file, RED tests must pin
each of the following:

- **Line counting.** A file with no final newline and the same file with a final newline report the
  identical module line count. CRLF line endings count the same as LF. A leading `#!` shebang counts
  as a physical line and does not break parsing.
- **Function spans.** Multiline signatures (span starts at the first signature line, not the line
  with the opening brace); callbacks passed as arguments; arrow functions, including
  expression-bodied and nested arrows; object-literal methods; class methods; getters and setters;
  `async` functions; generator functions and `async` generators; and functions nested inside other
  functions — each measured independently, with the nested function's span counted for itself and
  also included in its enclosing function's span.
- **Comments.** Leading and interior comments inside a function body count toward its span. A
  comment block between two functions belongs to neither.
- **Scope.** Excluded paths (`scripts/test/**`, `*.test.mjs`, fixtures, generated files,
  `node_modules`) are not measured, and a deliberately oversized file placed in an excluded path
  produces no violation.
- **Fail closed.** A parse failure on an in-scope production file is a **hard error**, never a
  silent skip and never a zero-violation result. The checker exits non-zero and names the file and
  the parser diagnostic.

### 0.3 Add the dependency-graph ratchet (RED, then ratchet)

Dependency protection belongs here, not in the final cleanup batch. Waiting until Batch 9 to look
for cycles means discovering them after nine batches of extractions have already built on them.

Add an AST-based import-graph checker, built test-first, that:

- resolves the import graph across every production `.mjs` file in scope;
- detects **static** `import`/`export … from` specifiers, bare and side-effect-only imports,
  **re-exports** (`export * from`, `export { x } from`), and **relative dynamic** `import('./…')`
  calls with a literal specifier;
- reports every import cycle;
- reports every reverse dependency from a domain module to a composition entrypoint
  (`runPhase.mjs`, `refine.mjs`, `runPhase2_5.mjs`, `runPhase4_5.mjs`, and the top-level CLI roots);
- fails closed on a parse error, exactly as the size checker does.

Capture the current graph as a committed baseline. After **every** extraction, the checker must fail
on any **new** cycle and any **new** domain-to-entrypoint reverse dependency relative to that
baseline. Pre-existing entries in the baseline are allowed only until the batch that owns them
removes them; the baseline shrinks and never grows.

A dynamic `import()` with a non-literal specifier cannot be resolved statically. The checker records
it as an unresolvable edge and reports it, so it cannot be used to smuggle a cycle past the ratchet.

### 0.4 Capture compatibility baselines

Before extracting code, run and record:

- root and QPO tests;
- prompt byte snapshots;
- plan/XMind golden conversions;
- offline capability and sibling evaluations;
- public export inventories for oversized modules.
- an exit-code/result matrix for every affected CLI/composition root;
- observable I/O-order traces for spawn, resume, halt, validation failure, and successful commit paths.

The I/O traces should use injected adapters that append typed events such as `read`, `spawn`, `validate`,
`archive`, `write`, `notify`, and `exit` to an in-memory list. They must not depend on filesystem timestamp
ordering. Each composition-root extraction must keep its relevant event trace unchanged.

## Batch Strategy

Each batch follows the same cycle:

1. Select one cohesive responsibility and list its inputs, outputs, and dependencies.
2. Add characterization tests around current behavior and public exports.
3. Add the focused new-module test and confirm RED.
4. Extract the smallest coherent unit.
5. Keep the source file as a compatibility facade or composition root.
6. Run targeted tests, the QPO suite, and relevant offline evaluations.
7. Update the size baseline and dependency inventory.
8. Commit the extraction separately.

Do not extract two unrelated domains in one commit.

### Batch acceptance (binding)

A batch may be declared complete only when **every violation assigned to it is compliant** — at most
200 module lines and no function over 50 lines, proven by the size checker against the regenerated
inventory.

There is no "documented reason" escape hatch. A remaining responsibility cannot be waved into a
later batch with prose.

Moving a violation to a different batch is permitted, but only as an explicit, machine-readable
reassignment:

- the violation's entry in the committed assignment file is edited to name its **new receiving
  batch** explicitly;
- that edit lands **in the same commit** as the work that motivated it;
- the assignment file remains total — every violation-set item still maps to exactly one batch, and
  the checker fails if any item is unassigned, assigned twice, or assigned to a batch that has
  already been closed.

A batch whose assigned set still contains a noncompliant item is open, regardless of what any
document says about it.

## Batch 1 — Low-Risk Leaf Modules

Start with modules near the threshold and with narrow responsibility:

- `xmindmarkConverter.mjs`
- `costTrackerHook.mjs`
- `artifactLookup.mjs`
- `capabilityDraftPersistHelpers.mjs`
- `phaseDescriptions/phase4a.mjs`
- `finalPlanSummary.mjs`
- `featureTypeRouting.mjs`
- `evalFixtures.mjs`
- `buildQaPlanFeishuCard.mjs`
- `parityMapStore.mjs`

Typical extraction boundaries:

- pure parsing/normalization;
- schema validation;
- path calculation;
- Markdown/card rendering;
- atomic-write adapters;
- CLI argument parsing separated from execution.

Acceptance: governed by the batch-acceptance rule below.

## Batch 2 — Capability-Evidence Domain

Decompose:

- `capabilityDraftPersist.mjs`
- `capabilityFetchHelpers.mjs`
- `capabilityHttpFetch.mjs`
- `capabilityDiscovery.mjs`
- `ensureCapabilityEvidence.mjs`
- `capabilityFetchRunner.mjs`
- top-level `canary-capability-fetch.mjs`

Target units:

- fetch-enable policy and env parsing;
- URL syntax policy;
- DNS/private-address policy;
- redirect and byte-budget policy;
- Confluence/Tavily/HTTP attempt adapters;
- receipt construction and grounding eligibility;
- prompt-excerpt selection;
- discovery scoring and rejection handling;
- draft adoption/persistence;
- capability-evidence state machine.

The runner remains an I/O composition module. Trust-boundary tests must prove the agent never owns receipt bytes and Tavily remains discovery-only.

Run capability article, acquisition, HTTP, Confluence-summary resume, provenance, and phase-2.5 integration suites after every extraction in this batch.

## Batch 3 — Spine and Validation Contracts

Decompose:

- `spineCompletenessContract.mjs`
- `spineResolverInputs.mjs`
- `finalizeSpineContract.mjs`
- `contextRules.mjs`
- `qaPlanValidators.mjs`
- `sibling/ranker.mjs`

Split validators by the contract they enforce, not by generic helper type. Suggested modules:

- plan grammar and section extraction;
- scenario structure;
- priority and budget;
- context coverage audit;
- journey synthesis;
- coverage preservation;
- spine per-value coverage;
- capability provenance/consumption;
- source accounting;
- sibling provenance;
- final-plan promotion readiness.

`qaPlanValidators.mjs` remains a compatibility export facade until all callers migrate. Avoid a generic `utils.mjs` dumping ground.

Acceptance includes the existing validator snapshots, matrix cases, ADR-0018 grammar pins, and all spine contract tests.

## Batch 4 — Workflow State and Runtime Configuration

Decompose:

- `workflowState.mjs`
- `runtimeEnv.mjs`
- `evalPhaseRunner.mjs`
- `generateFixture.mjs`
- top-level `run-eval-orchestrator.mjs`

Target boundaries:

- immutable state defaults and migrations;
- phase order and phase completion decisions;
- round/attempt accounting;
- run/task serialization adapters;
- environment parsing and validation;
- fixture manifest planning versus filesystem copying;
- eval policy versus subprocess execution.

State serialization must remain byte/schema compatible. Add round-trip fixtures for legacy and current task/run shapes before moving migration logic.

## Batch 5 — Prompt Construction and Phase-4 Drafting

Decompose:

- `promptBuilders.mjs`
- `phase4aShards.mjs`
- `compressEngine.mjs`
- other oversized phase-description modules identified by the regenerated inventory.

Organize prompt code by agent/phase contract. Each renderer receives explicit data and returns text; file discovery and state reads remain outside renderers.

Required proof:

- existing prompt snapshots remain byte-identical;
- shard planning and assembly remain deterministic;
- no builder reads `process.env` directly;
- duplicate/collision behavior remains unchanged.

## Batch 6 — Phase Drivers

### 6.0 Prerequisite — extract draft-path resolution to a leaf module

`runPhase4_5.mjs` currently statically imports `resolvePreviousDraftPath` from `runPhase.mjs`, the
central dispatcher. That is exactly the domain-to-entrypoint reverse dependency the Workstream 0.3
ratchet forbids, and decomposing `runPhase4_5.mjs` on top of it would bake the cycle risk in deeper.

So **before** any `runPhase4_5.mjs` extraction:

1. Extract the draft-path resolution responsibility out of `runPhase.mjs` into a new leaf module
   (for example `scripts/lib/draftPathResolver.mjs`).
2. Include `resolvePreviousDraftPath` **and the path-resolution helpers it is tightly coupled to**
   — `findLatestPhaseDraftPath` and any round-parsing/path-construction helper that cannot be
   separated without splitting one cohesive responsibility across two modules. Cohesion decides the
   boundary; do not drag unrelated helpers along for convenience.
3. Keep compatibility re-exports from `runPhase.mjs` so every existing import — production, test,
   and the dynamic `import('./runPhase.mjs')` in `featureKeywordBag.mjs` — keeps working unchanged.
4. Repoint `runPhase4_5.mjs` to import from the leaf module, never from the dispatcher.

Follow the established `spineShapeValidator.mjs` pattern: `runPhase2_5.mjs` re-exports
`validateSpineShape` from the leaf while `finalizeSpineContract.mjs` imports the leaf directly.

Acceptance for 6.0: the dependency ratchet shows one fewer domain-to-entrypoint reverse dependency,
`runPhase4_5.mjs` no longer imports `runPhase.mjs`, and every existing `resolvePreviousDraftPath`
and `findLatestPhaseDraftPath` import site still resolves.

### 6.1 Driver decomposition

Decompose:

- `runPhase4_5.mjs`
- `runPhase2_5.mjs`
- `uxAccessProbe.mjs`
- other oversized phase-specific drivers identified by inventory.

For each driver, separate:

- pure decision/state transition;
- input loading;
- agent manifest construction;
- output validation;
- artifact persistence;
- console/process translation.

Preserve the `OrchestratorSpawnSignal` throw/resume protocol exactly. Add characterization tests for signal propagation before moving any catch block.

For these composition roots, add exit/result matrix cases and observable I/O-order traces before the first
extraction. At minimum cover success, skip/already-complete, spawn handoff, resume, typed halt, validation
failure, and unexpected error.

## Batch 7 — `refine.mjs`

Extract in this order:

1. baseline parse-lint and no-op decisions;
2. evidence manifest calculation;
3. UX gate orchestration;
4. capability-evidence preparation;
5. spine refresh decisions;
6. disposition validation;
7. scenario transformation/apply;
8. commit/archive transaction;
9. CLI translation.

The final `refine.mjs` should compose these units and retain the main guard. Existing exports remain available through re-exports where required.

Critical invariants:

- parse halt precedes UX and no-op gates;
- `figma-pending` clears only on capture arrival;
- discovery and spawn control-flow signals are never swallowed;
- failed validation leaves the baseline untouched;
- archive and final rewrite ordering is unchanged.

Pin these invariants with an exit/result matrix and I/O event traces covering parse halt, UX halt,
discovery halt, spawn/resume, no-op, validation failure, and successful archive/commit.

## Batch 8 — `runPhase.mjs`

Decompose the largest module last. First map its responsibilities into explicit phase services:

- Phase 0 knowledge refresh and enrichment;
- Phase 1 source-family and sibling retrieval;
- Phase 2 artifact indexing;
- Phase 3 ledger preparation and validation;
- Phase 4 drafting/compression wiring;
- Phase 5 review loops;
- Phase 6 quality validation;
- Phase 7 finalization/notification/knowledge injection;
- shared spawn/resume and poison-cache repair;
- CLI dispatch table.

Move one phase service at a time. `runPhase.mjs` remains the stable CLI dispatcher and re-export facade until the final cleanup.

Acceptance after each phase extraction requires its subprocess smoke tests plus the full QPO suite. Phase boundaries must not import the central dispatcher back, preventing dependency cycles.

Before the first extraction, pin `runPhase.mjs`'s exit/result matrix and event ordering for each phase's
skip, spawn, resume, validation-failure, and success path. Phase-specific traces may be split into separate
fixtures, but every path affected by an extraction must have a baseline.

## Batch 9 — Final Cleanup

- Regenerate the inventory and prove zero production modules exceed 200 lines.
- Prove zero production functions exceed 50 lines with the AST checker.
- Remove empty grandfathering baselines.
- Remove compatibility facades only when all imports are migrated and tests pin the public replacement.
- Prove the Workstream 0.3 dependency ratchet reports zero cycles and zero domain-to-entrypoint
  reverse dependencies, and that its baseline has shrunk to empty. (Detection itself runs after every
  extraction from Workstream 0 onward; this step only proves the end state.)
- Update architecture/developer documentation with the final module map.
- Run the complete verification matrix.

## Testing Matrix

### Every extraction

- new focused unit test;
- existing source-module tests;
- public export compatibility test;
- size ratchet;
- relevant snapshot tests.

### Every batch

Run these commands from the repository root:

```bash
npm test --prefix skills/qa-plan-orchestrator
npx vitest run skills/qa-plan-orchestrator/scripts/test/noFeatureCoupling.guard.test.mjs
```

Run the domain-specific offline eval for the batch.

### Final gate

```bash
npm run eval:sibling-retrieval
npm run eval:feature-decision
npm run eval:capability-article
npm run eval:phase2_5-integration
npm run eval:capability-acquisition
npm test
```

All of these must exit 0 **except `eval:capability-article`**, which is governed by the regression
contract below.

### `eval:capability-article` regression contract

`npm run eval:capability-article` is RED by design: the committed capability-matrix article carries
pre-existing authorship debt that this structural refactor is not authorized to re-ground. A non-zero
exit is therefore **not** by itself a failure. The evaluation is accepted only when **every** one of
the following holds:

1. `unsupported_confirmed` remains **exactly 18**;
2. `misplaced_unconfirmed` remains **exactly 18**;
3. the committed baseline pin reports **PASS** with **zero regressions**;
4. every other (expected-green) gate in the evaluation passes.

Any other result — a different count on either debt gate, a baseline-pin regression, or any
expected-green gate failing — is a **blocker**, not an accepted red. Stop and diagnose; a structural
extraction has changed classification behavior.

`benchmarks/capability-article/baseline.json` must never be loosened, regenerated, or re-pinned to
absorb a regression.

## Error Handling During Refactor

- A characterization mismatch stops the current extraction; do not update the expectation until the behavior difference is explained.
- A discovered production bug is documented with a minimal reproduction and moved to a separate fix.
- A dependency cycle is resolved by moving the shared contract downward into a pure domain module, never by importing an entrypoint from a leaf.
- If a facade cannot remain under 200 lines, split its re-export surface by domain while preserving the original path as a minimal index.
- If an extraction requires changing prompt bytes or artifact schemas, stop and obtain a separate approved behavior plan.

## Acceptance Criteria

- Drift-remediation prerequisite is complete and green.
- Every item in the regenerated violation set has an assigned batch and has been removed from the
  grandfathered oversized/function list; compliant inventory items require no decomposition.
- Every production module is at most 200 lines.
- Every production function is at most 50 lines.
- Original public imports remain compatible or have a separately approved migration.
- Root and package-local test suites pass.
- All relevant offline evaluations pass, except `eval:capability-article`, which must satisfy the
  four-condition regression contract in the Testing Matrix.
- Prompt, plan, XMind, and state snapshots show no unapproved byte/schema drift.
- No production domain module imports a central entrypoint.
- No new shared mutable state, mutable-state class, duplicated infrastructure client, or hidden I/O is introduced.

## Rollback Strategy

Each extraction is a separate behavior-preserving commit. Roll back the smallest failing extraction rather than reverting an entire batch. The size baseline may temporarily restore that module's prior grandfathered count when rolling back, but the batch cannot be declared complete until the entry is removed again.
