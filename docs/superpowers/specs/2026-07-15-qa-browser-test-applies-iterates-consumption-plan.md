<!-- Plan structure for the plan gate (CLAUDE.md SOP step 2). -->

# Plan: qa-browser-test v2 consumes `Applies to:` / `Iterates:` with granular AI execution

## Context (required)

qa-plan-orchestrator (QPO) plans now carry two structured declarations:

- `Applies to:` declares the Surface-coordinate/mode rows on which a source scenario applies
  (ADR 0012/0015).
- `Iterates:` declares the exact coverage-spine dimension values exercised by a source scenario
  (ADR 0018).

Live inputs expose the downstream gap:

- `output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md` has 77 source scenarios,
  77 `Applies to:` lines, and 48 scenarios declaring 54 unique dimension/value members.
  Its matrix expands to 244 browser rows and 3 non-browser rows.
- `output/qa-plan-orchestrator/BCIN-8171/qa_plan_final.md` has 59 source scenarios,
  51 `Applies to:` lines, and 20 declaring scenarios (22 declaration lines) containing
  73 raw dimension/value members, 70 after exact per-source deduplication. Its matrix expands
  to 62 browser rows and 5 non-browser rows.

What qa-browser-test already does:

- `parseQaPlan.mjs` parses both declarations into `scenario.matrix[]` and
  `scenario.iterates[]`, leniently and without reading QPO vocabulary artifacts.
- `matrixExpansion.mjs` classifies each matrix row using the browser-platform allowlist.
- `testPlanBuilder.mjs` shows expanded matrix rows to the Stage-3 planner and produces a
  separate Manual Execution table for non-browser rows.
- Stage 6 can schedule scenarios in parallel, gate legacy `depends_on` edges, fence retries by
  attempt generation, and preserve isolated scratch state.

What is missing:

1. `iterates` never reaches the planner, reviewer, executor, or result model.
2. Matrix rows are prompt context, not independently identified execution units.
3. Stage 2 has no structured proof that every declared value is supported by a named reusable
   fixture.
4. `test_progress.md` is agent-authored and therefore cannot safely originate IDs,
   dependencies, fixture bindings, or required check sets.
5. `result.json` reports only `steps_total` / `steps_pass`; it cannot say whether `Date`,
   `String`, or `Char` passed, and reconciliation ticks the first N checkboxes.
6. The weighted reviewer can pass despite missing coverage, treats an unparseable review as
   PASS, and currently proceeds after the rewrite quota is exhausted.
7. Non-browser rows are described as Manual Execution, implying human delegation even though
   this skill's goal is AI execution and honest automation accounting.

Goal: introduce an explicit version-2 coverage contract in which every master-mode browser
surface receives exhaustive AI execution of declared values, secondary modes receive honest
fixture-group parity canaries with automatic diagnostic/full expansion, and every value has a
stable, evidence-backed progress record. No coverage is silently dropped, assigned to a human,
or inferred from a weighted score.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| D1 Contract authority | Deterministic, immutable `coverage_execution_manifest.json`; Markdown is a validated projection | Agent-authored `test_progress.md` is authoritative | High — identity, resume, validation, and result provenance all bind to the manifest |
| D2 Identity | Separate source-scenario and execution-unit identity; execution ID is `<source-id>--<Surface-coordinate>--<mode>` | Renumber expanded units sequentially | High — result paths and resume keys become unstable after insertions |
| D3 Fixture ownership | Stage 2 emits structured value coverage plus exact `(source, dimension, value) -> fixture` bindings | Planner infers fixtures from `when_to_use` prose | High — deterministic completeness would become LLM-dependent |
| D4 Master coverage | Authoring is master when declared, otherwise consumption; every browser surface in the master mode executes every declared value | Full value×all-mode Cartesian execution | Medium — execution volume and status semantics change |
| D5 Secondary coverage | One parity canary per `(surface, mode, reusable fixture)` group; highest-priority behavior wins, with `secondary_required` and operator overrides | One sentinel per scenario/value, which produced no material reduction on BCIN-8337 | Medium — manifest activation and reporting rules change |
| D6 Failure expansion | Secondary canary failure expands the whole fixture group; master failure activates matching secondary diagnostics | Keep sparse coverage after a signal | Medium — diagnostic completeness and runtime change |
| D7 Granular progress | Stable check IDs plus append-only per-attempt check journals; Markdown/result aggregates are derived | Aggregate `steps_pass` only | High — resume and auditability depend on check identity |
| D8 Review enforcement | Deterministic hard gate for completeness; LLM reviewer for qualitative execution quality | Weighted reviewer owns both | Medium — review loop wiring and failure behavior change |
| D9 Review exhaustion | Prompt operator: another three-round batch, proceed-at-risk waiver, or stop; deterministic failures are never waivable | Auto-proceed or unconditional stop | Medium — interactive and non-interactive control flow change |
| D10 Compatibility | Explicit `coverage_contract_version: 2`; in-flight v1 runs are never auto-migrated | Rewrite legacy progress/results in place | High — unsafe result reuse and resume corruption |

## Locked domain contract

### Source scenarios, execution units, and dispatches

- A **source scenario** is the stable QPO-authored `scenario-NN` identity.
- Each parsed browser `Applies to:` row becomes a logical **execution unit** with ID
  `<source-id>--<verbatim-surface>--<verbatim-mode>`.
- Non-browser rows use the same ID grammar but are **unsupported execution units**. They are
  never dispatched, assigned to a human, marked pass, or hidden.
- Compatible secondary parity units may share one AI dispatch when they have the same
  surface/mode, fixture, dependency readiness, and scratch-safety boundary. Check and unit IDs
  remain independent even when dispatch is batched.
- Plans without either declaration retain one default browser unit and remain valid.

### Master mode and secondary fixture-group parity

- If a source scenario declares browser authoring, authoring is its default master mode;
  otherwise its available browser consumption mode is master.
- Optional per-source overrides live in the run-local coverage policy input and are copied,
  with reason, into the manifest.
- Every browser Surface coordinate in the master mode executes every exact, deduplicated
  `Iterates:` dimension/value member. Values under separate dimensions do not cross-product;
  only explicitly declared interactions create combination checks.
- Secondary modes group by `(surface, mode, fixture)`. Each group selects one highest-priority
  canary (P1 before P2 before P3; source order breaks ties), plus all behaviors marked
  `secondary_required` and any operator-promoted coverage.
- Omitted secondary checks are predeclared `conditional`, never `pass` or `skipped`.
- A failed or confirmed-flaky canary activates full coverage for the affected fixture group.
- A failed/confirmed-flaky master value activates the matching secondary dimension/value
  diagnostic wherever an artifact-ready fixture exists. If that diagnostic fails, the group
  expands fully.

### Fixtures and typed dependencies

- Stage 2 extends `objects_to_create.json` entries with exact `covers_iterates[]` declarations
  and emits exact value-to-fixture bindings. One report/dashboard may cover many or all values.
- A deterministic pre-planning gate proves every declared value has a named binding whose
  object advertises that exact coverage. Missing coverage blocks planning; the planner cannot
  invent a fixture or defer the value to a human.
- Named fixtures are immutable templates. Authoring/consumption chains use a chain-scoped
  scratch clone. Checks restore/reopen a declared baseline when mutation could contaminate the
  next value.
- If one saved state cannot represent all values, deterministic value-specific snapshots are
  derived from the same template.
- Dependencies are typed. `requires_artifact` is satisfied by an `artifact_ready` event and is
  the default authoring->consumption edge. `requires_pass` is reserved for genuinely
  success-dependent behavior.
- Scratch cleanup happens only after the chain is terminal; evidence remains retained.

### Checks, progress, retry, and evidence

- An execution unit separates operational `setup_steps[]` from coverage `checks[]`. Setup does
  not increase the coverage numerator; setup failure may block remaining checks.
- Each exact iteration check names its source, unit, dimension, value, fixture, action,
  value-specific observable oracle, and evidence method.
- Identical `(source, dimension, value)` declarations deduplicate within a source scenario,
  preserving first declaration order and emitting a warning. No fuzzy normalization occurs.
- `check_id` is a SHA-256 fingerprint of contract version plus the exact source/unit/dimension/
  value tuple. Reordering does not change it; content changes do.
- Executors append state transitions to an attempt-fenced check journal. Statuses are
  `pending | in_progress | pass | fail | blocked | flaky | invalidated | conditional`.
- Value-specific failures are non-blocking. Only shared setup/dependency failure may block
  remaining checks.
- Transient automation errors receive at most two immediate retries after the initial attempt.
  Assertion mismatches receive one clean-baseline confirmation and remain `fail` or `flaky`,
  never silently pass. Executor dispatch remains capped at three total attempts.
- Redispatch resumes the first incomplete check. Passed checks carry forward only when their
  check, fixture, environment/build, and execution-contract fingerprints match; order-dependent
  units declare `resume_scope: unit` and replay fully.
- A terminal check requires redacted evidence. Pass records observed result plus evidence;
  fail records the mismatch and UI screenshot when available; blocked records concrete
  dependency/setup evidence.

### Validation, review, and status

- The manifest generator and validator deterministically enforce declaration syntax, unique
  units/checks, exact fixture coverage, dependency integrity/acyclicity, expected counts, and
  Markdown projection parity.
- Parsing remains lenient for compatibility, but malformed version-2 coverage declarations
  are structured diagnostics and block planning. qa-browser-test never repairs QPO vocabulary.
- The qualitative reviewer receives the parsed source plan and immutable manifest. It judges
  mode-appropriate actions, value-specific oracles, fixture plausibility, and evidence methods.
- Missing/unparseable reviewer output is an error. After three failed rewrite rounds, the user
  chooses another three-round batch, proceed-at-risk, or stop. Non-interactive runs stop.
- Proceed-at-risk may waive qualitative findings only and records operator, timestamp, findings,
  and exact hashes. Deterministic failures and unresolved oracles are never waivable.
- Reports separately count source scenarios, browser/unsupported units, setup progress, full
  master checks, parity canaries, activated diagnostics/expansions, and check statuses.
- Status precedence is fail, blocked, partial, `pass_with_parity`, pass. `pass_with_parity` means
  exhaustive master coverage plus passing required secondary canaries. Plain `pass` requires
  exhaustive required browser coverage. Unsupported platforms or explicit filtering produce
  `partial`; review waiver remains a visible qualification.

## Assumptions and open questions (required)

- **A1** — Stage 2 continues to receive the raw QA plan and therefore can bind every parsed
  declaration before Stage 3.
- **A2** — QPO grammar and validators remain out of scope. qa-browser-test reuses the grammar
  but does not read `coverage_spine.json` or the surface registry.
- **A3** — Library and BIWeb remain the browser-executable platform allowlist. Adding a desktop
  or mobile AI adapter is a separate design.
- **A4** — Source-plan declaration order is stable enough for deterministic tie-breaking; IDs
  do not depend on order.
- **A5** — Fixture-group dispatch batching is an optimization only; it cannot merge IDs,
  statuses, journals, or evidence.
- **A6** — A run-local coverage-policy input can override master mode, promote secondary groups
  to full, or mark `secondary_required` behavior without changing QPO source grammar.
- **Q1 (non-blocking)** — Calibrate an optional warning threshold for very large unit/check
  counts after the real-plan v2 smoke. The threshold may warn and estimate waves/runtime but
  must never sample or truncate master coverage.

## Steps

Implementation branch: `codex/qa-browser-test-coverage-contract-v2` (worktree discipline).
Every task follows red-green-refactor; implementation modules remain under 200 lines and
functions under 50 lines.

### Task 1 — Shared grammar plus structured diagnostics

- Extract/export `parseIteratesLine` and `parseMatrixLine` into a small pure grammar module.
- Preserve lenient `parseQaPlan` output while collecting line-numbered malformed-declaration
  diagnostics for version-2 validation.
- Detect empty members and duplicate matrix tuples without QPO vocabulary coupling.

Files: `scripts/lib/planGrammar.mjs`, `scripts/lib/parseQaPlan.mjs` and mirrored tests under
`scripts/test/`.

### Task 2 — Stage-2 fixture coverage and exact bindings

- Extend dependency-classifier prompts/schema with `covers_iterates[]` and explicit
  `(source_scenario_id, dimension, value, fixture_name)` bindings.
- Permit one fixture to cover many values and surfaces.
- Add a pure completeness/referential-integrity validator; missing bindings hard-fail before
  Stage 3.
- Update dependency review/enrichment so dropped or unbound declared values trigger retry.

Files: `scripts/lib/depClassifierBuilder.mjs`, new focused fixture-coverage modules, agent files,
and tests.

### Task 3 — Immutable coverage execution manifest

- Generate `coverage_execution_manifest.json` deterministically from parsed plan, validated
  fixture bindings, environment/build identity, and run-local coverage policy.
- Derive source/unit/check IDs, master modes, unsupported units, typed dependencies, fixture
  groups, canaries, conditional diagnostics/expansions, hashes, and expected counts.
- Freeze each revision content-addressably; regenerate instead of mutating in place.
- Carry forward only exact fingerprint-compatible results.

Files: new small modules under `scripts/lib/coverage-contract/` (directory is code organization,
not a skill directory), `runStage.mjs` wiring, and unit/property tests.

### Task 4 — Version-2 Markdown projection and parser compatibility

- Add `coverage_contract_version: 2`, source/unit identity, Surface coordinate/mode, coverage
  depth, typed dependencies, fixture binding, check IDs, and setup/check sections to the
  planner template.
- Update `parseTestProgress` to recognize v2 sections without contaminating `Uses`, while
  preserving byte-compatible v1 parsing.
- Make progress writers/reconciler update checkboxes by `check_id`, never first-N counts.
- Keep in-flight v1 runs on their existing parser/writer path.

Files: `scripts/lib/testPlanBuilder.mjs`, `parseTestProgress.mjs`, progress writer/reconciler
modules, templates, and tests.

### Task 5 — Deterministic plan gate and qualitative review

- Validate Markdown against the immutable manifest: exact units/checks, fixture names,
  dependencies, oracles, and counts.
- Inject source declarations and manifest into review prompts as ground truth.
- Replace weighted completeness with qualitative `iteration_execution_quality` and
  `mode_projection_quality` criteria; keep rubric weights summing to 100.
- Fail closed on missing/unparseable review output.
- Implement `review_exhausted` operator choices and audited proceed-at-risk waiver; deterministic
  failures remain non-waivable.

Files: new coverage validator, `reviewRubrics.mjs`, `reviewPromptBuilder.mjs`, `runStage.mjs`,
planner/reviewer agents, and tests.

### Task 6 — Check journal, evidence, and result schema

- Add an append-only, attempt/generation-fenced per-unit check journal and atomic mark-check
  boundary.
- Add `check_results[]`, fixture/contract fingerprints, coverage depth, and artifact evidence to
  `result.json`, preserving aggregate count fields for v1 readers.
- Enforce evidence sufficiency/redaction before terminal transitions.
- Implement fingerprint-gated resume, invalidation, order-dependent unit replay, and typed retry
  classification.

Files: new journal/result modules, `scenarioRunner.mjs`, atomic commit/reconciliation paths,
redaction integration, status CLI, and tests.

### Task 7 — Scheduler: artifact readiness, parity batching, and expansion

- Emit/consume `artifact_ready` with scratch fingerprint.
- Gate `requires_artifact` and `requires_pass` independently.
- Execute master checks sequentially within shared units; permit value parallelism only with
  explicit fixture isolation.
- Batch compatible secondary canaries by fixture group without merging identities.
- Activate matching secondary diagnostics after master failure and full group expansion after
  secondary failure/flakiness.
- Retain the five-lane default/cap and three-total-dispatch retry cap.

Files: scheduler/run-stage modules, scenario runner, scratch lifecycle modules, and tests.

### Task 8 — Three-level progress and final reporting

- Report source scenarios, logical units, dispatch batches, setup steps, full checks, parity
  canaries, conditional/activated checks, and evidence-backed statuses.
- Implement strict aggregation including `pass_with_parity`, `partial`, unsupported coverage,
  scoped filters, and review-waived qualification.
- Update final/repro/status reports to link evidence per dimension/value.

Files: `showStatus.mjs`, final/repro report builders, workflow state, templates, and tests.

### Task 9 — Agent mirrors, SKILL.md, glossary, and operator UX

- Update planner, reviewer, and executor agents in both `.claude/agents/` and
  `.github/agents/` with identical v2 clauses.
- Update `skills/qa-browser-test/SKILL.md` stage table, retry/resume, status, unsupported, and
  review-exhaustion behavior.
- Pin clause parity with agent-contract tests.

### Task 10 — End-to-end fixtures and real-plan smoke

- Inline fixture: authoring+consumption, multiple browser surfaces, non-browser row, duplicate
  declaration, reusable object covering `Date; String; Char`, and typed artifact dependency.
- Prove source parse -> fixture binding -> immutable manifest -> planner projection -> hard gate
  -> review -> journal -> result/reconcile/report.
- Guarded real-plan smoke for BCIN-8337 and BCIN-8171 when artifacts exist.
- Demonstrate canary pass, canary-triggered full expansion, master-failure targeted diagnostics,
  retry/resume after Date passes and String crashes, review exhaustion choices, and v1 isolation.

## Verification (required)

1. `cd skills/qa-browser-test && npm test` — full Vitest suite green.
2. `npm test` from repository root — repository regression suite green.
3. Real BCIN-8337 manifest assertions before fixture grouping:
   - 77 source scenarios;
   - 244 browser execution units and 3 unsupported units;
   - 48 declaring scenarios and 54 exact deduplicated dimension/value members;
   - 143 master-mode and 101 secondary-mode logical browser units under the default policy;
   - every master unit/value has an exact fixture binding and check ID;
   - secondary canary count is derived only after validated fixture grouping and is strictly
     reported, never estimated from source count.
4. Real BCIN-8171 manifest assertions:
   - 59 source scenarios;
   - 62 browser and 5 unsupported logical units;
   - 20 declaring scenarios (22 lines), 73 raw members and 70 exact deduplicated members;
   - duplicate declaration warnings do not duplicate checks.
5. Granular progress pin: Date PASS is journaled/ticked independently; crash during String
   redispatches from String and preserves Date only under an unchanged fingerprint.
6. Failure pins: a value failure continues remaining checks; setup failure blocks them; canary
   failure activates its fixture group; master failure activates matching secondary diagnostics.
7. Review pins: structural defect cannot be waived; qualitative quota prompts three choices;
   non-interactive exhaustion stops; waiver hashes are persisted.
8. Compatibility pins: representative v1 `test_progress.md` parses/reconciles byte-identically;
   no v2 result is merged into a v1 run.
9. `git diff --check` and link/path existence check for every referenced repository file.
10. NUL-byte gate on every authored file: `tr -cd '\000' < file | wc -c` -> 0.

## Out of scope (required)

- QPO drafting, vocabulary, spine, validator, or golden-oracle changes.
- Desktop/native-mobile AI adapters for Workstation, Developer, iOS, or Android.
- Automatic migration of partially executed version-1 runs.
- Human assignment or fake completion of unsupported execution units.
- Fuzzy fixture, dimension, value, Surface-coordinate, or mode matching.
- Cross-dimension Cartesian products unless the source plan explicitly declares an interaction.
- Automatic sampling/truncation of master-mode coverage because of runtime or cost.
- Filing Jira/GitHub tickets for product defects.
