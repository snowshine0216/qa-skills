# qa-plan-orchestrator Fixture Capability Grammar & Vacuity Gates (B1/B2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Checklist 4 of 4 — execute after `2026-07-23-qa-browser-test-batch-orchestration-ergonomics.md`.

**Goal:** Introduce a shared machine-readable fixture-capability grammar under `lib/` consumed by both qa-plan-orchestrator and qa-browser-test, add deterministic Phase 5a/Phase 6 fixture-compatibility validation binding axis/layout/structure ACs to capable fixtures, and add a bounded deterministic vacuity lint for reorder/move/swap assertions against fixtures with explicit axis cardinality below 2.

**Architecture:** `lib/fixture-capabilities.mjs` models `planGrammar.mjs`'s line-anchor style: three byte-pinned annotation forms (`Fixture:`, `Provides fixture capabilities:`, `Requires fixture capabilities:`), pure parse/satisfaction/lint functions. Annotations are metadata — exempted from executable-step linting via the existing `PINNED_METADATA_GRAMMAR_RE` class. Deterministic checks wire into `postValidatePhase5a` and the zero-or-N appended-checks pattern of `postValidatePhase6`; unknown cardinality routes to the Phase 5 reviewer rubric, never a deterministic failure.

**Tech Stack:** Node.js 22+ ESM, Vitest (both skills' suites + `lib/tests/`), existing orchestrator postValidate/validationRunner machinery, snapshot-pinned prompt builders.

## Global Constraints

- All roadmap constraints apply.
- NEVER mutate the three BCIN-8337 golden locations: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/` (plan-snapshot/xmind/calibration, `rubric_version: v3`), `skills/qa-browser-test/scripts/test/fixtures/coverage-contract-real-plans/BCIN-8337/` (byte-guarded by `fixtureProvenance.test.mjs`), `references/parity-map/BCIN-8337.json`. Synthetic regression fixtures are NEW files.
- Historical BCIN-8337 AC 15/28/30/63 corrections, scenario-16 rewording, and re-execution are OUT of scope.
- Metadata annotations must never become executable setup/action steps (both skills' parsers).
- Vacuity lint is deterministic ONLY for explicit `axis-cardinality=N, N<2` on every bound fixture; unknown cardinality = reviewer fallback.
- Changing `reviewContracts/qaPlanValidators.mjs` trips `benchmarks/qa-plan-v2/.fixture-baseline.json` staleness — re-seed deliberately (`checkFixtureStaleness.mjs` / `--seed`) in the same task, documented in the commit.
- Prompt edits require snapshot updates under `scripts/test/phaseDescriptions/__snapshots__` (`phaseDescriptions.byteIdentical.test.mjs`).

## Current Seams (verified 2026-07-23)

- Orchestrator fixture declarations: Pre-Requisites table `| Name | Shape | Purpose |` (`templates/qa-plan-template.md:3-24`); name regexes `[A-Z][A-Za-z0-9]+_[A-Za-z0-9_]+` (`qaPlanGrammar/preRequisitesValidator.mjs:10-15`) and `FIXTURE_NAME_PATTERN` (`reviewContracts/executableStepsWordingLists.mjs:82`); Shape column is free text — nothing machine-reads it.
- Metadata exemption precedent: `PINNED_METADATA_GRAMMAR_RE = /^\s*[-*]\s*(?:Iterates|Applies to):\s/` (`executableStepsWordingLists.mjs:64-73`), consumed by `executableStepsContract.mjs:28`.
- Phase 5a validations list: `postValidate/postValidatePhase5a.mjs:108-130`; Phase 6: `postValidatePhase6.mjs:66-110` with the `buildSpineValidationChecks` zero-or-N appended pattern (`spine/coverageLedgerMapping.mjs:180-186`); validators return `{ ok, failures[] }` through `validationRunner.mjs`.
- Phase 4 prompts: `phaseDescriptions/phase4aEvidenceSections.mjs:45-74` (Pre-Requisites section), `promptDrafting/authoringPromptBlocks.mjs:139-141` (`FIXTURE_NAMING_BLOCK`), assembly `promptDrafting/phaseTaskPrompt.mjs:82-87`.
- Phase 5 rubric: `references/review-rubric-phase5a.md` — reviewer-fallback slot beside `### Enumerate-vs-iterate guard` (:450).
- Cross-skill import precedent: `postValidatePhase6.mjs:35` already imports qa-browser-test's `parseQaPlan.mjs`; repo-root `lib/` has no plan-grammar helpers yet — `planGrammar.mjs` (`skills/qa-browser-test/scripts/lib/test-plan/planGrammar.mjs`) is the style template (line regexes :17-18, pure parsers :23-49, `collectDeclarationDiagnostics` :101-110).
- qa-browser-test parsing: `parseQaPlan.mjs` strict 4-space grammar; `Applies to:`/`Iterates:` lines lift out of steps (:169-190); anything unrecognized degrades to a plain step — the new annotation lines MUST be lifted the same way or they become executable steps.
- AC structure: `* <P#> [AC<N>] Title` scenario headers; reorder/move/swap assertions appear as leaf expected-outcome lines bound to named fixtures (golden snapshot :146-160, :275).
- Dead-fixture stripping: `stripDeadFixtures.mjs` removes table rows mechanically — must survive rows that now carry capability annotations.

---

## Task 1: Shared capability grammar in `lib/`

**Files:**
- Create: `lib/fixture-capabilities.mjs`
- Create: `lib/tests/fixture-capabilities.test.mjs`

**Interfaces:**
- Annotation forms (byte-pinned, one per line, list-item or table-cell context):
  - `Fixture: FX_Name`
  - `Provides fixture capabilities: column-axis; axis-cardinality=2; attribute-on-column-axis`
  - `Requires fixture capabilities: column-axis; axis-cardinality>=2`
- Capability tokens: kebab-case flags (`column-axis`, `attribute-on-column-axis`, …) and numeric constraints `axis-cardinality=N` (provides, exact) / `axis-cardinality>=N` (requires, floor). Grammar is open-vocabulary for flags; only `axis-cardinality` carries numeric semantics.
- Exports (all pure): `parseFixtureLine(line)` → `{ name } | null`; `parseProvidesLine(line)` → `{ capabilities: [{ token, value? }] } | null`; `parseRequiresLine(line)` → `{ requirements: [{ token, op: '='|'>=', value? }] } | null`; `isCapabilityAnnotationLine(line)`; `satisfiesRequirements(provides, requires)` → `{ ok, unmet: [...] }`; `explicitAxisCardinality(provides)` → `number | null` (null = unknown); `collectCapabilityDiagnostics(lines)` → `[{ line, code: 'malformed_capability' | 'duplicate_capability' | 'conflicting_cardinality' }]`.
- Semicolon-separated tokens; whitespace-tolerant; unknown flags parse fine (open vocabulary); malformed numeric → diagnostic, not a crash.

- [ ] **Step 1: Failing tests** — each parser (valid/invalid/whitespace variants); satisfaction truth table (flag present/absent; `>=2` vs `=1`/`=2`/`=3`/unknown → unknown never satisfies a numeric requirement deterministically FALSE, it reports `unmet: [{ token, reason: 'unknown' }]` distinct from `reason: 'below'`); `explicitAxisCardinality` null on absence; diagnostics for `axis-cardinality=x`, duplicate tokens, conflicting `=1`+`=2`.
- [ ] **Step 2: Red → Step 3: Implement (model `planGrammar.mjs` style; < 200 lines) → Step 4: Green** — `npx vitest run lib/tests/fixture-capabilities.test.mjs`.
- [ ] **Step 5: Commit** — `git commit -m "feat(lib): add shared fixture capability grammar"`.

## Task 2: qa-browser-test — annotations are metadata, never steps

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/test-plan/planGrammar.mjs` (recognize the three annotation lines; delegate parsing to `lib/fixture-capabilities.mjs`)
- Modify: `skills/qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs` (lift annotation lines out of `steps[]` into `scenario.fixture_requirements` / plan-level fixture capability map, exactly like `Iterates:` lifting at :179-190)
- Tests: `skills/qa-browser-test/scripts/test/test-plan/planGrammar.test.mjs`, `test/parseQaPlan.nestedSteps.test.mjs` (+ new cases)

**Interfaces:**
- Parsed plan gains: `fixtures: { [name]: { provides: [...] } }` (from Pre-Requisites-adjacent annotations) and per-scenario `requires_capabilities: [...]` when a `Requires fixture capabilities:` line appears under a scenario.
- Regression pin: a plan containing all three annotation forms parses with `steps[]` free of them (they never become `{action, expected}` steps), and plans WITHOUT annotations parse byte-identically to today (assert on the BCIN-8337 pinned fixture via existing smoke tests — untouched bytes, untouched parse).

- [ ] **Step 1: Failing tests → Step 2: Red → Step 3: Implement → Step 4: Green** (include `matrixExpansion.bcin8337.test.mjs`, `coverageContractRealPlanSmoke.test.mjs`, `fixtureProvenance.test.mjs` to prove no golden drift).
- [ ] **Step 5: Commit** — `git commit -m "feat(qa-browser-test): parse capability annotations as metadata"`.

## Task 3: Orchestrator grammar intake — Pre-Requisites, dead-fixture strip, executable-steps exemption

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/reviewContracts/executableStepsWordingLists.mjs` (extend the pinned-metadata exemption class with the three annotation forms)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/qaPlanGrammar/preRequisitesValidator.mjs` (parse capability annotations attached to fixture rows; cross-ref Provides declarations)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/qaPlanGrammar/stripDeadFixtures.mjs` (annotation-bearing rows strip/survive correctly)
- Tests: `scripts/test/reviewContracts/executableStepsWording.test.mjs`, `scripts/test/qaPlanGrammar/*`

**Interfaces:**
- `PINNED_METADATA_GRAMMAR_RE` (or a sibling constant consumed at `executableStepsContract.mjs:28`) additionally exempts `Fixture:`, `Provides fixture capabilities:`, `Requires fixture capabilities:` lines — they never lint as prose steps.
- `preRequisitesValidator` returns per-fixture `provides` (via `lib/fixture-capabilities.mjs`); existing warn-only semantics preserved; dead-fixture stripping removes a dead fixture's annotation lines with its row and never strips a live fixture's annotations.

- [ ] **Step 1: Failing tests → Step 2: Red → Step 3: Implement → Step 4: Green → Step 5: Commit** — `git commit -m "feat(qa-plan-orchestrator): accept capability annotations as pinned metadata"`.

## Task 4: Deterministic Phase 5a + Phase 6 fixture-compatibility validation

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/reviewContracts/fixtureCompatibilityContract.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/reviewContracts/fixtureCompatibilityContract.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase5a.mjs` (add to the validations list at :108-130)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase6.mjs` (zero-or-N appended checks, `buildSpineValidationChecks` pattern)
- Tests: `scripts/test/postValidate/postValidatePhase5a.test.mjs`, `postValidatePhase6.test.mjs`
- (If `qaPlanValidators.mjs` changes: re-seed `.fixture-baseline.json` in this task.)

**Interfaces:**
- `validateFixtureCompatibility(planText)` → `{ ok, failures[] }`:
  1. Every scenario carrying `Requires fixture capabilities:` must reference (verbatim fixture-name mention, existing dead-fixture semantics) at least one fixture whose `Provides` satisfies ALL requirements (`satisfiesRequirements`). Unsatisfied → failure naming scenario, requirement, and each candidate fixture's unmet reason.
  2. Axis/layout/structure ACs (scenario titles/leaves matching the reorder/move/swap keyword class below, or scenarios with axis-class requirements) must bind to fixtures DECLARING the required capabilities — a requirement satisfied only by prose is a failure.
  3. Requirements with `reason: 'unknown'` (fixture has no explicit cardinality) produce NO deterministic failure — they emit an advisory line routed to the Phase 5 reviewer (rubric, Task 6).
- Zero-annotation plans produce zero checks (fully backward compatible — the zero-or-N pattern).

- [ ] **Step 1: Failing tests** — synthetic plan fixtures (NEW files under the orchestrator test fixtures dir): satisfied plan passes; missing capability fails with exact unmet detail; unknown-cardinality yields advisory-only; zero-annotation plan adds zero checks; wired into 5a list and 6 appended checks (runner-level tests).
- [ ] **Step 2: Red → Step 3: Implement → Step 4: Green → Step 5: Commit** — `git commit -m "feat(qa-plan-orchestrator): validate fixture capability compatibility deterministically"`.

## Task 5: Bounded deterministic vacuity lint

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/reviewContracts/fixtureCompatibilityContract.mjs` (second export)
- Tests: extend `fixtureCompatibilityContract.test.mjs`

**Interfaces:**
- `lintVacuousAssertions(planText)` → `{ ok, failures[], advisories[] }`. Assertion keyword class (bounded, pinned): leaf expected-outcome lines matching reorder / move-before / move-after / swap phrasings (word-boundary regexes, case-insensitive; pin the exact list in a named constant with tests).
- FAIL deterministically only when EVERY fixture bound to the scenario explicitly declares `axis-cardinality=N` with `N < 2` (a reorder assertion over a single-column axis is vacuous — nothing can reorder).
- Any bound fixture with UNKNOWN cardinality → advisory (reviewer fallback), never a failure. Mixed known-≥2 → pass.
- Wired into the same Phase 5a/6 slots as Task 4.

- [ ] **Step 1: Failing tests** — vacuous case (all bound fixtures `=1`) fails naming scenario + fixtures; unknown → advisory only; `=2` passes; keyword-class boundary cases (e.g. "remove" must NOT match "move"); synthetic fixtures only.
- [ ] **Step 2: Red → Step 3: Implement → Step 4: Green → Step 5: Commit** — `git commit -m "feat(qa-plan-orchestrator): lint vacuous reorder assertions deterministically"`.

## Task 6: Phase 4 authoring prompts + Phase 5 reviewer rubric

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4aEvidenceSections.mjs` (Pre-Requisites section teaches the annotation grammar + when to declare capabilities)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/authoringPromptBlocks.mjs` (`FIXTURE_NAMING_BLOCK` extension: axis/layout scenarios must declare `Requires fixture capabilities:` and bind to a Provides-capable fixture; annotations are metadata, never steps)
- Modify: `skills/qa-plan-orchestrator/references/review-rubric-phase5a.md` (new guard beside `### Enumerate-vs-iterate guard` :450: reviewer judges unknown-cardinality vacuity candidates surfaced as advisories; deterministic failures are not re-litigated)
- Modify: `skills/qa-plan-orchestrator/references/phase4a-contract.md` (annotation grammar reference)
- Tests: `scripts/test/promptDrafting/authoringPromptBlocks.test.mjs`, `phaseDescriptions/phaseDescriptions.byteIdentical.test.mjs` snapshots, rubric content test if pinned

**Steps:** failing prompt-content tests → red → implement → update snapshots deliberately (review the snapshot diff — only the intended sections change) → green → commit `feat(qa-plan-orchestrator): teach capability annotations in authoring prompts and rubric`.

## Task 7: Cross-skill integration proof + release

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/fixtureCapabilityIntegration.test.mjs` (a synthetic annotated plan flows: orchestrator validates it → qa-browser-test parses it → annotations never become steps/checks; both consume the ONE `lib/fixture-capabilities.mjs`)
- Modify: `CHANGELOG.md`, `VERSION`, orchestrator `SKILL.md` if the plan-format section documents Pre-Requisites

**Steps:**
- [ ] **Step 1: Failing integration test → green.**
- [ ] **Step 2: Golden-preservation proof** — `npx vitest run skills/qa-browser-test/scripts/test/fixtureProvenance.test.mjs skills/qa-browser-test/scripts/test/matrixExpansion.bcin8337.test.mjs skills/qa-plan-orchestrator` + benchmark staleness check clean (or deliberately re-seeded with rationale).
- [ ] **Step 3: Full gate** — `npm test && git diff --check`; both skills' suites.
- [ ] **Step 4: VERSION/CHANGELOG bump; commit** — `git commit -m "feat: release shared fixture capability grammar and vacuity gates"`.

## Acceptance Checklist

- [ ] One shared grammar in `lib/` consumed by both skills; three annotation forms parse; open flag vocabulary + numeric axis-cardinality semantics.
- [ ] Annotations never become executable steps in either skill; executable-steps lint exempts them.
- [ ] Phase 5a + Phase 6 deterministically validate requires→provides binding for axis/layout/structure ACs; zero-annotation plans unaffected.
- [ ] Vacuity lint fails reorder/move/swap assertions only on all-bound-fixtures-explicitly-`<2`; unknown cardinality is reviewer fallback via rubric.
- [ ] Phase 4 prompts + Phase 5a rubric updated with deliberate snapshot diffs.
- [ ] BCIN-8337 goldens byte-identical (all three locations); synthetic fixtures only; `npm test` + `git diff --check` green.
