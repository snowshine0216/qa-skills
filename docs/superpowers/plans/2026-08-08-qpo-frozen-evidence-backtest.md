# QPO Frozen-Evidence Golden Backtest Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** Approved on 2026-08-08. Stage 1 is authorized for a fresh-session implementation; later stages remain subject to their stage boundaries and named human gates.

**Goal:** Build and run a resumable three-feature Golden backtest that executes ordinary QPO phases against hash-locked evidence, includes GitHub PRs derived from cutoff-valid non-defect Jira tickets, excludes defect-fix PRs, and keeps answer sets outside generator workspaces.

**Architecture:** QPO gains a generic `--frozen-evidence-manifest` provider boundary that validates and materializes production-shaped retrieval artifacts while leaving phase consumers, review loops, validators, and Phase 0/7 knowledge mutation intact. The plan-quality benchmark owns campaign state, preparation orchestration, per-trial workspaces, QPO run binding, exact checks, semantic archives, reconciliation, and reports. The existing default-off sibling path is unchanged and receives no frozen adapter.

**Tech Stack:** Node.js ESM on the repository-supported runtime, Bash 3.2-compatible CLI glue, Vitest, JSON/Markdown artifacts, native `fetch`, existing Jira/Confluence/GitHub/Figma skills and QPO agent roles, `qa-plan-gap-miner`, Git worktrees, and Playwright for the benchmark-map documentation check.

## Global Constraints

- TDD is mandatory: every behavior change begins with a focused failing test, then the smallest passing implementation, then refactoring.
- Work only on stage branches forked from `codex/golden-backtest-handoff`; never implement on `main`, `master`, or `m2021`.
- Use pure functions and immutable return values for schema, eligibility, state, reconciliation, and report projections; keep filesystem, subprocess, network, and clock access at injected boundaries.
- Keep each new module focused and below roughly 200 lines; keep functions below 50 lines.
- `as_of` applies only to Jira. GitHub PR creation and merge timestamps are provenance, not independent cutoff filters.
- Search GitHub for every cutoff-valid non-defect Jira key. Persist a zero-match search row for every searched key.
- Exclude an entire PR when any associated Jira key resolves to Defect or Bug, including mixed non-defect/defect PRs. Do not quarantine individual hunks.
- A missing Jira type, incomplete Jira pagination/comment stream, GitHub search/fetch failure, or incomplete raw diff blocks `inputs.lock.json`.
- Phase 1 sibling retrieval remains on QPO's existing default-off path. Do not add a sibling schema, adapter, capture step, or campaign flag.
- Frozen mode must fail closed on digest drift or attempted live refresh while normal QPO behavior remains unchanged without `--frozen-evidence-manifest`.
- Every measured trial uses a fresh generator workspace, a fresh agent session with `fork_turns: none`, and a trial-local knowledge clone. Another trial's outputs and all Golden/defect answer sets must be physically absent.
- Candidate Goldens and dedicated defect reports are evaluator-only. Path/token scans are defense-in-depth, not the isolation boundary.
- Measured parent sessions require a native parent-attested `gpt-5.6-sol` receipt. Child dispatches require the existing parent-attested receipt contract.
- `--dry-run` suppresses notifications only; Phase 7 and the normal post-finalization knowledge hook must reach a terminal state.
- Preparation, each feature, reconciliation, and enhancement analysis stop at the named review gates. No stage silently starts the next stage.

## Context

- `skills/qa-plan-orchestrator/scripts/run.sh:282` already keeps sibling retrieval behind positive opt-in, and `run.sh:594-651` owns the ordinary fourteen-phase sequence that frozen mode must preserve.
- `skills/qa-plan-orchestrator/scripts/lib/phase0/runPhase0.mjs:34` mixes live enrichment/wiki retrieval with the Phase 0 state transition; it needs a provider seam, not an eval-style bypass.
- `skills/qa-plan-orchestrator/scripts/lib/spawn/spawnPhase1.mjs:120` resolves the Jira key inventory before Phase 1 fan-out, which is the authoritative starting point for GitHub eligibility.
- `skills/qa-plan-orchestrator/scripts/lib/capability/prepareCapabilityEvidence.mjs:74` and `skills/qa-plan-orchestrator/scripts/lib/xfAudit/resolveXfReservoir.mjs:32` are the remaining live knowledge boundaries that require frozen providers.
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/cases.json:10` still names `figma_shadow`, and `cases.json:147` still includes removed case BCVE-6862.
- `.github/agents` and `.claude/agents` currently declare the Phase 4a/4b drafters and iterative `qa-refactor` as `opus`; generated `.codex` profiles therefore resolve them to Sol instead of the approved Terra policy.
- The approved design is `docs/superpowers/specs/2026-08-08-qpo-frozen-evidence-backtest-design.md`.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Frozen QPO interface | One generic `--frozen-evidence-manifest` option | Benchmark-only phase runner | High; the benchmark validity model changes |
| Frozen manifest | Schema v1 with feature/lane/trial/`as_of`, family statuses, relative paths, sizes, and SHA-256 | Directory convention without a manifest | High after Stage 4 lock |
| Jira-to-GitHub handoff | Persisted Phase 1 Jira inventory partitions the search set | Reconstruct keys from prompts or GitHub results | High; exclusions become unauditable |
| Mixed-key PR | Exclude the whole PR | Include through its non-defect key or split hunks | Medium before Stage 4; high after lock |
| Campaign state | Append-only `events.jsonl` plus atomic projection | Mutable state file only | Medium before Stage 5 |
| Workspace isolation | Detached sparse worktree that never checks out answer-set paths; evaluator created later | Shared/full worktree plus path scans | High; shared state invalidates results |
| Parent attestation | Required run-local receipt supplied by the native launcher before Phase 0 | Infer parent model from child profiles | Low code cost, high provenance risk |
| Semantic judges | Existing `qa-plan-comparator` and `qa-gap-analyzer`, twice each, archived after every call | New generic judge | Medium; schemas and calibration change |
| Tracked campaign corpus | `campaign.json` is intent; a sanitized tracked `frozen-inputs/` tree and portable `inputs.lock.json` are the durable source | Bind gitignored runtime bytes through a compact absolute lock | High; the external-only design lost the approved Stage 4 corpus |

## Assumptions & open questions

There are no implementation-blocking questions. The user approved the design and specifically approved proceeding to this plan. The conservative mixed-key PR exclusion remains prominently reviewable in the decisions table. Live preparation still requires Jira, GitHub, Confluence, Figma, and research credentials at Stage 4; missing credentials halt that stage without weakening the lock.

The native measured-session launcher writes `orchestrator-receipt.json` with this exact schema before QPO Phase 0:

```json
{
  "schema_version": 1,
  "runtime": "codex",
  "model": "gpt-5.6-sol",
  "reasoning_effort": "high",
  "model_source": "parent_attested_runtime",
  "campaign": "golden-backtest-v1",
  "case_id": "BCVE-6124",
  "lane": "cutoff_clean",
  "trial": 1,
  "attempt": 1,
  "qpo_commit": "26ac8c9dcaf2b228d2e46299535f10d543b17082",
  "session_started_at": "2026-08-08T15:00:00+08:00"
}
```

The implementation validates the formats and coordinates literally; the quoted descriptive values above are schema examples, not values copied into measured receipts.

## Out of scope

- No QPO quality enhancement is implemented before the baseline report is approved.
- No Golden candidate is promoted automatically.
- No sibling-plan capture or replay is implemented.
- No answer-set artifact is copied into a generator workspace.
- No Confluence page, Jira issue, reviewed knowledge catalog, or protected branch is mutated by campaign execution.
- No run-all command performs the complete campaign in one session.

## File structure

| Area | Files | Responsibility |
|---|---|---|
| Model policy | `.github/agents/*.agent.md`, `.claude/agents/*.agent.md`, generated `.codex/agents/*.toml` | Approved Terra/Sol role routing |
| QPO frozen core | `scripts/lib/frozenEvidence/manifestSchema.mjs`, `manifestIO.mjs`, `materialize.mjs`, `runtime.mjs`, `phaseAdapters.mjs`, `frozenGapGate.mjs` | Validate, bind, materialize, expose, and fail closed on frozen evidence |
| GitHub catalog | `scripts/lib/evidence/githubPrEligibility.mjs`, `githubPrCatalog.mjs`, `githubPrCatalogValidation.mjs`; `scripts/lib/promptDrafting/frozenGithubCapture.mjs` | Derive the non-defect Jira search set, classify PRs, and validate complete capture |
| QPO integration | `run.sh`, Phase 0/1, capability, XF, supplemental-prompt, post-validation, state/report modules | Route only retrieval through frozen providers and stamp provenance |
| Campaign configuration | `benchmarks/plan-quality/campaigns/golden-backtest-v1/campaign.json`, later `inputs.lock.json`, campaign README | Durable intent and locked-input provenance |
| Campaign harness | `benchmarks/plan-quality/run-campaign.mjs` plus focused modules under `lib/campaign/` | CLI, state, leases, workspaces, QPO binding, checks, judges, reconciliation, reports |
| Tests | Mirrored `scripts/test/frozenEvidence/`, `scripts/test/evidence/`, and `benchmarks/plan-quality/test/campaign/` | TDD and regression gates |
| Docs | plan-quality README, QPO `SKILL.md`, `docs/BENCHMARKS.md`, `docs/benchmark-map.html`, package script | Operator contract and discoverability |

## Stages

### Stage 1 — Model policy and documentation skeleton

**Milestone:** Phase 4a, Phase 4b, and iterative Phase 5 refactoring resolve to Terra medium; review and Phase 6 remain Sol high; generated Codex profiles and a non-executable campaign README describe the approved command surface.

**Branch:** `codex/golden-backtest-handoff-s1`

**Files touched:** `.github/agents/qa-subcategory-drafter.agent.md`, `.github/agents/qa-topcategory-drafter.agent.md`, `.github/agents/qa-refactor.agent.md`, their `.claude/agents/` mirrors, their generated `.codex/agents/*.toml`, `lib/run-trace/tests/agentRegistry.test.mjs`, `lib/tests/codexAgentDefinitions.test.mjs`, `skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md`, and the stage handoff.

**Interfaces:** `opus -> gpt-5.6-sol/high` and `sonnet -> gpt-5.6-terra/medium` remain owned by `lib/codex-agents/converter.mjs`; this stage changes role declarations, not the global mapping.

- [ ] Change `agentRegistry.test.mjs` expectations so `qa-subcategory-drafter`, `qa-topcategory-drafter`, and `qa-refactor` require `sonnet`, while `qa-reviewer` and `qa-quality-refactor` require `opus`.
- [ ] Run `npx vitest run lib/run-trace/tests/agentRegistry.test.mjs lib/tests/codexAgentDefinitions.test.mjs` and confirm it fails on the three stale role declarations.
- [ ] Change the three `.github` declarations to `model: sonnet`, mirror the same bytes under `.claude`, then run `node scripts/generate-codex-agents.mjs`.
- [ ] Add a README skeleton naming only `prepare`, `verify`, `run`, `resume`, `evaluate`, and `report`, mark every command `not implemented until Stage 3`, and document the three-case cohort, two lanes, stop points, and default-off sibling constraint.
- [ ] Run the focused tests and `node scripts/generate-codex-agents.mjs --check`; both must pass.
- [ ] Run `npm test`; the repository gate must pass before the Stage 1 commit.
- [ ] Commit only the named Stage 1 files with `git add .github/agents/qa-subcategory-drafter.agent.md .github/agents/qa-topcategory-drafter.agent.md .github/agents/qa-refactor.agent.md .claude/agents/qa-subcategory-drafter.agent.md .claude/agents/qa-topcategory-drafter.agent.md .claude/agents/qa-refactor.agent.md .codex/agents/qa-subcategory-drafter.toml .codex/agents/qa-topcategory-drafter.toml .codex/agents/qa-refactor.toml lib/run-trace/tests/agentRegistry.test.mjs lib/tests/codexAgentDefinitions.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md docs/handoffs/2026-08-08-qpo-frozen-backtest-s1.md && git commit -m "chore(qpo): align backtest model policy"`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Role routing | `npx vitest run lib/run-trace/tests/agentRegistry.test.mjs lib/tests/codexAgentDefinitions.test.mjs` | Exit 0; three Terra roles and two Sol roles match |
| A2 | Generated profiles | `node scripts/generate-codex-agents.mjs --check` | Exit 0 with no stale profile |
| A3 | Scope hygiene | `git diff --check` | Exit 0 |
| A4 | Repository gate | `npm test` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Role matrix and command skeleton | Open the three source role files and plan-quality README | 4a/4b/refactor say `sonnet`; reviewer/quality remain `opus`; README claims no executable harness yet | `docs/handoffs/2026-08-08-qpo-frozen-backtest-s1.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Terra/Sol matrix is exact and mirrored | A1, A2, E1 |
| README describes but does not overclaim the harness | E1 |

**Stop `STAGE-1-REVIEW`:** Close Stage 1 with `stage-done`, merge its PR into `codex/golden-backtest-handoff`, refresh the handoff, and end the session. Stage 2 requires a new stage decision.

### Stage 2 — Frozen evidence schema, QPO providers, and GitHub eligibility

**Milestone:** QPO accepts a validated frozen manifest, materializes only included artifacts, blocks live retrieval and frozen gaps, derives GitHub candidates from cutoff-valid non-defect Jira tickets, excludes defect-fix/mixed-key PRs, and remains unchanged without the option.

**Branch:** `codex/golden-backtest-handoff-s2`

**Files touched:** create `scripts/lib/frozenEvidence/manifestSchema.mjs`, `manifestIO.mjs`, `materialize.mjs`, `runtime.mjs`, `phaseAdapters.mjs`, and `frozenGapGate.mjs`; create `scripts/lib/evidence/githubPrEligibility.mjs`, `githubPrCatalog.mjs`, and `githubPrCatalogValidation.mjs`; create `scripts/lib/promptDrafting/frozenGithubCapture.mjs`; create mirrored tests under `scripts/test/frozenEvidence/` plus `scripts/test/evidence/githubPrEligibility.test.mjs` and `githubPrCatalog.test.mjs`; create `tests/bash/qa-plan-frozen-evidence.bats`; modify `scripts/run.sh`, `phase0/runPhase0.mjs`, `phase0/wikiKnowledgeRetrieval.mjs`, `spawn/runSpawnPhase.mjs`, `spawn/spawnPhase1.mjs`, `capability/prepareCapabilityEvidence.mjs`, `xfAudit/resolveXfReservoir.mjs`, `promptDrafting/phaseTaskPrompt.mjs`, `promptDrafting/phaseAgentBuilders.mjs`, `postValidate/runPostValidation.mjs`, `workflowState/runStateIO.mjs`, `final/finalPlanHeader.mjs`, QPO `SKILL.md`, and `docs/handoffs/2026-08-08-qpo-frozen-backtest-s2.md`.

**Interfaces:**

```js
validateFrozenManifest(document, { manifestPath })
// -> { ok, failures, manifest }

materializeFrozenEvidence({ manifest, manifestPath, runDir })
// -> { manifestDigest, materialized: [{ family, sourcePath, targetPath, sha256 }] }

readFrozenRuntime({ runDir })
// -> null | { manifestDigest, featureId, lane, trial, asOf, families }

partitionGithubSearchKeys(jiraInventory)
// -> { searchableKeys, retainedDefectKeys, excludedKeys, unresolvedKeys }

classifyGithubPullRequest({ matchedKeys, keyTypes, state, fetchStatus })
// -> { disposition, reason, generatorVisible }
```

The schema requires `schema_version: 1`, absolute manifest path, feature/lane/trial/`as_of`, QPO commit, capture time, and a family map. Every frozen family entry has `status: frozen`, and every file row has a safe relative source path, safe run-relative target path, byte count, and lowercase SHA-256. `not_applicable` requires a deterministic reason. Unknown families, absolute target paths, `..`, symlinks, duplicate targets, missing files, and digest/size drift fail before Phase 0.

- [ ] Write failing schema tests covering identity mismatch, unsafe paths, duplicate targets, unknown family, missing reason, digest drift, and a valid manifest.
- [ ] Implement `manifestSchema.mjs` as a pure validator and `manifestIO.mjs` as the only read/hash edge; rerun the schema tests green.
- [ ] Write failing materialization tests proving included files copy atomically, excluded GitHub bytes never copy, manifest re-entry is idempotent, and a changed target or source halts.
- [ ] Implement `materialize.mjs` and `runtime.mjs`; stamp manifest path/digest/lane/trial into `task.json`, `run.json`, trace, and final-plan metadata without mutating function arguments.
- [ ] Invoke frozen validation/materialization in `run.sh` immediately after `FQPO_RUN_DIR` resolves and before `run_phase phase0`; on resume, revalidate the same bound manifest and refuse a different digest.
- [ ] Add `--frozen-evidence-manifest <absolute-path>` parsing to `run.sh`; reject relative/unreadable paths and conflicts with `--reuse-evidence-from`, `--confluence-url`, `--figma-url`, `--figma-frames-dir`, or `--with-sibling-plans`; fail closed when inherited `FQPO_ENABLE_SIBLING_PLANS` would enable siblings; require the CLI `--as-of` value to equal the manifest value.
- [ ] Add the failing Bash front-door cases—including CLI and environment sibling opt-in rejection—to `tests/bash/qa-plan-frozen-evidence.bats`, then make them pass without adding startup cost to `--help`.
- [ ] Write failing Phase 0 tests showing the normal catalog refresh/promotion still runs inside the trial clone while Jira/Confluence enrichment, wiki selection, and runtime source probes come from frozen records with no network calls.
- [ ] Add Phase 0 provider injection and the frozen runtime-setup projection. Preserve the existing non-frozen call graph byte-for-byte through characterization assertions.
- [ ] Write failing Phase 1 tests showing frozen Jira/GitHub/Confluence/Figma outputs take the ordinary completeness and post-validation path without source-agent dispatch; implement the frozen branch in `runSpawnPhase` and reuse exported Phase 1 finalization helpers.
- [ ] Write failing capability and XF tests showing frozen selections are consumed, absent required selections halt as `FROZEN_EVIDENCE_GAP`, and live fetch/retrieval functions are never called; add injected provider arguments at the two existing boundaries.
- [ ] Write failing supplemental-research tests for phases 4a/4b/5a/5b/6. In frozen mode, prompts may read only the manifest-listed reservoir; a missing requested topic writes `context/frozen_evidence_gap_<phase>.json`, and `frozenGapGate.mjs` blocks post-validation before any live skill call.
- [ ] Write Jira/GitHub eligibility tests with retained Feature/Story/Task rows, retained Defect/Bug rows, post-cutoff rows, unresolved types, zero matches, defect-only PRs, mixed-key PRs, open PRs, merged PRs, closed-unmerged PRs, incomplete fetches, and full-diff digests.
- [ ] Implement the pure partition/classifier and catalog validator. Require one search-ledger row per searchable Jira key and one deterministic disposition per candidate PR.
- [ ] Implement `frozenGithubCapture.mjs` to build the QPO-owned `qa-evidence-github` capture request. The response contract writes `search-ledger.json`, `catalog.json`, complete included metadata/diffs, and `excluded-ledger.json`; Node validation, not agent prose, decides lock eligibility.
- [ ] Add a fixture integration test that runs all fourteen QPO phase rows with frozen materialized subagent outputs, confirms Phase 0/7 trial-local knowledge diffs, and fails if a test network stub is touched.
- [ ] Add normal-mode regression tests with no frozen flag, then run the focused suites and `npm test`.
- [ ] Update QPO `SKILL.md` with only the generic option, incompatibilities, provenance stamps, fail-closed behavior, and unchanged ordinary phases.
- [ ] Commit with `git add skills/qa-plan-orchestrator/scripts skills/qa-plan-orchestrator/SKILL.md tests/bash/qa-plan-frozen-evidence.bats docs/handoffs && git commit -m "feat(qpo): add frozen evidence providers"`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Frozen core and phase adapters | `npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence skills/qa-plan-orchestrator/scripts/test/evidence/githubPrEligibility.test.mjs skills/qa-plan-orchestrator/scripts/test/evidence/githubPrCatalog.test.mjs` | Exit 0 |
| A2 | QPO phase regression | `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase0 skills/qa-plan-orchestrator/scripts/test/promptDrafting skills/qa-plan-orchestrator/scripts/test/postValidate skills/qa-plan-orchestrator/scripts/test/runPhaseCli.smoke.test.mjs` | Exit 0 |
| A3 | CLI help and Bash compatibility | `bats tests/bash/run-sh-help-no-nvm.bats tests/bash/qa-plan-frozen-evidence.bats` | Exit 0 |
| A4 | Repository gate | `npm test` | Exit 0 |
| A5 | Diff hygiene | `git diff --check` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Fixture-only frozen run trace | Open the integration fixture's archived `task.json`, `run.json`, trace, manifest, GitHub ledgers, and knowledge diff | Fourteen phases present; no live calls; defect/mixed PRs excluded; sibling remains ordinary disabled state | `docs/handoffs/2026-08-08-qpo-frozen-backtest-s2.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Frozen files are hash-bound and safely materialized | A1, E1 |
| Jira-derived GitHub filtering is complete and deterministic | A1, E1 |
| Live refresh and missing frozen topics fail closed | A1, A2 |
| Normal QPO remains unchanged | A2, A4 |

**Stop `STAGE-2-REVIEW`:** Close Stage 2 with `stage-done`, merge its PR into `codex/golden-backtest-handoff`, refresh the handoff, and end the session. Stage 3 requires a new stage decision.

### Stage 3 — Campaign CLI, isolation, exact gates, semantic archive, and documentation

**Milestone:** Fixture-backed `prepare/verify/run/resume/evaluate/report` commands enforce immutable state, workspace isolation, model receipts, QPO run binding, exact-before-semantic evaluation, archive independence, and documented recovery without retrieving live campaign inputs.

**Branch:** `codex/golden-backtest-handoff-s3`

**Files touched:** create `benchmarks/plan-quality/run-campaign.mjs`; create `lib/campaign/cliArgs.mjs`, `campaignConfig.mjs`, `campaignPaths.mjs`, `eventStore.mjs`, `campaignProjection.mjs`, `lease.mjs`, `workspace.mjs`, `answerKeyFirewall.mjs`, `prepareFlow.mjs`, `inputLock.mjs`, `orchestratorReceipt.mjs`, `qpoInvocation.mjs`, `qpoRunBinding.mjs`, `exactChecks.mjs`, `semanticArchive.mjs`, `reconciliation.mjs`, `reportBuilder.mjs`, and `campaignCli.mjs`; create one focused `.test.mjs` per module under `test/campaign/` plus `test/fixtures/campaign/`; create `campaigns/golden-backtest-v1/campaign.json`; modify `cases.json`, `package.json`, plan-quality README, QPO `SKILL.md`, `docs/BENCHMARKS.md`, `docs/benchmark-map.html`, `lib/tests/qaSkillDocumentationBenchmark.test.mjs`, and `lib/tests/qaSkillDocumentationSupport.mjs`; create `docs/handoffs/2026-08-08-qpo-frozen-backtest-s3.md`.

**Interfaces:**

```js
parseCampaignArgs(argv)
// -> { command, campaign, caseId, lane, trial, attempt, inputsOnly }

appendCampaignEvent({ eventsPath, event })
projectCampaign(events)
// -> immutable campaign-state projection

createTrialWorkspace({ repoRoot, campaignRoot, identity, qpoCommit })
// -> { generatorRoot, evaluatorRoot, qpoRunDir, knowledgeRoot }

buildQpoInvocation({ identity, manifestPath, receiptPath, qpoRunDir })
// -> { command, args, env }

runExactChecks({ identity, qpoRunRef, inputLock, evaluatorInputs })
// -> { status: 'valid'|'invalid', checks, evidenceCoordinates }

reconcileTrial({ exact, goldenJudgments, defectJudgments })
// -> obligation and defect dispositions plus score eligibility
```

- [ ] Write CLI parser tests for every verb, explicit identity requirements, invalid lane/trial/attempt, bare resume refusal, ambiguous-attempt refusal, and absence of a run-all default. Trial-scoped `run`, `resume`, `evaluate`, and `verify` require an explicit `--attempt`; implement `cliArgs.mjs` and the main guard.
- [ ] Replace the four-case execution assumptions with three cases, rename the diagnostic lane `design_shadow`, add exact SE/Figma URLs, and create `campaign.json` with trial counts, model policy, stop gates, output root, and answer-set references. Move mutable trial/judge status out of `cases.json`; runtime state belongs only in `events.jsonl` and its projection.
- [ ] Write state tests for append-only events, deterministic replay, atomic projection replacement, immutable terminal trials, attempt IDs, and drift reporting; implement `eventStore.mjs` and `campaignProjection.mjs`.
- [ ] Write lease tests for exclusive case/lane/trial/attempt ownership and stale-owner reporting; implement `lease.mjs` using atomic `wx` creation and explicit release only after terminal event append.
- [ ] Write workspace tests proving generator contents come from a detached non-cone sparse worktree, evaluator/answer sets are absent before QPO completion, the knowledge clone is per trial, symlinks are rejected, and disposal archives the knowledge diff. Every workspace, trial archive, semantic-judge archive, and reconciliation path must include `{ trial, attempt }`; attempt 2 cannot read, reuse, or overwrite attempt 1. The sparse patterns must exclude `skills/qa-plan-orchestrator/benchmarks/plan-quality/`, `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/candidates/`, `docs/superpowers/specs/`, and `docs/handoffs/` before checkout; implement `workspace.mjs` and `answerKeyFirewall.mjs`.
- [ ] Write preparation-state tests that emit QPO-owned capture manifests in the required order: Jira catalog, eligible GitHub capture, Confluence/SE, Figma ingestion, wiki/capability/knowledge-pack/deep/supplemental/XF selections, then input locking. Implement resumable `prepareFlow.mjs`; fixture mode supplies deterministic captured outputs and never calls live tools.
- [ ] Write input-lock tests covering every family status, every file digest, GitHub search completeness/exclusion ledgers, design-shadow labels, Figma digests, answer-set exclusion, and unresolved/fetch-failed blocking; implement `inputLock.mjs`.
- [ ] Write parent-receipt tests for exact campaign coordinates, Sol/high, QPO commit, ISO time, and `parent_attested_runtime`; implement `orchestratorReceipt.mjs`. Reuse `lib/run-trace/agentRegistry.mjs` for child receipt validation.
- [ ] Write QPO invocation/binding tests that relay `SPAWN_MANIFEST`, re-enter only the same attempt, bind a terminal canonical QPO run, require all phase rows and the Phase 7 hook, and archive child receipts plus knowledge diff. `qpoInvocation.mjs` must set `QA_SKILLS_MAIN_ROOT` to the generator root, `FQPO_RUN_DIR` to the trial QPO directory, and `KNOWLEDGE_DIR` to the trial clone; it must construct a credential-scrubbed environment containing no Jira, GitHub, Confluence, Tavily, Feishu, or Teams secret.
- [ ] Write exact-check tests for feature identity, digests, cutoff isolation, Jira search coverage, GitHub PR dispositions, plan grammar, Golden accounting, defect partition, exact coordinates, contamination, design provenance, phase completeness, and model receipts; implement each check as a pure function and aggregate in `exactChecks.mjs`.
- [ ] Write semantic-archive tests that refuse a pre-existing canonical gap-miner directory, dispatch the correct named role, archive the whole directory after each run, hash it, and require two independent archives per judge; implement `semanticArchive.mjs`.
- [ ] Write reconciliation/report tests for `covered_exact`, `covered_semantic`, `missing`, `needs_human_review`, and `invalid`; exclude uncertain/invalid rows from denominators; implement `reconciliation.mjs` and `reportBuilder.mjs`.
- [ ] Wire the six commands through `campaignCli.mjs` and `run-campaign.mjs`; add `"eval:plan-quality": "node skills/qa-plan-orchestrator/benchmarks/plan-quality/run-campaign.mjs"` to `package.json`.
- [ ] Replace the README skeleton with the exact operator flow, output tree, stop points, recovery contract, GitHub eligibility, answer-key firewall, and invalid/unscored states. Update QPO generic docs without duplicating campaign details.
- [ ] Add `plan-quality` to `BENCHMARKS.md` and `benchmark-map.html` with `GREEN · approval pending` after deterministic fixtures pass. Update documentation tests first, use the `frontend-design` skill for the map edit, then use the `playwright` skill to capture desktop and mobile evidence under `output/playwright/benchmark-map/`.
- [ ] Run fixture dry runs for all six commands; confirm no live source call and no measured QPO plan.
- [ ] Run the full repository test suite and commit with `git add package.json skills/qa-plan-orchestrator/benchmarks/plan-quality skills/qa-plan-orchestrator/SKILL.md skills/qa-plan-orchestrator/docs lib/tests docs/handoffs && git commit -m "feat(qpo): add frozen backtest campaign harness"`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Campaign unit/integration suite | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test` | Exit 0 |
| A2 | CLI matrix | `PLAN_QUALITY_FIXTURES_DIR=skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --inputs-only` | Exit 0 and `INPUTS_VALID` |
| A3 | No run-all default | `npm run eval:plan-quality -- run --campaign golden-backtest-v1` | Exit 1 and names required `--case`, `--lane`, `--trial` |
| A4 | Documentation contract | `npx vitest run lib/tests/qaSkillDocumentationBenchmark.test.mjs` | Exit 0 |
| A5 | Repository gate | `npm test` | Exit 0 |
| A6 | Diff hygiene | `git diff --check` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Fixture campaign report | Open the fixture `reports/preliminary.md` | Exact and semantic evidence are separate; invalid/disagreement rows are prominent; every row links to an artifact | `output/plan-quality/golden-backtest-v1-fixture/reports/preliminary.md` |
| E2 | Benchmark map desktop/mobile | Open `skills/qa-plan-orchestrator/docs/benchmark-map.html` at 1280px and 390px | `plan-quality` appears once with approval-pending status; no overlap or clipped command | `output/playwright/benchmark-map/plan-quality-desktop.png`, `output/playwright/benchmark-map/plan-quality-mobile.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Commands and state are deterministic and resumable | A1, A2, A3 |
| Generator/evaluator isolation and receipts are enforced | A1, E1 |
| Exact evaluation precedes independent semantic archives | A1, E1 |
| Operator documentation is complete and usable | A4, E2 |

**Stop `STAGE-3-REVIEW`:** Close Stage 3 with `stage-done`, merge its PR into `codex/golden-backtest-handoff`, refresh the handoff, and end the session. Stage 4 live preparation requires a new stage decision.

### Stage 4 — Freeze all three cases

**Milestone:** All three cases have complete, reviewable frozen catalogs and a passing `inputs.lock.json`; no plan has been generated.

**Branch:** `codex/golden-backtest-handoff-s4`

**Files touched:** the tracked campaign's `frozen-inputs/`, portable
`inputs.lock.json`, receipt, digest ledger, review dossiers, campaign README,
and Stage 4 handoff. Mutable capture/provider staging remains under the primary
Git checkout's `output/plan-quality/golden-backtest-v1/` tree.

- [ ] Confirm Jira, GitHub, Confluence, Figma, and research credentials without printing secrets; recapture the six BCVE-6124 and two BCED-5432 Figma views because the earlier gitignored bytes are unavailable.
- [ ] Run `npm run eval:plan-quality -- prepare --campaign golden-backtest-v1`; relay every emitted QPO evidence manifest and re-run the same command until it reports `INPUTS_PREPARED`.
- [ ] Run `npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --inputs-only`; do not continue unless it reports `INPUTS_VALID`.
- [ ] Review all Jira partitions, zero-match GitHub search rows, included PR metadata/diffs, excluded defect/mixed PR ledger, SE pages, Figma frames, Google Maps sources, knowledge families, and digests.
- [ ] Commit only the compact lock, README history, and handoff with `git add skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1 docs/handoffs && git commit -m "test(qpo): lock frozen backtest inputs"`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Locked inputs | `npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --inputs-only` | Exit 0 and `INPUTS_VALID` |
| A2 | No generated trials | `test ! -d /Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/trials` | Exit 0 |
| A3 | Lock diff hygiene | `git diff --check` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Input digest ledger | Open the tracked campaign's `input-digest-ledger.json`, `review/`, and GitHub ledgers | Every retained non-defect key has a search row; defect/mixed PRs are excluded; every family is frozen or justified N/A; QPO consumption succeeds from a clean checkout | Same tracked artifacts and the Stage 4 handoff |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| All required inputs are locked and uncontaminated | A1, E1 |
| No generation occurred | A2 |

**Stop `INPUT-LOCK-APPROVAL`:** End the session. Do not run Stage 5 until the user approves the lock.

### Stage 5 — BCVE-6124 canary

**Milestone:** BCVE-6124 `cutoff_clean` trial 1 completes ordinary QPO with frozen evidence, valid receipts, exact checks, terminal Phase 7 knowledge work, and zero live retrieval.

**Branch:** `codex/golden-backtest-handoff-s5`

**Files touched:** the campaign README and Stage 5 handoff; trial bytes stay
under the primary Git checkout's `output/plan-quality/golden-backtest-v1/`.

- [ ] Start a fresh parent session with `fork_turns: none`, write the native parent receipt, and run `npm run eval:plan-quality -- run --campaign golden-backtest-v1 --case BCVE-6124 --lane cutoff_clean --trial 1 --attempt 1`.
- [ ] Relay every QPO `SPAWN_MANIFEST`, write each parent-attested child receipt, and re-run the same command until `QPO_TRIAL_COMPLETE`.
- [ ] If interrupted, run `npm run eval:plan-quality -- resume --campaign golden-backtest-v1 --case BCVE-6124 --lane cutoff_clean --trial 1 --attempt 1`; never use bare resume.
- [ ] Run `npm run eval:plan-quality -- evaluate --campaign golden-backtest-v1 --case BCVE-6124 --lane cutoff_clean --trial 1 --attempt 1 --exact-only`.
- [ ] Record findings in the campaign README and Stage 5 handoff, commit them with `git add skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/README.md docs/handoffs/2026-08-08-qpo-frozen-backtest-s5.md && git commit -m "test(qpo): record BCVE frozen canary"`, and stop without semantic judges.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Canary exact gate | `npm run eval:plan-quality -- evaluate --campaign golden-backtest-v1 --case BCVE-6124 --lane cutoff_clean --trial 1 --attempt 1 --exact-only` | Exit 0 and `EXACT_VALID` |
| A2 | Trial binding | `npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --case BCVE-6124 --lane cutoff_clean --trial 1 --attempt 1` | Exit 0; fourteen terminal phase rows and terminal knowledge hook |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Canary dossier | Open trial `qpo-run-ref.json`, `exact-checks.md`, receipts, trace, and knowledge diff | Manifest digest matches; no live retrieval; no answer key; expected models; final plan readable | `docs/handoffs/2026-08-08-qpo-frozen-backtest-s5.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Ordinary QPO completed on frozen evidence | A1, A2, E1 |
| Provenance and isolation are valid | A1, E1 |

**Stop `CANARY-ACCEPTANCE`:** End the session. Do not run judges or more trials until approval.

### Stage 6 — Complete BCVE-6124

**Milestone:** BCVE-6124 has three valid primary trials, its initial design-shadow trial, two archives per judge per evaluated trial, reconciliation, and a preliminary feature report.

**Branch:** `codex/golden-backtest-handoff-s6`

**Files touched:** `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/README.md` and `docs/handoffs/2026-08-08-qpo-frozen-backtest-s6.md`; trial, judge, reconciliation, and report bytes remain under `output/plan-quality/golden-backtest-v1/`.

- [ ] Run and evaluate `cutoff_clean` trials 2 and 3 with the same explicit `run` and `evaluate` command shape used in Stage 5, changing only `--trial 2` and `--trial 3`.
- [ ] Run `npm run eval:plan-quality -- run --campaign golden-backtest-v1 --case BCVE-6124 --lane design_shadow --trial 1 --attempt 1`, then evaluate that exact attempt.
- [ ] Run `npm run eval:plan-quality -- evaluate --campaign golden-backtest-v1 --case BCVE-6124 --lane cutoff_clean --trial 1 --attempt 1`, repeating with explicit `--trial` and `--attempt 1` for primary trials 2/3 and shadow trial 1; relay two Golden and two defect judge manifests for each exact-valid attempt.
- [ ] If the shadow changes an obligation/defect disposition or judges disagree, run and evaluate `design_shadow` trials 2 and 3 with the same explicit command shapes, passing `--trial 2 --attempt 1` and `--trial 3 --attempt 1`; otherwise record `shadow_escalation: not_required` with evidence.
- [ ] Run `npm run eval:plan-quality -- report --campaign golden-backtest-v1 --case BCVE-6124` and refresh the handoff.
- [ ] Commit the checkpoint with `git add skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/README.md docs/handoffs/2026-08-08-qpo-frozen-backtest-s6.md && git commit -m "test(qpo): complete BCVE frozen backtest"`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Feature completeness | `npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --case BCVE-6124` | Exit 0; required trials/judges/reconciliation complete |
| A2 | Feature report | `npm run eval:plan-quality -- report --campaign golden-backtest-v1 --case BCVE-6124` | Exit 0 and report digest recorded |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | BCVE feature report | Open the BCVE report and reconciliation rows | Recall, variance, shadow delta, disagreements, and invalid rows trace to exact artifacts | `docs/handoffs/2026-08-08-qpo-frozen-backtest-s6.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Trials and judges meet repetition policy | A1 |
| Feature conclusions are traceable and preliminary | A2, E1 |

**Stop `BCVE-6124-REVIEW`:** End the session. Stage 7 requires an explicit user decision after review of the BCVE report.

### Stage 7 — Complete BCFR-4963

**Milestone:** BCFR-4963 primary and SE-design-shadow trials, judgments, reconciliation, and report are complete under the same locked contract.

**Branch:** `codex/golden-backtest-handoff-s7`

**Files touched:** `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/README.md` and `docs/handoffs/2026-08-08-qpo-frozen-backtest-s7.md`; trial, judge, reconciliation, and report bytes remain under `output/plan-quality/golden-backtest-v1/`.

- [ ] Run/evaluate `cutoff_clean` trials 1, 2, and 3 for BCFR-4963, passing `--attempt 1` on every trial-scoped command.
- [ ] Run/evaluate `design_shadow` trial 1 for BCFR-4963 with `--attempt 1`; escalate to trials 2/3 only under the approved material-delta/disagreement rule, again with an explicit attempt.
- [ ] Run `npm run eval:plan-quality -- report --campaign golden-backtest-v1 --case BCFR-4963` and refresh the handoff.
- [ ] Commit the checkpoint with `git add skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/README.md docs/handoffs/2026-08-08-qpo-frozen-backtest-s7.md && git commit -m "test(qpo): complete BCFR frozen backtest"`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Feature completeness | `npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --case BCFR-4963` | Exit 0 |
| A2 | Feature report | `npm run eval:plan-quality -- report --campaign golden-backtest-v1 --case BCFR-4963` | Exit 0 and report digest recorded |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | BCFR feature report | Open report and judge archives | SE-only shadow is labeled retrospective; every conclusion is traceable | `docs/handoffs/2026-08-08-qpo-frozen-backtest-s7.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| BCFR repetitions and reconciliation complete | A1, A2 |
| Shadow interpretation is truthful | E1 |

**Stop `BCFR-4963-REVIEW`:** End the session. Stage 8 requires an explicit user decision; do not continue to BCED in the same session.

### Stage 8 — Complete BCED-5432

**Milestone:** BCED-5432 primary and SE/Figma-design-shadow trials, judgments, reconciliation, and report are complete under the same locked contract.

**Branch:** `codex/golden-backtest-handoff-s8`

**Files touched:** `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/README.md` and `docs/handoffs/2026-08-08-qpo-frozen-backtest-s8.md`; trial, judge, reconciliation, and report bytes remain under `output/plan-quality/golden-backtest-v1/`.

- [ ] Run/evaluate `cutoff_clean` trials 1, 2, and 3 for BCED-5432, passing `--attempt 1` on every trial-scoped command.
- [ ] Run/evaluate `design_shadow` trial 1 for BCED-5432 with `--attempt 1`; escalate to trials 2/3 only under the approved rule, again with an explicit attempt.
- [ ] Run `npm run eval:plan-quality -- report --campaign golden-backtest-v1 --case BCED-5432` and refresh the handoff.
- [ ] Commit the checkpoint with `git add skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/README.md docs/handoffs/2026-08-08-qpo-frozen-backtest-s8.md && git commit -m "test(qpo): complete BCED frozen backtest"`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Feature completeness | `npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --case BCED-5432` | Exit 0 |
| A2 | Feature report | `npm run eval:plan-quality -- report --campaign golden-backtest-v1 --case BCED-5432` | Exit 0 and report digest recorded |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | BCED feature report | Open report, Figma provenance, and judge archives | SE/Figma shadow is retrospective; all frame digests bind; conclusions trace to evidence | `docs/handoffs/2026-08-08-qpo-frozen-backtest-s8.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| BCED repetitions and reconciliation complete | A1, A2 |
| Design provenance and interpretation are valid | E1 |

**Stop `BCED-5432-REVIEW`:** End the session. Stage 9 requires an explicit user decision; do not start synthesis.

### Stage 9 — Cross-case reconciliation and enhancement proposals

**Milestone:** A digest-bound campaign report separates stable, uncertain, and invalid findings across all three features and proposes QPO enhancements without changing QPO.

**Branch:** `codex/golden-backtest-handoff-s9`

**Files touched:** `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/README.md`, `skills/qa-plan-orchestrator/docs/BENCHMARKS.md`, `skills/qa-plan-orchestrator/docs/benchmark-map.html`, `lib/tests/qaSkillDocumentationBenchmark.test.mjs`, `lib/tests/qaSkillDocumentationSupport.mjs`, and `docs/handoffs/2026-08-08-qpo-frozen-backtest-s9.md`. Raw reports remain under `output/plan-quality/golden-backtest-v1/reports/`.

- [ ] Run `npm run eval:plan-quality -- report --campaign golden-backtest-v1` only after all feature gates are approved.
- [ ] Review classifications for retrieval inventory, spine resolution, coverage mapping, drafting, XF application, review/refactor loss, quality-refactor loss, unsupported assumptions, over-generation, and contamination.
- [ ] Write `improvement-findings.md` with evidence coordinates, confidence, affected cases, responsible pipeline boundary, and a proposed separate campaign; do not edit QPO.
- [ ] Update benchmark documentation with the actual report digest and canonical status determined by the report: `GREEN · approval pending` while human dispositions remain, `GREEN · current` only after approval, or the appropriate red/blocked/invalid status when gates fail.
- [ ] Use `frontend-design` plus `playwright` again for the final map evidence, run repository tests, and commit tracked docs/handoff only.
- [ ] Commit with `git add skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/README.md skills/qa-plan-orchestrator/docs/BENCHMARKS.md skills/qa-plan-orchestrator/docs/benchmark-map.html lib/tests/qaSkillDocumentationBenchmark.test.mjs lib/tests/qaSkillDocumentationSupport.mjs docs/handoffs/2026-08-08-qpo-frozen-backtest-s9.md && git commit -m "docs(qpo): record frozen backtest baseline"`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Campaign report | `npm run eval:plan-quality -- report --campaign golden-backtest-v1` | Exit 0; all three cases accounted for; report digest recorded |
| A2 | Campaign verify | `npm run eval:plan-quality -- verify --campaign golden-backtest-v1` | Exit 0 or an explicit non-zero invalid status with no score; never partial success disguised as pass |
| A3 | Documentation contract | `npx vitest run lib/tests/qaSkillDocumentationBenchmark.test.mjs` | Exit 0 |
| A4 | Repository gate | `npm test` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Final preliminary report | Open `output/plan-quality/golden-backtest-v1/reports/preliminary.md` | Stable vs uncertain findings separated; denominators exclude disagreements/invalids; each row traces to exact and judge evidence | Same Markdown file |
| E2 | Improvement proposals | Open `output/plan-quality/golden-backtest-v1/reports/improvement-findings.md` | Proposals name the responsible QPO boundary and evidence; no baseline code changed | Same Markdown file |
| E3 | Final benchmark map | Open desktop/mobile screenshots | Status matches the actual report and remains legible | `output/playwright/benchmark-map/plan-quality-final-desktop.png`, `output/playwright/benchmark-map/plan-quality-final-mobile.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| All cases reconcile under one locked contract | A1, A2, E1 |
| Findings distinguish evidence strength and pipeline responsibility | E1, E2 |
| Documentation reports the actual campaign status | A3, E3 |

**Stop `BASELINE-FROZEN`:** End the baseline campaign. The user chooses which enhancement proposals, if any, become a separate design and implementation plan.

## Plan self-review

- Spec coverage: model policy, generic frozen mode, Jira-derived GitHub PR catalog, whole-PR defect exclusion, default-off siblings, source families, isolation, receipts, exact/semantic evaluation, stop points, and three-feature execution all map to stages above.
- Placeholder scan: executable stage commands use concrete campaign/case/lane/trial values. Angle-bracket forms appear only where they document an actual generic CLI value (`<absolute-path>`) or a run-generated filename family (`<phase>`), not as missing implementation detail.
- Interface consistency: campaign identity is always `{ campaign, caseId, lane, trial, attempt }`; `cutoff_clean` and `design_shadow` are the only lanes; `frozen-evidence-manifest` is the only QPO frozen option.
- Scope check: Stage 2 owns reusable QPO behavior and GitHub eligibility; Stage 3 owns benchmark orchestration and evaluation; Stages 4-9 create evidence/results only. No stage implements baseline-driven QPO enhancements.

## Execution handoff

After this plan is approved, begin Stage 1 in a fresh stage branch using `superpowers:subagent-driven-development`. Close every stage with `stage-done`, merge its PR into `codex/golden-backtest-handoff`, keep the integration worktree, refresh the handoff, and start the next stage only after its named human gate.
