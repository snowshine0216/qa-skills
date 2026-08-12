// Phase-5a post-validation, extracted out of runPhase.mjs (batch-8, postValidate
// domain seam). Depends on the shared postValidate infra already physically
// homed in the adjacent postValidate and workflow modules.
import { readdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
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
import { extractDisposition } from './reviewDispositionParsing.mjs'
import { applyReviewTransition, decideReviewTransition } from '../reviewLoop/reviewTransition.mjs'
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

export class LegacyReviewRevalidationError extends Error {
  constructor(cause) {
    super(`HALT_LEGACY_REVIEW_REVALIDATION: ${cause.message}`)
    this.name = 'LegacyReviewRevalidationError'
  }
}

async function assertReplayDraftDigest(runDir, task, afterPath, content) {
  const metadata = task.legacy_review_backedge_migration
  const receipt = JSON.parse(await readFile(join(runDir, metadata.receipt_path), 'utf8'))
  const relativePath = afterPath.startsWith(`${runDir}/`) ? afterPath.slice(runDir.length + 1) : afterPath
  const source = receipt.sources.find(row => row.role === 'phase5a_draft')
  const digest = createHash('sha256').update(content).digest('hex')
  if (!source || source.relative_path !== relativePath || source.sha256 !== digest) {
    throw new LegacyReviewRevalidationError(new Error('receipt-pinned Phase5a draft drift'))
  }
}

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

async function runPhase5aValidations(featureId, runDir, state, ctx, options = {}) {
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
  ], { failedOutputFiles, preserveFailedOutputs: options.preserveFailedOutputs })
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
  const nextRun = { ...state.run, bypass_audit_log: [...(state.run.bypass_audit_log || [])] }
  logBypassEntries(nextRun, 'phase5a', reviewDeltaContent)
  const baseTask = { ...state.task, current_phase: 'phase_5a_review_refactor' }
  const isLegacyBoundaryReplay = baseTask.review_transition?.action === 'revalidate_current' &&
    baseTask.rerun_active_for_phase === 'phase5a'
  const transition = decideReviewTransition({
    currentPhase: 'phase5a',
    disposition: extractDisposition(reviewDeltaContent, ['## Verdict After Refactor', '## Final Disposition']),
  })
  if (transition.action === 'halt') throw new Error(`HALT_REVIEW_TRANSITION: ${transition.reasonCode}`)
  const nextTask = isLegacyBoundaryReplay
    ? {
      ...applyReviewTransition(baseTask, { action: 'self_loop', currentPhase: 'phase5b', nextPhase: 'phase5b', reasonCode: 'legacy_review_boundary_revalidated' }),
      rerun_active_for_phase: '',
      legacy_review_backedge_migration: { ...baseTask.legacy_review_backedge_migration, status: 'boundary_revalidated' },
    }
    : applyReviewTransition(baseTask, transition)
  updateLatestDraftMetadata(nextTask, afterPath, 'phase5a')
  nextRun.review_completed_at = new Date().toISOString()
  await stampPreservationAuditState({
    phaseId: 'phase5a', featureId, runDir, task: nextTask, round,
  })
  await writeArtifactLookup(featureId, runDir)
  await saveState({ ...state, task: nextTask, run: nextRun })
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
  const replay = state.task.review_transition?.action === 'revalidate_current'
  const rawAfterContent = await readRequiredText(afterPath)
  if (replay) await assertReplayDraftDigest(runDir, state.task, afterPath, rawAfterContent)
  const afterContent = replay ? rawAfterContent : await applyPendingReviewNoticeAtBoundary(
    afterPath, rawAfterContent, state.task, featureId,
  )
  const seedEnabled = isPhase5aReviewSeedEnabled(state.task)
  if (seedEnabled) {
    await assertPhase5aSeedEvidenceIntact({ featureId, runDir, round, reviewNotesContent })
  }
  if (beforeContent === afterContent && !/^\s*[-*]\s*accept\s*$/mi.test(reviewDeltaContent)) {
    if (replay) throw new LegacyReviewRevalidationError(new Error('phase5a-no-diff'))
    await haltPhase5aNoDiff({
      featureId, runDir, round, beforePath, afterPath, reviewNotesPath, reviewDeltaPath, seedEnabled,
    })
  }
  try {
    await runPhase5aValidations(featureId, runDir, state, {
      reviewNotesContent, reviewDeltaContent, beforeContent, afterContent, afterPath,
    }, { preserveFailedOutputs: replay })
  } catch (error) {
    if (replay) throw new LegacyReviewRevalidationError(error)
    throw error
  }
  await finalizePhase5aSuccess({ featureId, runDir, state, afterPath, reviewDeltaContent, round })
}
