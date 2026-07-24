// Phase-3 domain, extracted out of runPhase.mjs (batch-8, postValidate domain
// seam). Bundles postValidatePhase3 with its phase3-specific preparation
// helpers (preparePhase3Artifacts, isPhase3ResumeAfterDispatch) — all three
// are phase3's own logic, even though the two preparation helpers are called
// from runSpawnPhase (pre-dispatch), not from runPostValidation. Depends on
// the coverage-ledger/spine-mapping cluster (batch-8 step 7) and
// requestFulfillmentTracking (batch-8 step 4), both already physically homed.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, writeJson } from '../../../../../lib/json-io.mjs'
import { buildCoverageLedgerArtifacts, extractAnalogGateCandidates } from '../coveragePreservation/coverageLedger.mjs'
import { validatePriorKnowledgeApplied } from '../reviewContracts/priorKnowledgeConsumptionContract.mjs'
import { validateCoverageLedger } from '../reviewContracts/sourceAccountingContract.mjs'
import { computePriorityBudget } from '../promptDrafting/priorityBudget.mjs'
import { seedLedgerFromSpine, countSpineDimensionValues } from '../spine/coverageSpine.mjs'
import { planPhase4aShards } from '../promptDrafting/phase4aShardPlanning.mjs'
import { isExhaustiveMode, nextDraftingModeStamp, draftingModeContradictsEnv } from '../promptDrafting/exhaustiveDraftEnv.mjs'
import { writeArtifactLookup } from '../artifact/artifactLookup.mjs'
import { applyRequestModel } from '../workflowState/requestModel.mjs'
import { updateRequestFulfillmentForPhase } from '../workflowState/requestFulfillmentTracking.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import { assertValidation } from './validationRunner.mjs'
import { readRequiredText } from './requiredTextReader.mjs'
import { validateDeepResearchArtifacts } from './deepResearchArtifacts.mjs'
import { countLedgerRows, loadCoverageSpineOrThrow, toLedgerCandidate } from '../spine/coverageLedgerMapping.mjs'
import { assertPhase3RiskVectors } from './phase3RiskGate.mjs'

// preparePhase3Artifacts seeds the ledger with analog-gate candidates as a
// starting scaffold. In orchestrator mode (SPAWN_BRIDGE=orchestrator) runPhase
// is invoked twice per phase: once before agent dispatch (throws SPAWN_MANIFEST
// and exits) and once after the subagent wrote its output (to trigger
// post-validation). On the second invocation the subagent has already
// rewritten the ledger with the full 17-heading format (plus the 3 preserved
// legacy sections — see phase3.mjs's COVERAGE_LEDGER_SCAFFOLD) — re-seeding
// would overwrite that work. The subagent's phase3_output.md harness signal is the
// reliable marker that the dispatch already happened in this run-dir.
export async function isPhase3ResumeAfterDispatch(runDir) {
  return fileExists(join(runDir, 'phase3_output.md'))
}

export async function preparePhase3Artifacts(featureId, runDir, state) {
  const contextDir = join(runDir, 'context')
  const coverageLedgerPath = join(contextDir, `coverage_ledger_${featureId}.md`)
  const coverageLedgerJsonPath = join(contextDir, `coverage_ledger_${featureId}.json`)
  applyRequestModel(state.task, featureId)

  // Gap #1: populate analog_gate candidates from jira_related_issues_*.md if present
  let candidates = []
  const jiraRelatedPath = join(contextDir, `jira_related_issues_${featureId}.md`)
  if (await fileExists(jiraRelatedPath)) {
    const jiraRelatedContent = await readFile(jiraRelatedPath, 'utf8')
    candidates = extractAnalogGateCandidates(jiraRelatedContent)
  }

  // Task 4.6 (spec §2): coverage_spine.json rows (phase 2.5) become ledger
  // candidate rows here, so missing dimensions are visible, auditable rows
  // rather than silently absent. Absent spine (pre-Milestone-④ runs, or a
  // run with no routing evidence) -> loadCoverageSpineOrThrow returns {} ->
  // seedLedgerFromSpine adds zero rows (inert, not a failure). MALFORMED
  // spine -> throws PHASE_3_MALFORMED_SPINE (review fix) rather than
  // silently seeding zero rows, agreeing with postValidatePhase3's budget
  // read on the same failure mode — no half-seeded state.
  const spine = await loadCoverageSpineOrThrow(runDir, featureId)
  candidates = seedLedgerFromSpine(spine, candidates).map(toLedgerCandidate)

  const ledger = buildCoverageLedgerArtifacts({ featureId, candidates })
  await writeFile(coverageLedgerPath, ledger.markdown, 'utf8')
  await writeJson(coverageLedgerJsonPath, ledger.json)
}

// Extracted from postValidatePhase3 (size ratchet): the task-stamping block
// that runs AFTER every gate has passed — priority budget, drafting-mode
// stamp, and exhaustive-4a shard slugs. Mutates state.task exactly as the
// inline block did; behavior-preserving.
async function stampPhase3Task(featureId, runDir, state, content) {
  // Priority budget (spec §3): computed deterministically once the ledger is
  // finished, written to task.json, and injected into the 4a/4b prompts.
  // Enforcement is tolerance-banded at phase 6 (Task 2.3).
  const ledgerRows = countLedgerRows(content)
  const spineDimensionValues = countSpineDimensionValues(await loadCoverageSpineOrThrow(runDir, featureId))
  const priorityBudget = computePriorityBudget({ ledgerRows, spineDimensionValues })
  state.task.priority_budget = { ...priorityBudget, count_at_phase3: ledgerRows }

  // Item 003 fix round 1 (finding 1): stamp task.drafting_mode ONCE — this is "phase-4a start"
  // (phase 3 is the last thing to complete before phase 4a dispatches). An existing stamp wins
  // unconditionally; env is consulted only to seed the very first stamp. Every other
  // mode-sensitive site downstream reads this stamp, never process.env again.
  if (draftingModeContradictsEnv(state.task, process.env)) {
    console.warn(`[phase3] drafting_mode stamp ("${state.task.drafting_mode}") contradicts the current FQPO_EXHAUSTIVE_DRAFT env value — honoring the stamp for this run.`)
  }
  state.task.drafting_mode = nextDraftingModeStamp(state.task, process.env)

  // Item 003 (RD-Q3): persist the exhaustive-4a shard slugs into task so
  // resolvePhaseSpawnOutputFiles (a pure fn of task) can enumerate the per-shard
  // output files — mirroring requested_source_families. Flag-gated: flag-off leaves
  // task.json byte-identical (no phase4a_shards key).
  if (isExhaustiveMode(state.task)) {
    state.task.phase4a_shards = planPhase4aShards(content).map((s) => s.slug)
  }
}

export async function postValidatePhase3(featureId, runDir, state) {
  const ledgerPath = join(runDir, 'context', `coverage_ledger_${featureId}.md`)
  const content = await readRequiredText(ledgerPath)
  assertValidation(validateCoverageLedger(content), 'coverage ledger')
  // Fix 2 gate: every wiki article retrieved in Phase 0 must be dispositioned
  // in the ledger's `## Prior Knowledge Applied` section. Inert when none were
  // retrieved (empty slug list).
  const wikiSlugs = Array.isArray(state.run?.wiki_knowledge_slugs) ? state.run.wiki_knowledge_slugs : []
  assertValidation(validatePriorKnowledgeApplied(content, wikiSlugs), 'prior knowledge applied')
  // Task 3 risk gate (blocking): risk_vectors[] in the ledger JSON must align with
  // the Markdown risk sections and resolve against the run's frozen evidence
  // inventory; live github traceability change rows make it mandatory. Legacy runs
  // (no risk machinery, no change rows) pass through untouched.
  await assertPhase3RiskVectors(featureId, runDir, content)
  const researchValidation = await validateDeepResearchArtifacts(featureId, runDir, state.task)
  if (!researchValidation.ok) {
    throw new Error(researchValidation.failures.join('; '))
  }
  await writeArtifactLookup(featureId, runDir)
  await stampPhase3Task(featureId, runDir, state, content)

  state.task.current_phase = 'phase_3_coverage_mapping'
  state.run.coverage_ledger_generated_at = new Date().toISOString()
  state.run.deep_research_generated_at = new Date().toISOString()
  state.run.deep_research_fallback_used = researchValidation.fallbackUsed
  await updateRequestFulfillmentForPhase(state, 'phase3', researchValidation.executionLog)
  await saveState(state)
  console.log('PHASE_3_COMPLETE')
}
