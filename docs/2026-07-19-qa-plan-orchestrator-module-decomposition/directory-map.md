<!-- New session: "continue from HANDOFF.md". -->

> **SUPERSEDED (batch 9, 2026-07-22).** This was the stage-1 PROPOSAL, written before any file
> moved. Batches 1–9 are now complete and the actual layout diverges from this proposal in a few
> places (`phaseDrivers/` was proposed but deliberately never created; six domains not listed here —
> `cli/`, `draftPaths/`, `phase0/`, `postValidate/`, `refine/`, `spawn/` — emerged during batches
> 6–8). For the current, accurate module map, domain list, and file counts, see
> **`final-module-map.md`** in this same directory. This document is retained for its research
> method and per-domain "Belongs / Does not belong" rationale (section 1), which is still a good
> read even though its mapping table (section 2) and totals are now stale.

# qa-plan-orchestrator `scripts/lib/` + `scripts/test/` directory map — PROPOSAL

**Status: proposal only, nothing moved.** This document is the mapping specification for the
directory restructure described in `HANDOFF.md` → "Directory restructure — DECIDED, runs BEFORE
batches 5–9", stage 1 (`qa-plan-orchestrator`, 190 lib files / 295 top-level test files). No
`git mv`, edit, rename, or delete has been performed. Once this is reviewed and approved, the
mechanical move happens in a follow-up branch per HANDOFF's stated sequence: `git mv` → update
imports → regenerate `test-support/qpo-ratchet/baseline.json` + `assignments.json` in the same
commit → prove `--close-batch batch-1..4` still exit 0.

## Method

Domains were **not** assigned from filename prefixes alone. Every file whose purpose wasn't obvious
from its name was read (exports, imports, docstring), and cross-domain placements were checked
against real import evidence:

- The full production-module import graph was built via `test-support/qpo-ratchet/importGraph.mjs`
  (`buildImportGraph`), covering all 230 production modules the ratchet already tracks (190 lib
  top-level + 27 `lib/sibling/` + 12 `lib/phaseDescriptions/` + the 1 non-test file
  `test/runPhase.mjs` proxy).
- Fan-in/fan-out per file was computed from that graph's edges to find shared primitives and hub
  files (e.g. `qaPlanSectionGrammar.mjs` has 25 in-edges; `regexEscape.mjs` and `qaPlanTextMatching.mjs`
  are the two examples HANDOFF names explicitly).
- The pre-existing cycle was located authoritatively with `graphAnalysis.mjs`'s `findCycles` (an
  SCC-based detector), not guessed — see "Cycle risk" below.
- For every file with an ambiguous name, its own docstring plus `grep -rl` for its actual importers
  decided the domain (e.g. `coverageSpine.mjs` says "ADR 0013, Coverage spine" in its header and is
  therefore `spine/`, not `coverage*`; `finalizeSpineContract.mjs` says "the ONE shared finalization
  pipeline for the coverage spine" and is `spine/`, not `final/`).
- Where a file's own decomposition docstring names its sibling leaves (e.g. `workflowState.mjs`'s
  facade comment lists exactly the eight modules it now re-exports from), that list was treated as
  authoritative domain membership.
- Test-file domain assignment: 214 of 295 top-level test files resolve unambiguously by exact
  basename match to a lib file's domain (`fooBar.test.mjs` → the domain of `fooBar.mjs`). The
  remaining 81 were resolved individually by reading their imports/content (documented in
  "Judgement calls" where non-obvious).

## 1. Domain list

25 domains total: 23 new subdirectories, plus the two pre-existing ones (`sibling/`,
`phaseDescriptions/`) extended in place. File counts are `lib` / `test` (top-level counts only —
pre-existing nested dirs are called out separately).

| Domain | Belongs | Does not belong | lib | test |
| --- | --- | --- | ---: | ---: |
| **capability** | Capability-matrix evidence acquisition end-to-end: Confluence/Tavily fetch adapters, DNS/URL/budget policy, canary verification, draft grounding/persistence/review, the legacy parity-map store+schema (ADR 0025 §6, folded in — see Judgement calls). | Coverage-spine resolution (→ `spine`), cross-functional audit (→ `xfAudit`) even though both consume capability evidence. | 33 | 41 |
| **spine** | Coverage-spine schema, resolution, finalization, and all `spine*Contract`/`spine*Validator` legs (ADR 0013/0020), including the phase-2.5 sibling-manifest gate. | The sibling-*retrieval* engine itself (→ `sibling/`, pre-existing). | 14 | 18 |
| **eval** | The eval-orchestrator CLI and its case loading/dispatch/reporting/state for regression-testing the skill's own phases. | Nothing else touches this — self-contained. | 12 | 8 |
| **context** | Phase-0/1 context-governance contracts split from `contextRules.mjs`'s original single file (approved-source policy, spawn/runtime-setup/evidence-completeness/research-integrity/request-fulfillment contracts). | Phase-0 environment/skill-availability checks (→ `runtimeSetup`) — a neighboring but distinct concern. | 9 | 8 |
| **qaPlanGrammar** | Low-level, review-agnostic parsing/matching primitives over `qa_plan_final.md`'s markdown structure (sections, tables, bullets, status keywords, phrase matching, generic regex escaping). | Anything that renders a pass/fail verdict (→ `reviewContracts`) — grammar has no notion of "correct". | 8 | 5 |
| **reviewContracts** | Phase 4a–6 promotion-gate rubric validators split out of the former single `qaPlanValidators.mjs` (Batch 3B) that are not layering- or coverage-preservation-specific: acceptance-criteria, checkpoint, executable-steps wording, gesture lint, journey synthesis, prior-knowledge, quality-delta, review-delta, scenario-granularity, section-review-checklist, source-accounting, standard-checklist, validator-label mapping. | Canonical-layer taxonomy contracts (→ `layeringContracts`) and coverage-preservation-audit contracts (→ `coveragePreservation`) — both were also Batch-3B splits but form their own tight sub-clusters (see Judgement calls). | 19 | 25 |
| **layeringContracts** | The canonical top-layer taxonomy and the phase4a/4b/final contracts that enforce a subcategory never splits across layers. | The generic markdown section grammar it consumes (→ `qaPlanGrammar`). | 5 | 3 |
| **coveragePreservation** | The `## Coverage Preservation Audit` table contract, its header-shape sub-check, the audit-sidecar schema, the coverage ledger, and the phase5a completeness-lens audit. | The coverage-*spine* (→ `spine`) — despite the name overlap with `spineCoveragePreservation.mjs`, these are two different files for two different contracts (flagged in Collision check). | 6 | 6 |
| **xfAudit** | Cross-functional pattern injection/audit for QPO Phase 4.5/5b: auditor-prompt construction, reservoir categorization/partition, merge/render/reconcile, the feature keyword-bag builder. | The XF pattern *reservoir itself* (lives in `strategy-knowledge`, out of scope). | 11 | 24 |
| **final** | Phase-6 final-plan document assembly: header + summary + summary-report rendering. | The contracts that *gate* promotion into this state (→ `layeringContracts`/`reviewContracts`) — render vs. validate is a real seam even though the cluster is small. | 3 | 3 |
| **notify** | Teams/Feishu adaptive-card construction and dispatch for the QA-plan-ready notification. | Nothing else — single external-channel concern. | 4 | 4 |
| **xmind** | XMind/XMindMark export: the markdown→XMindMark converter, its per-line rule table, and the exported-content post-processor. | Nothing else — single external-format concern, and further splitting would fragment one algorithm across files that already call each other. | 3 | 4 |
| **workflowState** | `task.json`/`run.json` persistence and everything `workflowState.mjs`'s own facade docstring names as its decomposition: defaults, input normalization, request-fulfillment model, phase order/lifecycle, draft discovery, run-dir I/O. | The environment/source-availability checks phase 0 also runs (→ `runtimeSetup`) — state vs. setup. | 10 | 9 |
| **runtimeSetup** | Phase-0 runtime-setup orchestration: the approved-source-command registry, its markdown report renderer, and repo-root discovery — `runtimeEnv.mjs`'s own docstring names these three as its Batch-4 decomposition. | Task/run *state* (→ `workflowState`). | 4 | 2 |
| **featureRouting** | The T0 operator-declaration grammar and feature-type-decision resolution: `decisionContext`, `declarationParser`, `featureTypeRouting`, `routingHalt`, `referenceHashing` — the four modules HANDOFF's Batch 9 already groups as importing through the `featureTypeRouting.mjs` facade, plus the shared vocabulary module `declarationParser.mjs` itself names as co-dependent. | The XF keyword-bag builder (→ `xfAudit`) despite the superficial "feature" name overlap — it has no featureTypeRouting import. | 5 | 5 |
| **cost** | Cost-tracker-hook bridge and run-dir resolution for per-phase agent-cost accounting. | Nothing else — single integration-boundary concern. | 3 | 6 |
| **artifact** | Source-artifact lookup/metadata/text-extraction from phase-1 fetched materials, plus generic Confluence page-id URL parsing. | Confluence *fetching* for capability evidence specifically (→ `capability`) — this domain is about materials already on disk. | 4 | 3 |
| **fixtureGeneration** | The `generate-fixture.sh`/`checkFixtureStaleness.mjs` pipeline: directory hashing, manifest planning, run validation, skill-root resolution, snapshot writing. | **Not** `test/fixtures/` (vitest's own test-input directory) — named `fixtureGeneration` specifically to avoid that collision (see Collision check). | 6 | 5 |
| **promptDrafting** | Phase-4 prompt construction and exhaustive-draft mechanics: `promptBuilders.mjs`, phase4a sharding/breakdown, compress-engine, exhaustive-draft env, draft-scenario-entry parsing, design-vocabulary extraction, priority budget. | The XF-auditor prompt builder (→ `xfAudit`, a different agent's prompt) and the phase description text renderers (→ pre-existing `phaseDescriptions/`). | 8 | 18 |
| **scenarioOps** | Scenario-text-level operations shared by refine/phase4c: block location+edit primitives, token-overlap equivalence, duplicate-candidate listing. | The *contract* that validates granularity after the fact (→ `reviewContracts`) — these are editing primitives, not verdicts. | 3 | 4 |
| **uxEvidence** | The Figma/UX-preflight evidence gate end-to-end: access probe, deferred-evidence sentinel, preflight decision core + halt renderer, capture-arrival recognizer, the `--refine` UX gate. | Nothing else — one ADR-0016/0026 concern. | 6 | 6 |
| **phaseDrivers** | The CLI-entrypoint phase dispatchers and their shared dispatch primitives: `runPhase.mjs`, `runPhase0_5/2_5/4_5.mjs`, `runPhase5bReconciliation.mjs`, `refine.mjs`, the phase-7 objects-manifest emitter, and the `spawnAgents.mjs`/`normalizeSpawnInput.mjs` subagent-dispatch protocol they all use. | The pure decision logic each driver *calls into* (spine, uxEvidence, capability, etc. all stay in their own domains — drivers import across the directory boundary, which is fine). | 9 | 65 |
| **knowledge** | The strategy-knowledge wiki-integration boundary: the phase-0 auto-promote env gate and the wiki-query-text builders. | Kept separate from `workflowState`/`runtimeSetup` despite being only 2 lib files — both are the sole point of contact with the external `strategy-knowledge` skill (evidenced by their doc comments), a distinct external-integration seam, not an internal-state or environment-setup concern. | 2 | 3 |
| **sibling** *(pre-existing, extended not reinvented)* | Sibling-plan retrieval: candidate discovery, evaluation/scoring/ranking, hydration, provenance, XMind archive/convert for sibling plans. | Untouched — HANDOFF says respect it as-is. | 27 | 23 |
| **phaseDescriptions** *(pre-existing, extended not reinvented)* | Per-phase agent-task description text renderers (`phase3.mjs` … `phase6.mjs`) plus their shared iterates-grammar/evidence/scenario-section helpers. | Untouched lib-side; its 7 orphaned top-level tests move in to mirror it (new for `test/`, not a lib change). | 12 | 7 |
| **skillGovernance** *(test-only — no lib/ source)* | Drift-remediation and architecture-guard meta-tests that pin SKILL.md frontmatter, ADR presence/amendment history, CLI-option/doc parity, vitest-manifest parity, and the no-feature-coupling guard. None test a production module directly — they test the skill's own documentation/config. | Any test with a real lib/ import target — those stay with that target's domain even if the test also touches docs incidentally. | 0 | 13 |

**Totals:** 187 lib top-level files across 23 new domains + 27 (`sibling/`) + 12 (`phaseDescriptions/`)
+ 3 colocated `lib/*.test.mjs` (merged away, not domain-assigned — see mapping table) + 1
(`lib/common.sh`, stays at root) = **190 lib top-level files, fully accounted for**. 295 test
top-level files across the same 23 domains + `phaseDescriptions` (7) + `skillGovernance` (13) = **295
test top-level files, fully accounted for**.

## 2. Complete mapping table

Every current path → proposed path. Grouped by domain, alphabetically. This is the executable
specification for the mechanical `git mv` pass — every one of the 190 lib top-level files and 295
test top-level files appears exactly once below (plus the pre-existing `sibling/`/`phaseDescriptions/`
subdirectory contents, listed for completeness though unchanged).

### artifact

| current lib path | proposed lib path |
|---|---|
| `lib/artifactLookup.mjs` | `lib/artifact/artifactLookup.mjs` |
| `lib/artifactMetadataRules.mjs` | `lib/artifact/artifactMetadataRules.mjs` |
| `lib/artifactTextExtraction.mjs` | `lib/artifact/artifactTextExtraction.mjs` |
| `lib/confluenceTitleFetcher.mjs` | `lib/artifact/confluenceTitleFetcher.mjs` |

| current test path | proposed test path |
|---|---|
| `test/artifactMetadataRules.test.mjs` | `test/artifact/artifactMetadataRules.test.mjs` |
| `test/artifactTextExtraction.test.mjs` | `test/artifact/artifactTextExtraction.test.mjs` |
| `test/confluenceTitleFetcher.test.mjs` | `test/artifact/confluenceTitleFetcher.test.mjs` |

### capability

| current lib path | proposed lib path |
|---|---|
| `lib/capabilityArticle.mjs` | `lib/capability/capabilityArticle.mjs` |
| `lib/capabilityCanaryVerification.mjs` | `lib/capability/capabilityCanaryVerification.mjs` |
| `lib/capabilityConfluenceFetchAdapter.mjs` | `lib/capability/capabilityConfluenceFetchAdapter.mjs` |
| `lib/capabilityConfluencePageExport.mjs` | `lib/capability/capabilityConfluencePageExport.mjs` |
| `lib/capabilityConfluenceQuery.mjs` | `lib/capability/capabilityConfluenceQuery.mjs` |
| `lib/capabilityConfluenceSummarizer.mjs` | `lib/capability/capabilityConfluenceSummarizer.mjs` |
| `lib/capabilityConfluenceSummaryResolver.mjs` | `lib/capability/capabilityConfluenceSummaryResolver.mjs` |
| `lib/capabilityDiscovery.mjs` | `lib/capability/capabilityDiscovery.mjs` |
| `lib/capabilityDiscoveryHalt.mjs` | `lib/capability/capabilityDiscoveryHalt.mjs` |
| `lib/capabilityDiscoveryRejections.mjs` | `lib/capability/capabilityDiscoveryRejections.mjs` |
| `lib/capabilityDnsPolicy.mjs` | `lib/capability/capabilityDnsPolicy.mjs` |
| `lib/capabilityDraftGrounding.mjs` | `lib/capability/capabilityDraftGrounding.mjs` |
| `lib/capabilityDraftPersist.mjs` | `lib/capability/capabilityDraftPersist.mjs` |
| `lib/capabilityDraftPersistHelpers.mjs` | `lib/capability/capabilityDraftPersistHelpers.mjs` |
| `lib/capabilityDraftPromptRenderer.mjs` | `lib/capability/capabilityDraftPromptRenderer.mjs` |
| `lib/capabilityDraftReview.mjs` | `lib/capability/capabilityDraftReview.mjs` |
| `lib/capabilityEvidenceStages.mjs` | `lib/capability/capabilityEvidenceStages.mjs` |
| `lib/capabilityFetchBudgetPolicy.mjs` | `lib/capability/capabilityFetchBudgetPolicy.mjs` |
| `lib/capabilityFetchEnvPolicy.mjs` | `lib/capability/capabilityFetchEnvPolicy.mjs` |
| `lib/capabilityFetchHelpers.mjs` | `lib/capability/capabilityFetchHelpers.mjs` |
| `lib/capabilityFetchManifest.mjs` | `lib/capability/capabilityFetchManifest.mjs` |
| `lib/capabilityFetchRunner.mjs` | `lib/capability/capabilityFetchRunner.mjs` |
| `lib/capabilityHttpFetch.mjs` | `lib/capability/capabilityHttpFetch.mjs` |
| `lib/capabilityHttpFetchAdapter.mjs` | `lib/capability/capabilityHttpFetchAdapter.mjs` |
| `lib/capabilityPendingReviewNotice.mjs` | `lib/capability/capabilityPendingReviewNotice.mjs` |
| `lib/capabilityPromptExcerpts.mjs` | `lib/capability/capabilityPromptExcerpts.mjs` |
| `lib/capabilityProvenance.mjs` | `lib/capability/capabilityProvenance.mjs` |
| `lib/capabilitySlugResolution.mjs` | `lib/capability/capabilitySlugResolution.mjs` |
| `lib/capabilityTavilyFetchAdapter.mjs` | `lib/capability/capabilityTavilyFetchAdapter.mjs` |
| `lib/capabilityUrlPolicy.mjs` | `lib/capability/capabilityUrlPolicy.mjs` |
| `lib/ensureCapabilityEvidence.mjs` | `lib/capability/ensureCapabilityEvidence.mjs` |
| `lib/parityMapStore.mjs` | `lib/capability/parityMapStore.mjs` |
| `lib/parityShardSchema.mjs` | `lib/capability/parityShardSchema.mjs` |

| current test path | proposed test path |
|---|---|
| `test/canaryCapabilityFetch.test.mjs` | `test/capability/canaryCapabilityFetch.test.mjs` |
| `test/capabilityArticle.test.mjs` | `test/capability/capabilityArticle.test.mjs` |
| `test/capabilityCanaryVerification.test.mjs` | `test/capability/capabilityCanaryVerification.test.mjs` |
| `test/capabilityConfluenceFetchAdapter.test.mjs` | `test/capability/capabilityConfluenceFetchAdapter.test.mjs` |
| `test/capabilityConfluenceQuery.test.mjs` | `test/capability/capabilityConfluenceQuery.test.mjs` |
| `test/capabilityConfluenceSummarizer.test.mjs` | `test/capability/capabilityConfluenceSummarizer.test.mjs` |
| `test/capabilityConfluenceSummarizerResume.test.mjs` | `test/capability/capabilityConfluenceSummarizerResume.test.mjs` |
| `test/capabilityDiscovery.test.mjs` | `test/capability/capabilityDiscovery.test.mjs` |
| `test/capabilityDiscoveryHalt.test.mjs` | `test/capability/capabilityDiscoveryHalt.test.mjs` |
| `test/capabilityDiscoveryRejections.test.mjs` | `test/capability/capabilityDiscoveryRejections.test.mjs` |
| `test/capabilityDnsPolicy.test.mjs` | `test/capability/capabilityDnsPolicy.test.mjs` |
| `test/capabilityDraftAdmin.test.mjs` | `test/capability/capabilityDraftAdmin.test.mjs` |
| `test/capabilityDraftGrounding.test.mjs` | `test/capability/capabilityDraftGrounding.test.mjs` |
| `test/capabilityDraftPersist.test.mjs` | `test/capability/capabilityDraftPersist.test.mjs` |
| `test/capabilityDraftPersistHelpers.test.mjs` | `test/capability/capabilityDraftPersistHelpers.test.mjs` |
| `test/capabilityDraftPromptRenderer.test.mjs` | `test/capability/capabilityDraftPromptRenderer.test.mjs` |
| `test/capabilityDraftResolverAgentContract.test.mjs` | `test/capability/capabilityDraftResolverAgentContract.test.mjs` |
| `test/capabilityDraftReview.test.mjs` | `test/capability/capabilityDraftReview.test.mjs` |
| `test/capabilityEvidenceStages.test.mjs` | `test/capability/capabilityEvidenceStages.test.mjs` |
| `test/capabilityFetchBudgetPolicy.test.mjs` | `test/capability/capabilityFetchBudgetPolicy.test.mjs` |
| `test/capabilityFetchEnvPolicy.test.mjs` | `test/capability/capabilityFetchEnvPolicy.test.mjs` |
| `test/capabilityFetchIsolation.test.mjs` | `test/capability/capabilityFetchIsolation.test.mjs` |
| `test/capabilityFetchManifest.test.mjs` | `test/capability/capabilityFetchManifest.test.mjs` |
| `test/capabilityFetchRunner.test.mjs` | `test/capability/capabilityFetchRunner.test.mjs` |
| `test/capabilityHttpFetch.test.mjs` | `test/capability/capabilityHttpFetch.test.mjs` |
| `test/capabilityHttpFetchAdapter.test.mjs` | `test/capability/capabilityHttpFetchAdapter.test.mjs` |
| `test/capabilityMatrixArticle.test.mjs` | `test/capability/capabilityMatrixArticle.test.mjs` |
| `test/capabilityPendingReviewNotice.test.mjs` | `test/capability/capabilityPendingReviewNotice.test.mjs` |
| `test/capabilityPromptExcerpts.test.mjs` | `test/capability/capabilityPromptExcerpts.test.mjs` |
| `test/capabilityProvenance.test.mjs` | `test/capability/capabilityProvenance.test.mjs` |
| `test/capabilitySlugResolution.test.mjs` | `test/capability/capabilitySlugResolution.test.mjs` |
| `test/capabilitySummarizerAgentContract.test.mjs` | `test/capability/capabilitySummarizerAgentContract.test.mjs` |
| `test/capabilityTavilyFetchAdapter.test.mjs` | `test/capability/capabilityTavilyFetchAdapter.test.mjs` |
| `test/capabilityUrlPolicy.test.mjs` | `test/capability/capabilityUrlPolicy.test.mjs` |
| `test/cliMatrix.canaryCapabilityFetch.test.mjs` | `test/capability/cliMatrix.canaryCapabilityFetch.test.mjs` |
| `test/ensureCapabilityEvidence.test.mjs` | `test/capability/ensureCapabilityEvidence.test.mjs` |
| `test/parityMapBcin8337.test.mjs` | `test/capability/parityMapBcin8337.test.mjs` |
| `test/parityMapIsolation.test.mjs` | `test/capability/parityMapIsolation.test.mjs` |
| `test/parityMapPersist.test.mjs` | `test/capability/parityMapPersist.test.mjs` |
| `test/parityMapStore.test.mjs` | `test/capability/parityMapStore.test.mjs` |
| `test/parityShardSchema.test.mjs` | `test/capability/parityShardSchema.test.mjs` |

### context

| current lib path | proposed lib path |
|---|---|
| `lib/contextCoverageAuditContract.mjs` | `lib/context/contextCoverageAuditContract.mjs` |
| `lib/contextEvidenceCompletenessContract.mjs` | `lib/context/contextEvidenceCompletenessContract.mjs` |
| `lib/contextRequestFulfillmentContract.mjs` | `lib/context/contextRequestFulfillmentContract.mjs` |
| `lib/contextResearchIntegrityContract.mjs` | `lib/context/contextResearchIntegrityContract.mjs` |
| `lib/contextRules.mjs` | `lib/context/contextRules.mjs` |
| `lib/contextRuntimeSetupContract.mjs` | `lib/context/contextRuntimeSetupContract.mjs` |
| `lib/contextSourcePolicy.mjs` | `lib/context/contextSourcePolicy.mjs` |
| `lib/contextSpawnPolicyContract.mjs` | `lib/context/contextSpawnPolicyContract.mjs` |
| `lib/requiredReferenceFetch.mjs` | `lib/context/requiredReferenceFetch.mjs` |

| current test path | proposed test path |
|---|---|
| `test/contextCoverageAuditContract.test.mjs` | `test/context/contextCoverageAuditContract.test.mjs` |
| `test/contextEvidenceCompletenessContract.test.mjs` | `test/context/contextEvidenceCompletenessContract.test.mjs` |
| `test/contextRequestFulfillmentContract.test.mjs` | `test/context/contextRequestFulfillmentContract.test.mjs` |
| `test/contextResearchIntegrityContract.test.mjs` | `test/context/contextResearchIntegrityContract.test.mjs` |
| `test/contextRuntimeSetupContract.test.mjs` | `test/context/contextRuntimeSetupContract.test.mjs` |
| `test/contextSourcePolicy.test.mjs` | `test/context/contextSourcePolicy.test.mjs` |
| `test/contextSpawnPolicyContract.test.mjs` | `test/context/contextSpawnPolicyContract.test.mjs` |
| `test/requiredReferenceFetch.test.mjs` | `test/context/requiredReferenceFetch.test.mjs` |

### cost

| current lib path | proposed lib path |
|---|---|
| `lib/costHookBridge.mjs` | `lib/cost/costHookBridge.mjs` |
| `lib/costTrackerHook.mjs` | `lib/cost/costTrackerHook.mjs` |
| `lib/costTrackerHookRunDir.mjs` | `lib/cost/costTrackerHookRunDir.mjs` |

| current test path | proposed test path |
|---|---|
| `test/cliMatrix.costTrackerHook.test.mjs` | `test/cost/cliMatrix.costTrackerHook.test.mjs` |
| `test/costHookBridge.test.mjs` | `test/cost/costHookBridge.test.mjs` |
| `test/costTrackerHook.phase45Usage.test.mjs` | `test/cost/costTrackerHook.phase45Usage.test.mjs` |
| `test/costTrackerHook.runUsage.test.mjs` | `test/cost/costTrackerHook.runUsage.test.mjs` |
| `test/costTrackerHook.smoke.test.mjs` | `test/cost/costTrackerHook.smoke.test.mjs` |
| `test/costTrackerHookRunDir.test.mjs` | `test/cost/costTrackerHookRunDir.test.mjs` |

### coveragePreservation

| current lib path | proposed lib path |
|---|---|
| `lib/coverageCompletenessLensAuditContract.mjs` | `lib/coveragePreservation/coverageCompletenessLensAuditContract.mjs` |
| `lib/coverageCompletenessLenses.mjs` | `lib/coveragePreservation/coverageCompletenessLenses.mjs` |
| `lib/coverageLedger.mjs` | `lib/coveragePreservation/coverageLedger.mjs` |
| `lib/coveragePreservationAudit.mjs` | `lib/coveragePreservation/coveragePreservationAudit.mjs` |
| `lib/coveragePreservationAuditHeader.mjs` | `lib/coveragePreservation/coveragePreservationAuditHeader.mjs` |
| `lib/coveragePreservationContract.mjs` | `lib/coveragePreservation/coveragePreservationContract.mjs` |

| current test path | proposed test path |
|---|---|
| `test/auditSidecarRequired.test.mjs` | `test/coveragePreservation/auditSidecarRequired.test.mjs` |
| `test/coverageCompletenessLensAuditContract.test.mjs` | `test/coveragePreservation/coverageCompletenessLensAuditContract.test.mjs` |
| `test/coverageLedger.test.mjs` | `test/coveragePreservation/coverageLedger.test.mjs` |
| `test/coveragePreservationAudit.test.mjs` | `test/coveragePreservation/coveragePreservationAudit.test.mjs` |
| `test/coveragePreservationContract.test.mjs` | `test/coveragePreservation/coveragePreservationContract.test.mjs` |
| `test/phase5aLensDemotion.test.mjs` | `test/coveragePreservation/phase5aLensDemotion.test.mjs` |

### eval

| current lib path | proposed lib path |
|---|---|
| `lib/evalCaseLoader.mjs` | `lib/eval/evalCaseLoader.mjs` |
| `lib/evalCaseRunnerDispatch.mjs` | `lib/eval/evalCaseRunnerDispatch.mjs` |
| `lib/evalFixtures.mjs` | `lib/eval/evalFixtures.mjs` |
| `lib/evalLegacyRunner.mjs` | `lib/eval/evalLegacyRunner.mjs` |
| `lib/evalOrchestratorArgs.mjs` | `lib/eval/evalOrchestratorArgs.mjs` |
| `lib/evalOrchestratorCliSteps.mjs` | `lib/eval/evalOrchestratorCliSteps.mjs` |
| `lib/evalOrchestratorPaths.mjs` | `lib/eval/evalOrchestratorPaths.mjs` |
| `lib/evalOrchestratorReport.mjs` | `lib/eval/evalOrchestratorReport.mjs` |
| `lib/evalOrchestratorState.mjs` | `lib/eval/evalOrchestratorState.mjs` |
| `lib/evalPhaseResult.mjs` | `lib/eval/evalPhaseResult.mjs` |
| `lib/evalPhaseRunner.mjs` | `lib/eval/evalPhaseRunner.mjs` |
| `lib/evalPhaseSubprocess.mjs` | `lib/eval/evalPhaseSubprocess.mjs` |

| current test path | proposed test path |
|---|---|
| `test/cliMatrix.runEvalOrchestrator.test.mjs` | `test/eval/cliMatrix.runEvalOrchestrator.test.mjs` |
| `test/evalBypass.test.mjs` | `test/eval/evalBypass.test.mjs` |
| `test/evalFixtures.test.mjs` | `test/eval/evalFixtures.test.mjs` |
| `test/evalPhaseRunner.default-paths.test.mjs` | `test/eval/evalPhaseRunner.default-paths.test.mjs` |
| `test/evalPhaseRunner.test.mjs` | `test/eval/evalPhaseRunner.test.mjs` |
| `test/runEval.test.mjs` | `test/eval/runEval.test.mjs` |
| `test/runEvalCost.test.mjs` | `test/eval/runEvalCost.test.mjs` |
| `test/runEvalOrchestrator.test.mjs` | `test/eval/runEvalOrchestrator.test.mjs` |

### featureRouting

| current lib path | proposed lib path |
|---|---|
| `lib/decisionContext.mjs` | `lib/featureRouting/decisionContext.mjs` |
| `lib/declarationParser.mjs` | `lib/featureRouting/declarationParser.mjs` |
| `lib/featureTypeRouting.mjs` | `lib/featureRouting/featureTypeRouting.mjs` |
| `lib/referenceHashing.mjs` | `lib/featureRouting/referenceHashing.mjs` |
| `lib/routingHalt.mjs` | `lib/featureRouting/routingHalt.mjs` |

| current test path | proposed test path |
|---|---|
| `test/decisionContext.test.mjs` | `test/featureRouting/decisionContext.test.mjs` |
| `test/declarationParser.test.mjs` | `test/featureRouting/declarationParser.test.mjs` |
| `test/featureTypeRouting.test.mjs` | `test/featureRouting/featureTypeRouting.test.mjs` |
| `test/referenceHashing.test.mjs` | `test/featureRouting/referenceHashing.test.mjs` |
| `test/routingHalt.test.mjs` | `test/featureRouting/routingHalt.test.mjs` |

### final

| current lib path | proposed lib path |
|---|---|
| `lib/finalPlanHeader.mjs` | `lib/final/finalPlanHeader.mjs` |
| `lib/finalPlanSummary.mjs` | `lib/final/finalPlanSummary.mjs` |
| `lib/finalPlanSummaryReport.mjs` | `lib/final/finalPlanSummaryReport.mjs` |

| current test path | proposed test path |
|---|---|
| `test/finalPlanHeader.test.mjs` | `test/final/finalPlanHeader.test.mjs` |
| `test/finalPlanSummary.pendingReview.test.mjs` | `test/final/finalPlanSummary.pendingReview.test.mjs` |
| `test/finalPlanSummaryReport.test.mjs` | `test/final/finalPlanSummaryReport.test.mjs` |

### fixtureGeneration

| current lib path | proposed lib path |
|---|---|
| `lib/fixtureDirectoryHash.mjs` | `lib/fixtureGeneration/fixtureDirectoryHash.mjs` |
| `lib/fixtureManifestPlan.mjs` | `lib/fixtureGeneration/fixtureManifestPlan.mjs` |
| `lib/fixtureRunValidation.mjs` | `lib/fixtureGeneration/fixtureRunValidation.mjs` |
| `lib/fixtureSkillRoot.mjs` | `lib/fixtureGeneration/fixtureSkillRoot.mjs` |
| `lib/fixtureSnapshotWriter.mjs` | `lib/fixtureGeneration/fixtureSnapshotWriter.mjs` |
| `lib/generateFixture.mjs` | `lib/fixtureGeneration/generateFixture.mjs` |

| current test path | proposed test path |
|---|---|
| `test/checkFixtureStaleness.test.mjs` | `test/fixtureGeneration/checkFixtureStaleness.test.mjs` |
| `test/cliMatrix.generateFixture.test.mjs` | `test/fixtureGeneration/cliMatrix.generateFixture.test.mjs` |
| `test/fixtureDirectoryHash.test.mjs` | `test/fixtureGeneration/fixtureDirectoryHash.test.mjs` |
| `test/fixtureSnapshotWriter.test.mjs` | `test/fixtureGeneration/fixtureSnapshotWriter.test.mjs` |
| `test/generateFixture.test.mjs` | `test/fixtureGeneration/generateFixture.test.mjs` |

### knowledge

| current lib path | proposed lib path |
|---|---|
| `lib/knowledgePromoteEnv.mjs` | `lib/knowledge/knowledgePromoteEnv.mjs` |
| `lib/wikiHelpers.mjs` | `lib/knowledge/wikiHelpers.mjs` |

| current test path | proposed test path |
|---|---|
| `test/knowledgePromoteEnv.test.mjs` | `test/knowledge/knowledgePromoteEnv.test.mjs` |
| `test/refreshAndPromoteKnowledge.test.mjs` | `test/knowledge/refreshAndPromoteKnowledge.test.mjs` |
| `test/wikiHelpers.test.mjs` | `test/knowledge/wikiHelpers.test.mjs` |

### layeringContracts

| current lib path | proposed lib path |
|---|---|
| `lib/canonicalLayeringConstants.mjs` | `lib/layeringContracts/canonicalLayeringConstants.mjs` |
| `lib/finalLayeringContract.mjs` | `lib/layeringContracts/finalLayeringContract.mjs` |
| `lib/phase4aLayeringContract.mjs` | `lib/layeringContracts/phase4aLayeringContract.mjs` |
| `lib/phase4bLayeringContract.mjs` | `lib/layeringContracts/phase4bLayeringContract.mjs` |
| `lib/subcategoryCohesionContract.mjs` | `lib/layeringContracts/subcategoryCohesionContract.mjs` |

| current test path | proposed test path |
|---|---|
| `test/canonicalLayeringConstants.test.mjs` | `test/layeringContracts/canonicalLayeringConstants.test.mjs` |
| `test/finalLayeringContract.test.mjs` | `test/layeringContracts/finalLayeringContract.test.mjs` |
| `test/phase4LayeringContract.test.mjs` | `test/layeringContracts/phase4LayeringContract.test.mjs` |

### notify

| current lib path | proposed lib path |
|---|---|
| `lib/buildQaPlanCard.mjs` | `lib/notify/buildQaPlanCard.mjs` |
| `lib/buildQaPlanFeishuCard.mjs` | `lib/notify/buildQaPlanFeishuCard.mjs` |
| `lib/notify.mjs` | `lib/notify/notify.mjs` |
| `lib/qaPlanFeishuCardBuilder.mjs` | `lib/notify/qaPlanFeishuCardBuilder.mjs` |

| current test path | proposed test path |
|---|---|
| `test/buildQaPlanCard.test.mjs` | `test/notify/buildQaPlanCard.test.mjs` |
| `test/buildQaPlanFeishuCard.test.mjs` | `test/notify/buildQaPlanFeishuCard.test.mjs` |
| `test/notify.pendingReview.test.mjs` | `test/notify/notify.pendingReview.test.mjs` |
| `test/qaPlanFeishuCardBuilder.test.mjs` | `test/notify/qaPlanFeishuCardBuilder.test.mjs` |

### phaseDrivers

| current lib path | proposed lib path |
|---|---|
| `lib/normalizeSpawnInput.mjs` | `lib/phaseDrivers/normalizeSpawnInput.mjs` |
| `lib/objectsManifestEmitter.mjs` | `lib/phaseDrivers/objectsManifestEmitter.mjs` |
| `lib/refine.mjs` | `lib/phaseDrivers/refine.mjs` |
| `lib/runPhase.mjs` | `lib/phaseDrivers/runPhase.mjs` |
| `lib/runPhase0_5.mjs` | `lib/phaseDrivers/runPhase0_5.mjs` |
| `lib/runPhase2_5.mjs` | `lib/phaseDrivers/runPhase2_5.mjs` |
| `lib/runPhase4_5.mjs` | `lib/phaseDrivers/runPhase4_5.mjs` |
| `lib/runPhase5bReconciliation.mjs` | `lib/phaseDrivers/runPhase5bReconciliation.mjs` |
| `lib/spawnAgents.mjs` | `lib/phaseDrivers/spawnAgents.mjs` |

| current test path | proposed test path |
|---|---|
| `test/cliMatrix.markerTrace.mjs` | `test/phaseDrivers/cliMatrix.markerTrace.mjs` |
| `test/cliMatrix.refine.test.mjs` | `test/phaseDrivers/cliMatrix.refine.test.mjs` |
| `test/cliMatrix.runPhase.test.mjs` | `test/phaseDrivers/cliMatrix.runPhase.test.mjs` |
| `test/cliMatrix.runPhase2_5.test.mjs` | `test/phaseDrivers/cliMatrix.runPhase2_5.test.mjs` |
| `test/cliMatrix.runPhase4_5.test.mjs` | `test/phaseDrivers/cliMatrix.runPhase4_5.test.mjs` |
| `test/objectsManifestEmitter.envSearch.test.mjs` | `test/phaseDrivers/objectsManifestEmitter.envSearch.test.mjs` |
| `test/objectsManifestEmitter.inventory.test.mjs` | `test/phaseDrivers/objectsManifestEmitter.inventory.test.mjs` |
| `test/objectsManifestEmitter.test.mjs` | `test/phaseDrivers/objectsManifestEmitter.test.mjs` |
| `test/postValidatePhase5Accept.test.mjs` | `test/phaseDrivers/postValidatePhase5Accept.test.mjs` |
| `test/refine.apply.test.mjs` | `test/phaseDrivers/refine.apply.test.mjs` |
| `test/refine.capabilityDiscoveryHalt.test.mjs` | `test/phaseDrivers/refine.capabilityDiscoveryHalt.test.mjs` |
| `test/refine.commitSequence.test.mjs` | `test/phaseDrivers/refine.commitSequence.test.mjs` |
| `test/refine.contextFailure.test.mjs` | `test/phaseDrivers/refine.contextFailure.test.mjs` |
| `test/refine.diffPrompt.test.mjs` | `test/phaseDrivers/refine.diffPrompt.test.mjs` |
| `test/refine.dispositionsShape.test.mjs` | `test/phaseDrivers/refine.dispositionsShape.test.mjs` |
| `test/refine.evidenceHash.test.mjs` | `test/phaseDrivers/refine.evidenceHash.test.mjs` |
| `test/refine.parseLint.test.mjs` | `test/phaseDrivers/refine.parseLint.test.mjs` |
| `test/refine.pendingReviewNotice.test.mjs` | `test/phaseDrivers/refine.pendingReviewNotice.test.mjs` |
| `test/refine.priorityTagPosition.test.mjs` | `test/phaseDrivers/refine.priorityTagPosition.test.mjs` |
| `test/refine.runNoop.test.mjs` | `test/phaseDrivers/refine.runNoop.test.mjs` |
| `test/refine.runSmoke.test.mjs` | `test/phaseDrivers/refine.runSmoke.test.mjs` |
| `test/refine.spineMalformed.test.mjs` | `test/phaseDrivers/refine.spineMalformed.test.mjs` |
| `test/refine.spineResolve.test.mjs` | `test/phaseDrivers/refine.spineResolve.test.mjs` |
| `test/refine.spineStaleMessage.test.mjs` | `test/phaseDrivers/refine.spineStaleMessage.test.mjs` |
| `test/refine.uxGateStaleManifest.test.mjs` | `test/phaseDrivers/refine.uxGateStaleManifest.test.mjs` |
| `test/refineDiffAgent.test.mjs` | `test/phaseDrivers/refineDiffAgent.test.mjs` |
| `test/run.noXfAudit.test.mjs` | `test/phaseDrivers/run.noXfAudit.test.mjs` |
| `test/runPhase.auditSidecar.test.mjs` | `test/phaseDrivers/runPhase.auditSidecar.test.mjs` |
| `test/runPhase.deepResearchTavily.test.mjs` | `test/phaseDrivers/runPhase.deepResearchTavily.test.mjs` |
| `test/runPhase.draftingModeAndBaseline.test.mjs` | `test/phaseDrivers/runPhase.draftingModeAndBaseline.test.mjs` |
| `test/runPhase.gestureLint.test.mjs` | `test/phaseDrivers/runPhase.gestureLint.test.mjs` |
| `test/runPhase.malformedSpine.test.mjs` | `test/phaseDrivers/runPhase.malformedSpine.test.mjs` |
| `test/runPhase.mjs` | `test/phaseDrivers/runPhase.mjs` |
| `test/runPhase.pendingReviewNotice.test.mjs` | `test/phaseDrivers/runPhase.pendingReviewNotice.test.mjs` |
| `test/runPhase.phase4aAssemblyLog.test.mjs` | `test/phaseDrivers/runPhase.phase4aAssemblyLog.test.mjs` |
| `test/runPhase.phase5aLensAuditAdvisory.test.mjs` | `test/phaseDrivers/runPhase.phase5aLensAuditAdvisory.test.mjs` |
| `test/runPhase.poisonCacheRepair.test.mjs` | `test/phaseDrivers/runPhase.poisonCacheRepair.test.mjs` |
| `test/runPhase.priorityBudgetPersisted.test.mjs` | `test/phaseDrivers/runPhase.priorityBudgetPersisted.test.mjs` |
| `test/runPhase.refineEvidenceManifest.test.mjs` | `test/phaseDrivers/runPhase.refineEvidenceManifest.test.mjs` |
| `test/runPhase.resolveSpineMappingTable.test.mjs` | `test/phaseDrivers/runPhase.resolveSpineMappingTable.test.mjs` |
| `test/runPhase.siblingRetrieval.test.mjs` | `test/phaseDrivers/runPhase.siblingRetrieval.test.mjs` |
| `test/runPhase.structuredHalt.test.mjs` | `test/phaseDrivers/runPhase.structuredHalt.test.mjs` |
| `test/runPhase.test.mjs` | `test/phaseDrivers/runPhase.test.mjs` |
| `test/runPhase0_5.smoke.test.mjs` | `test/phaseDrivers/runPhase0_5.smoke.test.mjs` |
| `test/runPhase2_5.routingHalt.test.mjs` | `test/phaseDrivers/runPhase2_5.routingHalt.test.mjs` |
| `test/runPhase2_5.smoke.test.mjs` | `test/phaseDrivers/runPhase2_5.smoke.test.mjs` |
| `test/runPhase2_5.test.mjs` | `test/phaseDrivers/runPhase2_5.test.mjs` |
| `test/runPhase4_5.corruptAudit.test.mjs` | `test/phaseDrivers/runPhase4_5.corruptAudit.test.mjs` |
| `test/runPhase4_5.defaultOn.test.mjs` | `test/phaseDrivers/runPhase4_5.defaultOn.test.mjs` |
| `test/runPhase4_5.disabled.test.mjs` | `test/phaseDrivers/runPhase4_5.disabled.test.mjs` |
| `test/runPhase4_5.empty.test.mjs` | `test/phaseDrivers/runPhase4_5.empty.test.mjs` |
| `test/runPhase4_5.emptyReservoirInvariants.test.mjs` | `test/phaseDrivers/runPhase4_5.emptyReservoirInvariants.test.mjs` |
| `test/runPhase4_5.keywordBagArtifact.test.mjs` | `test/phaseDrivers/runPhase4_5.keywordBagArtifact.test.mjs` |
| `test/runPhase4_5.partialProjection.test.mjs` | `test/phaseDrivers/runPhase4_5.partialProjection.test.mjs` |
| `test/runPhase4_5.projectionInvalid.test.mjs` | `test/phaseDrivers/runPhase4_5.projectionInvalid.test.mjs` |
| `test/runPhase4_5.readOptionalFile.test.mjs` | `test/phaseDrivers/runPhase4_5.readOptionalFile.test.mjs` |
| `test/runPhase4_5.reservoirFailure.test.mjs` | `test/phaseDrivers/runPhase4_5.reservoirFailure.test.mjs` |
| `test/runPhase5bReconciliation.disabled.test.mjs` | `test/phaseDrivers/runPhase5bReconciliation.disabled.test.mjs` |
| `test/runPhase5bReconciliation.integration.test.mjs` | `test/phaseDrivers/runPhase5bReconciliation.integration.test.mjs` |
| `test/runPhase5bReconciliation.malformedJsonl.test.mjs` | `test/phaseDrivers/runPhase5bReconciliation.malformedJsonl.test.mjs` |
| `test/runPhase5bReconciliation.mergesSection.test.mjs` | `test/phaseDrivers/runPhase5bReconciliation.mergesSection.test.mjs` |
| `test/runPhase5bReconciliation.noAudit.test.mjs` | `test/phaseDrivers/runPhase5bReconciliation.noAudit.test.mjs` |
| `test/runPhaseCli.smoke.test.mjs` | `test/phaseDrivers/runPhaseCli.smoke.test.mjs` |
| `test/runPhaseConfluenceUrl.test.mjs` | `test/phaseDrivers/runPhaseConfluenceUrl.test.mjs` |
| `test/spawnAgents.test.mjs` | `test/phaseDrivers/spawnAgents.test.mjs` |

### promptDrafting

| current lib path | proposed lib path |
|---|---|
| `lib/compressEngine.mjs` | `lib/promptDrafting/compressEngine.mjs` |
| `lib/designVocabulary.mjs` | `lib/promptDrafting/designVocabulary.mjs` |
| `lib/draftScenarioEntries.mjs` | `lib/promptDrafting/draftScenarioEntries.mjs` |
| `lib/exhaustiveDraftEnv.mjs` | `lib/promptDrafting/exhaustiveDraftEnv.mjs` |
| `lib/phase4aBreakdown.mjs` | `lib/promptDrafting/phase4aBreakdown.mjs` |
| `lib/phase4aShards.mjs` | `lib/promptDrafting/phase4aShards.mjs` |
| `lib/priorityBudget.mjs` | `lib/promptDrafting/priorityBudget.mjs` |
| `lib/promptBuilders.mjs` | `lib/promptDrafting/promptBuilders.mjs` |

| current test path | proposed test path |
|---|---|
| `test/compressEngine.test.mjs` | `test/promptDrafting/compressEngine.test.mjs` |
| `test/designVocabulary.test.mjs` | `test/promptDrafting/designVocabulary.test.mjs` |
| `test/draftScenarioEntries.test.mjs` | `test/promptDrafting/draftScenarioEntries.test.mjs` |
| `test/exhaustiveDraftEnv.test.mjs` | `test/promptDrafting/exhaustiveDraftEnv.test.mjs` |
| `test/phase4aBreakdown.test.mjs` | `test/promptDrafting/phase4aBreakdown.test.mjs` |
| `test/phase4aExhaustive.test.mjs` | `test/promptDrafting/phase4aExhaustive.test.mjs` |
| `test/phase4aSections.test.mjs` | `test/promptDrafting/phase4aSections.test.mjs` |
| `test/phase4aShards.test.mjs` | `test/promptDrafting/phase4aShards.test.mjs` |
| `test/phase4bExhaustive.test.mjs` | `test/promptDrafting/phase4bExhaustive.test.mjs` |
| `test/priorityBudget.test.mjs` | `test/promptDrafting/priorityBudget.test.mjs` |
| `test/priorityBudget.validator.test.mjs` | `test/promptDrafting/priorityBudget.validator.test.mjs` |
| `test/promptBuilders.acExtraction.test.mjs` | `test/promptDrafting/promptBuilders.acExtraction.test.mjs` |
| `test/promptBuilders.authoringGuards.test.mjs` | `test/promptDrafting/promptBuilders.authoringGuards.test.mjs` |
| `test/promptBuilders.confluenceDesignContracts.test.mjs` | `test/promptDrafting/promptBuilders.confluenceDesignContracts.test.mjs` |
| `test/promptBuilders.figmaGestures.test.mjs` | `test/promptDrafting/promptBuilders.figmaGestures.test.mjs` |
| `test/promptBuilders.figmaSentinel.test.mjs` | `test/promptDrafting/promptBuilders.figmaSentinel.test.mjs` |
| `test/promptBuilders.test.mjs` | `test/promptDrafting/promptBuilders.test.mjs` |
| `test/qaCompressAgent.test.mjs` | `test/promptDrafting/qaCompressAgent.test.mjs` |

### qaPlanGrammar

| current lib path | proposed lib path |
|---|---|
| `lib/advisoryStatusGrammar.mjs` | `lib/qaPlanGrammar/advisoryStatusGrammar.mjs` |
| `lib/preRequisitesValidator.mjs` | `lib/qaPlanGrammar/preRequisitesValidator.mjs` |
| `lib/qaPlanBulletGrammar.mjs` | `lib/qaPlanGrammar/qaPlanBulletGrammar.mjs` |
| `lib/qaPlanSectionGrammar.mjs` | `lib/qaPlanGrammar/qaPlanSectionGrammar.mjs` |
| `lib/qaPlanTableGrammar.mjs` | `lib/qaPlanGrammar/qaPlanTableGrammar.mjs` |
| `lib/qaPlanTextMatching.mjs` | `lib/qaPlanGrammar/qaPlanTextMatching.mjs` |
| `lib/regexEscape.mjs` | `lib/qaPlanGrammar/regexEscape.mjs` |
| `lib/stripDeadFixtures.mjs` | `lib/qaPlanGrammar/stripDeadFixtures.mjs` |

| current test path | proposed test path |
|---|---|
| `test/advisoryStatusGrammar.test.mjs` | `test/qaPlanGrammar/advisoryStatusGrammar.test.mjs` |
| `test/preRequisitesValidator.test.mjs` | `test/qaPlanGrammar/preRequisitesValidator.test.mjs` |
| `test/qaPlanGrammar.test.mjs` | `test/qaPlanGrammar/qaPlanGrammar.test.mjs` |
| `test/regexEscape.test.mjs` | `test/qaPlanGrammar/regexEscape.test.mjs` |
| `test/stripDeadFixtures.test.mjs` | `test/qaPlanGrammar/stripDeadFixtures.test.mjs` |

### reviewContracts

| current lib path | proposed lib path |
|---|---|
| `lib/acceptanceCriteriaAuditContract.mjs` | `lib/reviewContracts/acceptanceCriteriaAuditContract.mjs` |
| `lib/checkpointAuditContract.mjs` | `lib/reviewContracts/checkpointAuditContract.mjs` |
| `lib/checkpointDeltaContract.mjs` | `lib/reviewContracts/checkpointDeltaContract.mjs` |
| `lib/executableStepsContract.mjs` | `lib/reviewContracts/executableStepsContract.mjs` |
| `lib/executableStepsWordingLint.mjs` | `lib/reviewContracts/executableStepsWordingLint.mjs` |
| `lib/executableStepsWordingLists.mjs` | `lib/reviewContracts/executableStepsWordingLists.mjs` |
| `lib/gestureShorthandLint.mjs` | `lib/reviewContracts/gestureShorthandLint.mjs` |
| `lib/journeySync.mjs` | `lib/reviewContracts/journeySync.mjs` |
| `lib/journeySynthesisContract.mjs` | `lib/reviewContracts/journeySynthesisContract.mjs` |
| `lib/phase5aAcceptanceGateContract.mjs` | `lib/reviewContracts/phase5aAcceptanceGateContract.mjs` |
| `lib/priorKnowledgeConsumptionContract.mjs` | `lib/reviewContracts/priorKnowledgeConsumptionContract.mjs` |
| `lib/qaPlanValidators.mjs` | `lib/reviewContracts/qaPlanValidators.mjs` |
| `lib/qualityDeltaContract.mjs` | `lib/reviewContracts/qualityDeltaContract.mjs` |
| `lib/reviewDeltaContract.mjs` | `lib/reviewContracts/reviewDeltaContract.mjs` |
| `lib/scenarioGranularityContract.mjs` | `lib/reviewContracts/scenarioGranularityContract.mjs` |
| `lib/sectionReviewChecklistContract.mjs` | `lib/reviewContracts/sectionReviewChecklistContract.mjs` |
| `lib/sourceAccountingContract.mjs` | `lib/reviewContracts/sourceAccountingContract.mjs` |
| `lib/standardQaChecklistContract.mjs` | `lib/reviewContracts/standardQaChecklistContract.mjs` |
| `lib/validatorLabels.mjs` | `lib/reviewContracts/validatorLabels.mjs` |

| current test path | proposed test path |
|---|---|
| `test/acceptanceCriteriaAuditContract.test.mjs` | `test/reviewContracts/acceptanceCriteriaAuditContract.test.mjs` |
| `test/checkpointContract.test.mjs` | `test/reviewContracts/checkpointContract.test.mjs` |
| `test/executableStepsContract.test.mjs` | `test/reviewContracts/executableStepsContract.test.mjs` |
| `test/executableStepsWording.test.mjs` | `test/reviewContracts/executableStepsWording.test.mjs` |
| `test/gestureShorthandLint.test.mjs` | `test/reviewContracts/gestureShorthandLint.test.mjs` |
| `test/journeySync.test.mjs` | `test/reviewContracts/journeySync.test.mjs` |
| `test/journeySynthesisContract.test.mjs` | `test/reviewContracts/journeySynthesisContract.test.mjs` |
| `test/phase5aAcceptanceGateContract.test.mjs` | `test/reviewContracts/phase5aAcceptanceGateContract.test.mjs` |
| `test/priorKnowledgeConsumptionContract.test.mjs` | `test/reviewContracts/priorKnowledgeConsumptionContract.test.mjs` |
| `test/qaPlanValidators.acCoverageGate.test.mjs` | `test/reviewContracts/qaPlanValidators.acCoverageGate.test.mjs` |
| `test/qaPlanValidators.completenessLensAudit.test.mjs` | `test/reviewContracts/qaPlanValidators.completenessLensAudit.test.mjs` |
| `test/qaPlanValidators.fixtureNameAllowlist.test.mjs` | `test/reviewContracts/qaPlanValidators.fixtureNameAllowlist.test.mjs` |
| `test/qaPlanValidators.journeyGroupedErrors.test.mjs` | `test/reviewContracts/qaPlanValidators.journeyGroupedErrors.test.mjs` |
| `test/qaPlanValidators.lintGestureShorthand.test.mjs` | `test/reviewContracts/qaPlanValidators.lintGestureShorthand.test.mjs` |
| `test/qaPlanValidators.mergeAware.test.mjs` | `test/reviewContracts/qaPlanValidators.mergeAware.test.mjs` |
| `test/qaPlanValidators.phase5aRubric.test.mjs` | `test/reviewContracts/qaPlanValidators.phase5aRubric.test.mjs` |
| `test/qaPlanValidators.priorKnowledgeApplied.test.mjs` | `test/reviewContracts/qaPlanValidators.priorKnowledgeApplied.test.mjs` |
| `test/qaPlanValidators.stripSelfCheck.test.mjs` | `test/reviewContracts/qaPlanValidators.stripSelfCheck.test.mjs` |
| `test/qaPlanValidators.test.mjs` | `test/reviewContracts/qaPlanValidators.test.mjs` |
| `test/qualityDeltaContract.test.mjs` | `test/reviewContracts/qualityDeltaContract.test.mjs` |
| `test/reviewDeltaContract.test.mjs` | `test/reviewContracts/reviewDeltaContract.test.mjs` |
| `test/scenarioGranularityContract.test.mjs` | `test/reviewContracts/scenarioGranularityContract.test.mjs` |
| `test/sectionReviewChecklistContract.test.mjs` | `test/reviewContracts/sectionReviewChecklistContract.test.mjs` |
| `test/sourceAccountingContract.test.mjs` | `test/reviewContracts/sourceAccountingContract.test.mjs` |
| `test/subcategoryCohesionAndStandardChecklist.test.mjs` | `test/reviewContracts/subcategoryCohesionAndStandardChecklist.test.mjs` |

### runtimeSetup

| current lib path | proposed lib path |
|---|---|
| `lib/repoRootDiscovery.mjs` | `lib/runtimeSetup/repoRootDiscovery.mjs` |
| `lib/runtimeEnv.mjs` | `lib/runtimeSetup/runtimeEnv.mjs` |
| `lib/runtimeSetupReport.mjs` | `lib/runtimeSetup/runtimeSetupReport.mjs` |
| `lib/sourceCommandRegistry.mjs` | `lib/runtimeSetup/sourceCommandRegistry.mjs` |

| current test path | proposed test path |
|---|---|
| `test/runtimeEnv.test.mjs` | `test/runtimeSetup/runtimeEnv.test.mjs` |
| `test/runtimeEnv.xf.test.mjs` | `test/runtimeSetup/runtimeEnv.xf.test.mjs` |

### scenarioOps

| current lib path | proposed lib path |
|---|---|
| `lib/duplicateGate.mjs` | `lib/scenarioOps/duplicateGate.mjs` |
| `lib/scenarioBlockEngine.mjs` | `lib/scenarioOps/scenarioBlockEngine.mjs` |
| `lib/scenarioEquivalence.mjs` | `lib/scenarioOps/scenarioEquivalence.mjs` |

| current test path | proposed test path |
|---|---|
| `test/duplicateGate.test.mjs` | `test/scenarioOps/duplicateGate.test.mjs` |
| `test/phase5aDuplicateCap.test.mjs` | `test/scenarioOps/phase5aDuplicateCap.test.mjs` |
| `test/scenarioBlockEngine.test.mjs` | `test/scenarioOps/scenarioBlockEngine.test.mjs` |
| `test/scenarioEquivalence.test.mjs` | `test/scenarioOps/scenarioEquivalence.test.mjs` |

### spine

| current lib path | proposed lib path |
|---|---|
| `lib/coverageSpine.mjs` | `lib/spine/coverageSpine.mjs` |
| `lib/finalizeSpineContract.mjs` | `lib/spine/finalizeSpineContract.mjs` |
| `lib/siblingSpineGate.mjs` | `lib/spine/siblingSpineGate.mjs` |
| `lib/spineCompletenessContract.mjs` | `lib/spine/spineCompletenessContract.mjs` |
| `lib/spineCoveragePreservation.mjs` | `lib/spine/spineCoveragePreservation.mjs` |
| `lib/spineCoverageValidator.mjs` | `lib/spine/spineCoverageValidator.mjs` |
| `lib/spinePendingReviewStamp.mjs` | `lib/spine/spinePendingReviewStamp.mjs` |
| `lib/spineResolverInputs.mjs` | `lib/spine/spineResolverInputs.mjs` |
| `lib/spineResolverPromptBlocks.mjs` | `lib/spine/spineResolverPromptBlocks.mjs` |
| `lib/spineShapeValidator.mjs` | `lib/spine/spineShapeValidator.mjs` |
| `lib/spineSourceAccounting.mjs` | `lib/spine/spineSourceAccounting.mjs` |
| `lib/spineTaxonomyCoverage.mjs` | `lib/spine/spineTaxonomyCoverage.mjs` |
| `lib/spineValueNormalizers.mjs` | `lib/spine/spineValueNormalizers.mjs` |
| `lib/spineValueTransforms.mjs` | `lib/spine/spineValueTransforms.mjs` |

| current test path | proposed test path |
|---|---|
| `test/coverageSpine.test.mjs` | `test/spine/coverageSpine.test.mjs` |
| `test/finalizeSpineContract.test.mjs` | `test/spine/finalizeSpineContract.test.mjs` |
| `test/siblingSpineGate.test.mjs` | `test/spine/siblingSpineGate.test.mjs` |
| `test/spineCompletenessContract.test.mjs` | `test/spine/spineCompletenessContract.test.mjs` |
| `test/spineContractInputs.test.mjs` | `test/spine/spineContractInputs.test.mjs` |
| `test/spineCoverage.fixture.test.mjs` | `test/spine/spineCoverage.fixture.test.mjs` |
| `test/spineCoveragePreservation.test.mjs` | `test/spine/spineCoveragePreservation.test.mjs` |
| `test/spineCoverageValidator.test.mjs` | `test/spine/spineCoverageValidator.test.mjs` |
| `test/spinePendingReviewStamp.test.mjs` | `test/spine/spinePendingReviewStamp.test.mjs` |
| `test/spineResolverAgent.test.mjs` | `test/spine/spineResolverAgent.test.mjs` |
| `test/spineResolverAgentContract.test.mjs` | `test/spine/spineResolverAgentContract.test.mjs` |
| `test/spineResolverInputs.test.mjs` | `test/spine/spineResolverInputs.test.mjs` |
| `test/spineResolverPromptBlocks.test.mjs` | `test/spine/spineResolverPromptBlocks.test.mjs` |
| `test/spineSourceAccounting.test.mjs` | `test/spine/spineSourceAccounting.test.mjs` |
| `test/spineTaxonomyCoverage.test.mjs` | `test/spine/spineTaxonomyCoverage.test.mjs` |
| `test/spineToLedger.test.mjs` | `test/spine/spineToLedger.test.mjs` |
| `test/spineValueTransforms.test.mjs` | `test/spine/spineValueTransforms.test.mjs` |
| `test/validateSpineShape.test.mjs` | `test/spine/validateSpineShape.test.mjs` |

### uxEvidence

| current lib path | proposed lib path |
|---|---|
| `lib/captureArrivalRecognizer.mjs` | `lib/uxEvidence/captureArrivalRecognizer.mjs` |
| `lib/refineUxGate.mjs` | `lib/uxEvidence/refineUxGate.mjs` |
| `lib/uxAccessProbe.mjs` | `lib/uxEvidence/uxAccessProbe.mjs` |
| `lib/uxEvidenceSentinel.mjs` | `lib/uxEvidence/uxEvidenceSentinel.mjs` |
| `lib/uxPreflight.mjs` | `lib/uxEvidence/uxPreflight.mjs` |
| `lib/uxPreflightHalt.mjs` | `lib/uxEvidence/uxPreflightHalt.mjs` |

| current test path | proposed test path |
|---|---|
| `test/captureArrivalRecognizer.test.mjs` | `test/uxEvidence/captureArrivalRecognizer.test.mjs` |
| `test/noSilentFigmaDegrade.test.mjs` | `test/uxEvidence/noSilentFigmaDegrade.test.mjs` |
| `test/refineUxGate.test.mjs` | `test/uxEvidence/refineUxGate.test.mjs` |
| `test/uxAccessProbe.test.mjs` | `test/uxEvidence/uxAccessProbe.test.mjs` |
| `test/uxPreflight.test.mjs` | `test/uxEvidence/uxPreflight.test.mjs` |
| `test/uxPreflightHalt.test.mjs` | `test/uxEvidence/uxPreflightHalt.test.mjs` |

### workflowState

| current lib path | proposed lib path |
|---|---|
| `lib/draftDiscovery.mjs` | `lib/workflowState/draftDiscovery.mjs` |
| `lib/phaseLifecycle.mjs` | `lib/workflowState/phaseLifecycle.mjs` |
| `lib/phaseOrder.mjs` | `lib/workflowState/phaseOrder.mjs` |
| `lib/requestModel.mjs` | `lib/workflowState/requestModel.mjs` |
| `lib/requestRequirementBuilders.mjs` | `lib/workflowState/requestRequirementBuilders.mjs` |
| `lib/requestRequirements.mjs` | `lib/workflowState/requestRequirements.mjs` |
| `lib/runStateIO.mjs` | `lib/workflowState/runStateIO.mjs` |
| `lib/runtimeInputNormalization.mjs` | `lib/workflowState/runtimeInputNormalization.mjs` |
| `lib/workflowState.mjs` | `lib/workflowState/workflowState.mjs` |
| `lib/workflowStateDefaults.mjs` | `lib/workflowState/workflowStateDefaults.mjs` |

| current test path | proposed test path |
|---|---|
| `test/bypassAuditLog.test.mjs` | `test/workflowState/bypassAuditLog.test.mjs` |
| `test/phase4cRoundRegistries.test.mjs` | `test/workflowState/phase4cRoundRegistries.test.mjs` |
| `test/phase4cWiring.test.mjs` | `test/workflowState/phase4cWiring.test.mjs` |
| `test/phaseLifecycle.test.mjs` | `test/workflowState/phaseLifecycle.test.mjs` |
| `test/phaseOrderContract.test.mjs` | `test/workflowState/phaseOrderContract.test.mjs` |
| `test/resumeLoop.test.mjs` | `test/workflowState/resumeLoop.test.mjs` |
| `test/runShLifecycle.test.mjs` | `test/workflowState/runShLifecycle.test.mjs` |
| `test/workflowState.stateRoundTrip.test.mjs` | `test/workflowState/workflowState.stateRoundTrip.test.mjs` |
| `test/workflowState.test.mjs` | `test/workflowState/workflowState.test.mjs` |

### xfAudit

| current lib path | proposed lib path |
|---|---|
| `lib/buildXfAuditorInputs.mjs` | `lib/xfAudit/buildXfAuditorInputs.mjs` |
| `lib/buildXfAuditorPrompt.mjs` | `lib/xfAudit/buildXfAuditorPrompt.mjs` |
| `lib/featureKeywordBag.mjs` | `lib/xfAudit/featureKeywordBag.mjs` |
| `lib/mergeXfInjections.mjs` | `lib/xfAudit/mergeXfInjections.mjs` |
| `lib/renderXfAuditTable.mjs` | `lib/xfAudit/renderXfAuditTable.mjs` |
| `lib/reservoirPartition.mjs` | `lib/xfAudit/reservoirPartition.mjs` |
| `lib/xfAuditEnv.mjs` | `lib/xfAudit/xfAuditEnv.mjs` |
| `lib/xfAuditTransformer.mjs` | `lib/xfAudit/xfAuditTransformer.mjs` |
| `lib/xfInvariants.mjs` | `lib/xfAudit/xfInvariants.mjs` |
| `lib/xfReconciliation.mjs` | `lib/xfAudit/xfReconciliation.mjs` |
| `lib/xfReservoirCategorize.mjs` | `lib/xfAudit/xfReservoirCategorize.mjs` |

| current test path | proposed test path |
|---|---|
| `test/buildXfAuditorInputs.test.mjs` | `test/xfAudit/buildXfAuditorInputs.test.mjs` |
| `test/buildXfAuditorPrompt.test.mjs` | `test/xfAudit/buildXfAuditorPrompt.test.mjs` |
| `test/countVerdictDrift.test.mjs` | `test/xfAudit/countVerdictDrift.test.mjs` |
| `test/featureKeywordBag.hygiene.test.mjs` | `test/xfAudit/featureKeywordBag.hygiene.test.mjs` |
| `test/featureKeywordBag.test.mjs` | `test/xfAudit/featureKeywordBag.test.mjs` |
| `test/parseExplicitExclusions.test.mjs` | `test/xfAudit/parseExplicitExclusions.test.mjs` |
| `test/parseRemovedInjectionsHints.test.mjs` | `test/xfAudit/parseRemovedInjectionsHints.test.mjs` |
| `test/reservoirPartition.test.mjs` | `test/xfAudit/reservoirPartition.test.mjs` |
| `test/summarizeAudit.overridden.test.mjs` | `test/xfAudit/summarizeAudit.overridden.test.mjs` |
| `test/xfAuditEnv.test.mjs` | `test/xfAudit/xfAuditEnv.test.mjs` |
| `test/xfAuditFeedbackEmitter.test.mjs` | `test/xfAudit/xfAuditFeedbackEmitter.test.mjs` |
| `test/xfAuditSummary.test.mjs` | `test/xfAudit/xfAuditSummary.test.mjs` |
| `test/xfAuditTransformer.crossCut.test.mjs` | `test/xfAudit/xfAuditTransformer.crossCut.test.mjs` |
| `test/xfAuditTransformer.merge.test.mjs` | `test/xfAudit/xfAuditTransformer.merge.test.mjs` |
| `test/xfAuditTransformer.overridden.test.mjs` | `test/xfAudit/xfAuditTransformer.overridden.test.mjs` |
| `test/xfAuditTransformer.schema.test.mjs` | `test/xfAudit/xfAuditTransformer.schema.test.mjs` |
| `test/xfAuditTransformer.table.test.mjs` | `test/xfAudit/xfAuditTransformer.table.test.mjs` |
| `test/xfInvariants.test.mjs` | `test/xfAudit/xfInvariants.test.mjs` |
| `test/xfReconciliation.empty.test.mjs` | `test/xfAudit/xfReconciliation.empty.test.mjs` |
| `test/xfReconciliation.flip.test.mjs` | `test/xfAudit/xfReconciliation.flip.test.mjs` |
| `test/xfReconciliation.idempotent.test.mjs` | `test/xfAudit/xfReconciliation.idempotent.test.mjs` |
| `test/xfReconciliation.reviewerNote.test.mjs` | `test/xfAudit/xfReconciliation.reviewerNote.test.mjs` |
| `test/xfReconciliation.tagCount.test.mjs` | `test/xfAudit/xfReconciliation.tagCount.test.mjs` |
| `test/xfReservoirCategorize.test.mjs` | `test/xfAudit/xfReservoirCategorize.test.mjs` |

### xmind

| current lib path | proposed lib path |
|---|---|
| `lib/xmindExporter.mjs` | `lib/xmind/xmindExporter.mjs` |
| `lib/xmindmarkConverter.mjs` | `lib/xmind/xmindmarkConverter.mjs` |
| `lib/xmindmarkLineRules.mjs` | `lib/xmind/xmindmarkLineRules.mjs` |

| current test path | proposed test path |
|---|---|
| `test/xmindExporter.test.mjs` | `test/xmind/xmindExporter.test.mjs` |
| `test/xmindmarkConverter.golden.test.mjs` | `test/xmind/xmindmarkConverter.golden.test.mjs` |
| `test/xmindmarkConverter.test.mjs` | `test/xmind/xmindmarkConverter.test.mjs` |
| `test/xmindmarkLineRules.test.mjs` | `test/xmind/xmindmarkLineRules.test.mjs` |

### phaseDescriptions (pre-existing subdirectory — respected, not reinvented)

| current lib path | proposed lib path |
|---|---|
| `lib/phaseDescriptions/index.mjs` | `lib/phaseDescriptions/index.mjs` (unchanged) |
| `lib/phaseDescriptions/iteratesGrammar.mjs` | `lib/phaseDescriptions/iteratesGrammar.mjs` (unchanged) |
| `lib/phaseDescriptions/phase3.mjs` | `lib/phaseDescriptions/phase3.mjs` (unchanged) |
| `lib/phaseDescriptions/phase4a.mjs` | `lib/phaseDescriptions/phase4a.mjs` (unchanged) |
| `lib/phaseDescriptions/phase4aEvidenceSections.mjs` | `lib/phaseDescriptions/phase4aEvidenceSections.mjs` (unchanged) |
| `lib/phaseDescriptions/phase4aExhaustive.mjs` | `lib/phaseDescriptions/phase4aExhaustive.mjs` (unchanged) |
| `lib/phaseDescriptions/phase4aScenarioSections.mjs` | `lib/phaseDescriptions/phase4aScenarioSections.mjs` (unchanged) |
| `lib/phaseDescriptions/phase4b.mjs` | `lib/phaseDescriptions/phase4b.mjs` (unchanged) |
| `lib/phaseDescriptions/phase4bExhaustive.mjs` | `lib/phaseDescriptions/phase4bExhaustive.mjs` (unchanged) |
| `lib/phaseDescriptions/phase5a.mjs` | `lib/phaseDescriptions/phase5a.mjs` (unchanged) |
| `lib/phaseDescriptions/phase5b.mjs` | `lib/phaseDescriptions/phase5b.mjs` (unchanged) |
| `lib/phaseDescriptions/phase6.mjs` | `lib/phaseDescriptions/phase6.mjs` (unchanged) |

| current test path | proposed test path |
|---|---|
| `test/phase4Contract.matrix.test.mjs` | `test/phaseDescriptions/phase4Contract.matrix.test.mjs` |
| `test/phaseDescriptions.byteIdentical.test.mjs` | `test/phaseDescriptions/phaseDescriptions.byteIdentical.test.mjs` |
| `test/phaseDescriptions.phase3AcTraceability.test.mjs` | `test/phaseDescriptions/phaseDescriptions.phase3AcTraceability.test.mjs` |
| `test/phaseDescriptions.phase4a.acAndGesture.test.mjs` | `test/phaseDescriptions/phaseDescriptions.phase4a.acAndGesture.test.mjs` |
| `test/phaseDescriptions.phase4a.pendingReview.test.mjs` | `test/phaseDescriptions/phaseDescriptions.phase4a.pendingReview.test.mjs` |
| `test/phaseDescriptions.phase5aDuplicateGate.test.mjs` | `test/phaseDescriptions/phaseDescriptions.phase5aDuplicateGate.test.mjs` |
| `test/phaseDescriptions.phase5aLensEnumeration.test.mjs` | `test/phaseDescriptions/phaseDescriptions.phase5aLensEnumeration.test.mjs` |
| `test/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap` | `test/phaseDescriptions/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap` |

### sibling (pre-existing subdirectory — respected, not reinvented)

| current lib path | proposed lib path |
|---|---|
| `lib/sibling/attachmentHydration.mjs` | `lib/sibling/attachmentHydration.mjs` (unchanged) |
| `lib/sibling/candidateDiscovery.mjs` | `lib/sibling/candidateDiscovery.mjs` (unchanged) |
| `lib/sibling/canonicalJson.mjs` | `lib/sibling/canonicalJson.mjs` (unchanged) |
| `lib/sibling/confluenceDeps.mjs` | `lib/sibling/confluenceDeps.mjs` (unchanged) |
| `lib/sibling/evaluate.mjs` | `lib/sibling/evaluate.mjs` (unchanged) |
| `lib/sibling/evaluateCaseValidation.mjs` | `lib/sibling/evaluateCaseValidation.mjs` (unchanged) |
| `lib/sibling/evaluateGates.mjs` | `lib/sibling/evaluateGates.mjs` (unchanged) |
| `lib/sibling/evaluateMetrics.mjs` | `lib/sibling/evaluateMetrics.mjs` (unchanged) |
| `lib/sibling/hydrate.mjs` | `lib/sibling/hydrate.mjs` (unchanged) |
| `lib/sibling/jiraArtifactParse.mjs` | `lib/sibling/jiraArtifactParse.mjs` (unchanged) |
| `lib/sibling/legacyBaseline.mjs` | `lib/sibling/legacyBaseline.mjs` (unchanged) |
| `lib/sibling/manifest.mjs` | `lib/sibling/manifest.mjs` (unchanged) |
| `lib/sibling/manifestRows.mjs` | `lib/sibling/manifestRows.mjs` (unchanged) |
| `lib/sibling/metadataNormalize.mjs` | `lib/sibling/metadataNormalize.mjs` (unchanged) |
| `lib/sibling/profile.mjs` | `lib/sibling/profile.mjs` (unchanged) |
| `lib/sibling/provenance.mjs` | `lib/sibling/provenance.mjs` (unchanged) |
| `lib/sibling/ranker.mjs` | `lib/sibling/ranker.mjs` (unchanged) |
| `lib/sibling/rankerConfig.mjs` | `lib/sibling/rankerConfig.mjs` (unchanged) |
| `lib/sibling/retrieve.mjs` | `lib/sibling/retrieve.mjs` (unchanged) |
| `lib/sibling/retrievePipeline.mjs` | `lib/sibling/retrievePipeline.mjs` (unchanged) |
| `lib/sibling/retrieveSummary.mjs` | `lib/sibling/retrieveSummary.mjs` (unchanged) |
| `lib/sibling/stageScoring.mjs` | `lib/sibling/stageScoring.mjs` (unchanged) |
| `lib/sibling/tokenMatching.mjs` | `lib/sibling/tokenMatching.mjs` (unchanged) |
| `lib/sibling/tokenize.mjs` | `lib/sibling/tokenize.mjs` (unchanged) |
| `lib/sibling/xmindArchive.mjs` | `lib/sibling/xmindArchive.mjs` (unchanged) |
| `lib/sibling/xmindConvert.mjs` | `lib/sibling/xmindConvert.mjs` (unchanged) |
| `lib/sibling/xmindConvertWorker.mjs` | `lib/sibling/xmindConvertWorker.mjs` (unchanged) |

| current test path | proposed test path |
|---|---|
| `test/sibling/attachmentHydration.test.mjs` | `test/sibling/attachmentHydration.test.mjs` (unchanged) |
| `test/sibling/candidateDiscovery.test.mjs` | `test/sibling/candidateDiscovery.test.mjs` (unchanged) |
| `test/sibling/canonicalJson.test.mjs` | `test/sibling/canonicalJson.test.mjs` (unchanged) |
| `test/sibling/confluenceDeps.test.mjs` | `test/sibling/confluenceDeps.test.mjs` (unchanged) |
| `test/sibling/evaluate.integration.test.mjs` | `test/sibling/evaluate.integration.test.mjs` (unchanged) |
| `test/sibling/evaluate.test.mjs` | `test/sibling/evaluate.test.mjs` (unchanged) |
| `test/sibling/fixtures/xmindTestHelpers.mjs` | `test/sibling/fixtures/xmindTestHelpers.mjs` (unchanged) |
| `test/sibling/hydrate.test.mjs` | `test/sibling/hydrate.test.mjs` (unchanged) |
| `test/sibling/jiraArtifactParse.test.mjs` | `test/sibling/jiraArtifactParse.test.mjs` (unchanged) |
| `test/sibling/legacyBaseline.test.mjs` | `test/sibling/legacyBaseline.test.mjs` (unchanged) |
| `test/sibling/manifest.test.mjs` | `test/sibling/manifest.test.mjs` (unchanged) |
| `test/sibling/metadataNormalize.test.mjs` | `test/sibling/metadataNormalize.test.mjs` (unchanged) |
| `test/sibling/profile.test.mjs` | `test/sibling/profile.test.mjs` (unchanged) |
| `test/sibling/provenance.test.mjs` | `test/sibling/provenance.test.mjs` (unchanged) |
| `test/sibling/provenanceGate.test.mjs` | `test/sibling/provenanceGate.test.mjs` (unchanged) |
| `test/sibling/ranker.test.mjs` | `test/sibling/ranker.test.mjs` (unchanged) |
| `test/sibling/retrieve.test.mjs` | `test/sibling/retrieve.test.mjs` (unchanged) |
| `test/sibling/stageScoring.test.mjs` | `test/sibling/stageScoring.test.mjs` (unchanged) |
| `test/sibling/staleCacheGate.test.mjs` | `test/sibling/staleCacheGate.test.mjs` (unchanged) |
| `test/sibling/tokenMatching.test.mjs` | `test/sibling/tokenMatching.test.mjs` (unchanged) |
| `test/sibling/tokenize.test.mjs` | `test/sibling/tokenize.test.mjs` (unchanged) |
| `test/sibling/xmindArchive.test.mjs` | `test/sibling/xmindArchive.test.mjs` (unchanged) |
| `test/sibling/xmindConvert.test.mjs` | `test/sibling/xmindConvert.test.mjs` (unchanged) |

### skillGovernance (test-only domain — no lib/ source; see Judgement calls)

No lib files (these tests pin SKILL.md/ADR/config invariants, not a production module).

| current test path | proposed test path |
|---|---|
| `test/activeDocsContract.test.mjs` | `test/skillGovernance/activeDocsContract.test.mjs` |
| `test/activeSourceContract.test.mjs` | `test/skillGovernance/activeSourceContract.test.mjs` |
| `test/adr0021.presence.test.mjs` | `test/skillGovernance/adr0021.presence.test.mjs` |
| `test/adrAmendmentContract.test.mjs` | `test/skillGovernance/adrAmendmentContract.test.mjs` |
| `test/cliOptionParity.test.mjs` | `test/skillGovernance/cliOptionParity.test.mjs` |
| `test/featureKeyedBacklink.test.mjs` | `test/skillGovernance/featureKeyedBacklink.test.mjs` |
| `test/iteratesDocs.presence.test.mjs` | `test/skillGovernance/iteratesDocs.presence.test.mjs` |
| `test/noFeatureCoupling.guard.test.mjs` | `test/skillGovernance/noFeatureCoupling.guard.test.mjs` |
| `test/noFeatureCoupling.test.mjs` | `test/skillGovernance/noFeatureCoupling.test.mjs` |
| `test/referenceFiles.test.mjs` | `test/skillGovernance/referenceFiles.test.mjs` |
| `test/skillFrontmatterContract.test.mjs` | `test/skillGovernance/skillFrontmatterContract.test.mjs` |
| `test/skillMd.preflight.test.mjs` | `test/skillGovernance/skillMd.preflight.test.mjs` |
| `test/vitestConfigParity.test.mjs` | `test/skillGovernance/vitestConfigParity.test.mjs` |
| `test/forbidden-tokens.txt` | `test/skillGovernance/forbidden-tokens.txt` |

### Colocated lib/*.test.mjs (special handling — merge, not a plain move)

| current path | proposed disposition |
|---|---|
| `lib/promptBuilders.test.mjs` (219 lines / 16 tests) | Merge its 16 cases into `test/promptDrafting/promptBuilders.test.mjs` (the moved former `test/promptBuilders.test.mjs`, 808 lines / 61 tests), then delete the lib/ copy. One commit, separate from the mechanical move. |
| `lib/runPhase.test.mjs` (66 lines / 2 tests) | Merge its 2 cases into `test/phaseDrivers/runPhase.test.mjs` (the moved former `test/runPhase.test.mjs`, 761 lines / 36 tests), then delete the lib/ copy. |
| `lib/spawnAgents.test.mjs` (201 lines / 9 tests) | Merge its 9 cases into `test/phaseDrivers/spawnAgents.test.mjs` (the moved former `test/spawnAgents.test.mjs`, 104 lines / 7 tests), then delete the lib/ copy. |


## 3. Judgement calls

Every file below had at least two plausible homes. Each entry states the choice, the losing
alternative, and the evidence that decided it.

1. **`coverageSpine.mjs` → `spine/`, not a `coverage/` domain.** Its own header: "Pure: coverage-spine
   schema helpers (ADR 0013, CONTEXT.md 'Coverage spine')." The "coverage" in the name is the spine's
   own vocabulary, not the unrelated coverage-preservation-audit concern below.
2. **`finalizeSpineContract.mjs` → `spine/`, not `final/`.** Header: "the ONE shared finalization
   pipeline for the coverage spine, used by fresh phase 2.5 ... and --refine alike." "Finalize" here
   means "finalize the spine," not "assemble the final plan document" (that's `final/`).
3. **`siblingSpineGate.mjs` → `spine/`, not `sibling/`.** It's "Extracted from `runPhase2_5.mjs`" and
   literally named a spine gate, but it wires `lib/sibling/provenance.mjs` and
   `lib/sibling/manifest.mjs` for every decision. Reviewer alternative: fold it into `sibling/`
   instead, since its whole job is dispatching the sibling-manifest digest gate. I kept it in
   `spine/` because HANDOFF explicitly scopes `sibling/`'s extension to the sibling-*retrieval*
   engine, and this file's own name and its sole caller (`runPhase2_5.mjs`, phase-2.5 spine
   resolution) both say "spine gate."
4. **The 6 `coverage*`-prefixed contract files split away from a would-be "coverage" domain into
   `coveragePreservation/`, separate from `spine/`'s `coverageSpine.mjs`/`spineCoveragePreservation.mjs`.**
   HANDOFF's filename-prefix hypothesis lists "coverage (7)" as one domain; reading confirmed those 7
   files are actually two unrelated concerns that happen to share a word: `coverageSpine.mjs` is
   spine-domain (point 1), and the other 6
   (`coverageCompletenessLensAuditContract/Lenses`, `coverageLedger`, `coveragePreservationAudit`,
   `AuditHeader`, `Contract`) are Batch-3B splits of `qaPlanValidators.mjs`, which imports the lens
   pair directly. The naive 7-file grouping would have been wrong.
5. **`reviewContracts/` split into three domains (`reviewContracts` 19, `layeringContracts` 5,
   `coveragePreservation` 6) instead of one ~30-file domain**, even though all ~30 files originate
   from the same former `qaPlanValidators.mjs` mega-module and that file still directly imports every
   one of them. Reasoning: the 25-file guideline, and each sub-cluster is independently nameable and
   coherent (canonical-layer taxonomy vs. promotion rubric vs. coverage-preservation auditing) —
   splitting a former single file into siblings that now live in three related-but-distinct
   directories does not re-create the layer-grouping problem CLAUDE.md forbids, because each split is
   still a feature concern, not a technical tier.
6. **`regexEscape.mjs`, `qaPlanTextMatching.mjs`, `advisoryStatusGrammar.mjs` → `qaPlanGrammar/`, not
   `reviewContracts/`**, even though a majority of their *current* importers are `reviewContracts`
   files. Placed by architectural role (foundational text primitive vs. rubric consumer), consistent
   with each file's own docstring self-description ("Plan-grammar contract," "low-level pure
   text-grammar leaf"). See "Shared primitives" below — this is the same call HANDOFF itself flags as
   worth reviewing by naming these two files explicitly.
7. **`canonicalLayeringConstants.mjs` → `layeringContracts/`, not `qaPlanGrammar/`.** 10-file fan-in
   makes it look like a generic primitive, but its own header says "Final-plan-layering contract: the
   canonical top-layer taxonomy... shared by every phase4a/phase4b/final-layering/standard-checklist
   validator" — it IS a contract's shared constant, not a grammar primitive.
8. **`designVocabulary.mjs` → `promptDrafting/`, not `qaPlanGrammar/` or `reviewContracts/`.** Three
   importers split 2 (`promptBuilders.mjs`, `runPhase.mjs`) vs. 1 (`executableStepsWordingLint.mjs`,
   `reviewContracts`). Chose the majority and its primary conceptual role: extracting design tokens
   *for* draft-prompt construction.
9. **`parityMapStore.mjs` + `parityShardSchema.mjs` → folded into `capability/`**, rather than kept as
   their own 2-file "parity" domain. Majority of importers (`capabilityDiscovery.mjs`,
   `capabilityDraftPersist.mjs`, the `capability-draft-admin.mjs` entrypoint) are capability-domain;
   `decisionContext.mjs` (`featureRouting`) is the one cross-domain importer. Alternative: a
   standalone `parityMap/` domain is equally defensible given it's a self-contained persistence
   boundary with 5 dedicated test files (ADR 0025 §6) — flagging for review.
10. **`captureArrivalRecognizer.mjs` → `uxEvidence/`, not `capability/`**, despite being
    Figma-capture-adjacent. Its only import is `uxEvidenceSentinel.mjs`, and it's the recognizer half
    of the same ADR-0016 gate `uxAccessProbe.mjs`/`uxPreflight.mjs` implement.
11. **`featureKeywordBag.mjs` → `xfAudit/`, not `featureRouting/` or `capability/`**, despite the
    "feature" name. Its two importers split `capabilityDiscovery.mjs` (capability) vs.
    `buildXfAuditorInputs.mjs` (xfAudit). Decisive factor: it's the module carrying the dynamic
    `import('./runPhase.mjs')` that closes the pre-existing 8-module cycle (see "Cycle risk") as part
    of the phase-4.5 auditor-input flow — its primary functional role is building the XF auditor's
    keyword context, with capability-discovery reuse as a secondary consumer.
12. **`journeySync.mjs` + `journeySynthesisContract.mjs` → folded into `reviewContracts/`**, avoiding a
    2-file "journey" domain. `journeySync.mjs` is imported by `sourceAccountingContract.mjs`
    (already `reviewContracts`), and `journeySynthesisContract.mjs` is imported directly by
    `qaPlanValidators.mjs`.
13. **`knowledgePromoteEnv.mjs` + `wikiHelpers.mjs` kept as their own 2-file `knowledge/` domain**,
    the one case in this map that meets HANDOFF's explicit "1–2 files is a smell" threshold. Justified
    explicitly rather than folded: both are the sole point of contact with the external
    `strategy-knowledge` skill (evidenced by their doc comments — an env gate for auto-promoting
    phase-0 drafts into the wiki, and pure wiki-query-text builders), a distinct external-integration
    seam that would blur into either `workflowState` (internal task/run state) or `runtimeSetup`
    (phase-0 environment/skill-availability checks) if folded.
14. **`requestModel.mjs`, `requestRequirementBuilders.mjs`, `requestRequirements.mjs` → folded into
    `workflowState/`**, not kept as HANDOFF's prefix-hinted standalone "request (3)" domain.
    `workflowState.mjs`'s own facade docstring lists these three, alongside `workflowStateDefaults.mjs`,
    `runtimeInputNormalization.mjs`, `phaseOrder.mjs`, `draftDiscovery.mjs`, `runStateIO.mjs`, as ITS
    documented Batch-4 decomposition — the strongest evidence available (the module says so itself).
15. **`draftDiscovery.mjs` → `workflowState/`, not `promptDrafting/`**, despite `promptBuilders.mjs`
    being one of its five importers. Majority-importer evidence (`workflowState.mjs`, `runStateIO.mjs`)
    plus its own docstring: "Batch 4 extraction from `workflowState.mjs`."
16. **`priorityBudget.mjs` → `promptDrafting/`, not `final/` or `reviewContracts/`**, even though
    "Enforcement is tolerance-banded at phase 6" per its docstring. Its only two importers are
    `compressEngine.mjs` (`promptDrafting`) and `runPhase.mjs` (`phaseDrivers`); placed with the
    domain-specific consumer over the generic driver.
17. **`stripDeadFixtures.mjs` → `qaPlanGrammar/`, NOT `fixtureGeneration/`**, despite "fixture" in the
    name. It strips dead rows from a QA-plan-document's `## Pre-Requisites` *table* (a markdown-grammar
    operation); it has nothing to do with the wdio test-fixture-generation pipeline. This is exactly
    the kind of misplacement a pure filename-prefix grouping would have produced — caught only by
    reading the file.
18. **`objectsManifestEmitter.mjs` → `phaseDrivers/`**, treated as a phase-7 service analogous to
    `runPhase5bReconciliation.mjs`, rather than its own 1-file domain — even though it uniquely reaches
    across skill boundaries into `strategy-object-inventory`'s `verbs.mjs`.
19. **`subcategoryCohesionAndStandardChecklist.test.mjs` → `reviewContracts/`, not
    `layeringContracts/`.** It imports both `subcategoryCohesionContract.mjs` (`layeringContracts`)
    and `standardQaChecklistContract.mjs` (`reviewContracts`) with equal weight — a real tie, broken
    arbitrarily toward the domain of the second import. Flagging for review; the alternative
    (`layeringContracts/`) is equally defensible.
20. **`phase4cWiring.test.mjs` / `phase4cRoundRegistries.test.mjs` → `workflowState/`, not
    `promptDrafting/`.** "Phase 4c" (compress/apply-groups) has no dedicated lib module of its own;
    both tests' primary assertions are against `workflowState.mjs`'s `PHASE_ORDER`/
    `ROUND_TRACKED_PHASES` wiring, so they follow their assertion target rather than the phase number
    in their filename.
21. **`capability/` left oversized at 33 lib / 41 test files** against the "aim for 5–25" guidance,
    rather than split into e.g. `capabilityFetch` (network/adapter mechanics, ~12 files) vs.
    `capabilityDraft` (evidence/draft synthesis, ~18 files). Both halves still implement one ADR-0025
    evidence-acquisition pipeline, and the import graph doesn't cut as cleanly there as it does for the
    other splits in this map (fetch-policy files are imported by draft-side files throughout). Flagging
    the fetch/draft split as a reviewable alternative rather than committing to it.
22. **`skillGovernance/` created as a 13-file test-only domain with zero lib files**, rather than
    distributing its members across domains by superficial name association (e.g.
    `adr0021.presence.test.mjs` could misleadingly suggest an "adr" domain that doesn't exist). All 13
    pin SKILL.md/ADR/config invariants rather than testing a production module — grouping them together
    is the honest representation of what they are, not a junk drawer (there is no lib/ code these
    files are the "leftover" test for).

## 4. Shared primitives

These files are imported from multiple domains and needed a deliberate home rather than a
"wherever it's used most" placement. Cross-directory imports are not a problem — directories don't
gate module resolution, only humans use them to find things — so a primitive living in one domain
and consumed from three others is normal, not a smell, as long as the primitive's *own* home is
principled.

| File | Fan-in (in-graph) | Domain | Why here, not elsewhere |
| --- | ---: | --- | --- |
| `qaPlanSectionGrammar.mjs` | 25 | `qaPlanGrammar/` | The single most-imported file in the tree. It's the foundational markdown-section parser every grammar, layering, and review-contract file eventually calls through. Its role (parse structure, no verdicts) is the cleanest possible domain fit. |
| `qaPlanTableGrammar.mjs` | 14 | `qaPlanGrammar/` | Same reasoning — table-row parsing primitive, no opinion on correctness. |
| `regexEscape.mjs` | 4 (but cross-domain: `reviewContracts`, `xfAudit`, `qaPlanGrammar` all import it) | `qaPlanGrammar/` | HANDOFF names this file explicitly as an example. Its own docstring explains the intent precisely: it was "Extracted out of `mergeXfInjections.mjs` so that low-level pure text-grammar leaves (`qaPlanSectionGrammar.mjs`, `finalLayeringContract.mjs`) do not have to import a higher-level XF-merge module just to reach a generic string helper." That is a self-declared decision to be a grammar-layer primitive, not an xfAudit-domain file — so it stays with `qaPlanSectionGrammar.mjs`, its most foundational consumer, and `reviewContracts`/`xfAudit` import across the directory boundary. |
| `qaPlanTextMatching.mjs` | 6 (imported mostly by `reviewContracts` files today) | `qaPlanGrammar/` | HANDOFF's other named example. Despite most current call sites being `reviewContracts` (`phase5aAcceptanceGateContract`, `reviewDeltaContract`, `executableStepsContract`, `checkpointDeltaContract`, `advisoryStatusGrammar`), its own docstring self-identifies as "Plan-grammar contract: generic phrase/disposition/status-keyword matching," and it imports `normalizeContent` FROM `qaPlanSectionGrammar.mjs` — i.e. it is architecturally downstream of the grammar layer, not a peer of the contracts that consume it. Placed by role, not by current call-site count (see Judgement call 6). |
| `referenceHashing.mjs` | 12 | `featureRouting/` | Its own docstring: "Reference/slug primitives extracted from `featureTypeRouting.mjs`... the shared vocabulary both `declarationParser.mjs`... and `featureTypeRouting.mjs`... depend on." Reused broadly (`parityShardSchema.mjs` in `capability/`, spine files) but homed at its documented origin. |
| `spawnAgents.mjs` | 11 | `phaseDrivers/` | The `OrchestratorSpawnSignal` throw/resume protocol every phase driver, reviewer dispatch, and eval runner uses to launch a subagent. Homed with the drivers that own the dispatch lifecycle; every other domain that spawns an agent imports across the boundary. |
| `canonicalLayeringConstants.mjs` | 10 | `layeringContracts/` | Also consumed by `xfAudit` (`buildXfAuditorPrompt.mjs`, `mergeXfInjections.mjs`, `xfAuditTransformer.mjs`) for the same canonical top-layer list, but its own docstring frames it as a layering *contract's* shared constant (see Judgement call 7). |
| `runStateIO.mjs` | 12 | `workflowState/` | `loadState`/`saveState`/run-dir resolution — the I/O edge every phase driver and eval runner touches to read `task.json`. Named in `workflowState.mjs`'s own decomposition list. |

## 5. Cycle risk

The pre-existing `runPhase.mjs` ↔ `refine.mjs` cycle was located authoritatively (not estimated) by
running `graphAnalysis.mjs`'s SCC-based `findCycles` over the real import graph:

```
buildXfAuditorInputs.mjs → capabilityDiscovery.mjs → ensureCapabilityEvidence.mjs →
featureKeywordBag.mjs → refine.mjs → runPhase.mjs → runPhase2_5.mjs → runPhase4_5.mjs → (back to buildXfAuditorInputs.mjs)
```

Exactly the 8 modules HANDOFF names. The cycle is closed by one dynamic edge —
`refine.mjs` does `await import('./runPhase.mjs')` — layered on otherwise-static imports; the same
dynamic-import pattern also appears inside `featureKeywordBag.mjs` itself
(`await import('./runPhase.mjs')` to reach `resolvePreviousDraftPath`, the exact call HANDOFF's
Batch 6.0 note says must be repointed at the future `draftPathResolver.mjs` leaf).

Domain landing for the 8 cycle members under this map:

| Module | Domain |
| --- | --- |
| `buildXfAuditorInputs.mjs` | `xfAudit` |
| `featureKeywordBag.mjs` | `xfAudit` |
| `capabilityDiscovery.mjs` | `capability` |
| `ensureCapabilityEvidence.mjs` | `capability` |
| `refine.mjs` | `phaseDrivers` |
| `runPhase.mjs` | `phaseDrivers` |
| `runPhase2_5.mjs` | `phaseDrivers` |
| `runPhase4_5.mjs` | `phaseDrivers` |

The cycle spans exactly 3 domains (`xfAudit`, `capability`, `phaseDrivers`) instead of 8 separate
directories. This split is fine — directories never affect what a cycle detector sees, only file
paths change — but it has one concrete operational consequence for Batches 6.0/7/8, which is where
HANDOFF says the cycle actually gets broken: every code snippet in HANDOFF that names a bare
relative path (e.g. `./runPhase.mjs`, a new `draftPathResolver.mjs` "in the same directory") will
need its relative specifier rewritten once this restructure lands, because the cycle's members will
no longer be siblings on disk. Concretely: `featureKeywordBag.mjs` moving to `lib/xfAudit/` while
`runPhase.mjs` moves to `lib/phaseDrivers/` turns `await import('./runPhase.mjs')` into
`await import('../phaseDrivers/runPhase.mjs')` (or, once Batch 6.0's new leaf exists, the
draftPathResolver's physical home). **Recommendation: land this restructure before Batch 6.0**, not
interleaved with it, so the batch's cycle-breaking work is written once against final paths instead
of twice.

## 6. Collision check

A full-tree collision check was run programmatically over every proposed `lib/<domain>/<file>` and
`test/<domain>/<file>` path: **zero path collisions** — every proposed path is unique.

The three known `lib/*.test.mjs` files that collide **by basename** with a different-content
`test/` counterpart are handled as merges, not plain moves (full detail in the mapping table's
"Colocated lib/*.test.mjs" section):

| Basename | `lib/` version | `test/` version | Disposition |
| --- | --- | --- | --- |
| `promptBuilders.test.mjs` | 219 lines / 16 tests | 808 lines / 61 tests | Merge lib's 16 cases into the moved `test/promptDrafting/promptBuilders.test.mjs`, delete lib copy. |
| `runPhase.test.mjs` | 66 lines / 2 tests | 761 lines / 36 tests | Merge lib's 2 cases into the moved `test/phaseDrivers/runPhase.test.mjs`, delete lib copy. |
| `spawnAgents.test.mjs` | 201 lines / 9 tests | 104 lines / 7 tests | Merge lib's 9 cases into the moved `test/phaseDrivers/spawnAgents.test.mjs`, delete lib copy. |

Two more collision-*adjacent* things worth flagging even though neither is an actual path clash:

- **Near-identical names across different domains.** `coveragePreservationContract.mjs` (→
  `lib/coveragePreservation/`) and `spineCoveragePreservation.mjs` (→ `lib/spine/`) share every word,
  reordered, and implement two *different* contracts (the QA-plan-document coverage-preservation
  audit table vs. the spine's orchestrator-owned-field carry-forward leg). Verified by imports:
  `spineCoveragePreservation.mjs` is only ever imported by `finalizeSpineContract.mjs` and
  `spineCompletenessContract.mjs` (both `spine/`); `coveragePreservationContract.mjs` is only
  imported by `reviewContracts`-domain files. Once moved, they'll sit in visibly different
  directories, which actually *resolves* the current same-flat-directory confusion rather than
  creating a new one — but it's worth the reviewer double-checking no import was misattributed.
- **`lib/fixtureGeneration/` was deliberately named away from `lib/fixtures/`** specifically to avoid
  colliding with the pre-existing, unrelated `test/fixtures/` directory (vitest test-input data, kept
  unchanged — see section 7). Had the domain been named `fixtures` per the naive filename-prefix
  reading, its test mirror `test/fixtures/` would have collided with that already-occupied path.
- **`test/phaseDrivers/runPhase.mjs`** (the proxy re-export helper) and **`test/phaseDrivers/runPhase.test.mjs`**
  (the moved test file) will sit side by side in the same domain directory post-move. Different
  basenames (`runPhase.mjs` vs. `runPhase.test.mjs`), so no collision — flagged only because they're
  easy to eyeball-confuse in a file listing.

## 7. Non-`.mjs` files

Everything in `scripts/lib/` and `scripts/test/` that isn't a top-level `.mjs` production or test
file:

| current path | proposed disposition |
|---|---|
| `lib/common.sh` | Stays at `lib/common.sh`. Shell bootstrap sourced by `run.sh`/other entrypoint scripts, not a domain module — moving it into any one domain folder would misrepresent it as belonging to that domain. |
| `test/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap` | Moves to `test/phaseDescriptions/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap` (already listed in the `phaseDescriptions` mapping table above, repeated here for completeness). `vitest.config.js` sets no custom `snapshotResolver`, so vitest resolves a snapshot at `<testFileDir>/__snapshots__/<testFileBasename>.snap` by default — moving `phaseDescriptions.byteIdentical.test.mjs` without moving its `.snap` alongside it would make vitest treat the suite as snapshot-less and silently regenerate on first run, which HANDOFF's "never update a snapshot to silence drift" gotcha explicitly forbids. This is a **path** move only; the file's byte content does not change, and that must be verified (`git diff --stat` shows a rename, not a content diff) as part of the mechanical-move commit. |
| `test/fixtures/promptRunDirs.mjs`, `test/fixtures/promptRunDirs.test.mjs` | Stay under `test/fixtures/`, unchanged. Today only used by `test/promptDrafting/promptBuilders.test.mjs`, but left in the shared top-level fixtures directory (not split into a domain-scoped fixtures folder) to minimize blast radius and because `test/fixtures/` already hosts genuinely cross-domain fixture data (next row). |
| `test/fixtures/xmindmark/qa_plan_final.md`, `test/fixtures/xmindmark/qa_plan_final.xmindmark` | Stay under `test/fixtures/`, unchanged. Confirmed cross-domain: read by both `test/xmind/xmindmarkConverter.golden.test.mjs` and `test/capability/parityMapPersist.test.mjs`, so it cannot move into a single domain's folder without breaking the other. This is the reason `test/fixtures/` as a whole is treated like `test/__snapshots__/` and `test/sibling/fixtures/` — a pre-existing test-infrastructure convention, not a production-code domain, and therefore not in scope for "no generic dumping ground" (that rule targets feature/domain code, not vitest fixture-data directories). |
| `test/integration/bypassWorkflow.test.mjs` | Stays under `test/integration/`, unchanged. It imports both `qaPlanValidators.mjs` (`reviewContracts`) and `workflowState.mjs` (`workflowState`) with equal weight — a genuine cross-domain integration test that would misrepresent its scope if forced into either domain's folder. |
| `test/sibling/fixtures/xmindTestHelpers.mjs` | Stays under `test/sibling/fixtures/`, unchanged (already correctly nested under its mirrored domain). |
