# QA-plan-orchestrator Dynamic Boilerplate v5 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** Completed on 2026-08-05; final report ready for operator review.

**Goal:** Test whether a coverage-aware boilerplate lets the dynamic workflow recover the important information missing from `dynamic-lt5` while retaining its four-call ceiling and fully instrumented runtime.

**Architecture:** Create an isolated `qpo-dynamic-boilerplate-v5` benchmark that reuses the v4 frozen six-family source snapshot, but replaces the three-layer template with an experiment-only coverage boilerplate. The workflow remains deterministic and bounded: structured evidence analysis, plan drafting, then review/refactor only when structural or coverage-lens gates fail. Every route, artifact, validation result, elapsed time, model declaration, and exact-or-estimated token count is written through the existing run-trace system and shown at `http://127.0.0.1:4317/`.

**Tech Stack:** Node.js ESM, Markdown templates, JSON/JSONL contracts, SHA-256 digests, existing run-trace and cost-tracker libraries, Vitest, qa-plan-gap-miner semantic comparison.

## Global Constraints

- Interpret “bioploarte QA plan template” as the canonical boilerplate at `skills/qa-plan-orchestrator/templates/qa-plan-template.md` plus an experiment-only coverage extension.
- Do not modify the production canonical template during this experiment.
- Preserve the frozen Jira, Confluence, GitHub/PR, Figma, wiki, and XF evidence families without retrieval or content changes.
- Use BCIN-8194 and require source snapshot SHA-256 `494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0`.
- Keep the dynamic workflow below five subagent calls: maximum four, with `analyze` and `draft` mandatory and `review`/`refactor` conditional.
- The workflow must not read the control plan or candidate golden during analysis, drafting, routing, or validation.
- A missing coverage lens must cause review routing; it must never be silently filled with invented behavior.
- A lens may terminate as `covered` or `not_applicable`; `not_applicable` requires a source-backed explanation.
- Record tokens as `exact` when the runtime supplies usage and `estimated` from persisted prompt/output bytes otherwise. Never report an unobserved call as zero tokens.
- Keep official scoring `unscored` until BCIN-8194 golden obligations are human-approved.
- All output and dashboard records must identify experiment, workflow profile, trial, template digest, source digest, call budget, and calls used.
- Use TDD for every behavioral change.

---

## Context

The v4 dynamic workflow already receives the canonical template, but the template exposes only `EndToEnd`, `Functional`, and `XFunc` (`skills/qa-plan-orchestrator/templates/qa-plan-template.md:26-45`). The production calibration contract requires ten canonical layers and a Journey Synthesis Table (`skills/qa-plan-orchestrator/references/calibration-checklist.md:7-17`, `skills/qa-plan-orchestrator/references/phase4b-contract.md:74-89`). This explains why the dynamic plan stayed structurally flat even though its analysis-to-draft risk recall was 14/14.

The current router stops immediately when the generated plan passes a small structural check (`skills/qa-plan-orchestrator/benchmarks/ablation-v4/lib/dynamicWorkflow.mjs:16-25`). That validator checks title, Pre-Requisites, priorities, source-family words, placeholders, and `RISK-###` retention, but not canonical layers, journeys, or the missing coverage families (`skills/qa-plan-orchestrator/benchmarks/ablation-v4/lib/planValidation.mjs:7-34`). Therefore a plan can retain every analysis risk and still omit important test dimensions.

The v4 result quantified the outcome (`docs/superpowers/plans/evidence/qpo-ablation-v4/initial-analysis.md:57-90`): dynamic fully covered 12 of the control's 53 normalized scenarios, partially covered 24, missed 13, and intentionally skipped 4. Weighted semantic retention was 49.0%.

### Missing points the new boilerplate must force the workflow to consider

| Missing point | Why it matters | Required disposition in v5 |
|---|---|---|
| Bounded failure and recovery | The dynamic plan covered normal delivery but did not inject latency, retry, restart, or queue pressure, so loss, duplication, deadlock, and recovery were untested. | Scenario with a bounded fault and observable recovery oracle, or evidence-backed N/A. |
| Personalization and component-state contracts | Visible behavior can pass while eligible bookmark controls, internal state transitions, or type restoration are wrong. | User-visible personalization scenario plus `[internal]` contract scenario when source evidence names state behavior. |
| Provider-consumer and atomicity contracts | REST acceptance alone does not prove downstream consumers preserve values or reject invalid requests without partial persistence. | Valid, omitted, malformed, legacy-compatible, and downstream-rejection matrix. |
| Test-effectiveness evidence | A scenario list does not prove its tests detect plausible selector, normalization, delivery, or capability-gate defects. | Mutation disposition and one bounded exploratory charter under Regression / Known Risks. |
| Analytics and privacy | Snapshot open/toggle/save interactions lacked an approved tracking or explicit no-tracking decision. | Pendo/analytics scenario or source-backed no-tracking disposition; exclude recipient/subject/note data. |
| Rollout and rollback | Supported behavior was tested without canary thresholds, post-deploy smoke, or a rollback trigger. | Canary, monitoring, rollback, and restored-behavior scenario under Regression / Known Risks. |
| Release governance | The dynamic plan did not bind scenario results, defects, waivers, residual risks, owners, and go/no-go approval. | Executable release-evidence reconciliation and final sign-off checks. |
| Legacy routes and configuration | Several BI Web, Workstation, History List, version-pair, empty-list, and serialization boundaries were absent or partial. | Explicit compatibility matrix with per-route coverage or reasoned exclusions. |
| Localization, accessibility, responsiveness, and resilience | Three broad XFunc scenarios compressed distinct oracles and left several affected surfaces implicit. | Separate canonical layers with concrete surfaces and observable oracles; no generic “works everywhere” roll-up. |
| Journey synthesis | The plan had no authoritative mapping between happy path, interruption, and recovery scenarios. | Exact six-column `## Journey Synthesis Table` using verbatim scenario titles and Unicode `→`. |
| Token observability | The two dynamic calls were recorded but token totals were unmeasurable. | Persist `.usage.json` beside every completed output using exact counters or the existing estimator with source attribution. |

## Design approaches considered

1. **Recommended — experiment-only coverage boilerplate plus deterministic lens gates.** This tests whether better scaffolding replaces several fixed phases while keeping the production template unchanged. It is auditable and keeps review conditional.
2. **Prompt-only checklist.** Add the missing-point list to the existing dynamic prompt. This is cheaper to implement, but omissions remain hard to distinguish from intentional N/A decisions and routing cannot enforce them reliably.
3. **Always add a reviewer call.** Keep the sparse template and require review after every draft. This raises cost and still asks a reviewer to reconstruct structure that the template should have made explicit.

Approach 1 is chosen because the hypothesis is about information-bearing structure, not about spending one more call.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Production template | Leave unchanged; add `benchmarks/dynamic-template-v5/templates/qa-plan-coverage-boilerplate.md` | Modify `templates/qa-plan-template.md` immediately | Low after the experiment; promote only if repeated trials succeed |
| Analysis artifact | Typed `coverage_brief.json` plus readable `coverage_brief.md` | Free-form analysis Markdown only | Medium; typed dispositions make deterministic routing and comparison possible |
| Missing-point enforcement | Nine stable coverage-lens IDs plus journey and source gates | Put prose reminders only in the prompt | Low; registry is data and can be revised without changing router logic |
| Empty/thin evidence | Require `not_applicable` with source refs and a reason | Generate a speculative scenario to populate every layer | Low; strictness is isolated in the experiment validator |
| Dynamic budget | Four calls: analyze, draft, conditional review, conditional refactor | Increase to five for a dedicated coverage auditor | Low, but it would violate the current ablation constraint |
| Comparison baseline | v4 control and v4 dynamic `pilot-1`, bound to the same digest | Run another two-hour control immediately | Medium cost; fresh control can be added after the v5 pilot |
| Replication | One pilot, then three repeats only after structural gates pass | Run three immediately | Low; staged execution avoids paying for a broken prompt/template |
| Token source | Exact runtime usage when present, otherwise existing prompt/output estimator | Leave reduced-arm calls unmeasured | Low; source attribution prevents estimates from masquerading as exact usage |
| Success threshold | Zero structural gaps, 100% lens disposition, ≤8 missing control scenarios, and ≥60% weighted retention | Optimize raw scenario count | Low; thresholds are experiment config, not production behavior |

## Assumptions & open questions

- The requested “boilerplate” is the Markdown QA-plan scaffold, not a second planner model or a separate product template.
- The v4 frozen source snapshot remains the intake authority; no source refetch is needed.
- The v4 control's 53 priority-marked scenarios are the provisional semantic reference. Its stale summary count of 37 is ignored.
- The new experiment may produce more than 19 scenarios, but scenario count is diagnostic only; semantic retention and executable oracles determine quality.
- Official winner selection remains blocked on human golden adjudication. The plan permits a provisional comparison but must label it analyst-only.
- The approved success target is `≤8 missing / ≥60% weighted retention`.
- Legacy History List serialization remains required for disposition; it may terminate only as covered or as a source-backed explicit exclusion.

## Out of scope

- Removing or changing production QA-plan-orchestrator phases.
- Editing the canonical production template before the experiment demonstrates improvement.
- Refetching Jira, Confluence, PR, Figma, wiki, or XF evidence.
- Promoting BCIN-8194 candidate obligations to approved golden status.
- Executing browser QA scenarios generated by the plan.
- Publishing, pushing, or opening a pull request without a later request.

## File structure

- Create `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/README.md`: experiment contract and exact operator commands.
- Create `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/config.json`: IDs, source/template digests, call budget, lens registry version, thresholds, and trial IDs.
- Create `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/templates/qa-plan-coverage-boilerplate.md`: canonical layers, source audit, coverage-lens dispositions, and Journey Synthesis Table scaffold.
- Create `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/coverageLenses.mjs`: immutable nine-lens registry and pure disposition validation.
- Create `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/analysisContract.mjs`: typed `coverage_brief.json` validation and Markdown projection.
- Create `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/planContract.mjs`: title, fixture, priority, source, risk, canonical-layer, lens, journey, and placeholder validators.
- Create `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/prompts.mjs`: analyze/review/refactor prompts and draft prompt bound to the richer boilerplate.
- Create `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/workflow.mjs`: pure four-call router.
- Create `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/usage.mjs`: exact-or-estimated usage sidecar production using `lib/run-trace/llm.mjs`.
- Create `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/comparison.mjs`: normalize the control to its 53 priority scenarios and calculate full/partial/missing/skipped retention.
- Create `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/runContext.mjs`: experiment-specific run identity, pipeline, and trace helpers.
- Create `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/preparation.mjs`: freeze the same source pack and create candidate runs.
- Create `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/armExecution.mjs`: dispatch, completion, validation, scoring disclosure, and final report.
- Create `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs`: `prepare`, `next`, `complete`, `compare`, and `verify` CLI.
- Create focused tests under `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/`.
- Modify `tools/run-dashboard/skillRegistry.mjs`: register the v5 pipeline.
- Modify `tools/run-dashboard/tests/skillRegistry.test.mjs`: pin v5 registry behavior.

## Stages

**Integration branch:** `codex/qpo-dynamic-template-v5`

### Stage 1 — Coverage-aware boilerplate and typed analysis

**Milestone:** A frozen v5 boilerplate and typed analysis contract require every missing-point lens, all six source families, the ten canonical layers, and a valid journey scaffold without inventing unsupported behavior.

**Branch:** `codex/qpo-dynamic-template-v5-s1`

**Files touched:** `config.json`, `templates/qa-plan-coverage-boilerplate.md`, `lib/coverageLenses.mjs`, `lib/analysisContract.mjs`, `lib/prompts.mjs`, and their focused tests.

**Interfaces:**

- `coverageLenses(): readonly CoverageLens[]`, where each lens has `{ id, title, canonical_layer, explanation }`.
- `validateCoverageBrief(value): { ok, errors, brief }`.
- `renderCoverageBrief(brief): string`.
- `buildAnalyzePrompt({ snapshot, lensRegistry, outputJsonPath, outputMarkdownPath }): string`.
- `buildDraftPrompt({ snapshot, briefPath, templatePath, outputPath }): string`.

**Steps:**

- [x] Write failing tests proving the lens registry contains exactly the nine stable IDs described in Context and that IDs/layers are unique.
- [x] Write failing tests rejecting a coverage brief with a missing source family, missing risk source reference, unknown lens, missing lens disposition, or `not_applicable` without both reason and source refs.
- [x] Implement the immutable lens registry and pure brief validator.
- [x] Write the experiment-only boilerplate with exact `Feature QA Plan (<FEATURE_ID>)`, `## Pre-Requisites`, `## Coverage Draft`, ten canonical layers, standard Platform/Upgrade/UI Responsive/Pendo stubs, `## Coverage Lens Dispositions`, `## Source Traceability Audit`, and the exact six-column `## Journey Synthesis Table` header.
- [x] Add explicit boilerplate instructions that unsupported lenses are dispositioned under Out of Scope rather than converted into speculative scenarios.
- [x] Implement analyze and draft prompts that cite the frozen snapshot digest, list every source artifact path, require stable `RISK-###` IDs, and bind the output to the v5 boilerplate digest.
- [x] Run `npx vitest run skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/coverageLenses.test.mjs skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/analysisContract.test.mjs skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/prompts.test.mjs` and require exit 0.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Lens and brief contracts | `npx vitest run skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/coverageLenses.test.mjs skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/analysisContract.test.mjs` | Exit 0; all tests pass |
| A2 | Template and prompt binding | `npx vitest run skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/prompts.test.mjs` | Exit 0; template digest and all source paths are asserted |
| A3 | Placeholder safety | `rg -n '<(?:Object-Type|fixture name|minimal shape|purpose tag|user fixture|profile description)>' skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/templates/qa-plan-coverage-boilerplate.md` | Exit 1; no unresolved executable placeholder shapes |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Boilerplate structure | Open `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/templates/qa-plan-coverage-boilerplate.md` | All canonical layers and missing-point prompts are distinct; N/A guidance is explicit; no scenario content is pre-decided | `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/stage-1-template-review.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Every missing-point lens has a stable required disposition | A1, E1 |
| The template exposes canonical layers and journey synthesis | A2, E1 |
| Unsupported behavior is not invented | A1, E1 |

### Stage 2 — Deterministic gates, conditional routing, and truthful token telemetry

**Milestone:** The v5 router uses no more than four calls, triggers review for any missing structural/lens/journey requirement, and records exact-or-estimated tokens for every completed call.

**Branch:** `codex/qpo-dynamic-template-v5-s2`

**Files touched:** `lib/planContract.mjs`, `lib/workflow.mjs`, `lib/usage.mjs`, `lib/runContext.mjs`, `lib/armExecution.mjs`, and focused tests.

**Interfaces:**

- `validateDynamicPlan(text, { brief, requiredFamilies, templateSha256 }): PlanValidation`.
- `nextAction(state): { action, selected, reason, calls_used, calls_remaining }`.
- `writeUsageSidecar({ promptPath, outputPath, runtimeUsage }): Promise<UsageDocument>`.
- `completeAction(runDir, action, { runtimeUsage }): Promise<RouteDecision>`.

**Steps:**

- [x] Write failing plan-contract tests for the exact feature title, Pre-Requisites form, priority scenarios, six-family traceability, ten canonical layers, Platform/Upgrade/UI Responsive/Pendo dispositions, every `RISK-###`, all nine lens IDs, Journey Synthesis header/rows, verbatim scenario-title chains, Unicode arrows, and zero unresolved placeholders.
- [x] Implement the plan contract as small pure validators returning named blocking gaps rather than one Boolean.
- [x] Write failing router tests proving analyze/draft are mandatory, a fully valid draft completes in two calls, any contract gap selects review, blocking review findings select refactor, and a fifth completion is refused.
- [x] Implement the pure router with the validation object as its only quality input; do not read the golden or control plan.
- [x] Write failing usage tests for exact runtime counters, estimated fallback from persisted prompt/output, zero-counter rejection, missing-output unmeasurable state, and source propagation into the LLM completion trace.
- [x] Implement usage sidecars with `classifyTokens`, `buildUsageSidecarDocument`, and `usageSidecarPath` from `lib/run-trace/llm.mjs`.
- [x] Emit ordinary stage, step, gate, I/O, and LLM rows for every route decision and validation result.
- [x] Run `npx vitest run skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/planContract.test.mjs skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/workflow.test.mjs skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/usage.test.mjs skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/armExecution.test.mjs` and require exit 0.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Structural and coverage gates | `npx vitest run skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/planContract.test.mjs` | Exit 0; every named mutation is detected |
| A2 | Four-call router | `npx vitest run skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/workflow.test.mjs` | Exit 0; no state selects a fifth call |
| A3 | Token truthfulness | `npx vitest run skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/usage.test.mjs` | Exit 0; exact and estimated sources remain distinguishable and zero is never fabricated |
| A4 | Trace integration | `npx vitest run skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/armExecution.test.mjs lib/run-trace/tests/metrics.test.mjs` | Exit 0; completed calls have token source and validation gates |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Router decision narrative | Open the test fixture `run_report.json` generated by `armExecution.test.mjs` | Analyze/draft are mandatory; review/refactor include concrete selected/skipped reasons; token source is exact or estimated | `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/stage-2-router-review.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| The workflow never exceeds four calls | A2 |
| Missing information routes to review | A1, A2, E1 |
| Every completed call has truthful token telemetry | A3, A4, E1 |

### Stage 3 — Reproducible harness and dashboard registration

**Milestone:** One CLI can prepare, advance, complete, compare, and verify a BCIN-8194 v5 run whose source/template identities and every process step are visible in the error-analysis dashboard.

**Branch:** `codex/qpo-dynamic-template-v5-s3`

**Files touched:** `README.md`, `config.json`, `lib/preparation.mjs`, `lib/comparison.mjs`, `run.mjs`, harness tests, `tools/run-dashboard/skillRegistry.mjs`, and registry tests.

**Interfaces:**

- `prepareExperiment({ mainRoot, sourceRunDir, trialId }): Promise<Manifest>`.
- `compareToControl({ candidatePlanPath, controlPlanPath }): Promise<Comparison>`.
- CLI: `run.mjs <prepare|next|complete|compare|verify>`.

**Steps:**

- [x] Write failing preparation tests that reject missing source families, a source digest other than the pinned v4 digest, an existing trial ID, a changed boilerplate digest, and a run lacking experiment metadata.
- [x] Implement preparation by reusing the v4 frozen-source builder without modifying the v4 configuration or outputs.
- [x] Write failing comparison tests that extract exactly the control's 53 priority-marked scenarios and exclude category headers and explicit-exclusion metadata from the denominator.
- [x] Implement full/partial/missing/skipped normalization and weighted retention `(full + 0.5 × partial) / non-skipped`.
- [x] Implement the CLI and README commands with fixed pilot ID `v5-pilot-1` and repeat IDs `v5-repeat-1`, `v5-repeat-2`, and `v5-repeat-3`.
- [x] Register `qa-plan-orchestrator-dynamic-template-v5` in the dashboard skill registry with stages `experiment_prepare`, `evidence_analysis`, `plan_generation`, `conditional_review`, and `experiment_score`.
- [x] Add verification that the source digest, template digest, call budget, calls used, model/token source, artifacts, and comparison output are present in `run_report.json`.
- [x] Run the focused harness and dashboard tests and require exit 0.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Harness lifecycle | `npx vitest run skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/preparation.test.mjs skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/run.test.mjs` | Exit 0; prepare/advance/complete/verify fixtures pass |
| A2 | Comparison denominator | `npx vitest run skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/comparison.test.mjs` | Exit 0; reference count is exactly 53 |
| A3 | Dashboard registration | `npx vitest run tools/run-dashboard/tests/skillRegistry.test.mjs tools/run-dashboard/tests/runRecordCard.test.mjs` | Exit 0; v5 stages and experiment identity render |
| A4 | Architecture ratchets | `npm run ratchet:trace && npm run ratchet:qpo` | Exit 0; no new unassigned violations |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | V5 dashboard fixture | Open the v5 fixture run card produced by the dashboard test | Experiment, workflow, trial, source/template digest, call budget, route decisions, token source, and validation gates are legible | `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/stage-3-dashboard-review.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| The experiment is reproducible and immutable | A1 |
| Comparison uses the true 53-scenario reference | A2 |
| Every process is inspectable in the dashboard | A3, E1 |

### Stage 4 — BCIN-8194 pilot and gap analysis

**Milestone:** `v5-pilot-1` finishes with the pinned evidence digest, at most four calls, zero structural/lens gaps, measurable exact-or-estimated tokens, and a comparison report against both v4 dynamic and control.

**Branch:** `codex/qpo-dynamic-template-v5-s4`

**Files touched:** no committed source files beyond corrections driven by failed tests; runtime artifacts under `output/qa-plan-orchestrator-dynamic-template-v5/` and evidence under `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/`.

**Steps:**

- [x] Run `node skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs prepare --source-run-dir /Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260804T150842Z-d00df121 --trial-id v5-pilot-1`.
- [x] Advance `analyze` and dispatch exactly the emitted manifest; save both typed JSON and readable Markdown analysis artifacts.
- [x] Advance `draft` and dispatch exactly the emitted manifest using the frozen v5 boilerplate.
- [x] Allow the deterministic router to skip or select review/refactor; never force either decision manually.
- [x] Run `node skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs verify --trial-id v5-pilot-1` and require exit 0.
- [x] Compare the candidate plan to the v4 control and v4 dynamic plan through qa-plan-gap-miner; normalize the report to the control's 53 scenarios.
- [x] Write `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/pilot-analysis.md` with scenario totals/priorities/layers, full/partial/missing/skipped counts, time, calls, exact-or-estimated tokens, and lens dispositions.
- [x] Capture the run in the live dashboard at `http://127.0.0.1:4317/`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Pilot invariants | `node skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs verify --trial-id v5-pilot-1` | Exit 0; pinned digest, calls ≤4, zero blocking gaps, all calls token-measured |
| A2 | Live dashboard | `curl -fsS http://127.0.0.1:4317/` | HTTP 200 |
| A3 | Semantic target | `node skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs compare --trial-id v5-pilot-1` | Exit 0; missing ≤8 and weighted retention ≥0.60 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Generated plan quality | Open the v5 `qa_plan_final.md` | Missing-point areas are concrete or explicitly N/A; canonical layers are not empty decoration; Journey chains match scenario titles | `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/pilot-plan-review.md` |
| E2 | Runtime instrumentation | Open the `v5-pilot-1` run at `http://127.0.0.1:4317/` | Every call, decision, artifact, token source, gate, error, and elapsed time is visible | `output/playwright/qpo-dynamic-template-v5/pilot-dashboard.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| The pilot respects digest and budget | A1 |
| The pilot improves semantic retention | A3, E1 |
| The complete process is instrumented | A1, A2, E2 |

### Stage 5 — Three repeats and phase-obsolescence recommendation

**Milestone:** Three repeated v5 trials produce a stable median comparison and an evidence-backed recommendation about which fixed QPO responsibilities the dynamic-boilerplate workflow can replace.

**Branch:** `codex/qpo-dynamic-template-v5-s5`

**Files touched:** runtime artifacts and `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/final-report.md`.

**Entry gate:** Stage 4 must pass all blocking checks. If the pilot misses the semantic target, stop and revise the template/validators instead of spending three more runs.

**Steps:**

- [x] Run the identical workflow with trial IDs `v5-repeat-1`, `v5-repeat-2`, and `v5-repeat-3` against the same source and template digests.
- [x] Verify each trial independently; do not average away a failed digest, gate, missing call receipt, or budget breach.
- [x] Compute median and range for weighted retention, full/partial/missing scenarios, wall time, calls, and token totals, retaining exact-versus-estimated source labels.
- [x] Separate responsibilities into `retained`, `replaced by boilerplate/gate`, `still missing`, and `cannot conclude` rather than declaring whole numbered phases obsolete.
- [x] Write the final report with a decision table for coverage spine, coverage ledger, canonical grouping, XF audit, review/refactor, checkpoint, quality refactor, and finalization responsibilities.
- [x] Keep official aggregate score `unscored` unless a human-approved golden and per-arm mappings are supplied.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Repeat cohort | `node skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs verify --trial-id v5-repeat-1 && node skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs verify --trial-id v5-repeat-2 && node skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs verify --trial-id v5-repeat-3` | Exit 0 for all three |
| A2 | Cohort stability | `node skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs compare --cohort v5-repeat-1,v5-repeat-2,v5-repeat-3` | Exit 0; median retention ≥0.60, every trial missing ≤8, no digest/budget/telemetry failures |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Final responsibility recommendation | Open `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/final-report.md` | Claims are responsibility-level, cite repeated results, distinguish uncertainty, and do not call a phase obsolete from raw scenario count alone | Same report |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Improvement repeats under the same evidence/template | A1, A2 |
| Obsolescence claims are evidence-bounded | E1 |

## Review checklist

- [x] Approve the interpretation of “bioploarte” as the QA-plan boilerplate.
- [x] Approve experiment-only template isolation before any production-template change.
- [x] Approve the nine coverage lenses and Journey Synthesis requirement.
- [x] Approve the four-call routing policy.
- [x] Approve the pilot thresholds: missing `≤8`, weighted semantic retention `≥60%`, zero structural/lens gaps.
- [x] Keep legacy History List serialization required for disposition; permit only a source-backed explicit exclusion.
- [x] Approve one pilot followed by three repeats only after the pilot passes.

## Execution handoff

After approval, implement Stage 1 first on `codex/qpo-dynamic-template-v5`. Do not execute `v5-pilot-1` until Stages 1–3 pass their automated and eyeball gates.
