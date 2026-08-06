// Phase-5a post-validation, extracted out of runPhase.mjs (batch-8, postValidate
// domain seam). Depends on the shared postValidate infra already physically
// homed in the adjacent postValidate and workflow modules.
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { extractBypassEntries, getAdvisorySection } from '../qaPlanGrammar/advisoryStatusGrammar.mjs'
import { appendBypassAuditLog } from '../workflowState/workflowStateDefaults.mjs'
import { resolvePreviousDraftPath, resolveDraftPath } from '../draftPaths/draftPathResolver.mjs'
import { updateLatestDraftMetadata } from '../workflowState/draftDiscovery.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import { stampPreservationAuditState } from './materialOutputState.mjs'
import {
  parseDraftRound,
  resolveReadableReviewRoundPaths,
} from '../reviewLoop/reviewRoundPaths.mjs'
import { isExhaustiveMode } from '../promptDrafting/exhaustiveDraftEnv.mjs'
import { isDraftOverPriorityBudget } from '../promptDrafting/priorityBudget.mjs'
import { parseRoundFromDraftPath } from '../reviewContracts/phase5aAcceptanceGateContract.mjs'
import { validateCoverageCompletenessLensAudit } from '../coveragePreservation/coverageCompletenessLensAuditContract.mjs'
import { writeArtifactLookup } from '../artifact/artifactLookup.mjs'
import { runValidations, formatStructuredHalt } from './validationRunner.mjs'
import { readRequiredText } from './requiredTextReader.mjs'
import { applyPendingReviewNoticeAtBoundary } from './draftBoundaryHelpers.mjs'
import { extractReturnToPhase } from './reviewDispositionParsing.mjs'
import { archiveReviewRoundMaterials } from '../reviewLoop/archiveReviewRound.mjs'
import { isPhase5aReviewSeedEnabled } from '../promptDrafting/phase5aReviewSeedEnv.mjs'
import { assertPhase5aSeedEvidenceIntact } from './phase5aSeedPostValidate.mjs'
import { buildPhase5aValidationBundle } from './phase5aValidationBundle.mjs'
import { loadAuditSidecar, buildAuditSidecarShapeCheck } from './auditSidecarShapeCheck.mjs'

const PHASE5A_AUDIT_EXCLUDED_PREFIXES = [
  'runtime_setup_',
  'review_notes_',
  'review_delta_',
  'checkpoint_audit_',
  'checkpoint_delta_',
  'quality_delta_',
  'finalization_record_',
]

async function listContextAuditRequirements(runDir, featureId) {
  const contextDir = join(runDir, 'context')
  const entries = await readdir(contextDir).catch(() => [])
  const required = []
  for (const name of entries) {
    if (!name.endsWith('.md')) continue
    if (PHASE5A_AUDIT_EXCLUDED_PREFIXES.some((p) => name.startsWith(p))) continue
    const filePath = join(contextDir, name)
    const content = await readFile(filePath, 'utf8').catch(() => '')
    const sections = content.match(/^##\s+.+$/gm) || []
    const relPath = `context/${name}`
    if (sections.length === 0) {
      required.push(`${relPath}::(document)`)
    } else {
      for (const h of sections) required.push(`${relPath}::${h.trim()}`)
    }
  }
  return required
}

export function logBypassEntries(run, phaseId, reviewDeltaContent) {
  if (!run || typeof run !== 'object') return
  const bypassEntries = extractBypassEntries(getAdvisorySection(reviewDeltaContent))
  for (const entry of bypassEntries) {
    appendBypassAuditLog(run, phaseId, entry.findingId, entry.reviewerId, entry.reason)
  }
}

function resolveOverLensBudget(task, afterContent) {
  return isExhaustiveMode(task) ? false : isDraftOverPriorityBudget(afterContent, task?.priority_budget)
}

async function runPhase5aValidations(featureId, runDir, state, ctx) {
  const auditReqs = await listContextAuditRequirements(runDir, featureId)
  const overLensBudget = resolveOverLensBudget(state.task, ctx.afterContent)
  const afterPath = ctx.afterPath
  const phase5aAuditSidecar = await loadAuditSidecar(runDir, 'phase5a', parseRoundFromDraftPath(afterPath))
  const advisoryContext = { run: state.run, phaseId: 'phase5a' }
  const lensAuditCheck = { label: 'phase5a coverage completeness lens audit', result: validateCoverageCompletenessLensAudit(ctx.reviewNotesContent, { overBudget: overLensBudget }), advisoryContext }
  const { checks, failedOutputFiles } = await buildPhase5aValidationBundle(
    featureId, runDir, state, { ...ctx, auditReqs, phase5aAuditSidecar, lensAuditCheck },
  )
  await runValidations('phase5a', runDir, [
    ...checks,
    ...buildAuditSidecarShapeCheck('phase5a audit sidecar shape', phase5aAuditSidecar, advisoryContext),
  ], { failedOutputFiles })
}

async function haltPhase5aNoDiff(args) {
  const {
    featureId, runDir, round, beforePath, afterPath, reviewNotesPath, reviewDeltaPath, seedEnabled,
  } = args
  await archiveReviewRoundMaterials({
    phaseId: 'phase5a', featureId, runDir, round, includePhase5aSeeds: seedEnabled,
  })
  throw new Error(formatStructuredHalt({
    phaseId: 'phase5a',
    reason: 'phase5a-no-diff',
    expectedInput: beforePath,
    expectedOutput: `${afterPath} (must differ from EXPECTED_INPUT when the disposition is not 'accept')`,
    nextAction: `Either edit ${afterPath} to address findings in ${reviewNotesPath}, or set the Final Disposition in ${reviewDeltaPath} to '- accept', then run with --resume.`,
  }))
}

async function finalizePhase5aSuccess({ featureId, runDir, state, afterPath, reviewDeltaContent, round }) {
  logBypassEntries(state.run, 'phase5a', reviewDeltaContent)
  state.task.current_phase = 'phase_5a_review_refactor'
  state.task.return_to_phase = extractReturnToPhase(reviewDeltaContent, ['## Verdict After Refactor', '## Final Disposition'])
  updateLatestDraftMetadata(state.task, afterPath, 'phase5a')
  state.run.review_completed_at = new Date().toISOString()
  await stampPreservationAuditState({
    phaseId: 'phase5a', featureId, runDir, task: state.task, round,
  })
  await writeArtifactLookup(featureId, runDir)
  await saveState(state)
  console.log('PHASE_5A_COMPLETE')
}

export async function postValidatePhase5a(featureId, runDir, state) {
  const afterPath = await resolveDraftPath(state.task, runDir, 'phase5a')
  const beforePath = await resolvePreviousDraftPath(state.task, runDir, 'phase5a', { excludePath: afterPath })
  const round = parseDraftRound(afterPath)
  const { reviewNotes: reviewNotesPath, reviewDelta: reviewDeltaPath } =
    await resolveReadableReviewRoundPaths({ phaseId: 'phase5a', featureId, runDir, round })
  const reviewNotesContent = await readRequiredText(reviewNotesPath)
  const reviewDeltaContent = await readRequiredText(reviewDeltaPath)
  const beforeContent = await readRequiredText(beforePath)
  const afterContent = await applyPendingReviewNoticeAtBoundary(
    afterPath, await readRequiredText(afterPath), state.task, featureId,
  )
  const seedEnabled = isPhase5aReviewSeedEnabled(state.task)
  if (seedEnabled) {
    await assertPhase5aSeedEvidenceIntact({ featureId, runDir, round, reviewNotesContent })
  }
  if (beforeContent === afterContent && !/^\s*[-*]\s*accept\s*$/mi.test(reviewDeltaContent)) {
    await haltPhase5aNoDiff({
      featureId, runDir, round, beforePath, afterPath, reviewNotesPath, reviewDeltaPath, seedEnabled,
    })
  }
  await runPhase5aValidations(featureId, runDir, state, {
    reviewNotesContent, reviewDeltaContent, beforeContent, afterContent, afterPath,
  })
  await finalizePhase5aSuccess({ featureId, runDir, state, afterPath, reviewDeltaContent, round })
}
