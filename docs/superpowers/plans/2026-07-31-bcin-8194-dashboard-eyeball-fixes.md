# BCIN-8194 Dashboard-Eyeball Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Do not use subagents unless the operator explicitly authorizes them.

**Goal:** Fix every validated finding from the BCIN-8194 exhaustive dashboard audit, prove the repairs with TDD and fresh verification, and make a new exhaustive Arm A eligible to finalize before any Arm B starts.

**Architecture:** Repair the pipeline in dependency order: durable provenance first, then coverage-model and halt-state correctness, then declared I/O and dashboard rendering, then evidence/backtest quality, and finally drafting/XF contracts. Keep pure transforms separate from filesystem and trace writes, preserve old-run compatibility at read boundaries, and keep the blocked evidence run immutable.

**Tech Stack:** Node.js 25, ECMAScript modules, native `fetch`, Vitest, Bats, run-trace JSONL, Markdown/XMindMark plan artifacts.

## Global Constraints

- Work only on `codex/bcin-8194-dashboard-eyeball-fixes` and its stage branches, never directly on `main`.
- TDD is mandatory: add one failing behavioral regression, run it and confirm the expected failure, then implement the minimum fix.
- Do not mutate `output/qa-plan-orchestrator/BCIN-8194/runs/20260731T052706Z-a69402a8`.
- Preserve both collapse decisions and their exact rationale text: `no rationale supplied`.
- Keep cached subagent-output discovery separate from declared phase-output contracts.
- Preserve backward-compatible reads for old runs that do not carry newly introduced fields.
- Keep pure functions free of filesystem, trace, console, clock, and network effects.
- Keep modules under 200 lines and functions under 50 lines unless an existing documented exception applies.
- Use `lib/env.mjs`, `lib/output.mjs`, and existing notification clients; do not add new credential or notification plumbing.
- Do not add GitHub Actions, axios, or mutable shared state.
- Do not change the Phase 4c merge licence without a second-feature benchmark.
- Every live-run resume must repeat `--request-file`, `--figma-url`, `--allow-provisional-ux`, `--as-of 2026-07-19`, and `--dry-run`.
- Arm B remains forbidden until a new Arm A finalizes and passes all four dashboard checks.

---

## Context

Authoritative evidence:

- `docs/handoffs/2026-07-31-bcin-8194-dashboard-eyeball-findings-0.md`
- `docs/handoffs/2026-07-31-bcin-8194-dashboard-eyeball-findings-1.md`
- `docs/handoffs/2026-07-31-bcin-8194-dashboard-eyeball-findings-2.md`
- `docs/prompts/bcin-8194-annotation-fixes/fix-dashboard-eyeball-findings.md`
- `docs/prompts/bcin-8194-annotation-fixes/dashboard-eyeball.md`

Confirmed load-bearing seams:

- `scripts/lib/spawnAgents.mjs::runSourceFamilyAgents` hardcodes `.orch-phase1-manifest.json`.
- `scripts/lib/cli/phaseDeclaredIo.mjs` conflates cached spawn outputs with material phase outputs.
- `scripts/lib/spawn/runSpawnPhase.mjs` dispatches a reviewer but relies on an external/manual `qa-refactor` leg.
- `scripts/lib/postValidate/postValidatePhase5b.mjs` prefers any populated `latest_draft_path`, including the stale Phase 5a path.
- `scripts/lib/spine/spineTaxonomyCoverage.mjs::taxonomyErrors` normalizes neither side of the disposition join.
- `scripts/lib/final/phase7Finalization.mjs` persists completed state only after promotion succeeds.
- `lib/run-trace/dashboard/viewModel.mjs` counts failed steps but omits them from the rendered error object.
- `scripts/lib/workflowState/requestModel.mjs` mines Jira-like tokens from unstructured filesystem paths.
- `scripts/lib/xfAudit/featureKeywordBag.mjs` sorts alphabetically before truncating to 400 terms.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Repair scope | All validated S0-S3 findings | S0/S1 only | Medium |
| Phase 1 retained keys | Precompute and persist one structured Jira key inventory before fan-out | Split Phase 1 into Jira then GitHub waves | Medium |
| Review/refactor history | Immutable round-specific canonical paths | Mutable stable paths plus timestamp archives | High |
| Collapse identity | Stable semantic fingerprint with legacy aliases | Raw resolver dimension/class name only | High |
| Halt handling | Shared persistence service called by phase-specific boundaries | Generic catch for every phase error | Medium |
| Wiki self-citation | Substantive-overlap threshold plus same-feature penalty | Hard exclusion | Low |
| Compression economics | Make grouping eligibility match the existing merge licence | Relax the merge licence | High |
| Flag rendering | Allowlist exact safe values and redact path/URL details | Render all raw values | Low |

## Assumptions & open questions

- No operator decision blocks implementation.
- The empirical Phase 4c cost finding is valid, but the exact grouping adjustment is conditional on a second-feature benchmark.
- The repository's existing run-trace schemas remain version-tolerant; new fields are optional on read.
- Structured usage sidecars may honestly report `estimated` when the runtime exposes no exact per-call meter.

## Out of scope

- Retrofitting missing artifacts into the blocked evidence run.
- Inventing collapse rationale or promotion evidence.
- Changing model tiers.
- Statistical attribution of Arm A/Arm B differences to the flag alone.
- Cross-process locking for concurrent resumes of the same run; preserve this as a follow-up unless a later stage exposes a safe local claim boundary.
- Making rejection archival transactional when an individual filesystem rename fails; retain the visible failure and address it with the concurrent-resume follow-up.
- Merging the final integration PR into the base branch.

## Finding coverage matrix

| ID | Validation | Current-code evidence / root cause | Regression or proof | Stage |
|---|---|---|---|---:|
| 4c-a | Confirmed | Fan-out default hardcodes Phase 1 basename | Two fan-outs in one directory retain distinct manifests and contents | 1 |
| 4a-a | Confirmed | Same fan-out default misnames Phase 4a | Phase 4a manifest basename carries `phase4a` | 1 |
| 5a-a | Confirmed | Reviewer paths and task round stay at 1; material files overwrite | Four cycles produce four immutable path sets and attempts 1-4 | 1 |
| 5a-b | Confirmed | `qa-refactor` is described but has no scripted dispatch | Review resume dispatches trace-aware `qa-refactor` with LLM/cost records | 1 |
| 5b-a | Confirmed | `latest_draft_path || draftPath` selects stale populated state | Accepted Phase 5b points at Phase 5b draft or explicit reconciled output | 1 |
| 7-a | Confirmed | Two independent P1 representatives share one unresolved class | BCIN-8194 Library/Workstation fixture finalizes as grounded promotions/singletons | 2 |
| 7-b | Confirmed | Promotion error escapes before state save | Phase 7 refusal writes halt, failed step, blocking issue, and terminal status | 2 |
| 2.5-a | Confirmed | Resolver prompt accepts unsupported shared-path prose | Collapse requires structured mechanism and resolvable evidence | 2 |
| 2.5-b | Confirmed | Decision identity is raw resolver vocabulary | Legacy aliases resolve to one stable semantic fingerprint | 2 |
| 2.5-c | Confirmed | Reject decision is not included in fresh resolver prompt | Retry prompt receives the exact recorded reject without invented rationale | 2 |
| 2.5-d | Confirmed | Invalid spine throws outside validation artifact protocol | Invalid-spine path writes validator, round-feedback, and halt artifacts | 2 |
| 2.5-e | Confirmed | Raw human heading compared with canonical ID | `Data types` disposition satisfies `data-type` | 2 |
| 0.5-a | Confirmed | UX halt prints only to stderr and closes cleanly | UX halt persists and renders as a failed terminal attempt | 2 |
| 0-a | Confirmed | Phase 0 declares only state files | Phase 0 card lists all actual runtime/retrieval/request artifacts | 3 |
| 0-c | Confirmed | `bucket.steps` excluded from `errors` | Failed step name, detail, and outcome code render on phase card | 3 |
| 0.5-b | Confirmed | Provisional marker is state-only and no decision step exists | Fired provisional decision renders distinctly from flag presence | 3 |
| 0.5-c | Confirmed | Invocation stores flag names but not safe values | Dashboard shows exact cutoff and booleans with redaction policy | 3 |
| 4c-c | Confirmed | Preservation audit is globally found but undeclared | Phase 4c declares and serves its preservation sidecar | 3 |
| 4c-d | Confirmed | Priority diagnostic omitted from view model | Candidate/compressed/budget/formula render together | 3 |
| 4b-a | Confirmed | Completion stub is declared; transformed draft is not | Phase 4b output list includes its real draft | 3 |
| 4.5-c | Confirmed | Phase 4.5 has no material-output resolver | Keyword bag, audit, summary, invariants, and draft are attributed | 3 |
| 5a-c | Confirmed | Material review/refactor outputs are undeclared | Round-specific notes, delta, draft, sidecar, and refactor record render | 3 |
| 5b-b | Confirmed | Checkpoint artifacts and draft are undeclared | Phase 5b declares audit, delta, and accepted draft | 3 |
| 6-a | Confirmed | Phase 6 declares completion stub only | Draft, quality delta, and conditional sidecar are attributed and indexed | 3 |
| 6-b | Confirmed | Advisories stay in run state but are omitted from card | All categorized advisories render beside gate results | 3 |
| 3.9-a | Confirmed | Artifact route sets `nosniff` twice | Raw patch response contains one header | 3 |
| 0-b | Confirmed | Retrieval delegates unfiltered query terms and admits same-feature loop | Stopword-only articles fail threshold; relevant parity article remains | 4 |
| 1-a | Confirmed | Free-text regex accepts `T011413Z-6` | Timestamp/path fragments rejected; explicit Jira syntax accepted | 4 |
| 1-b | Confirmed | Cutoff classifies keys, not mutable fields/comments | Post-cutoff field/comment rows are quarantined with timestamp reason | 4 |
| 1-c | Confirmed documentation conflict | Rerun brief promises prior frames while agent contract forbids them | Brief and prompt describe one provenance-safe behavior | 5 |
| 1-d | Confirmed | GitHub prompt builds before Jira artifact exists | Persisted pre-fan-out inventory supplies every retained and excluded key | 4 |
| 3.7-a | Confirmed | Adjacency associations carry no creation-date provenance | Post-cutoff adjacency-only PR is excluded before golden regeneration | 4 |
| 3-a | Confirmed | Analog extractor rejects the Linked Key Inventory shape | Real Jira artifact fixture yields expected analog candidates | 4 |
| 4a-b | Confirmed | Markdown fragment cannot safely contain `## Usage` | Per-shard structured usage sidecar is attributed without entering plan text | 5 |
| 4a-c | Confirmed | Whole-document unanchored label regex sinks all shards | Invalid fragment is rejected locally; clean siblings stay cached | 5 |
| 4a-d | Positive control | Existing Phase 4a validation repair protocol works | Existing repair tests remain green | 5 |
| 4a-e | Confirmed | Repair manifest lists all shards | Only absent/rejected outputs are dispatched | 5 |
| 4a-f | Confirmed | Prompt omits executable indentation grammar | Prompt fixture and real validator agree on 0/4/8/12/16 spaces | 5 |
| 4a-g | Confirmed | Flush-left setup bullet terminates setup mode | Local fragment validator rejects flush-left setup bullets | 5 |
| 4a-h | Confirmed | Vocabulary tokenizes fences, filenames, and prose | Extractor returns structured design-contract identifiers only | 5 |
| 4.5-a | Confirmed | Alphabetical cap removes decisive later terms | Weighted/frequency ranking retains decisive feature terms | 5 |
| 4.5-b | Confirmed | Non-empty success path preserves agent JSON without normalizing status | Every successful audit contains `reservoir_status: ok` | 5 |
| 4c-b | Confirmed empirical finding | Similarity grouping ignores licence constraints | Eligible-group prefilter reduces refused calls without changing survivors | 5 |
| M-1 | Confirmed | Brief counts `###` fixture/setup headings as scenarios | Priority-bullet counter reports hand-checked fixture counts | 5 |

---

## Stages

**Integration branch:** `codex/bcin-8194-dashboard-eyeball-fixes`

### Stage 1 — Provenance integrity and immutable review/refactor rounds

**Milestone:** Fan-out manifests never collide, and every Phase 5 review/refactor round is independently reconstructable with correct latest-draft lineage.

**Branch:** `codex/bcin-8194-dashboard-eyeball-fixes-s1`

**Files touched:** `scripts/lib/spawnAgents.mjs`, `scripts/lib/spawn/runSpawnPhase.mjs`, `scripts/lib/promptDrafting/phaseAgentBuilders.mjs`, `scripts/lib/promptDrafting/phasePaths.mjs`, `scripts/lib/postValidate/postValidatePhase5a.mjs`, `scripts/lib/postValidate/postValidatePhase5b.mjs`, new focused `scripts/lib/reviewLoop/*.mjs`, and adjacent tests.

#### Task 1.1 — Phase-specific fan-out manifests

**Interfaces:**

```js
export function resolveFanOutManifestPath(agents, { phaseId, manifestPath } = {})
// -> explicit manifestPath, otherwise <output-dir>/.orch-<phaseId>-manifest.json
```

- [x] Add a test that dispatches Phase 1 and Phase 4c fan-outs into one temporary directory and asserts distinct basenames and intact request arrays.
- [x] Run `npx vitest run skills/qa-plan-orchestrator/scripts/test/spawnAgents.test.mjs`; confirm it fails because both signals name `.orch-phase1-manifest.json`.
- [x] Implement the pure resolver and use it from `runSourceFamilyAgents`.
- [x] Re-run the test and confirm exit 0.

#### Task 1.2 — Immutable round path contract

**Interfaces:**

```js
export function reviewRoundPaths({ phaseId, featureId, runDir, round })
// -> { reviewOutput, refactorOutput, reviewNotes, reviewDelta, draft, preservationAudit }
```

- [x] Add literal-path tests for Phase 5a/5b rounds 1 and 4.
- [x] Confirm failure because current notes/delta paths omit phase and round.
- [x] Implement the pure resolver; update reviewer prompts and post-validators to consume its paths.
- [x] Preserve legacy stable-path reads only when no round-specific artifact exists.

#### Task 1.3 — Trace-aware reviewer → refactor state machine

**Interfaces:**

```js
export async function runReviewRefactorRound({
  phaseId, featureId, runDir, task, runSingleAgentFn,
})
// resume 1 dispatches reviewer; resume 2 dispatches qa-refactor; resume 3 returns completed paths
```

- [x] Add an integration test using real temporary files and a signal-capturing dispatch function.
- [x] Confirm the second resume currently reaches post-validation without a traced refactor.
- [x] Implement two distinct `runSingleAgent` legs with `qa-reviewer` and `qa-refactor`.
- [x] Ensure the refactor prompt consumes immutable notes/delta, writes the round draft and preservation sidecar, and never mutates the input draft.
- [x] Assert trace/cost attempts and output paths remain monotonic across four rounds.

#### Task 1.4 — Phase 5b accepted-draft lineage

- [x] Add a regression where state starts with a Phase 5a `latest_draft_path`, Phase 5b accepts an identical copied draft, and reconciliation does not rewrite it.
- [x] Confirm current code retains the Phase 5a path.
- [x] Make reconciliation return its selected path explicitly and call `updateLatestDraftMetadata` with that result or `draftPath`, never arbitrary pre-existing state.
- [x] Run all Stage 1 tests.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Manifest and round contracts | `npx vitest run skills/qa-plan-orchestrator/scripts/test/spawnAgents.test.mjs skills/qa-plan-orchestrator/scripts/test/spawn/runSpawnPhase.test.mjs skills/qa-plan-orchestrator/scripts/test/promptDrafting/promptBuilders.test.mjs skills/qa-plan-orchestrator/scripts/test/promptDrafting/phasePaths.test.mjs skills/qa-plan-orchestrator/scripts/test/promptDrafting/phaseAgentBuilders.test.mjs skills/qa-plan-orchestrator/scripts/test/reviewLoop/runReviewRefactorRound.test.mjs skills/qa-plan-orchestrator/scripts/test/workflowState/phaseLifecycle.test.mjs skills/qa-plan-orchestrator/scripts/test/workflowState/draftDiscovery.reconciledRound.test.mjs skills/qa-plan-orchestrator/scripts/test/draftPaths/draftPathResolver.test.mjs skills/qa-plan-orchestrator/scripts/test/cli/phaseInvocationParams.test.mjs skills/qa-plan-orchestrator/scripts/test/cli/phaseDeclaredIo.test.mjs skills/qa-plan-orchestrator/scripts/test/postValidate/postValidatePhase5a.test.mjs skills/qa-plan-orchestrator/scripts/test/postValidate/postValidatePhase5b.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.integration.test.mjs` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Synthetic run artifact tree | Open generated report after Stage 1 test | Distinct phase manifests; rounds 1-4 each retain reviewer, refactor, notes, delta, draft, sidecar, and trace/cost rows | `output/verification/bcin-8194/s1/artifact-tree.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Fan-outs never collide | A1, E1 |
| Review/refactor rounds are immutable and traced | A1, E1 |
| Phase 5b points at its accepted draft | A1 |

### Stage 2 — Coverage-model correctness and durable halt state

**Milestone:** Rejected collapses influence retries, taxonomy and value-equivalence decisions are grounded, and Phase 0.5/2.5/7 failures persist terminal explanation and state.

**Branch:** `codex/bcin-8194-dashboard-eyeball-fixes-s2`

**Files touched:** `scripts/lib/spine/*`, `scripts/lib/runPhase2_5.mjs`, `scripts/lib/uxEvidence/*`, `scripts/lib/final/*`, new `scripts/lib/workflowState/phaseHaltPersistence.mjs`, and adjacent tests.

#### Task 2.1 — Collapse decision feedback and stable identity

**Interfaces:**

```js
export function collapseSemanticId(proposal)
export function resolveCollapseDecision({ proposal, decisions, aliases })
export function renderRecordedCollapseDecisions(decisions)
```

- [x] Add tests showing differently named File/FTP proposals share one semantic ID, while different member sets do not.
- [x] Add a retry-prompt test containing the exact stored reject and `no rationale supplied`.
- [x] Implement aliases without rewriting existing decision shards.
- [x] Inject recorded decisions into fresh resolver prompts.

#### Task 2.2 — Grounded P0/P1 equivalence and taxonomy normalization

- [x] Add the BCIN-8194 Library/Workstation regression fixture.
- [x] Add `Data types` versus `data-type` taxonomy regression.
- [x] Confirm both fail for the recorded reasons.
- [x] Normalize both sides of the taxonomy join.
- [x] Require structured shared-path/common-oracle evidence; independently evidenced routes become grounded promotions or singleton classes.

#### Task 2.3 — Shared durable halt persistence

**Interfaces:**

```js
export async function persistPhaseHalt({
  featureId, runDir, phaseId, state, error, blockingIssues, feedback,
})
// writes halt_<phase>.md, failed step, task terminal state, run.blocking_issues, then saves
```

- [x] Add isolated failure tests for UX preflight, invalid spine, and Phase 7 promotion refusal.
- [x] Confirm each currently omits at least one required artifact/state field.
- [x] Implement the shared effect boundary and call it from each phase-specific failure path.
- [x] Re-throw the original error after persistence; never classify `OrchestratorSpawnSignal` as a halt.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Coverage model and halt state | `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase2_5*.test.mjs skills/qa-plan-orchestrator/scripts/test/spine/ skills/qa-plan-orchestrator/scripts/test/uxEvidence/ skills/qa-plan-orchestrator/scripts/test/final/` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Halt-state comparison | Open generated Phase 0.5/2.5/7 report | Each failure names the reason, failed step, blocking issue, terminal phase, and halt artifact | `output/verification/bcin-8194/s2/phase-halts.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Collapse retry respects recorded decisions | A1 |
| BCIN-8194 value equivalence finalizes without invented parity | A1 |
| All three halt classes persist truthfully | A1, E1 |

### Stage 3 — Declared I/O and dashboard truthfulness

**Milestone:** Every material artifact is attributed to its producing phase, and the dashboard renders the state needed to reconstruct failures, provisional choices, diagnostics, advisories, and terminal status.

**Branch:** `codex/bcin-8194-dashboard-eyeball-fixes-s3`

**Files touched:** `scripts/lib/cli/phaseDeclaredIo.mjs`, producer-owned output resolvers, artifact lookup writers, `lib/run-trace/dashboard/viewModel.mjs`, `tools/run-dashboard/*`, and tests.

#### Task 3.1 — Producer-owned declared-output resolvers

**Interfaces:**

```js
export function resolveMaterialPhaseOutputs(phaseId, featureId, runDir, task)
// returns only paths the selected producer branch promises to write
```

- [ ] Add literal expected-output tests for Phases 0, 4c, 4b, 4.5, 5a, 5b, and 6.
- [ ] Add conditional absence tests for Phase 6 preservation sidecars.
- [ ] Confirm current declarations omit the material files.
- [ ] Implement resolvers next to producers and compose them from `phaseDeclaredIo`.
- [ ] Refresh artifact lookup only after material writes complete.

#### Task 3.2 — Explanatory run/phase view model

- [ ] Add view-model fixtures for failed steps, fired provisional state, safe flag values, priority budget diagnostics, Phase 6 advisories, and a stale task phase followed by a terminal trace.
- [ ] Confirm current payload omits or misclassifies each.
- [ ] Add backward-compatible optional fields and terminal-trace precedence.
- [ ] Apply allowlisted flag-value redaction before the dashboard boundary.

#### Task 3.3 — Raw artifact header deduplication

- [ ] Add a server response test asserting exactly one `x-content-type-options` value.
- [ ] Confirm it fails with the current duplicate header.
- [ ] Remove the duplicate write without changing MIME, hash, or confinement behavior.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Declared I/O and dashboard | `npx vitest run skills/qa-plan-orchestrator/scripts/test/cli/phaseDeclaredIo*.test.mjs lib/run-trace/tests/ tools/run-dashboard/` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Synthetic dashboard cards | `node tools/run-dashboard/server.mjs --port 0 --main-root output/verification/bcin-8194/s3/fixture-root` | Output rows link to material artifacts; failed steps and diagnostics are legible; provisional and flag presence are distinct | `output/verification/bcin-8194/s3/dashboard/` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Material outputs are attributed | A1, E1 |
| Failure and diagnostic state is explanatory | A1, E1 |
| Raw patches remain readable with one security header | A1 |

### Stage 4 — Retrieval, request parsing, and backtest integrity

**Milestone:** Phase 1 starts from a complete structured key inventory, retrieval ignores stopword noise, and the cutoff excludes post-date mutable and adjacency evidence with explicit provenance.

**Branch:** `codex/bcin-8194-dashboard-eyeball-fixes-s4`

**Files touched:** `lib/wiki-retrieval.mjs`, Phase 0 retrieval, request parsing, linked-key and cutoff modules, Phase 1 prompt/validators, analog-gate parsing, backtest fixture, and tests.

#### Task 4.1 — Wiki relevance quality

- [x] Add a corpus fixture matching the five live articles and hand-derived expected order/selection.
- [x] Confirm stopword-only articles currently enter the result and outrank a relevant article.
- [x] Filter stopwords before scoring, require substantive overlap, and penalize same-feature prior output without hard-excluding it.
- [x] Preserve rejected-article diagnostics so the decision is auditable.

#### Task 4.2 — Explicit Jira-key parsing and pre-fan-out inventory

**Interfaces:**

```js
export function extractExplicitJiraKeys(requestText, { featureId })
export async function preparePhase1KeyInventory({ featureId, runDir, task, fetchTree })
```

- [x] Add request fixtures containing explicit Jira URLs/keys, AC IDs, versions, and `20260717T011413Z-6d796d22`.
- [x] Confirm the timestamp fragment is currently accepted.
- [x] Implement context-aware extraction and persist the structured inventory before building agents.
- [x] Feed retained and excluded lists to GitHub dispatch from that one inventory.
- [x] Fail loudly in backtest mode when the inventory cannot be resolved; preserve current non-backtest degradation with a recorded gap.

#### Task 4.3 — Mutable-content and adjacency cutoff

- [x] Add retained-key fixtures with pre/post-cutoff description revisions and comments.
- [x] Add an adjacency-only PR fixture linked through post-cutoff `BCIN-9168`.
- [x] Confirm current classification keeps both.
- [x] Add timestamp/provenance fields to the evidence contract and mechanically quarantine post-cutoff rows.
- [x] Regenerate `github_change_set_BCIN-8194.backtest.golden.json` only after the structured regression passes.

#### Task 4.4 — Analog-gate schema compatibility

- [x] Add the live Linked Key Inventory shape to the analog extractor tests.
- [x] Confirm it yields zero rows.
- [x] Reuse the existing structured table parser rather than adding a second free-text regex.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Retrieval, parsing, cutoff | `npx vitest run lib/tests/wiki-retrieval*.test.mjs skills/qa-plan-orchestrator/scripts/test/phase0/ skills/qa-plan-orchestrator/scripts/test/promptDrafting/phase1RequestBuilders.test.mjs skills/qa-plan-orchestrator/scripts/test/evidence/ skills/qa-plan-orchestrator/scripts/test/sibling/` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Retrieval and cutoff report | Open generated report | Relevant parity article ranks above stopword noise; every excluded key/content/change names timestamp and provenance | `output/verification/bcin-8194/s4/evidence-quality.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Complete retained/excluded key set reaches dispatch | A1, E1 |
| Wiki ranking is substantive | A1, E1 |
| Mutable and adjacency evidence obey cutoff | A1, E1 |

### Stage 5 — Drafting, XF, telemetry, and comparison contracts

**Milestone:** Shards fail locally and retry selectively, structured vocabulary/keywords retain feature meaning, successful XF audits carry status, and compression grouping stops dispatching licence-ineligible pairs.

**Branch:** `codex/bcin-8194-dashboard-eyeball-fixes-s5`

**Files touched:** Phase 4a prompt/fragment modules, validation and retry modules, usage telemetry, design vocabulary, XF modules, compression grouping, rerun brief, and tests.

#### Task 5.1 — Exact Phase 4a fragment grammar and local validation

**Interfaces:**

```js
export function validatePhase4aFragment(fragment, options)
// validates 0/4/8/12/16 scenario grammar and setup indentation in isolation
```

- [x] Add one clean fragment and separate label, scenario-depth, and flush-left-setup failures.
- [x] Confirm current validation attributes only the assembled-document failure.
- [x] Add the exact grammar to the generated prompt and run the real validator per fragment before assembly.
- [x] Archive/re-dispatch only rejected or missing shard outputs.

#### Task 5.2 — Structured shard usage and design vocabulary

- [x] Add usage-sidecar shape tests with exact and estimated sources.
- [x] Add a design-contract fixture containing fences, filenames, prose, and structured CT identifiers.
- [x] Confirm current extractor includes noise.
- [x] Emit usage beside fragment Markdown; parse structured design-contract fields only.

#### Task 5.3 — XF ranking and status normalization

- [x] Add a >400-token fixture where decisive feature terms occur after `environment` alphabetically.
- [x] Confirm current cap drops them.
- [x] Rank by source priority and observed frequency with lexical ordering only as a tie-break.
- [x] Normalize every successful non-empty audit to `reservoir_status: ok` before writing.

#### Task 5.4 — Compression eligibility and methodology

- [x] Add group fixtures for same-surface eligible pairs and cross-surface/expected-result-incompatible pairs.
- [x] Confirm current similarity grouping dispatches both.
- [x] Filter groups by the unchanged merge licence before dispatch.
- [x] Run the second-feature benchmark; if dispatch savings are not material, document the cost tradeoff instead of widening semantics.
- [x] Correct scenario-count instructions to the priority-bullet regex and align the provisional-Figma wording with the actual provenance contract.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Drafting and XF contracts | `npx vitest run skills/qa-plan-orchestrator/scripts/test/promptDrafting/phase4a*.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase.phase4aAssemblyLog.test.mjs skills/qa-plan-orchestrator/scripts/test/xfAudit/ skills/qa-plan-orchestrator/scripts/test/promptDrafting/compressEngine.test.mjs` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Phase 4 sample and benchmark | Open generated report | Clean fragments retained; only bad shards retried; decisive terms survive; compression calls are licence-eligible | `output/verification/bcin-8194/s5/phase4-contracts.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Fragment failures are local and retries selective | A1, E1 |
| Vocabulary/XF terms are meaningful | A1, E1 |
| Compression cost aligns with licence | A1, E1 |
| Rerun methodology is accurate | A1 |

### Stage 6 — Integrated regression and rerun readiness

**Milestone:** Every scoped suite, ratchet, and repository gate passes on the integrated branch, and the post-merge Arm A/Arm B procedure is executable without hidden choices.

**Branch:** `codex/bcin-8194-dashboard-eyeball-fixes-s6`

**Files touched:** Verification evidence and handoff only, unless integration failures reveal a tested regression.

- [x] Run every stage's scoped suite from a clean process.
- [x] Run both ratchets and full `npm test`.
- [x] Capture dashboard screenshots against synthetic fixtures.
- [x] Refresh the handoff with commit/PR identities, exact commands, and remaining post-merge work.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Spine and governance | `npx vitest run skills/qa-plan-orchestrator/scripts/test/spine/ skills/qa-plan-orchestrator/scripts/test/skillGovernance/` | Exit 0 |
| A2 | Dashboard and trace | `npx vitest run tools/run-dashboard/ lib/run-trace/` | Exit 0 |
| A3 | QPO ratchet | `npm run ratchet:qpo` | Exit 0 |
| A4 | Trace ratchet | `npm run ratchet:trace` | Exit 0 |
| A5 | Repository suite | `npm test` | Four gates pass; 0 failures |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Consolidated D/P/O/R dashboard proof | Open captured synthetic dashboard | Every targeted phase passes declared inputs, prompt recovery, output visibility, and reasoning reconstruction | `output/verification/bcin-8194/s6/dashboard/` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Integrated code satisfies all automated gates | A1-A5 |
| Dashboard outcome is operator-readable | E1 |
| Rerun procedure has no hidden choice | Handoff review, E1 |

## Post-merge operational gates

1. Run a fresh exhaustive Arm A:

   ```bash
   export FQPO_EXHAUSTIVE_DRAFT=1
   bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-8194 \
     --request-file output/.requests/BCIN-8194-eyeball.md \
     --figma-url "https://www.figma.com/design/bqGDtdDR9hYIczTfVcVWwc/Snapshot?node-id=4432-5459" \
     --allow-provisional-ux \
     --as-of 2026-07-19 \
     --dry-run
   ```

2. Record the exact run ID printed for this Arm A. Require that same run to have Phase 7 finalization, `qa_plan_final.md`, conditional `qa_execution_contract.json`, wiki result, finalization record, summary, and complete coverage-spine lineage. If provisional UX fired, the arm is invalid: refine the request and start a fresh Arm A rather than treating the provisional run as the baseline.
3. Re-run all four dashboard checks against the recorded Arm A run ID. Do not edit code or the run mid-arm.
4. Only after Arm A passes, run Arm B:

   ```bash
   ARM_A_RUN_ID="<exact finalized Arm A run ID recorded in step 2>"
   test -f "output/qa-plan-orchestrator/BCIN-8194/runs/$ARM_A_RUN_ID/qa_plan_final.md"
   unset FQPO_EXHAUSTIVE_DRAFT
   bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-8194 \
     --request-file output/.requests/BCIN-8194-eyeball.md \
     --figma-url "https://www.figma.com/design/bqGDtdDR9hYIczTfVcVWwc/Snapshot?node-id=4432-5459" \
     --allow-provisional-ux \
     --as-of 2026-07-19 \
     --reuse-evidence-from "$ARM_A_RUN_ID" \
     --dry-run
   ```

5. Count scenarios only with `grep -cE '^[[:space:]]*\* <P[0-9]'`.

## Plan self-review

- Every finding in the consolidated ledger maps to a stage and proof.
- No production implementation step precedes a failing regression.
- Cached outputs and declared outputs remain distinct.
- Old-run reads are explicitly preserved.
- The blocked run and retained collapse evidence remain immutable.
- No placeholder, unresolved signature, or unspecified verification command remains.
