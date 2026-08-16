# Can golden-backtest-v1 `evaluate` score a Dynamic-template-v5 plan?

Branch: `research/evaluate-score-v5-plan`
Ticket: `.scratch/qpo-v5-frozen-replay/issues/01-evaluate-score-v5-plan.md`

## Verdict

No. golden-backtest-v1 `evaluate` will not emit a Plan-quality score from a Dynamic-template-v5 `qa_plan_final.md` sitting in the v5 run tree, and it will not score that file by grafting it onto an existing measured trial.

`evaluate` is not a plan-file scorer. It is a same-attempt campaign command that first requires a Current QPO pipeline lifecycle (`qpo_completed` + SHA-256 `binding_digest`), then a durable `qpo-binding.json` that proves fourteen terminal production phases, a Phase-7 knowledge hook, child-receipt archives, input materialization, and a campaign-owned workspace/receipt contract. Only after that does it open the answer-key firewall and run exact-before-semantic Golden / defect judges.

A four-call v5 run cannot satisfy those fail-closed proofs today. Scoring in place would also write into the measured golden-backtest-v1 journal. The smallest honest addition is a **new campaign identity plus a reduced-generator evaluate seam** that reuses the same Golden / defect judges and Frozen evidence, and does **not** mint a synthetic Current QPO `qpo-binding.json`.

## Glossary

Terms from `CONTEXT.md`:

- **Dynamic-template-v5**: four-call experiment workflow (mandatory analyze and draft; review and refactor only when deterministic gates fail). Not a product feature. Do not call it a "dynamic workflow".
- **Current QPO pipeline**: the production fourteen-stage `qa-plan-orchestrator` generator that produced the measured golden-backtest-v1 trials.
- **Frozen evidence**: hash-bound intake already captured and locked. Replay reads it; it does not recapture.
- **Plan-quality score**: golden-backtest exact-before-semantic evaluation (Golden recall, P0/P1 recall, post-cutoff defect recall, unsupported rate, contamination, judge disagreement, trial variance).

## What `evaluate` actually is

Operator flow (`skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md`): `prepare` locks inputs; `run`/`resume` produce a Current QPO attempt; `evaluate` "first opens the same-attempt durable binding and answer-key firewall, then applies exact and semantic checks"; `report` discovers issued receipts.

There is no `--plan-path` flag. `parseCampaignArgs` (`cliArgs.mjs`) requires `--campaign`, `--case`, `--lane`, `--trial`, and `--attempt` for `evaluate`. Production mode then writes under the primary checkout `output/plan-quality/<campaign>/` (`createProductionOutputPolicy`). `PLAN_QUALITY_OUTPUT_ROOT` cannot redirect a production campaign elsewhere.

## Identity contract

`evaluate` identity is the five-tuple `{ campaign, case_id, lane, trial, attempt }`.

| Requirement | Source |
|---|---|
| Explicit attempt-qualified identity; no implicit case/lane/trial/attempt | `createCampaignCli` / `assertIdentity` in `campaignCli.mjs`; README "does not accept implicit … values" |
| `--campaign` must equal the tracked config id | `parseCampaignArgs` in `cliArgs.mjs` |
| Case must be in the campaign cohort; lane must be configured; trial ≤ `trials_required` | `requiredIdentity` in `cliArgs.mjs` |
| Identity segments must be path-safe (no `/`, `.`, `..`) | `validIdentity` in `qpoRunBinding.mjs`; `identityValid` in `exactChecks.mjs`; `campaignPaths` |
| Campaign id is a safe slug; production output is `primary/output/plan-quality/<campaign>` | `supportedCampaignId` in `campaignConfig.mjs`; `createProductionOutputPolicy` |
| Fixture mode is hardcoded to `golden-backtest-v1` only | `createRuntime` in `run-campaign.mjs` |

golden-backtest-v1's locked identity (`campaigns/golden-backtest-v1/campaign.json`):

- `campaign_id`: `golden-backtest-v1`
- `output_root`: `output/plan-quality/golden-backtest-v1`
- cases: `BCVE-6124`, `BCFR-4963`, `BCED-5432`
- lane: `unified`, `trials_required: 3`
- answer sets: `answer_sets.golden_root` / `defects_root` / `cases_manifest`

A Dynamic-template-v5 run identity is a different object. `runContext.mjs` (`SKILL`, `FEATURE`, `runIdFor`, `experimentMetadata`) binds v5 to `qa-plan-orchestrator-dynamic-template-v5` / `BCIN-8194` / `dynamic-template-v5-<trialId>` under `output/qa-plan-orchestrator-dynamic-template-v5/`. That is not a plan-quality attempt tuple.

## Lifecycle and receipts `evaluate` requires

`openEvaluation` in `campaignCli.mjs` is fail-closed before any judge runs:

1. Replay `events.jsonl` / `campaign-state.json`.
2. Require `attempt.stage === 'qpo_completed'` and a 64-hex `binding_digest`.
3. Call `services.openEvaluation({ identity, binding_digest })`.
4. Require `opened.binding_digest === attempt.binding_digest` ("answer-key firewall did not bind this QPO attempt").

The projection that builds that stage is equally strict (`transition` in `campaignProjection.mjs`):

- `evaluation_started` is rejected unless prior stage is `qpo_completed` with a SHA-256 `binding_digest`.
- `qpo_completed` is rejected unless prior stage is `qpo_bound` with a matching `binding_digest`.
- `qpo_bound` is rejected unless the same attempt already started (`qpo_running` / `qpo_authorized` / authorized pause).
- A fresh `qpo_completed` with no prior lifecycle throws ("QPO completion requires a started same-attempt lifecycle").

Test: `campaignCli.test.mjs` `"blocks evaluation of an unrun attempt before the firewall or evaluator can run"` — empty replay, `openEvaluation` must not run, throw `/qpo.*completed|binding/i`.

So a v5 `qa_plan_final.md` cannot be "evaluated in place" by pointing `evaluate` at a file. There is no attempt row, no `qpo_completed`, no binding digest.

How a measured attempt gets to `qpo_completed` (`executeTrialWork` / `completeBoundAttempt` in `campaignCli.mjs`):

1. `runQpo` / `resumeQpo` must return a completed Current QPO run (not `paused`/`halted`).
2. `bindQpo` must return `{ ok: true, binding_digest }` (SHA-256).
3. Event `qpo_bound`, then dispose workspace, then event `qpo_completed`.

That binding is not a label. It is the durable proof described next.

## Binding contract (`qpo-binding.json`)

Production `bindQpo` is `createProductionQpoBinding.prepareBinding` wired from `createProductionQpoRuntime`. Derive path: `deriveBinding` → `terminalDiscovery` + `archiveChildren` + knowledge-diff + workspace-execution coordinate.

`createQpoRunBinding.bind` (`qpoRunBinding.mjs`) and `createDurableBindingVerifier` (`productionQpoBinding.mjs`) together require:

| Proof | Exact check |
|---|---|
| Production phase order still matches the campaign contract | `matchesProductionPhaseOrder(PHASE_ORDER)` vs `QPO_PHASE_ROWS` (14 names) |
| Exactly one canonical terminal QPO candidate | `readCanonicalDiscovery` candidates length 1 |
| Task and run records are canonical, terminal, same identity | `terminal(state.task/run, identity)` |
| Trace has **14** rows, each `QPO_PHASE_ROWS[i]` and `status === 'terminal'` | `phaseRows` in `qpoRunBinding.mjs`; `traceOk` in `createDurableBindingVerifier` |
| Phase-7 hook is terminal | `hook.phase === 'phase7' && hook.status === 'terminal'` |
| Child-receipt and knowledge-diff sources are inside the canonical run dir and digest-bound | `contained(runDir, source.path)` + SHA-256 |
| Two no-replace archives with source/destination digest equality | `archiveReceipt(...)`; verifier `archives.length === 2` |
| Seven source coordinates: `task`, `run`, `trace`, `plan`, `manifest`, `input_lock`, `receipt` | `sourceNames` in `createDurableBindingVerifier` |
| Two publications: `discovery`, `issued_receipt`, each with a no-replace receipt | `publicationNames` |
| Input-materialization proof issued by `plan-quality-input-materializer` | `materialization()` in the verifier |
| Workspace-execution receipt coordinate | `validateWorkspaceExecutionReceipt` |
| `child_receipt_validation.ok === true` | binding + exact `derivedSources` |
| Binding bytes hash equals the event `binding_digest`; `qpo-binding.json.receipt.json` matches | `hashFile(path) === bindingDigest` |

`QPO_PHASE_ROWS` (`qpoRunBinding.mjs`) is the Current QPO pipeline, not v5:

`phase_0_runtime_setup`, `phase_0_5_ux_preflight`, `phase_1_evidence_gathering`, `phase_2_artifact_index`, `phase_2_5_coverage_spine`, `phase_3_coverage_mapping`, `phase_4a_subcategory_draft`, `phase_4c_compress`, `phase_4b_top_category_draft`, `phase_4_5_xf_audit`, `phase_5a_review_refactor`, `phase_5b_checkpoint_refactor`, `phase_6_quality_refactor`, `phase_7_finalization`.

Test: `qpoRunBinding.test.mjs` `"holds a literal phase contract separately from production phase order"` asserts `QPO_PHASE_ROWS` length 14.

`terminalDiscovery` (`productionQpoRuntime.mjs`) is the live mint of that binding. It fails closed unless **all** of these hold:

- `task.json` / `run.json` / `trace.jsonl` / **`qa_plan_final.md` exist under the campaign QPO run dir** (`trials/<case>/<lane>/trial-N/attempt-N/qpo/`).
- Frozen-evidence fields on task and run match the materialized attempt (`manifestMatchesAttempt`).
- `task.overall_status === 'completed'` and `task.current_phase === 'phase_7_finalization'`.
- `run.finalized_at` is set.
- `projectTerminalPhaseRows` marks every one of the 14 stages terminal (Phase 4c is not auto-terminal unless `drafting_mode === 'legacy'`; test in `productionQpoRuntime.test.mjs`).
- A Phase-7 step named `wiki_knowledge_injection` exists with status `ok` or `skipped`.
- At least one completed LLM child call exists.
- `validateChildReceipts(childCalls)` returns `ok` (each child has a validated dispatch receipt via `registryResolver`).

Otherwise: `CAMPAIGN_RUNTIME: QPO task/run/trace, knowledge hook, or child receipts are not terminal`.

`archiveChildren` then reads `${outputPath}.dispatch-receipt.json` for every child and publishes a no-replace archive under `qpo-archives/<campaign>/...`.

A measured golden-backtest-v1 binding on the primary checkout (`/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/trials/BCVE-6124/unified/trial-1/attempt-1/qpo-binding.json`) matches this contract: identity `golden-backtest-v1` / `BCVE-6124` / `unified` / trial 1 / attempt 1; hook `{ phase: phase7, status: terminal }`; seven sources; two publications; two archives; `child_receipt_validation.ok`; discovery.trace length 14, every row terminal.

## Workspace contract

`evaluate` itself does not create a workspace. It consumes a binding that was minted from one.

`createGeneratorWorkspace` (`workspace.mjs`) and `prepareQpoAttempt` (`productionQpoRuntime.mjs`) require:

- Complete segment-safe identity.
- Locked `qpo_commit` (40-hex object id), resolved unchanged.
- Immutable `generator-knowledge` snapshot whose digest/provenance match the case; source must be the frozen-input knowledge root, not an attempt/archive path.
- Sparse git worktree at `output/workspaces/<case>/<lane>/trial-N/attempt-N` excluding answer-key paths (`EXCLUDED_PATHS` / `GENERATOR_FORBIDDEN_PATHS`).
- `createAnswerKeyFirewall.assertGeneratorSealed` — the generator worktree must not physically contain `skills/qa-plan-orchestrator/benchmarks/plan-quality`, knowledge-corpus candidates, `docs/superpowers/specs`, or `docs/handoffs`.
- Knowledge clone is no-replace, no symlinks.
- Durable `workspace.json` whose `workspacePath` / `knowledgePath` / `baselinePath` / `qpo_run_id` are the exact prepared attempt paths (`canonicalState`).
- QPO run identity is `trials/<case>/<lane>/trial-N/attempt-N/qpo` — not a v5 run dir (`resolveQpoRunId`).
- Live `run`/`resume` require an absolute `--parent-receipt` (`executeTrial` in `campaignCli.mjs`; `validateLane` in `productionQpoRuntime.mjs`).
- Orchestrator receipt must pass `validateOrchestratorReceipt`: Codex schema v1, model `gpt-5.6-sol`, effort `high`, `model_source: parent_attested_runtime`, same identity, `qpo_commit` matches the lock (`orchestratorReceipt.mjs`).
- After bind, workspace is disposed only if the binding and archives still verify (`disposeBoundWorkspace`).

`qpoInvocation.sealedGeneratorRoot` refuses any generator root other than that sealed workspace. `buildQpoCommand` invokes Current QPO `scripts/run.sh` with `--frozen-evidence-manifest` and `--run-id pq-<campaign>-<case>-<lane>-tN-aN`. That is the Current QPO pipeline, not Dynamic-template-v5 `run.mjs`.

## Answer-key firewall

`createAnswerKeyFirewall` (`answerKeyFirewall.mjs`):

- `assertGeneratorSealed`: forbidden answer-material paths must be absent from the generator workspace (used at workspace create, not at evaluate).
- `assertAccessible`: `verifyTerminal(identity)` must prove `{ qpo, phase7, knowledge_hook } === 'terminal'` **and** the receipt identity must match the attempt. Evaluator and answer-set paths must exist and must not be symlinks.

Tests (`answerKeyFirewall.test.mjs`):

- `"fails closed when a caller claims terminal before the durable receipt proves Phase 7 and the knowledge hook"`
- `"requires a receipt for the same complete attempt identity before evaluator access"`

Production `openEvaluation` (`productionRuntime.mjs`) currently **stubs** `verifyTerminal` to always return terminal for the requested identity. That stub does **not** relax the CLI/projection checks above. The production opener still:

1. Hashes `trials/.../qpo-binding.json` and requires equality with the event `binding_digest` (`CAMPAIGN_RUNTIME: binding digest drift`).
2. Creates `evaluations/<case>/<lane>/trial-N/attempt-N/evaluator`.
3. Resolves `config.answerSets.golden_root/<case_id>` as the answer-set path.
4. Returns `{ binding_digest, evaluatorPath, answerSetPath }`.

So the firewall path that evaluate actually uses today is: **same-attempt binding digest + non-symlink evaluator/answer-set paths**. The Phase-7/knowledge-hook proof is enforced earlier by binding mint (`terminalDiscovery`) and by `readExactAttempt`, not by the stubbed `verifyTerminal`.

v5 has no campaign `qpo-binding.json` and no answer-set path under `evaluations/`. Existing v5 official scoring is independently `unscored` until BCIN-8194 golden obligations are human-approved (`dynamic-template-v5/README.md`); that is a different score (analyst retention vs the 53-scenario control), not the Plan-quality score.

## Exact-before-semantic score path

Once the firewall opens, `executeEvaluation` (`campaignCli.mjs`):

1. `exactEvaluate` → `issueExactAttempt` / `readExactAttempt`.
2. If `exact.status !== 'valid'`, emit `evaluation_terminal` / `EXACT_INVALID` and **never** call semantic judges.
3. `--exact-only` stops after a valid exact receipt (`EXACT_VALID`). That is not a Plan-quality score; `report` treats exact-only canaries as `unscored_canary` (`readExactOnlyCanary` in `reportRepository.mjs`).
4. Otherwise `semanticEvaluate` (`generated-vs-golden` / `generated-vs-defects`, two runs each; `SEMANTIC_ROLES` in `semanticContract.mjs`).
5. `reconcile`; terminal is `completed` only if `reconciliation.status === 'valid'`.
6. `report` / `classifyAttempts` emit the Plan-quality score only for non-canary attempts with valid exact + valid reconciliation + complete semantic archives (`attemptEligibility.mjs` `eligible` / `scoreEligibleAttempts`).
7. Metrics (`buildCampaignReport` / `aggregateMetrics`): `golden_recall`, `p0_recall`, `p1_recall`, `post_cutoff_defect_recall`, `exact_credit`, `semantic_credit`, `unsupported_rate`, `contamination_count`, `judge_disagreement`, `trial_variance`.

`readExactAttempt` (`exactAttemptReader.mjs`) will not even construct those checks unless:

- `qpo-binding.json` identity matches, `ok`, `child_receipt_validation.ok`, hook Phase 7 terminal.
- Binding sources and both archives still hash.
- Binding `input_lock` realpath-equals **this campaign's** `outputRoot/inputs.lock.json`.
- Task/run `frozen_evidence` matches the materialization receipt (`exactFrozenEvidence`).
- Locked Jira catalog and GitHub eligible capture are present and digest-fresh.
- Plan bytes come from `binding.sources.plan.path` (the QPO `qa_plan_final.md`), parsed with production scenario grammar (`deriveExactScenarioEvidence` / `scenarios`).

`createExactEvaluator.evaluate` (`exactChecks.mjs`) then requires **all 13** named checks valid, or the whole exact status is `invalid` and semantic judges never run:

1. `feature_identity` — identity match **and** `derivedSources`: lock + binding coordinates, every nested binding identity matches, `child_receipt_validation.ok` with empty failures.
2. `input_digests`
3. `cutoff_isolation`
4. `jira_search_coverage`
5. `github_dispositions`
6. `plan_grammar` (`/^#\s/m` on the bound plan)
7. `golden_obligation_accounting`
8. `defect_key_partition`
9. `exact_coordinates` (Golden / defect / generated coverage rows)
10. `foreign_feature_contamination`
11. `design_provenance`
12. `phase_completeness` — `phases.complete === true` **and** same-attempt identity. Production sets `complete` only when discovery hook is Phase 7 terminal **and** `discovery.trace.length === QPO_PHASE_ROWS.length` (14) with every row terminal (`readExactAttempt`).
13. `model_receipts` — orchestrator receipt ok **and** children ok **and** same-attempt identity **and** `child_receipt_validation.ok !== false`. Orchestrator ok is `validateOrchestratorReceipt` (Codex Sol/high parent-attested).

Tests (`evaluation.test.mjs`): `"returns frozen valid evidence only when every required pure check passes"`; `"fails closed and preserves named evidence for digest, cutoff, GitHub, coordinates, contamination, phase, and model failures"`; `"rejects boolean-only self-attestation without campaign-owned lock and binding sources"`.

`expectedSemanticGroups` (`semanticContract.mjs`) throws unless `exact.status === 'valid'`. There is no "run Golden / defect judges on an invalid exact" path.

## Write surface (why in-place contaminates measured trials)

Production `evaluate` for `--campaign golden-backtest-v1` always uses

`/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/`

(`createProductionOutputPolicy`; campaign README; golden-backtest-v1 README). It then writes:

- append-only `events.jsonl` and rewritten `campaign-state.json` (`createEventStore`)
- `leases/<case>--<lane>--trial-N--attempt-N.json`
- `evaluations/<case>/<lane>/trial-N/attempt-N/{evaluator,exact.json,semantic-*,reconciliation.json,issued-receipts.json}`
- `semantic-archives/golden-backtest-v1/...` on a full (non-exact-only) score

The measured tree already holds those files. Primary checkout as of this research:

- 454-line `events.jsonl`
- `campaign-state.json` with completed bindings (example: `BCVE-6124/unified/1/1` stage `qpo_completed`, binding digest `952a0743…`)
- trials and evaluations for all three cases, three unified trials, plus canary/historical attempts

`issueExactAttempt` opens `exact.json` with `wx` (no-replace). Re-evaluating an existing identity recomputes and refuses to replace an event-bound receipt. A **new** attempt under the same campaign still appends to the **shared** `events.jsonl` / `campaign-state.json`. `discoverIssuedAttempts` (`reportRepository.mjs`) walks `evaluations/` of that output root and feeds `report`. There is no way to run `evaluate --campaign golden-backtest-v1` without touching the measured campaign ledger.

## What a four-call v5 run actually produces

Dynamic-template-v5 (`benchmarks/dynamic-template-v5/`):

| v5 artifact | Why it is not a QPO binding |
|---|---|
| Run dir `output/qa-plan-orchestrator-dynamic-template-v5/BCIN-8194/runs/dynamic-template-v5-<trialId>/` | Different skill/output root (`runContext.SKILL`) |
| `qa_plan_final.md` written by `draft` (`outputNameFor`, `armExecution.mjs`) | Same filename, wrong tree; evaluate reads `binding.sources.plan`, not this path |
| Stages `experiment_prepare` / `evidence_analysis` / `plan_generation` / `conditional_review` / `experiment_score` | `V5_PIPELINE` — five gates, not `QPO_PHASE_ROWS` |
| Actions `analyze`, `draft`, optional `review`/`refactor`; hard cap 4 | `workflow.nextAction` / `MAX_CALLS`; fifth completion refused |
| `task.json` (`current_phase`, `dynamic_state`) | Observed pilot: `current_phase: experiment_prepare`, no `overall_status`, no `frozen_evidence`, not `phase_7_finalization` |
| `run.json.experiment` | BCIN-8194 source/template digests, `subagent_calls_used: 4`; no attempt tuple |
| `verifyRun` | Source/template SHA, call budget ≤ 4, draft completed, tokens measurable — not 14-phase terminal discovery |
| `compare` / `semantic_verdicts.json` | Analyst retention vs BCIN-8194 53-scenario control; official status `unscored` |
| LLM rows `agentName: 'default'`, `callId: dynamic-template-v5:<action>` | `armExecution.llmRecord`; not Current QPO child agents with `.dispatch-receipt.json` |
| No `qpo-binding.json`, no `child-receipts.tar`, no `knowledge.diff`, no `workspace-execution-receipt.json`, no campaign `events.jsonl` | Binding verifier would return `{ ok: false }` |

`planContract.validateDynamicPlan` even hard-requires the title `Feature QA Plan (BCIN-8194)`. A replay plan for BCVE-6124 / BCFR-4963 / BCED-5432 is a new v5 generation, not the existing BCIN-8194 files scored in place.

## Fail-closed checks a four-call v5 run cannot satisfy today

These are the checks that fire **before** or **instead of** a Plan-quality score. A v5 run that only has analyze/draft/(review/refactor) + `qa_plan_final.md` + `verifyRun.ok` cannot pass them.

1. **No plan-quality identity.** `evaluate` requires `{campaign, case_id, lane, trial, attempt}`. v5 has `{skill, feature=BCIN-8194, trialId}`. (`assertIdentity`, `parseCampaignArgs`)

2. **No `qpo_completed` + binding digest.** Empty or foreign event store → `CAMPAIGN_CLI: evaluation requires the same attempt QPO completed binding`. Firewall and exact reader never start. (`openEvaluation`; `campaignCli.test.mjs`)

3. **No `qpo-binding.json` under `trials/.../qpo-binding.json`.** Production opener hashes that path. v5 does not write it. (`openEvaluation` in `productionRuntime.mjs`)

4. **Cannot mint that binding from a v5 run dir.** `terminalDiscovery` requires:
   - `task.overall_status === 'completed'`
   - `task.current_phase === 'phase_7_finalization'`
   - attempt-bound `frozen_evidence` matching the golden-backtest materialization
   - 14 terminal `QPO_PHASE_ROWS`
   - Phase-7 `wiki_knowledge_injection` `ok|skipped`
   - ≥1 completed LLM child **and** `validateChildReceipts` ok
   - plan at `trials/.../qpo/qa_plan_final.md`, not the v5 run dir

5. **14-phase discovery / `phase_completeness`.** v5 has at most four LLM completions and five `V5_PIPELINE` gates. `projectTerminalPhaseRows` would mark Current QPO stages `missing`. Exact check `phase_completeness` is then `invalid`. (`QPO_PHASE_ROWS`, `readExactAttempt`, `evaluation.test.mjs`)

6. **Phase-7 knowledge hook.** v5 has no `phase7` / `wiki_knowledge_injection` step. Binding mint throws; firewall's non-stub `verifyTerminal` would also reject. (`terminalDiscovery`; `answerKeyFirewall.assertAccessible`)

7. **Child-receipt archives.** v5 does not write `.dispatch-receipt.json` next to Current QPO child outputs. `validateChildReceipts` fails; `archiveChildren` cannot publish; `derivedSources` / `model_receipts` fail. (`orchestratorReceipt.validateChildReceipts`; `exactChecks.derivedSources`)

8. **Codex Sol/high orchestrator receipt bound to the attempt + lock `qpo_commit`.** v5 usage sidecars are experiment token records, not `validateOrchestratorReceipt` receipts. `model_receipts.orchestrator_ok` stays false.

9. **Campaign input-lock binding.** `readExactAttempt` requires `binding.sources.input_lock` ≡ `<campaignOutput>/inputs.lock.json`. A v5 `source_snapshot.json` (BCIN-8194 digest `494820dc…`) is a different lock identity than golden-backtest-v1 `inputs.lock.json`.

10. **Workspace / sealed generator / parent receipt.** v5 does not create `output/plan-quality/<campaign>/workspaces/...` or `workspace.json`. `resolveQpoRunId` and `canonicalState` would reject a v5 run dir. Live bind also needs `--parent-receipt`.

11. **Answer-key path + campaign evaluations tree.** Evaluate writes `evaluations/.../evaluator` and opens `golden_root/<case_id>`. v5 `compare` never opens those paths and must not see the control during generation (`dynamic-template-v5/README.md`).

12. **Semantic Plan-quality judges are gated on exact `valid`.** Even if someone fed `qa_plan_final.md` into `createExactEvaluator` without a binding-shaped `sources.binding` and 14-phase `phases.complete`, `feature_identity`, `phase_completeness`, and `model_receipts` fail, exact status is `invalid`, and `generated-vs-golden` / `generated-vs-defects` never run. (`createExactEvaluator`; `expectedSemanticGroups`; `executeEvaluation`)

13. **Shared measured journal.** Any successful `evaluate --campaign golden-backtest-v1` appends to the existing 454-line `events.jsonl` and rewrites `campaign-state.json`. That is a write into the measured campaign even if trial directories are left untouched.

Checks a v5 plan *could* satisfy later, once a different seam supplies Frozen evidence + answer sets: `plan_grammar` (if the plan has a markdown `#` heading), production scenario bullets (`* <Pn> …`, which v5 already emits), Golden/defect exact coordinates, contamination, design provenance, input digests, cutoff, Jira/GitHub completeness. Those are the Plan-quality judges. They are unreachable through today's `evaluate` entry.

## Can we score a v5 `qa_plan_final.md` in place?

No.

- Not the existing BCIN-8194 v5 files: wrong feature, unofficial/unscored v5 compare, no golden-backtest identity, no binding.
- Not by dropping a replayed BCVE/BCFR/BCED `qa_plan_final.md` into an existing measured `trials/.../qpo/` directory: `qpo-binding.json` and `exact.json` are no-replace and digest-bound to the Current QPO plan; swapping bytes is tamper and fails `readExactAttempt` / `issueExactAttempt`.
- Not by calling `evaluate` on a new attempt of golden-backtest-v1 without a real Current QPO run: lifecycle and binding checks fail first.
- Not by calling `evaluate` on a new attempt of golden-backtest-v1 *after* fabricating a binding: that would still write the shared measured `events.jsonl` / `campaign-state.json` / `evaluations/`.

## New campaign identity vs synthetic QPO binding vs new evaluate seam

`readCampaignConfig` already accepts another safe `campaign_id` with its own `output_root` (test `"accepts an unrelated configured Jira ticket against the shared case catalog"` uses `future-cohort`). `run-campaign.mjs` `readTrackedCampaign` loads `campaigns/<id>/campaign.json`. Production output then becomes `primary/output/plan-quality/<new-id>/`, isolated from golden-backtest-v1.

A new campaign identity **alone is not enough**. That campaign's `evaluate` still runs `openEvaluation` → `qpo_completed` + `qpo-binding.json` → `readExactAttempt` → 14-phase `phase_completeness` / child `model_receipts`.

A **synthetic Current QPO binding** (write a fake 14-row terminal trace, fake `wiki_knowledge_injection`, fake Sol/high orchestrator receipt, fake child dispatch receipts, fake `qpo_bound`/`qpo_completed` events) would satisfy today's fail-closed checks. It would also claim the replay ran the Current QPO pipeline. That is a false measurement, not a v5 score. It is the larger, dishonest addition.

A **new evaluate seam** is required to score v5 honestly: same Golden / defect judges (`deriveExactScenarioEvidence`, `createExactEvaluator` rows, `SEMANTIC_ROLES`, `createReconciler`, `buildCampaignReport`) without requiring `QPO_PHASE_ROWS` or `validateChildReceipts` of Current QPO agents.

## Smallest addition

Mint a **new plan-quality campaign identity** (new `campaigns/<replay-id>/campaign.json`, new primary-checkout output root `output/plan-quality/<replay-id>/`) **and** a **reduced-generator evaluate seam** that:

1. Reuses golden-backtest-v1 Frozen evidence **read-only** (tracked `inputs.lock.json` / portable corpus / `cases.json` / `answer_sets.golden_root` and `defects_root`). Do not recapture. Do not write `events.jsonl`, `campaign-state.json`, `trials/`, or `evaluations/` under `output/plan-quality/golden-backtest-v1/`.
2. Takes a Dynamic-template-v5 terminal package: `qa_plan_final.md` + `verifyRun` receipt + four-call trace/usage, under a new attempt identity whose `campaign` is the replay id.
3. Builds exact frozen evidence the way `readExactAttempt` does for lock/Jira/GitHub/Golden/defect/plan grammar/contamination/design, but substitutes a **v5 provenance object** for `phase_completeness` and `model_receipts` (four-call completeness + measurable tokens + source/template digests) instead of `QPO_PHASE_ROWS` and Current QPO child receipts.
4. Reuses `createExactEvaluator`, `expectedSemanticGroups` / `generated-vs-golden` + `generated-vs-defects`, `createReconciler`, and `buildCampaignReport` so the emitted metrics are the Plan-quality score.
5. Does **not** mint `qpo-binding.json` that claims fourteen Current QPO phases, Phase-7 `wiki_knowledge_injection`, or Codex Sol/high Current QPO children.

That is smaller than teaching v5 to impersonate the Current QPO pipeline, and it is the only combination that both (a) reaches the Golden / defect judges and (b) leaves the measured golden-backtest-v1 trials untouched.

Campaign-id spelling, trial count, and whether official vs analyst labeling applies if judges can run but Current QPO eligibility cannot, belong to ticket 08 and the map's still-open labeling question. This ticket only fixes the evaluate contract.

## Primary sources

- `CONTEXT.md` — Dynamic-template-v5, Current QPO pipeline, Frozen evidence, Plan-quality score
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/{README.md,campaign.json}`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/run-campaign.mjs` — `readTrackedCampaign`, `createRuntime`, fixture-only `golden-backtest-v1`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/campaignCli.mjs` — `openEvaluation`, `executeEvaluation`, `assertIdentity`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/campaignProjection.mjs` — `transition`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/cliArgs.mjs` — `parseCampaignArgs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/campaignConfig.mjs` — `readCampaignConfig`, `supportedCampaignId`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionOutputPolicy.mjs` — `createProductionOutputPolicy`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionRuntime.mjs` — `openEvaluation`, `createProductionRuntime`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionQpoRuntime.mjs` — `terminalDiscovery`, `archiveChildren`, `deriveBinding`, `prepareQpoAttempt`, `projectTerminalPhaseRows`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionQpoBinding.mjs` — `createDurableBindingVerifier`, `createProductionQpoBinding`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/qpoRunBinding.mjs` — `QPO_PHASE_ROWS`, `createQpoRunBinding`, `phaseRows`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/answerKeyFirewall.mjs` — `createAnswerKeyFirewall`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/exactChecks.mjs` — `createExactEvaluator`, `derivedSources`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/exactAttemptReader.mjs` — `readExactAttempt`, `issueExactAttempt`, `bindingSources`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/exactScenarioEvidence.mjs` — `deriveExactScenarioEvidence`, `scenarios`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/semanticContract.mjs` — `SEMANTIC_ROLES`, `expectedSemanticGroups`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/semanticRuntime.mjs` — `createProductionEvaluation`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/attemptEligibility.mjs` — `eligible`, `scoreEligibleAttempts`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/reportBuilder.mjs` — `buildCampaignReport`, `aggregateMetrics`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/reportRepository.mjs` — `discoverIssuedAttempts`, `readExactOnlyCanary`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/workspace.mjs` — `createGeneratorWorkspace`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/orchestratorReceipt.mjs` — `validateOrchestratorReceipt`, `validateChildReceipts`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/qpoInvocation.mjs` — `sealedGeneratorRoot`, `buildQpoCommand`
- `skills/qa-plan-orchestrator/scripts/lib/workflowState/phaseOrder.mjs` — `PHASE_ORDER`
- Tests: `test/campaign/{campaignCli,campaignProjection,qpoRunBinding,productionQpoBinding,productionQpoRuntime,answerKeyFirewall,evaluation,exactAttemptReader,campaignConfig,productionOutputPolicy}.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/{README.md,lib/runContext.mjs,lib/workflow.mjs,lib/pipeline.mjs,lib/armExecution.mjs,lib/verification.mjs,lib/planContract.mjs}`
- Primary-checkout evidence (read-only): `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/` and `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator-dynamic-template-v5/BCIN-8194/runs/dynamic-template-v5-v5-pilot-1/`
