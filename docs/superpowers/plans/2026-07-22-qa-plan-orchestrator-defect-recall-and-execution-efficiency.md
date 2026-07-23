# QA Plan Orchestrator Defect Recall and Execution Efficiency Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** Canonical consolidated and grilled plan (decisions accepted 2026-07-23). It incorporates the accepted content from `.claude/worktrees/qa-plan-orchestrator-fix-7b3d50/docs/2026-07-22-qa-plan-orchestrator-defect-informed-fixes/plan.md` and `amendments-to-implementation-plan.md`; those files are historical inputs, not parallel execution plans.

**Goal:** Make `qa-plan-orchestrator` produce plans that directly cover defect-shaped state transitions and boundaries, reject infeasible P0/P1 fixtures, and hand `qa-browser-test` a risk-ordered execution contract that avoids unnecessary scenario×surface expansion.

**Architecture:** Keep the existing evidence → spine → ledger → draft → review pipeline, but add structured risk vectors, evidence-backed value equivalence, and hard P0/P1 traceability gates. Phase 5a will audit fixture feasibility with typed observability preflights. Phase 7 will emit a deterministic `qa_execution_contract.json`; `qa-browser-test` will consume it through an `off → shadow → enforce` coverage-contract-v3 rollout, selecting an evidence-first master per campaign and unlocking required canaries only after master success. Confirmed execution facts flow back through the existing object inventory and reviewed knowledge/gap-miner paths. Delivery remains one canonical program with three independently shippable milestones: planner quality, execution contract, and learning loop.

**Tech Stack:** Node.js 22+ ESM, Vitest, Markdown/XMindMark plans, JSON sidecars, existing orchestrator spawn bridge, native filesystem APIs.

## Global Constraints

- Follow `CLAUDE.md`: pure transformations, immutable data, explicit I/O boundaries, modules under 200 lines, functions under 50 lines.
- TDD is mandatory: write a failing test before each implementation change.
- Keep skills flat under `skills/<name>/`; do not add GitHub Actions.
- Agent-generated structured analysis is allowed; script-generated prose reports are not.
- Never invent or silently mark a fixture feasible. Unknown authorability is a visible `unverified` result.
- Preserve backward compatibility: an old plan with no `qa_execution_contract.json` remains coverage-contract v1/v2; a present but invalid/stale sidecar fails closed.
- A platform/surface N/A requires positive evidence. Silence produces a cheap P3 presence smoke, not exclusion.
- Do not mutate shared knowledge from planner inference. Only execution-confirmed facts may be recorded automatically; boundary-registry changes remain reviewable proposals.
- The separate `progressReconciler.mjs` integrity fix must land or be rebased first. This plan owns only coverage-contract-v3 consumption changes in that file.
- Use deterministic semantic IDs for risks, checks, campaigns, and feedback probes; sequential ordinals are display-only.
- Benchmark fixtures and feedback sidecars are typed, sanitized, and secret-scanned before commit or knowledge ingestion.
- Implementers may prepare evidence but may not self-approve holdout adjudication, v3 enforcement, XF publication, or shared-registry changes.

---

## Diagnosis Baseline

### Defect recall

| Feature | Directly covered by original plan | Partial/adjacent coverage | Missed or contradicted |
| --- | ---: | ---: | ---: |
| BCIN-8337 | 0 | 5 | 8 |
| BCIN-8171 | 0 | 2 | 7 |

The important misses are interaction-shaped, not category-shaped:

- BCIN-8337: outline mode × hierarchical checkbox toggle × actual sort behavior; dashboard authoring × subtotal `None`; hidden subtotal × option visibility; 1/2/3+ row metrics × criteria contents; attribute/metric ordering × dropdown membership; Developer → Library persistence; Android rendering.
- BCIN-8171: empty folder → Tree → Flat; search → folder switch; attribute child → parent return with sort restore; header context menu (distinct from row context menu); prompt/Python/MDX subtype resolution; SAP vs non-SAP hierarchy gating; shared qualification-panel date handling.

The plans contain broad nearby coverage, but nearby coverage is not a reproduction oracle. For example, “checkbox persists after reopen” cannot catch “unchecked checkbox still executes hierarchical sort and reopens checked.” Likewise, “mixed object types render metadata” does not guarantee Python/MDX/prompt subtype mappings.

### Execution efficiency

The BCIN-8337 browser run provides the baseline:

- 77 source scenarios became 244 browser units plus 3 unsupported units.
- 41 planner prerequisites became 55 provisioned entries because accounts, environments, aliases, and physical objects were not separated cleanly.
- Four core fixtures were only partial or unusable (`RPT_ColMetricAllDataTypes`, `RPT_RowMetricAllDataTypes`, `Metric-OP grid`, `Derived-attribute grid`).
- The run consumed 291,131 tokens and about 16.4 hours of recorded duration while 173 task scenarios remained pending.
- `test_progress.md` contained empty checks, `null = null`, duplicate `Test 0` sections, and a stale summary inconsistent with `task.json`.

### Root causes

1. `phase4aEvidenceSections.mjs` asks for every entry point, user type, data variant, and error path, but does not require transition/boundary risk vectors or forbid Cartesian execution.
2. `coverageSpine.mjs` represents values and declared interactions, but there is no hard contract proving that high-risk state transitions from Jira defects, PR diffs, or shared dependencies become direct scenarios.
3. GitHub is an optional source family and was absent from both examined runs, so implementation blast radius and shared-dependency changes were not planning inputs.
4. `qa-dep-classifier` currently says every `Iterates:` member must bind to a fixture and must not be deferred, which encourages fabricated or impossible test data.
5. `qa-browser-test` selects a master mode, not one master surface/mode coordinate; every authoring surface receives exhaustive checks.
6. Markdown is simultaneously human output and machine execution input. The consumer must infer fixture, check, priority, and scheduling semantics that the producer already knew.
7. Values have no explicit representative/promoted/collapsed contract, so planning alternates between exhaustive enumeration and accidental sampling. It cannot substitute an authorable representative or preserve a context-critical boundary value deterministically.
8. Feasibility and boundary lessons are not fed back through an evidence-provenance loop, so later runs rediscover the same blocked fixtures and falsified equivalence claims.

---

## Consolidation Decisions

| Amendment | Consolidated location | Decision |
| --- | --- | --- |
| G1 value equivalence/criticality | Task 4B | Added as a first-class spine contract; this is the major architectural addition. |
| G2 recurring mode/state bank | Task 3 | Added as conditional taxonomy input, not unconditional checklist expansion. |
| G3 knowledge write-back | Tasks 5–8 | Split into plan-time read, Phase-7 feedback probes, execution-time evidence capture, and reviewed registry/knowledge updates. Phase 7 does not claim run confirmation. |
| G4 terminal journey legs | Task 4 | Added to Phase 4b/6 contracts and direct traceability. |
| G5 silent-absence N/A | Tasks 3–4 | Strengthened: N/A needs positive evidence; silence becomes P3 presence smoke. |
| G6 benchmark/XF/coordination | Tasks 1, 7, 8 | Added paraphrase cases and Stage-B review; removed duplicate ownership of generic progress reconciliation fixes. |

---

## Grill-Resolved Operating Contracts

These decisions are normative. Task text below implements them; when older wording conflicts, this section wins.

### Delivery milestones and approval authority

| Milestone | Scope | Exit authority | Independent exit gate |
| --- | --- | --- | --- |
| A — Planner quality | Tasks 1–5, including Task 4B | Planner maintainer; blind score by independent QA architect | Training regressions, proportionality control, blind holdout, no unresolved P0/P1 equivalence or route |
| B — Execution contract | Tasks 6–7 | Browser-test maintainer | v3 tests, four-feature shadow comparison, amplification/fixture gates, explicit `shadow → enforce` approval |
| C — Learning loop | Task 8 | Knowledge curator + planner maintainer | Confirmed fact reuse, failed-attempt non-promotion, reviewed boundary proposal, XF reviewer reasons |

Failure in Milestone B or C does not roll back Milestone A. One person may hold multiple roles, but the BCED-4819 holdout adjudicator cannot be the implementation owner.

### Benchmark roles, isolation, and fixed gates

| Role | Feature | Fixed gate |
| --- | --- | --- |
| Training regression | BCIN-8337 | 100% known High-risk direct recall; total direct recall ≥85%; no contradictions; initial amplification ≤1.5 |
| Training regression | BCIN-8171 | 100% known High-risk direct recall; total direct recall ≥80%; no contradictions |
| Blind predictive holdout | BCED-4819 | 100% direct recall for defects visible before cutoff; 100% of seven High-priority shapes and ≥70% predictive direct recall for post-cutoff defects; binding remapping, nested composition, cross-page transitions, and undo/redo all represented |
| Proportionality negative control | BCIN-2681 | BCIN-7994 direct; ≥4/5 defects direct; ≤40 executable scenarios; no unsupported outline/subtotal/empty-container/child-navigation/composition risks; amplification ≤1.5 |

Benchmark rules:

- Record an evidence cutoff timestamp and classify defects as `known_at_cutoff` or `predictive_after_cutoff`. Post-cutoff defect titles, fix PRs, and postmortems never enter planner inputs.
- Freeze sanitized fixtures and stable SHA-256 digests before implementation. Redact credentials, tokens, hosts, private URLs, GUIDs, and object IDs with stable typed placeholders; run a secret scan.
- BCED-4819 inputs exclude every article, registry row, gap-miner output, PR key, or source reference derived from BCED-4819. Freeze the exact active-knowledge digest; only after scoring may the holdout teach the system.
- Structural scoring is authoritative: one scenario must carry the required precondition, transition, boundary, coordinate, and typed oracle, or an explicit dependency chain must connect them. Text/LLM similarity proposes matches only; an independent reviewer adjudicates holdout semantics.
- Any semantic judge must achieve ≥90% agreement on a sealed calibration set. Run three independent generative trials with frozen model ID, prompt digest, evidence digest, and generation settings; all trials must cover known High risks and contain zero contradictions. Predictive total recall uses the median, never the best trial.
- If BCED-4819 fails, revise only general mechanisms, retire it as the holdout, and select a replacement whose defects were not inspected during the revision. Never tune the gate after seeing results.

### Evidence states, precedence, and surface scope

- GitHub evidence state is one of `available`, `legitimately_empty`, `pre_implementation`, or `unavailable`. Auth/network/tool failure is `unavailable`, never an empty result. If Jira names implementation PRs and GitHub is unavailable, P0/P1 finalization blocks. `pre_implementation` requires a refresh before execution; `--refine` retries both nonterminal states.
- Expected behavior comes from approved Jira AC/design; a conflicting implementation or observation creates a risk. Change impact comes from verified diffs/dependencies. Fixture feasibility comes from current execution/capability evidence. Inventory proves existence and observed capabilities only. Reviewed knowledge is a prior and never overrides newer direct evidence.
- Candidate surfaces are capability-matrix-supported surfaces for the feature's product family, union surfaces named by Jira/design/PR/release configuration. Do not start from every company platform. Evidence-confirmed unsupported surfaces may be N/A; silent candidate surfaces get at most one primary-behavior P3 presence smoke per platform family, with no value/mode multiplication.
- Workstation routes are capability-specific: `workstation_via_webstation` is browser-verifiable only when that behavior has confirmed WebStation parity; `workstation_native_editor` covers Report Editor/Dashboard Editor or native-shell behavior without parity. Cross-surface journeys may combine native authoring with Library/WebStation consumption.

### Value equivalence and registry lifecycle

- The resolver proposes equivalence; deterministic validation resolves every `change_id`, `design_contract_id`, or reviewed-knowledge ID. Free-text citations cannot prove collapse. P0/P1 collapse requires positive shared-path/common-oracle evidence plus reviewer confirmation.
- When equivalence remains unresolved: P0/P1 blocks finalization until evidence, promotion, or explicit reprioritization; P2/P3 executes one feasible representative plus one applicable boundary canary and records `equivalence_status: unverified`. Never expand the full Cartesian product.
- A single defect creates a feature-local boundary/mode-state candidate. Shared-registry promotion requires the same mechanism in two independent features, or one Critical/P0 shared-component incident. Every row records owner, provenance, introduction date, match count, execution yield, skips/false positives, and status.
- Review rows above 30% false-positive rate. Deprecate rows with no valid application for two release trains unless a reviewer preserves them with a reason. Deprecated rows remain auditable and are not injected.

### Fixture observability and knowledge provenance

- Replace `observable: true` with a typed contract: `oracle_kind`, `required_probe`, measurable threshold, and `preflight_evidence_ref`. For order assertions, require at least two distinct values and an observable order delta. P0/P1 execution blocks on false/unverified preflight; representative substitution happens before manual escalation.
- A successful run may verify only the exact surface, route, environment alias, and build. One failure remains `unverified`; `unsupported` requires authoritative evidence or two reproducible clean-session failures with the same diagnosed product limitation.
- Facts record `surface`, `route`, `environment_alias`, `build`, `observed_at`, and `source_run`. Outside the recorded release train or after 90 days, downgrade to `unverified` pending confirmation.
- Feedback uses an allowlisted schema, relative `result_ref`, and environment alias/hash. It contains no credentials, authenticated URLs, cookies, tokens, raw HTTP bodies, screenshots, or unrestricted error text; collection rejects schema/redaction failures.

### Execution contract, scheduling, and run accounting

- Version fields are distinct: `execution_contract_schema_version: 1` and `browser_coverage_contract_version: 3`. Rollout mode is `off`, `shadow`, or `enforce`. `shadow` builds/compares v3 but executes legacy. A missing sidecar on an old plan may fall back; a present invalid, unsupported, or digest-mismatched sidecar fails closed. Rollback changes mode to `off` without deleting artifacts.
- Select a master per campaign: evidence-named surface → changed behavior's authoring/trigger surface → verified feasible/observable coordinate → lowest setup/reset cost → lexical tie-break. Record selected and rejected reasons. Cross-surface journeys are ordered multi-leg campaigns, not one-surface canaries.
- Run master first. Master failure blocks dependents and optional canaries; only declared diagnostic canaries may run. Master success unlocks mandatory P0/P1 risk canaries; P2/P3 canaries run within budget. Cross-surface persistence legs are mandatory.
- Campaigns declare `required_initial_state`, `state_mutations`, `reset_strategy`, `idempotent`, `depends_on`, and `must_run_in_order`. Batch only state-compatible checks. Reset failure blocks every campaign sharing contaminated state.
- Product assertion failure stops that campaign's dependents but not independent P0/P1 work. Fixture failure blocks consumers of that fixture. Auth/environment/build-health failure pauses the run. P2/P3 starts only when every runnable P0/P1 campaign is terminal.
- Status meanings are exact: `pending` is runnable/not dispatched; `conditional` is an inactive canary; `deferred` is approved budget trim; `manual_required` is non-browser required evidence; `blocked` lacks a prerequisite; `unsupported` is evidence-confirmed product scope. Conditional/deferred do not prevent completion; required manual gates do. An append-only journal owns all tallies.
- Initial amplification = `(initially schedulable master units + mandatory canaries) / unique executable logical checks` and must be ≤1.5. Conditional/diagnostic canaries count only when activated; realized amplification must be ≤2.0. Manual/unsupported rows are reported separately. P0/P1 fixture-block rate is 0%; total fixture-block rate is ≤5%.
- P0/P1 direct coverage is mandatory and cannot be silently trimmed. Deduplicate only identical transition/oracle/fixture-state/route checks. P2/P3 consumes remaining budget; excess becomes `deferred_coverage[]` with risk ID, cost, reason, and approval. One value dimension may not exceed 15% of executable checks without distinct-path evidence.

---

## File Map

### New planner modules

- `skills/qa-plan-orchestrator/scripts/lib/risk/riskVectorContract.mjs` — parse and validate risk vectors.
- `skills/qa-plan-orchestrator/scripts/lib/risk/riskTraceabilityContract.mjs` — prove risks map to direct scenario chains.
- `skills/qa-plan-orchestrator/scripts/lib/risk/evidenceStateContract.mjs` — classify source availability without collapsing failures into empty evidence.
- `skills/qa-plan-orchestrator/scripts/lib/risk/semanticId.mjs` — stable IDs for normalized risks, checks, campaigns, and probes.
- `skills/qa-plan-orchestrator/scripts/lib/spine/valueEquivalence.mjs` — partition dimension values and validate representative/promoted/collapsed metadata.
- `skills/qa-plan-orchestrator/scripts/lib/execution/fixtureFeasibilityContract.mjs` — validate fixture kinds, authorability, routes, and P0/P1 blocking rules.
- `skills/qa-plan-orchestrator/scripts/lib/execution/observabilityContract.mjs` — validate typed oracle preconditions and fixture probes.
- `skills/qa-plan-orchestrator/scripts/lib/execution/executionContractBuilder.mjs` — pure builder for `qa_execution_contract.json`.
- `skills/qa-plan-orchestrator/scripts/lib/execution/executionContractSchema.mjs` — v1 schema validation for the planner sidecar.
- `skills/qa-plan-orchestrator/benchmarks/defect-recall/sanitizeFixture.mjs` — deterministic typed redaction and secret scanning for committed replays.
- `skills/qa-plan-orchestrator/benchmarks/defect-recall/` — frozen four-role, time-sliced replay corpus and evaluator.
- `skills/qa-plan-orchestrator/references/value-boundary-classes.md` — reviewed standing boundary-class registry.

### Planner files to modify

- `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phase1ArtifactRequirements.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/runtimeSetup/runtimeEnv.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/phase0/runPhase0.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase3.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4aEvidenceSections.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4aScenarioSections.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase5a.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/spine/coverageSpine.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/spine/spineShapeValidator.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/spine/spineResolverPromptBlocks.mjs`
- `skills/qa-plan-orchestrator/references/interrogation-taxonomy.md`
- `skills/qa-plan-orchestrator/references/phase4b-contract.md`
- `skills/qa-plan-orchestrator/references/review-rubric-phase5a.md`
- `skills/qa-plan-orchestrator/references/review-rubric-phase6.md`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase3.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase5a.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase6.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/objectsManifestEmitter.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/final/phase7PlanPromotion.mjs`
- `.claude/agents/qa-dep-classifier.agent.md`
- `.github/agents/qa-dep-classifier.agent.md`
- `.claude/agents/qa-spine-resolver.agent.md`
- `.github/agents/qa-spine-resolver.agent.md`
- `skills/qa-plan-orchestrator/SKILL.md`

### Browser consumer files to modify

- `skills/qa-browser-test/scripts/lib/coverage-contract/manifestBuilder.mjs`
- `skills/qa-browser-test/scripts/lib/coverage-contract/masterMode.mjs`
- `skills/qa-browser-test/scripts/lib/coverage-contract/scheduler.mjs`
- `skills/qa-browser-test/scripts/lib/coverage-contract/feedbackRecorder.mjs`
- `skills/qa-browser-test/scripts/lib/coverage-contract/statusAggregate.mjs`
- `skills/qa-browser-test/scripts/lib/coverage-contract/checkJournal.mjs`
- `skills/qa-browser-test/scripts/lib/progress-tracking/progressBuilder.mjs`
- `skills/qa-browser-test/scripts/lib/progress-tracking/progressReconciler.mjs`
- `skills/qa-browser-test/scripts/lib/object-provisioning/inventorySyncHook.mjs`
- `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs`
- `skills/qa-browser-test/SKILL.md`

### Learning-loop files

- `skills/qa-plan-gap-miner/scripts/lib/buildBoundaryClassProposal.mjs` — turn falsified equivalence claims into reviewable proposals.
- `skills/qa-plan-gap-miner/scripts/runPhase.mjs` — emit proposals beside gap findings.
- `skills/strategy-knowledge/scripts/lib/ingest/rawCollector.mjs` — collect the exact browser feedback JSON sidecar as raw evidence.
- `skills/strategy-knowledge/scripts/lib/ingest/feedbackEvidenceValidator.mjs` — enforce typed, redacted feedback before knowledge ingestion.
- `skills/qa-plan-gap-miner/benchmarks/fixtures/BCIN-8337/` and `BCIN-8171/` — preserve Stage-B review outcomes.
- `skills/strategy-knowledge/knowledge/cross_functional/` — hold human-reviewed XF articles; no automatic publication.

---

### Task 1: Build the four-role, time-sliced acceptance benchmark

**Files:**
- Modify: `package.json`
- Create: `skills/qa-plan-orchestrator/benchmarks/defect-recall/cases.json`
- Create: `skills/qa-plan-orchestrator/benchmarks/defect-recall/run-eval.mjs`
- Create: `skills/qa-plan-orchestrator/benchmarks/defect-recall/fixtures/BCIN-8337/`
- Create: `skills/qa-plan-orchestrator/benchmarks/defect-recall/fixtures/BCIN-8171/`
- Create: `skills/qa-plan-orchestrator/benchmarks/defect-recall/fixtures/BCED-4819/`
- Create: `skills/qa-plan-orchestrator/benchmarks/defect-recall/fixtures/BCIN-2681/`
- Create: `skills/qa-plan-orchestrator/benchmarks/defect-recall/sanitizeFixture.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/benchmarks/defectRecall.test.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/benchmarks/fixtureSanitizer.test.mjs`

**Interfaces:**
- Consumes: sanitized cutoff-bounded evidence, pre-cutoff plan, sealed defect classification, active-knowledge digest, model/prompt digest, and optional independent adjudication rows.
- Produces: `evaluateCase(caseDef): { knownHighRiskRecall, knownRecall, predictiveHighShapeRecall, predictiveRecall, directDefectIds, contradictions, initialAmplification, realizedAmplification, infeasibleHighRiskRoutes, p0p1FixtureBlockRate, totalFixtureBlockRate, emptyChecks, executableScenarios, unsupportedRiskKinds, provenanceLeaks, semanticJudgeAgreement, trials }`.
- Produces: `sanitizeFixture(input, redactionMap): { sanitized, redactions, secretFindings, sha256 }` without mutating input.
- BCIN-8337/8171 have canonical and paraphrase assertion sets with identical classifications; BCED-4819 is sealed holdout; BCIN-2681 is proportionality control.

- [ ] **Step 1: Write the failing benchmark test**

```js
it('holds the four-role benchmark exit gate', async () => {
  const result = await evaluateCorpus(FIXTURE_ROOT)
  const featureResults = [result.BCIN_8337, result.BCIN_8171, result.BCED_4819, result.BCIN_2681]
  expect(result.BCIN_8337.knownHighRiskRecall).toBe(1)
  expect(result.BCIN_8171.knownHighRiskRecall).toBe(1)
  expect(result.BCIN_8337.knownRecall).toBeGreaterThanOrEqual(0.85)
  expect(result.BCIN_8171.knownRecall).toBeGreaterThanOrEqual(0.80)
  expect(result.BCED_4819.knownHighRiskRecall).toBe(1)
  expect(result.BCED_4819.predictiveHighShapeRecall).toBe(1)
  expect(result.BCED_4819.predictiveRecall).toBeGreaterThanOrEqual(0.70)
  expect(result.BCIN_2681.knownRecall).toBeGreaterThanOrEqual(0.80)
  expect(result.BCIN_2681.directDefectIds).toContain('BCIN-7994')
  expect(result.BCIN_2681.directDefectIds.length).toBeGreaterThanOrEqual(4)
  expect(result.BCIN_2681.executableScenarios).toBeLessThanOrEqual(40)
  expect(result.BCIN_2681.unsupportedRiskKinds).toEqual([])
  expect(result.corpus.p0p1FixtureBlockRate).toBe(0)
  expect(result.corpus.totalFixtureBlockRate).toBeLessThanOrEqual(0.05)
  expect(result.corpus.semanticJudgeAgreement).toBeGreaterThanOrEqual(0.90)
  expect(result.BCIN_8337.contradictions).toEqual([])
  expect(result.BCIN_8337.infeasibleHighRiskRoutes).toEqual([])
  expect(result.BCIN_8337.emptyChecks).toBe(0)
  expect(result.BCIN_8337.initialAmplification).toBeLessThanOrEqual(1.5)
  expect(result.BCIN_8337.realizedAmplification).toBeLessThanOrEqual(2)
  expect(featureResults.flatMap(({ provenanceLeaks }) => provenanceLeaks)).toEqual([])
  expect(featureResults.every(({ trials }) => trials.length === 3)).toBe(true)
})
```

- [ ] **Step 2: Run the test and record the expected red baseline**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/benchmarks/defectRecall.test.mjs`

Expected: FAIL showing zero direct High-risk recall in the training cases, missing holdout/control cases, the Android contradiction, infeasible fixtures, and amplification above 3.

- [ ] **Step 3: Add frozen inputs and a deterministic evaluator**

`cases.json` must record `evidence_cutoff`, `known_at_cutoff`, `predictive_after_cutoff`, required structured concepts, fixed thresholds, three-trial generation config, and the active-knowledge digest. The evaluator grants structural credit only when one scenario or explicit dependency chain contains every required concept; semantic judge output is a proposal requiring calibrated/adjudicated acceptance.

Build sanitized snapshots for all four features. `sanitizeFixture.mjs` replaces credential/token/host/private-URL/GUID/object-ID values with stable typed placeholders, rejects remaining secret patterns, and hashes sanitized bytes. BCED-4819's contamination scan rejects its feature key, 13 defect keys, seven PR keys, and derived knowledge/proposals from planner input artifacts. BCIN-2681 rejects irrelevant mode/state risk kinds unless direct source evidence names them.

- [ ] **Step 4: Add `npm run eval:defect-recall` and verify the evaluator itself**

Run: `npm run eval:defect-recall`

Expected: command exits non-zero against current snapshots and prints per-trial known/predictive misses, proportionality violations, contamination findings, contradictions, and amplification. The evaluator refuses holdout scoring when calibration agreement is below 0.90 or fixture secrets/provenance leaks exist.

- [ ] **Step 5: Commit**

```bash
git add package.json skills/qa-plan-orchestrator/benchmarks/defect-recall skills/qa-plan-orchestrator/scripts/test/benchmarks
git commit -m "test: add planner recall and proportionality benchmarks"
```

### Task 2: Make Jira defects and GitHub change impact first-class evidence

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/risk/evidenceStateContract.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phase1ArtifactRequirements.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runtimeSetup/runtimeEnv.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/phase0/runPhase0.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/promptDrafting/phase1ArtifactRequirements.test.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/runtimeSetup/runtimeEnv.test.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/risk/evidenceStateContract.test.mjs`

**Interfaces:**
- Produces `context/github_diff_<KEY>.md` and `context/github_traceability_<KEY>.md` on normal runs.
- GitHub traceability rows use: `change_id | source | component | changed_condition | shared_consumers | state_transition | boundary | surfaces | regression_oracle`.
- Produces `context/evidence_state_<KEY>.json` with per-source `status: available | legitimately_empty | pre_implementation | unavailable`, cutoff/update marker, artifact digest, and failure reason.

- [ ] **Step 1: Write failing tests for default GitHub inclusion and the richer artifact contract**

```js
expect(resolveRequestedSources({ requested: 'jira' })).toEqual(['jira', 'github'])
expect(buildPhase1ArtifactRequirements('github', 'BCIN-1', '/run', false))
  .toContain('changed_condition | shared_consumers | state_transition | boundary')
expect(classifyEvidenceState({ linkedChanges: ['PR-1'], fetchError: '401' }).status)
  .toBe('unavailable')
```

- [ ] **Step 2: Run the focused tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/promptDrafting/phase1ArtifactRequirements.test.mjs skills/qa-plan-orchestrator/scripts/test/runtimeSetup/runtimeEnv.test.mjs`

Expected: FAIL because GitHub is not default and its contract only names two files.

- [ ] **Step 3: Default GitHub on and define exact search behavior**

The GitHub evidence agent must search the exact Jira key across PR titles, bodies, commits, and linked child-defect keys; inspect diffs for changed conditions, count thresholds, state restoration, feature flags, platform branches, and shared package consumers. Distinguish a successful exact-key search with zero results (`legitimately_empty`), a plan before implementation (`pre_implementation`), and fetch/auth/tool failure (`unavailable`). When Jira names changes and GitHub is unavailable, mark P0/P1 finalization blocked.

- [ ] **Step 4: Refresh risk evidence on `--refine`**

On refine, always retry `unavailable` and `pre_implementation`; otherwise re-dispatch when the artifact fingerprint is older than the Jira/GitHub update marker. Preserve the evidence-hash no-op after a successful refresh. A `pre_implementation` plan carries a mandatory change-impact refresh before execution.

- [ ] **Step 5: Run tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/promptDrafting/phase1ArtifactRequirements.test.mjs skills/qa-plan-orchestrator/scripts/test/runtimeSetup/runtimeEnv.test.mjs skills/qa-plan-orchestrator/scripts/test/refine`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/risk/evidenceStateContract.mjs skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phase1ArtifactRequirements.mjs skills/qa-plan-orchestrator/scripts/lib/runtimeSetup/runtimeEnv.mjs skills/qa-plan-orchestrator/scripts/lib/phase0/runPhase0.mjs skills/qa-plan-orchestrator/scripts/test
git commit -m "feat: collect planner change impact evidence"
```

### Task 3: Add a structured risk-vector contract to Phase 3

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/risk/riskVectorContract.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/lib/risk/semanticId.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/risk/riskVectorContract.test.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/risk/semanticId.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase3.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase3.mjs`
- Modify: `skills/qa-plan-orchestrator/references/interrogation-taxonomy.md`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spine/spineResolverPromptBlocks.mjs`
- Modify: `.claude/agents/qa-spine-resolver.agent.md`
- Modify: `.github/agents/qa-spine-resolver.agent.md`

**Interfaces:**
- Produces `coverage_ledger_<KEY>.json.risk_vectors[]`.
- Risk shape:

```js
{
  id: 'risk_7e3f2a1c',
  display_id: 'RISK-1',
  kind: 'state-transition',
  priority: 'P0',
  source_refs: ['jira_related_issues_BCIN-8171.md#BCIN-9167'],
  preconditions: ['search results are active'],
  transitions: ['switch folder in popup tree'],
  boundaries: ['rapid repeat', 'different folder depth'],
  oracle: 'no application error and new folder contents render',
  coordinates: ['Library-Report/authoring'],
  fixture_capabilities: ['searchable folder tree'],
  change_ids: ['CHG-4'],
  evidence_status: 'available'
}
```

- [ ] **Step 1: Write parser/validator tests**

Cover the required kinds: `state-transition`, `boundary`, `option-membership`, `shared-dependency`, `platform`, `persistence`, and `negative-visibility`. Reject a P0/P1 row with no transition or observable oracle. Assert that reordered equivalent inputs produce the same semantic ID and a changed transition produces a new ID plus an ID-migration row.

- [ ] **Step 2: Run the tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/risk/riskVectorContract.test.mjs`

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement pure validation and Phase 3 prompt rules**

Phase 3 must emit `## Change Impact Inventory` and `## Risk Interaction Matrix` in Markdown and aligned `risk_vectors[]` in JSON. It must derive interactions from Jira defects, design matrices, GitHub changed conditions, shared consumers, and platform branches. A category-only row such as “test sorting regression” is invalid. Generate canonical IDs from normalized kind/source IDs/coordinate/transition/oracle kind; keep ordinals display-only and emit `id_migrations[]` after semantic refinement.

Add a conditional `mode-state` bank to `interrogation-taxonomy.md`: `outline`, `subtotal-visibility`, `empty-container`, `search-active`, `view-mode-toggle`, and `navigate-into-child-and-back`. Each entry must define `applies_when`; the resolver consults the bank even when no defect or PR names the state, but emits only applicable state risks. Keep the two resolver agent mirrors byte-identical.

Build the candidate coordinate universe from capability-matrix-supported surfaces for the feature product family plus evidence/release-named surfaces. Evidence-confirmed unsupported coordinates may be N/A. Silence on a candidate yields one P3 primary-behavior presence smoke per platform family; never multiply it across values/modes. Model Workstation per capability as `workstation_via_webstation` when parity is proven or `workstation_native_editor` for Report Editor, Dashboard Editor, or native-only behavior.

- [ ] **Step 4: Make Phase 3 post-validation blocking**

The post-validator resolves every source/change/design/knowledge ID against the frozen evidence inventory, rejects missing references, P0/P1 rows without full precondition→transition→oracle shape, and a GitHub change row with neither a mapped risk nor an evidence-backed non-risk disposition. It applies field-specific precedence and turns contradictions into blocking findings rather than silently picking a winner. It also rejects platform/surface N/A without positive evidence and unbounded global-platform expansion.

- [ ] **Step 5: Run tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/risk skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add .claude/agents/qa-spine-resolver.agent.md .github/agents/qa-spine-resolver.agent.md skills/qa-plan-orchestrator/references/interrogation-taxonomy.md skills/qa-plan-orchestrator/scripts/lib/risk skills/qa-plan-orchestrator/scripts/lib/spine/spineResolverPromptBlocks.mjs skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase3.mjs skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase3.mjs skills/qa-plan-orchestrator/scripts/test/risk
git commit -m "feat: add planner risk vectors"
```

### Task 4: Hard-gate direct risk-to-scenario traceability

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/risk/riskTraceabilityContract.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/risk/riskTraceabilityContract.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4aEvidenceSections.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4aScenarioSections.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase5a.mjs`
- Modify: `skills/qa-plan-orchestrator/references/review-rubric-phase5a.md`
- Modify: `skills/qa-plan-orchestrator/references/phase4b-contract.md`
- Modify: `skills/qa-plan-orchestrator/references/review-rubric-phase6.md`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase5a.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase6.mjs`

**Interfaces:**
- Scenario metadata line: `- Risk refs: risk_7e3f2a1c; risk_a81d9b20` after `Applies to`/`Iterates`; display ordinals remain optional human labels.
- Produces `context/risk_traceability_<KEY>.json` with `risk_id`, `scenario_titles`, `coverage`, and `reason`.
- Produces `deferred_coverage[]` with `risk_id`, `estimated_cost`, `reason`, `approval_role`, and `approved_by` for lower-priority budget deferrals.

- [ ] **Step 1: Write failing traceability tests using both defect shapes**

```js
expect(validateRiskTraceability(checkboxPersistenceOnly, outlineToggleRisk).ok).toBe(false)
expect(validateRiskTraceability(outlineToggleAndBehavior, outlineToggleRisk).ok).toBe(true)
expect(validateRiskTraceability(mixedTypesOnly, searchFolderSwitchRisk).ok).toBe(false)
```

- [ ] **Step 2: Run tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/risk/riskTraceabilityContract.test.mjs`

Expected: FAIL because the contract does not exist.

- [ ] **Step 3: Implement directness rules**

`direct` requires one structured scenario to include the risk's precondition, transition, boundary when specified, coordinate, and typed oracle. An explicit `depends_on` chain may satisfy directness only when it forms one ordered journey; unrelated adjacent scenarios cannot be combined. `partial` is visible but does not satisfy P0/P1. Risk priority is independent of route: verified WebStation parity, native-editor, mobile, or manual evidence can satisfy P0/P1, but the overall campaign cannot complete while a required manual gate lacks evidence.

- [ ] **Step 4: Replace Cartesian authoring language with risk-based iteration guidance**

Uniform values belong in one `Iterates:` scenario; separate scenarios are allowed only when behavior or oracle differs. `Applies to:` remains the claim matrix and must not imply exhaustive execution on every coordinate. P0/P1 coverage is mandatory. Deduplicate only identical transition/oracle/fixture-state/route checks; allocate remaining budget to P2/P3 and emit approved `deferred_coverage[]` instead of silent trimming. No value dimension may exceed 15% of executable checks without distinct-path evidence.

- [ ] **Step 5: Add Phase 5a `## Risk Traceability Audit` and hard gates**

Every P0/P1 risk must be direct through a verified route before `accept`. P2/P3 may be partial/deferred only with an evidence-backed accepted-risk disposition and approval. Phase 5a reviewer evidence is separate from implementer output; unresolved source conflicts are blocking.

Phase 4b/6 must also enforce two journey-shape rules: picker/browse happy paths terminate in a consumption leg (`add → apply → execute`), and settings visible on multiple surfaces get one `save in A → reopen in B` round trip.

- [ ] **Step 6: Run focused and phase tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/risk skills/qa-plan-orchestrator/scripts/test/reviewContracts skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs`

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/risk skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions skills/qa-plan-orchestrator/references/phase4b-contract.md skills/qa-plan-orchestrator/references/review-rubric-phase5a.md skills/qa-plan-orchestrator/references/review-rubric-phase6.md skills/qa-plan-orchestrator/scripts/lib/postValidate skills/qa-plan-orchestrator/scripts/test
git commit -m "feat: gate direct planner risk coverage"
```

### Task 4B: Add value equivalence and criticality to the coverage spine

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/spine/valueEquivalence.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/spine/valueEquivalence.test.mjs`
- Create: `skills/qa-plan-orchestrator/references/value-boundary-classes.md`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spine/coverageSpine.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spine/spineShapeValidator.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spine/spineResolverPromptBlocks.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4aScenarioSections.mjs`
- Modify: `skills/qa-plan-orchestrator/references/review-rubric-phase5a.md`
- Modify: `.claude/agents/qa-spine-resolver.agent.md`
- Modify: `.github/agents/qa-spine-resolver.agent.md`
- Test: `skills/qa-plan-orchestrator/scripts/test/spine/coverageSpine.test.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/spine/spineResolverPromptBlocks.test.mjs`

**Interfaces:**
- Consumes: evidence-derived value class assignments, feasibility/observability facts, risk vectors, and the reviewed boundary-class registry.
- Produces: `partitionDimension(dimension, decisions): Dimension` and `validateDimension(dimension): { ok: true }`.
- `dimensions[].values[]` entries use this exact shape:

```js
{
  value: 'Long',
  class_id: 'numeric',
  role: 'collapsed', // representative | promoted | collapsed
  reason: 'same comparator branch as Integer',
  evidence_ids: ['CHG-7'],
  equivalence_status: 'verified', // verified | unverified
  promotion_reasons: [], // one or more of R1, R2, R3, R4 when promoted
  collapsed_into: 'Integer',
  covered_by_class: 'numeric',
  boundaries: [],
  feasibility: {
    authoring_surfaces: ['Developer', 'WebStation'],
    routes: ['browser', 'workstation_via_webstation'],
    status: 'verified',
    evidence_ids: ['CAP-METRIC-EDITOR-PARITY']
  },
  observability: {
    status: 'verified',
    oracle_kind: 'order_delta',
    required_probe: 'distinct_values',
    minimum_distinct_values: 2,
    preflight_evidence_ref: 'fixture-probe/CHK-12'
  }
}
```

Promotion reason codes are: `R1` evidence-named, `R2` standing boundary class with matching `applies_when`, `R3` distinct oracle, and `R4` sibling-defect prior. A promoted value carries one or more codes plus evidence references. A collapsed value carries a shared-code-path citation and names an authorable, observable representative in the same class.

- [ ] **Step 1: Write failing partition and validation tests**

```js
import { describe, expect, it } from 'vitest'
import {
  executableValues,
  partitionDimension,
  validateDimension,
} from '../../lib/spine/valueEquivalence.mjs'

const metricTypes = {
  id: 'metric-data-type',
  values: [
    { value: 'Integer', class_id: 'numeric', authorable: true, observability: { status: 'verified' } },
    { value: 'Long', class_id: 'numeric', authorable: false, observability: { status: 'verified' } },
    { value: 'Date', class_id: 'temporal', authorable: true, observability: { status: 'verified' } },
    { value: 'Text', class_id: 'textual', authorable: true, observability: { status: 'verified' } },
  ],
}

describe('value equivalence', () => {
  it('substitutes an authorable representative instead of scheduling a block', () => {
    const result = partitionDimension(metricTypes, {
      priority: 'P1',
      representatives: { numeric: 'Integer', temporal: 'Date', textual: 'Text' },
      collapse_evidence: { numeric: { evidence_ids: ['CHG-7'], supports: 'shared-path' } },
      promotions: {},
    })

    expect(executableValues(result)).toEqual(['Integer', 'Date', 'Text'])
    expect(result.values.find(({ value }) => value === 'Long')).toMatchObject({
      role: 'collapsed',
      collapsed_into: 'Integer',
      covered_by_class: 'numeric',
    })
  })

  it('preserves a context-critical datetime value and its zero-falsy boundary', () => {
    const result = partitionDimension({
      id: 'element-data-type',
      values: [
        { value: 'Date', class_id: 'temporal', authorable: true, observability: { status: 'verified' } },
        { value: 'DateTime', class_id: 'temporal', authorable: true, observability: { status: 'verified' } },
      ],
    }, {
      priority: 'P1',
      representatives: { temporal: 'Date' },
      collapse_evidence: { temporal: { evidence_ids: ['CHG-9'], supports: 'shared-path' } },
      promotions: {
        DateTime: {
          promotion_reasons: ['R1', 'R2'],
          evidence_refs: ['github-diff#nan-guard', 'boundary-class#zero-falsy'],
          boundaries: ['zero-falsy'],
        },
      },
    })

    expect(result.values.find(({ value }) => value === 'DateTime')).toMatchObject({
      role: 'promoted',
      promotion_reasons: ['R1', 'R2'],
      boundaries: ['zero-falsy'],
    })
  })

  it('rejects ungrounded promotion, collapse, and degenerate representatives', () => {
    expect(() => validateDimension({ values: [{ value: 'DateTime', role: 'promoted', promotion_reasons: [] }] })).toThrow(/promotion reason/i)
    expect(() => validateDimension({ values: [{ value: 'Long', role: 'collapsed', collapsed_into: 'Integer', evidence_ids: [] }] })).toThrow(/collapse evidence/i)
    expect(() => validateDimension({ values: [{ value: 'CurrentDate', role: 'representative', observability: { status: 'failed' } }] })).toThrow(/observable/i)
  })

  it('blocks unresolved P1 equivalence but samples unresolved P2 safely', () => {
    expect(() => partitionDimension(metricTypes, {
      priority: 'P1', representatives: { numeric: 'Integer' }, collapse_evidence: {}, promotions: {},
    })).toThrow(/unresolved equivalence/i)
    const p2 = partitionDimension({ id: 'enum', values: [
      { value: 'Known', class_id: 'enum', authorable: true, observability: { status: 'verified' } },
      { value: 'Fallback', class_id: 'enum', authorable: true, observability: { status: 'verified' } },
    ] }, {
      priority: 'P2', representatives: { enum: 'Known' }, collapse_evidence: {}, promotions: {},
      boundary_canaries: { enum: 'Fallback' },
    })
    expect(p2.equivalence_status).toBe('unverified')
  })
})
```

- [ ] **Step 2: Run the focused test and verify red**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spine/valueEquivalence.test.mjs`

Expected: FAIL because `valueEquivalence.mjs` does not exist.

- [ ] **Step 3: Implement the pure partitioner and validator**

The implementation may transform only supplied decisions; semantic inference remains in the spine-resolver agent. It must never mutate the input dimension. Resolve every evidence ID against the frozen inventory. Choose the declared representative only when it is authorable and its typed observability contract is verified; otherwise substitute before throwing. P0/P1 unresolved equivalence blocks; P2/P3 runs one representative plus one applicable boundary canary and records `equivalence_status: unverified`. Collapsed values are non-executable claims, not blocked units.

Seed `value-boundary-classes.md` with columns `class_id | members_pattern | applies_when | promotion_default | owner | provenance | introduced_at | match_count | execution_yield | false_positive_count | status` and these rows: `temporal`, `null-or-absent`, `zero-falsy`, `unknown-enum-fallback`, `special-chars-delimiter`, and `locale-variant-format`. `temporal` applies to parse/format/filter/serialize/localize behavior, not opaque-cell reordering. Seed rows remain feature-local candidates unless supported by two independent features or one Critical/P0 shared-component incident. Review above 30% false positives and deprecate after two release trains with no valid match unless explicitly retained.

- [ ] **Step 4: Wire value metadata into the spine, resolver, drafting, and review**

The resolver emits the exact per-value shape above and reads only active shared-registry rows plus feature-local candidates for that feature. Phase 4a drafts one scenario per representative, lists collapsed members on that scenario's `Iterates:` line as a visible equivalence claim, and drafts one direct scenario per promoted value with its boundary checks. Add Phase 5a lens `VALUE_CLASS_INTEGRITY`: every collapse needs resolved shared-path evidence and P0/P1 reviewer confirmation, every promotion needs R1–R4 evidence, and every representative must pass feasibility plus typed observability. Keep the two resolver agent mirrors byte-identical.

- [ ] **Step 5: Extend the defect-recall benchmark**

For BCIN-8337, assert at most three executable data-type values per axis, zero browser units for Library-unauthorable types, and recomputed amplification. For BCIN-8171, assert a direct `day/date element → add to filter → apply → execute` scenario carrying both `DateTime` and the `zero-falsy` boundary.

Run: `npm run eval:defect-recall`

Expected: value-equivalence assertions PASS; the command may still exit non-zero only for fixture-feasibility or v3-scheduling gates owned by Tasks 5–7.

- [ ] **Step 6: Run spine and phase tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spine skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs`

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add .claude/agents/qa-spine-resolver.agent.md .github/agents/qa-spine-resolver.agent.md skills/qa-plan-orchestrator/references/value-boundary-classes.md skills/qa-plan-orchestrator/references/review-rubric-phase5a.md skills/qa-plan-orchestrator/scripts/lib/spine skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4aScenarioSections.mjs skills/qa-plan-orchestrator/scripts/test/spine skills/qa-plan-orchestrator/benchmarks/defect-recall
git commit -m "feat: add planner value equivalence contract"
```

### Task 5: Reject infeasible fixtures before finalization

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/execution/fixtureFeasibilityContract.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/lib/execution/observabilityContract.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/execution/fixtureFeasibilityContract.test.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/execution/observabilityContract.test.mjs`
- Modify: `.claude/agents/qa-dep-classifier.agent.md`
- Modify: `.github/agents/qa-dep-classifier.agent.md`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/objectsManifestEmitter.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/qaPlanGrammar/preRequisitesValidator.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase5a.mjs`

**Interfaces:**
- Prerequisite kinds: `strategy_object`, `account`, `environment`, `build`, `locale`, `manual_tool`.
- Feasibility: `verified`, `unverified`, `unsupported`.
- Creation route: `reuse`, `browser`, `api`, `desktop`, `manual`.
- Execution route: `browser`, `workstation_via_webstation`, `workstation_native_editor`, `mobile`, `api`, `manual`.
- Observability: `{ status, oracle_kind, required_probe, threshold, preflight_evidence_ref }` where `status` is `verified | unverified | failed`.
- Knowledge fact: `{ status, surface, route, environment_alias, build, observed_at, source_run, evidence_refs }`.
- Feasibility evidence is field-specific: a capability-bearing strategy-object-inventory match may verify reuse and observed capabilities; reviewed strategy-knowledge or explicit design/dev evidence may verify authorability and observability. Any unsupported field remains `unverified`; a name-only inventory match never proves capability or authorability.

- [ ] **Step 1: Write failing tests for the observed fixture failures**

The tests must reject an HTML/Long/Float/Big Decimal metric fixture declared `browser + verified` without evidence, reject a report-derived-attribute fixture on a Library-only route, and ensure accounts/builds/environments never appear in `strategy_objects`. Add cases where a capability-bearing inventory match verifies reuse but not authorability, a reviewed current-release authorability article yields `verified`, a 91-day-old or out-of-release-train fact downgrades to `unverified`, and one failed attempt cannot yield `unsupported`. Assert WebStation satisfies only a capability with explicit parity and cannot substitute for Report Editor/Dashboard Editor/native-shell behavior.

- [ ] **Step 2: Run tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/execution/fixtureFeasibilityContract.test.mjs`

Expected: FAIL.

- [ ] **Step 3: Change classifier behavior**

Remove “do not invent a fixture or defer a value to a human.” Replace it with: bind a route only when authorability is verified; otherwise emit `unverified` with remediation. P0/P1 finalization requires some verified route, not necessarily browser. Use `workstation_via_webstation` only with capability-level parity evidence; otherwise Report Editor, Dashboard Editor, and native-shell risks use `workstation_native_editor`. Required manual/native/mobile gates retain P0/P1 priority and block overall completion until evidence exists.

At classification time, consume Phase 0's retrieved strategy-knowledge context and the inventory candidates already returned by `objectsManifestEmitter.resolveInventoryMatches`. Record typed evidence and observability. A successful run verifies only its exact capability/surface/route/environment alias/build. One failure remains `unverified`; `unsupported` requires authoritative evidence or two reproducible clean-session failures with the same diagnosed limitation. Downgrade facts outside their release train or older than 90 days. Keep missing knowledge non-fatal but visible; never upgrade solely because the same object name exists.

- [ ] **Step 4: Normalize physical fixtures**

Require `physical_base` so aliases such as “Flat structure,” “Column-axis metric report,” and “Metrics-on-columns Report” can resolve to one object rather than three creation jobs. Emit only `strategy_object` rows to `strategy_objects`.

Reject degenerate representatives with `observabilityContract.mjs`: constant-valued columns, single-row ordering shapes, and no-op axes fail their typed preflight. For `order_delta`, require a `distinct_values` probe with at least two distinct values plus `preflight_evidence_ref`. P0/P1 blocks on false/unverified preflight; attempt authorable, observable representative substitution before manual escalation.

- [ ] **Step 5: Run tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/execution skills/qa-plan-orchestrator/scripts/test/objectsManifestEmitter.test.mjs skills/qa-plan-orchestrator/scripts/test/reviewContracts/qaPlanValidators.test.mjs`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add .claude/agents/qa-dep-classifier.agent.md .github/agents/qa-dep-classifier.agent.md skills/qa-plan-orchestrator/scripts/lib/execution skills/qa-plan-orchestrator/scripts/lib/objectsManifestEmitter.mjs skills/qa-plan-orchestrator/scripts/lib/qaPlanGrammar/preRequisitesValidator.mjs skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase5a.mjs skills/qa-plan-orchestrator/scripts/test/execution
git commit -m "feat: gate planner fixture feasibility"
```

### Task 6: Emit a machine-owned execution contract

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/execution/executionContractBuilder.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/lib/execution/executionContractSchema.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/execution/executionContractBuilder.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/final/phase7PlanPromotion.mjs`
- Modify: `skills/qa-plan-orchestrator/SKILL.md`

**Interfaces:**
- Produces `qa_execution_contract.json`:

```js
{
  execution_contract_schema_version: 1,
  browser_coverage_contract_version: 3,
  feature_id: 'BCIN-8337',
  plan_sha256: '<digest>',
  knowledge_feedback: [{
    probe_id: 'probe_39d8c120',
    display_id: 'FB-1',
    fixture: 'RPT_HierQuarterRegionEmployee',
    capability: 'author-hierarchy-fixture',
    evidence_required: ['surface', 'route', 'result_status', 'relative_result_ref'],
    targets: ['strategy-object-inventory', 'strategy-knowledge'],
  }],
  campaigns: [{
    id: 'campaign_b11e9d42',
    display_id: 'CMP-1',
    priority: 'P0',
    risk_refs: ['risk_7e3f2a1c'],
    fixture: 'RPT_HierQuarterRegionEmployee',
    setup_ref: 'CS-su-p2-3',
    route: 'browser',
    required_initial_state: ['report-open', 'outline-enabled'],
    state_mutations: ['sort-definition-saved'],
    reset_strategy: { kind: 'restore_fixture', evidence_ref: 'setup/RESET-1' },
    idempotent: false,
    depends_on: [],
    must_run_in_order: true,
    master: {
      surface: 'Library-Report', mode: 'authoring',
      selection_reason: 'risk evidence names the changed authoring surface',
      rejected_coordinates: [{ surface: 'Library-Dashboard', reason: 'canary consumption surface' }]
    },
    canaries: [{
      surface: 'Library-Dashboard-ModernGridViz', mode: 'consumption',
      kind: 'mandatory', unlock_when: 'master_pass'
    }],
    checks: [{
      id: 'check_f2c4019a', display_id: 'CHK-1', action_kind: 'toggle-and-apply',
      oracle_kind: 'behavior-and-persistence', action: '...', oracle: '...', values: []
    }]
  }],
  manual_gates: [],
  deferred_coverage: []
}
```

- [ ] **Step 1: Write failing builder tests**

Assert stable semantic IDs under reordered inputs, an ID-migration row after real semantic change, evidence-first master selection with reasons, P0/P1-first ordering, state-compatible grouping, exact reset contracts, explicit route-specific manual gates, mandatory-canary `master_pass` unlock, zero empty actions/oracles, approved `deferred_coverage[]`, and deterministic sanitized feedback probes.

- [ ] **Step 2: Run tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/execution/executionContractBuilder.test.mjs`

Expected: FAIL.

- [ ] **Step 3: Implement the pure builder and schema validator**

Use `semanticId.mjs` for risk/check/campaign/probe identity and keep ordinals display-only. Select one master per campaign by evidence-named surface, changed behavior's trigger/authoring surface, verified feasibility/observability, lowest setup/reset cost, then lexical tie-break; record rejected reasons. Model cross-surface journeys as ordered campaigns rather than substitute masters. Group only state-compatible checks and require `required_initial_state`, `state_mutations`, `reset_strategy`, `idempotent`, `depends_on`, and `must_run_in_order`. Emit feedback probes as typed capture instructions only; Phase 7 must not write inferred facts.

- [ ] **Step 4: Emit and validate during Phase 7**

Phase 7 must refuse promotion when a P0/P1 campaign has no feasible route, observability preflight, or manual-gate owner/evidence schema; when any check has an empty action/oracle; when a required state/reset contract is absent; or when an unapproved P2/P3 deferral exists. Write and validate the sidecar atomically next to `qa_plan_final.md`. A sidecar that exists but is invalid is a hard error, not a legacy-fallback signal.

- [ ] **Step 5: Run tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/execution skills/qa-plan-orchestrator/scripts/test/final`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/execution skills/qa-plan-orchestrator/scripts/lib/final/phase7PlanPromotion.mjs skills/qa-plan-orchestrator/scripts/test/execution skills/qa-plan-orchestrator/SKILL.md
git commit -m "feat: emit planner execution contract"
```

### Task 7: Consume the execution contract efficiently in qa-browser-test

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/coverage-contract/manifestBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/coverage-contract/masterMode.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/coverage-contract/scheduler.mjs`
- Create: `skills/qa-browser-test/scripts/lib/coverage-contract/feedbackRecorder.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/coverage-contract/statusAggregate.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/coverage-contract/checkJournal.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/progress-tracking/progressBuilder.mjs`
- Modify after ownership rebase: `skills/qa-browser-test/scripts/lib/progress-tracking/progressReconciler.mjs` (v3 identifiers only)
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/object-provisioning/inventorySyncHook.mjs`
- Test: `skills/qa-browser-test/scripts/test/coverage-contract/executionContractV3.test.mjs`
- Test: `skills/qa-browser-test/scripts/test/coverage-contract/feedbackRecorder.test.mjs`
- Modify: `skills/qa-browser-test/SKILL.md`

**Interfaces:**
- Consumes `qa_execution_contract.json` when present and plan digest matches.
- Consumes rollout mode `off | shadow | enforce`; `shadow` computes/compares v3 but executes legacy.
- Produces browser coverage-contract v3 while preserving v1/v2 only for old plans with no sidecar.
- Produces `knowledge_feedback_results.json` with allowlisted `probe_id`, `status`, `observed_at`, `surface`, `route`, `environment_alias`, `build`, relative `result_ref`, and `inventory_recorded`; only real run results may populate it.
- Produces exact unit states: `pending | running | pass | fail | conditional | deferred | manual_required | blocked | unsupported | cancelled` from one append-only journal.
- Produces `{ initialAmplification, realizedAmplification, p0p1FixtureBlockRate, totalFixtureBlockRate }`.

- [ ] **Step 1: Rebase the reconciler owner's fix before editing shared files**

Inspect the branch/session owning the duplicate-section, `Test 0`, `null = null`, and tally fixes (recorded in the amendment as `task_58cd9329`). Bring that change into the implementation branch first, then run:

`npx vitest run skills/qa-browser-test/scripts/test/progress-tracking/progressReconciler.test.mjs`

Expected: PASS before any v3 changes. If the owner change is unavailable, leave `progressReconciler.mjs` untouched and limit this task to the other v3 files; do not independently reimplement those integrity fixes.

- [ ] **Step 2: Write failing v3 consumer and feedback-recorder tests**

Assert one evidence-first master per campaign rather than every authoring surface, P0/P1 campaigns before P2/P3, mandatory canaries unlock only after master success, a failed master blocks dependents except declared diagnostics, and cross-surface journeys retain all required ordered legs. Assert state-compatible batching, reset-failure propagation, semantic evidence IDs, exact status meanings, and fail-closed behavior for present invalid/digest-mismatched sidecars. Assert `off`, `shadow`, and `enforce` behavior independently.

For feedback, pass one successful creation result, one first failure, and two clean-session failures with the same diagnosed limitation. Assert success verifies only the recorded build/route, the first failure remains `unverified`, and only authoritative/two-run evidence may become `unsupported`. Assert only the successful capability-bearing object reaches `inventorySyncHook`. Reject credentials, authenticated URLs, absolute `result_ref`, raw HTTP bodies, screenshots, unrestricted errors, or failed secret scan.

- [ ] **Step 3: Run tests and verify red**

Run: `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/executionContractV3.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/feedbackRecorder.test.mjs`

Expected: FAIL because v3 parsing and `feedbackRecorder.mjs` do not exist.

- [ ] **Step 4: Implement v3 scheduling and fail-fast preflight**

Before provisioning, validate all P0/P1 routes, typed observability probes, fixtures, environment roles, initial state, and reset strategies. Run each master first. A master product failure blocks dependents/optional canaries but not independent P0/P1; fixture failure blocks fixture consumers; reset failure blocks shared contaminated state; auth/environment/build-health failure pauses the run. Mandatory P0/P1 canaries unlock on master pass. P2/P3 starts only after runnable P0/P1 is terminal and within budget.

Persist sanitized feedback atomically from terminal campaign states. A successfully created object may flow through inventory with observed capabilities; unsupported/failed authorability stays reviewable and never creates a fake object. Enforce status semantics: only runnable undispatched work is `pending`; conditional/deferred do not block completion; `manual_required` does. Derive all summaries from the append-only journal. Compute initial/realized amplification with conditional diagnostics counted only when activated; require ≤1.5/≤2.0, 0% P0/P1 fixture blocks, and ≤5% total fixture blocks. In `progressReconciler.mjs`, preserve only v3 semantic IDs after rebasing the separate integrity fix.

- [ ] **Step 5: Run browser skill tests**

Run: `npx vitest run --config skills/qa-browser-test/vitest.config.js`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/coverage-contract skills/qa-browser-test/scripts/lib/progress-tracking skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs skills/qa-browser-test/scripts/lib/object-provisioning/inventorySyncHook.mjs skills/qa-browser-test/scripts/test/coverage-contract skills/qa-browser-test/SKILL.md
git commit -m "feat: execute planner campaigns by risk"
```

### Task 8: Prove the three milestones and close the learning loop

**Files:**
- Modify: `package.json`
- Modify: `skills/qa-plan-orchestrator/benchmarks/defect-recall/cases.json`
- Modify: `skills/qa-plan-orchestrator/SKILL.md`
- Modify: `skills/qa-plan-orchestrator/references/docs-governance.md`
- Create: `skills/qa-plan-gap-miner/scripts/lib/buildBoundaryClassProposal.mjs`
- Create: `skills/qa-plan-gap-miner/scripts/test/buildBoundaryClassProposal.test.mjs`
- Modify: `skills/qa-plan-gap-miner/scripts/runPhase.mjs`
- Modify: `skills/strategy-knowledge/scripts/lib/ingest/rawCollector.mjs`
- Create: `skills/strategy-knowledge/scripts/lib/ingest/feedbackEvidenceValidator.mjs`
- Test: `skills/strategy-knowledge/scripts/test/ingest/rawCollector.test.mjs`
- Create: `skills/strategy-knowledge/scripts/test/ingest/feedbackEvidenceValidator.test.mjs`
- Human-review outputs: `skills/strategy-knowledge/knowledge/cross_functional/`
- Benchmark byproducts: `skills/qa-plan-gap-miner/benchmarks/fixtures/BCIN-8337/`
- Benchmark byproducts: `skills/qa-plan-gap-miner/benchmarks/fixtures/BCIN-8171/`
- Test: `skills/qa-plan-orchestrator/scripts/test/skillGovernance/activeDocsContract.test.mjs`

**Interfaces:**
- Consumes: four-role, three-trial frozen planner replays; `gap_findings.json`; sanitized `knowledge_feedback_results.json`; and named Stage-B reviewer decisions.
- Produces: Milestone A/B/C scorecards, `boundary_class_proposals.json`, reviewed/deprecated `value-boundary-classes.md` changes, published-or-rejected XF articles with `reviewer_reasons.jsonl`, and release/build-scoped feasibility facts with provenance/expiry.
- Produces `validateFeedbackEvidence(document): { ok, errors, sanitized }`; unrestricted runtime payloads never enter strategy-knowledge.

- [ ] **Step 1: Run the four-role, three-trial Milestone-A replay**

Use sanitized isolated run directories and frozen cutoff evidence. Run BCIN-8337 and BCIN-8171 canonical/paraphrase regressions, BCIN-2681 proportionality control, and sealed BCED-4819 holdout three times with frozen model/prompt/evidence/knowledge digests. The independent QA architect receives structural match proposals plus the sealed mapping. Do not expose BCED-4819 post-cutoff defects or derived knowledge to planner inputs. Record every trial and variance; never select the best output.

- [ ] **Step 2: Write the failing boundary-proposal test**

Given a gap finding that falsifies `numeric values share one oracle`, assert `buildBoundaryClassProposal` emits a reviewable proposal containing `class_id`, `falsified_claim`, `counterexample`, `applies_when`, `provenance`, and `suggested_action`; it must not edit `value-boundary-classes.md` directly.

Run: `npx vitest run --config skills/qa-plan-gap-miner/vitest.config.js skills/qa-plan-gap-miner/scripts/test/buildBoundaryClassProposal.test.mjs`

Expected: FAIL because the proposal builder does not exist.

- [ ] **Step 3: Implement the reviewed boundary-feedback path**

Add a pure proposal builder and have gap-miner write `boundary_class_proposals.json` beside `gap_findings.json` when a plan-vs-defects finding falsifies an equivalence claim. One feature creates a local candidate. The knowledge curator promotes it to shared only after two independent features or one Critical/P0 shared-component incident; record owner, match/yield/false-positive counters, status, and reviewer reason. Runtime code never appends or publishes automatically.

Run: `npx vitest run --config skills/qa-plan-gap-miner/vitest.config.js`

Expected: PASS.

- [ ] **Step 4: Run the two gap-miner retros and curate only supported XF articles**

Run:

```bash
bash skills/qa-plan-gap-miner/scripts/run.sh BCIN-8337
bash skills/qa-plan-gap-miner/scripts/run.sh BCIN-8171
```

For each draft emitted under `skills/strategy-knowledge/knowledge/cross_functional/`, the knowledge curator applies the five-question Stage-B rubric in `docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md` §7.2. Accepted articles change `status: draft` to `status: published`; rejected articles are edited or removed. Record `{ pattern_id, decision, reason, reviewer_role }` in each feature's `benchmarks/fixtures/<KEY>/reviewer_reasons.jsonl` and snapshot sanitized paired inputs. Do not run `strategy-knowledge promote` for cross-functional files.

- [ ] **Step 5: Write the failing raw-feedback ingestion test**

Replace the existing `node:path` import with the first line below, then add the test:

```js
import { basename, join } from 'node:path'
import { validateFeedbackEvidence } from '../../lib/ingest/feedbackEvidenceValidator.mjs'

it('collects the exact browser feedback sidecar but ignores unrelated JSON', async () => {
  createSourceRun('qa-browser-test', 'BCIN-8337', {
    'knowledge_feedback_results.json': '{"probes":[]}',
    'task.json': '{"ignored":true}',
  })

  const result = await collect(outputDir, 'qa-browser-test', 'BCIN-8337', rawDir)
  expect(result.collected.map((path) => basename(path))).toEqual(['knowledge_feedback_results.json'])
})

it('rejects feedback containing secrets or unrestricted runtime payloads', () => {
  const result = validateFeedbackEvidence({
    probes: [{ probe_id: 'probe_1', result_ref: '/absolute/path', raw_error: 'Bearer secret' }],
  })
  expect(result.ok).toBe(false)
  expect(result.errors).toEqual(expect.arrayContaining([
    expect.stringMatching(/relative result_ref/i),
    expect.stringMatching(/forbidden field|secret/i),
  ]))
})
```

Run: `npx vitest run --config skills/strategy-knowledge/vitest.config.js skills/strategy-knowledge/scripts/test/ingest/rawCollector.test.mjs`

Expected: FAIL because the collector currently copies only Markdown.

- [ ] **Step 6: Allowlist the feedback sidecar in strategy-knowledge collection**

Change `rawCollector.mjs` to collect top-level `.md` files plus only the exact JSON basename `knowledge_feedback_results.json`; validate it through `feedbackEvidenceValidator.mjs` first. Require typed fields, relative result refs, alias/hashed environment, and a clean secret scan. Reject raw errors, HTTP bodies, screenshots, credentials, authenticated URLs, tokens, cookies, and all other JSON. Preserve existing source/run-key validation and context-Markdown behavior.

Run: `npx vitest run --config skills/strategy-knowledge/vitest.config.js skills/strategy-knowledge/scripts/test/ingest/rawCollector.test.mjs`

Expected: PASS.

- [ ] **Step 7: Verify run-confirmed feasibility feedback is reusable**

Using a completed v3 browser fixture, run `bash skills/strategy-knowledge/scripts/run.sh collect --source qa-browser-test --run BCIN-8337`, then compile/review its feedback into an operational/domain article. Verify success is reused only for its surface/route/build, one failure remains `unverified`, two reproducible diagnosed failures or authoritative evidence can become `unsupported`, and a 91-day/out-of-release fact downgrades to `unverified`. Verify successful object creation was recorded through inventory and reused without recreation.

- [ ] **Step 8: Run the defect-recall exit gate**

Run: `npm run eval:defect-recall`

Expected: PASS for all fixed four-role gates across three trials, ≥90% semantic-judge calibration, zero BCED-4819 provenance leaks, zero contradictions/invalid N/A/infeasible P0/P1 routes, BCIN-2681 ≤40 scenarios without irrelevant risks, initial amplification ≤1.5, and realized amplification ≤2.0.

- [ ] **Step 9: Run the Milestone-B four-feature shadow gate**

Add `npm run eval:execution-contract-shadow` to build legacy and v3 schedules offline for BCIN-8337, BCIN-8171, BCED-4819, and BCIN-2681 without dispatching browser work.

Run: `npm run eval:execution-contract-shadow`

Expected: PASS; v3 sidecars validate, legacy remains the selected execution path in `shadow`, every semantic check maps once, mandatory canaries unlock only after simulated master pass, invalid/digest-mismatched sidecars fail closed, and amplification/block-rate gates pass.

- [ ] **Step 10: Run all quality gates**

Run: `npm test`

Expected: PASS.

No `tests/qa-plan-orchestrator.sh` exists at plan-authoring time, so there is no Bash-specific gate. If that file is added before implementation completes, run it and require PASS.

Run: `npx vitest run --config skills/qa-browser-test/vitest.config.js`

Expected: PASS.

Run: `npx vitest run --config skills/qa-plan-gap-miner/vitest.config.js`

Expected: PASS.

Run: `npx vitest run --config skills/strategy-knowledge/vitest.config.js`

Expected: PASS.

- [ ] **Step 11: Document operational behavior**

Update the skills with evidence states/precedence, bounded surfaces and Workstation routes, value fallback/registry lifecycle, typed observability, semantic IDs, route-independent manual gates, execution-contract version fields, `off|shadow|enforce`, master/canary/failure/status rules, amplification formulas, feedback redaction/expiry, milestone authorities, and backward compatibility behavior.

- [ ] **Step 12: Commit**

```bash
git add package.json skills/qa-plan-orchestrator/benchmarks/defect-recall skills/qa-plan-orchestrator/SKILL.md skills/qa-plan-orchestrator/references/docs-governance.md skills/qa-plan-orchestrator/references/value-boundary-classes.md skills/qa-plan-orchestrator/scripts/test/skillGovernance skills/qa-plan-gap-miner/scripts skills/qa-plan-gap-miner/benchmarks/fixtures skills/strategy-knowledge/scripts/lib/ingest skills/strategy-knowledge/scripts/test/ingest skills/strategy-knowledge/knowledge/cross_functional
git commit -m "docs: close planner defect recall loop"
```

---

## Rollout Order

1. **Milestone A:** ship Tasks 1–4, 4B, and 5. Pass both training regressions, BCIN-2681 proportionality, and independent BCED-4819 holdout adjudication before calling planner quality complete.
2. Land/rebase the separately owned progress-integrity fix before touching shared reconciliation code.
3. **Milestone B:** ship Tasks 6–7 together. Start v3 `off`, run the four-feature offline `shadow` gate, then canary live runs in `shadow`. The browser-test maintainer alone approves `shadow → enforce`.
4. If B fails, set mode `off` and keep Milestone A; do not delete sidecars or run artifacts. Old plans without sidecars use v1/v2. Present invalid/stale sidecars fail closed in all v3-aware modes.
5. **Milestone C:** complete Task 8's fact-reuse/expiry proof, boundary proposal review, and XF Stage-B review. C may land after v3 enforcement and cannot block/roll back A.

## Non-Goals

- Do not add more generic cross-functional checklist items; the current problem is directness and execution design.
- Do not use known defect titles as production keyword rules.
- Do not require every platform/value combination to run exhaustively.
- Do not repair the current BCIN-8337 `test_progress.md` or independently reimplement generic writer/reconciler integrity fixes; those remain with their existing owner and are only regression prerequisites here.
- Do not automatically publish XF articles or mutate the boundary registry from a run. Both require a review decision with provenance.
- Do not use BCED-4819 defect/PR-derived knowledge before holdout scoring or add feature-specific production rules after a holdout failure.
- Do not treat all Workstation behavior as manual or all as WebStation parity; route at capability level.

## Success Criteria

- All three generative trials cover 100% of known High-risk defects with zero evidence contradictions.
- Canonical and paraphrased benchmark variants receive identical recall classifications.
- BCED-4819 passes independent time-sliced holdout gates with zero provenance leaks and median predictive direct recall ≥70%.
- BCIN-2681 covers ≥4/5 defects in ≤40 executable scenarios without unrelated registry risks.
- No platform/surface is declared not applicable without positive evidence; silent cases produce P3 presence smoke.
- Every P0/P1 collapse has resolved structured evidence and reviewer confirmation; unresolved P0/P1 equivalence blocks. Every promoted value carries R1–R4 evidence.
- Every P0/P1 risk has a verified route and typed observability preflight before Phase 7 promotion; required non-browser gates remain completion-blocking.
- Initial amplification is ≤1.5, realized amplification is ≤2.0, P0/P1 fixture-block rate is 0%, and total fixture-block rate is ≤5%.
- Risk-priority scheduling runs release-blocker campaigns before broad compatibility and cosmetic coverage.
- Master failure blocks dependents; master success unlocks mandatory P0/P1 canaries; cross-surface journeys retain ordered mandatory legs.
- A run-confirmed fixture fact is reusable only within its provenance window; one failure remains unverified, and expired/out-of-release facts downgrade.
- Feedback and benchmark artifacts pass typed redaction/secret/provenance scans.
- Milestones A, B, and C each have recorded approval from their designated authority; the holdout adjudicator is independent of implementation.
- The final Markdown remains readable while machine execution no longer depends on reconstructing critical semantics from prose.
