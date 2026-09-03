// Edge (I/O): spec §5 steps 2-4 — refresh the spine, obtain (dispatch or
// load) this round's dispositions, validate their shape, apply them under
// the §4 coverage-preservation + journey-synthesis validators, and report
// duplicate-candidate hints. Extracted out of runRefine (batch-7, step 8).
//
// SIGNAL PROTOCOL: runSingleAgent (the qa-refine-diff dispatch) has NO
// try/catch around it — OrchestratorSpawnSignal propagates through this
// function and through runRefine unmodified, exactly as before the
// extraction (pinned end-to-end by ../../refine.spineResolve.test.mjs's
// "spawn-handoff path" subprocess test, re-verified green).
//
// FAILURE PROPAGATION: REFINE_DISPOSITIONS_INVALID and REFINE_VALIDATION_FAILED
// are thrown plain Errors (no `.code`), propagating uncaught to runRefine's
// caller — the main guard's generic bucket maps them to exit 1. The baseline
// stays untouched: nothing is written to disk anywhere in this function.
import { join } from 'node:path'
import { runSingleAgent } from '../spawnAgents.mjs'
import { validateDraftCoveragePreservation } from '../coveragePreservation/coveragePreservationContract.mjs'
import { validateJourneySynthesisTablePreservation } from '../reviewContracts/journeySynthesisContract.mjs'
import { parseDraftScenarioEntries } from '../promptDrafting/draftScenarioEntries.mjs'
import { findDuplicateCandidates } from '../scenarioOps/duplicateGate.mjs'
import { nowIso, readJson } from '../../../../../lib/json-io.mjs'
import { loadOrDispatchClarificationProposals } from '../clarification/analysisDispatch.mjs'
import { runClarificationGate } from '../clarification/gate.mjs'
import { parseReaskIds } from '../clarification/reask.mjs'
import { isFrozenBoundTask } from '../evidence/operatorExtraKeys.mjs'
import { resolveRefineSpine } from './resolveRefineSpine.mjs'
import { buildRefineSpineStaleMessage } from './buildRefineSpineStaleMessage.mjs'
import { validateRefineDispositionsShape, buildRefineDiffPrompt, loadExistingDispositionsOrThrow } from './refineDispositions.mjs'
import { applyRefine } from './applyRefine.mjs'
import { deriveAutomationSuggestionsForRun } from './deriveAutomationSuggestions.mjs'
import { deriveChangeImpactForRun } from './deriveChangeImpact.mjs'
import { lintRefinedPlan } from './lintRefinedPlan.mjs'

// I/O (no try/catch around runSingleAgent — see SIGNAL PROTOCOL above): load
// this round's cached dispositions, or dispatch qa-refine-diff and re-read
// once resumed.
async function obtainRefineDispositions({ featureId, finalPath, runDir, dispositionsPath, spineStatus }) {
  const dispositions = await loadExistingDispositionsOrThrow(dispositionsPath)
  if (dispositions) return dispositions
  const prompt = buildRefineDiffPrompt({
    featureId, finalPath, contextDir: join(runDir, 'context'),
    spinePath: join(runDir, 'coverage_spine.json'), dispositionsPath, spineStatus,
  })
  await runSingleAgent(`refine-${featureId}`, prompt, dispositionsPath, { phaseId: 'refine', runDir, agentName: 'qa-refine-diff' })
  // Under orchestrator dispatch this throws OrchestratorSpawnSignal; control
  // returns here only after --resume, once the agent has written dispositionsPath.
  return loadExistingDispositionsOrThrow(dispositionsPath)
}

function throwValidationFailed(failures, finalPath) {
  throw new Error(`REFINE_VALIDATION_FAILED: ${failures.join('; ')}\nBaseline left untouched at ${finalPath}.`)
}

function validateAppliedPlan({ applied, baseline, auditSidecar, finalPath }) {
  const outputLint = lintRefinedPlan(applied)
  if (!outputLint.ok) throwValidationFailed(outputLint.failures, finalPath)
  const preservation = validateDraftCoveragePreservation(baseline, applied, { auditSidecar })
  if (!preservation.ok) throwValidationFailed(preservation.failures, finalPath)
  const journeyPreservation = validateJourneySynthesisTablePreservation(baseline, applied, { auditSidecar })
  if (!journeyPreservation.ok) throwValidationFailed(journeyPreservation.failures, finalPath)
}

export function clarificationRunsBeforeDispositions(source) {
  const spine = source.indexOf('await resolveRefineSpine(featureId')
  const gate = source.indexOf('await runRefineClarificationGate')
  const dispositions = source.indexOf('await obtainRefineDispositions({')
  return spine !== -1 && gate !== -1 && dispositions !== -1
    && spine < gate && gate < dispositions
}

async function refineClarificationProposals(runDir, clarificationProposals, featureId) {
  if (Array.isArray(clarificationProposals)) return clarificationProposals
  return loadOrDispatchClarificationProposals({
    runDir,
    env: process.env,
    featureId,
    featureType: process.env.FQPO_FEATURE_TYPE || null,
    legacyReference: process.env.FQPO_LEGACY_REFERENCE || null,
  })
}

async function runRefineClarificationGate({ featureId, runDir, clarificationProposals }) {
  const task = await readJson(join(runDir, 'task.json'), {})
  await runClarificationGate({
    featureId,
    runDir,
    resumeVerb: 'refine',
    recapture: async () => {},
    proposals: await refineClarificationProposals(runDir, clarificationProposals, featureId),
    reaskIds: parseReaskIds(process.env.FQPO_REASK_CLARIFICATION),
    workbookPath: process.env.FQPO_CLARIFICATION_WORKBOOK || null,
    env: process.env,
    now: nowIso(),
    askedAt: nowIso(),
    frozenBound: isFrozenBoundTask(task),
  })
}

export async function assembleRefinedPlan({
  featureId, runDir, finalPath, baseline, decisionContext, clarificationProposals,
}) {
  // Task 5.5b (spec §5 step 2): rerun the spine resolver on new evidence only, before
  // the diff-agent leg — a spine failure never blocks --refine, it only keeps the
  // stale-spine warning visible.
  const spineResolution = await resolveRefineSpine(featureId, runDir, decisionContext)
  if (!spineResolution.refreshed) {
    console.log(buildRefineSpineStaleMessage(spineResolution.status, spineResolution.spineMalformed))
  }

  await runRefineClarificationGate({ featureId, runDir, clarificationProposals })

  const dispositionsPath = join(runDir, 'refine_dispositions.json')
  const dispositions = await obtainRefineDispositions({ featureId, finalPath, runDir, dispositionsPath, spineStatus: spineResolution.status })

  const shapeCheck = validateRefineDispositionsShape(dispositions)
  if (!shapeCheck.ok) {
    throw new Error(`REFINE_DISPOSITIONS_INVALID: ${shapeCheck.errors.join('; ')}\nExpected at ${dispositionsPath}; feature ${featureId}; re-run with --resume after the diff agent produces a corrected file.`)
  }

  // applyRefine throws REFINE_APPLY_{NO_MATCH,AMBIGUOUS_TITLE,UNKNOWN_DISPOSITION}
  // (binding handoff item 2) — propagates unchanged, baseline untouched.
  const { plan: applied, auditSidecar } = applyRefine({ baseline, dispositions })
  // Preserve/lint the applied Coverage Draft *before* derived CIF/Automation
  // headings. parseDraftScenarioEntries folds later ## lines into the last
  // scenario block, which would false-fail merge-into as a silent regression.
  validateAppliedPlan({ applied, baseline, auditSidecar, finalPath })
  const withCif = await deriveChangeImpactForRun({ plan: applied, runDir, featureId })
  const plan = await deriveAutomationSuggestionsForRun({ plan: withCif, runDir, featureId })
  // Duplicate gate (spec §5 step 4): hints only — reported, never blocking, since
  // --refine has no reviewer round.
  const dupCandidates = findDuplicateCandidates(parseDraftScenarioEntries(applied))
  if (dupCandidates.length > 0) {
    console.log(`REFINE_DUPLICATE_CANDIDATES: ${dupCandidates.map((p) => `"${p.a}" ~ "${p.b}" (${p.ratio.toFixed(2)})`).join('; ')} — hints only, review before the next refine`)
  }

  return { plan, auditSidecar, dispositionsPath }
}
