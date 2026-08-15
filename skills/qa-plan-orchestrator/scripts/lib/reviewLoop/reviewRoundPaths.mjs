import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'

export function reviewRoundPaths({ phaseId, featureId, runDir, round }) {
  const isCheckpoint = phaseId === 'phase5b'
  const artifactStem = isCheckpoint ? 'checkpoint' : 'review'
  const notesStem = isCheckpoint ? 'audit' : 'notes'

  // Seed paths stay off this bag: Object.values(paths) archival must not
  // relocate phase5a seeds on phase5b (or other) failure. Use resolvePhase5aSeedPaths.
  return {
    reviewOutput: join(runDir, `${phaseId}_review_output_r${round}.md`),
    refactorOutput: join(runDir, `${phaseId}_refactor_output_r${round}.md`),
    reviewNotes: join(runDir, 'context', `${artifactStem}_${notesStem}_${featureId}_${phaseId}_r${round}.md`),
    reviewDelta: join(runDir, 'context', `${artifactStem}_delta_${featureId}_${phaseId}_r${round}.md`),
    draft: join(runDir, 'drafts', `qa_plan_${phaseId}_r${round}.md`),
    preservationAudit: join(runDir, `coverage_preservation_audit_${phaseId}_r${round}.json`),
  }
}

/** Orchestrator-owned immutable Phase 5a review-seed pair (outside context/). */
export function resolvePhase5aSeedPaths({ runDir, round }) {
  return {
    markdown: join(runDir, 'seeds', `phase5a_review_r${round}.md`),
    manifest: join(runDir, 'seeds', `phase5a_review_r${round}.json`),
    // Round state sits beside seeds; Stage 3 archives it explicitly with the pair.
    state: join(runDir, 'seeds', `phase5a_review_r${round}.state.json`),
  }
}

/** Pure material outputs from one immutable review/refactor round. */
export function reviewRoundMaterialOutputs({ phaseId, featureId, runDir, round, preservationAuditWritten = false }) {
  const paths = reviewRoundPaths({ phaseId, featureId, runDir, round })
  return [
    paths.refactorOutput,
    paths.reviewNotes,
    paths.reviewDelta,
    paths.draft,
    ...(preservationAuditWritten ? [paths.preservationAudit] : []),
  ]
}

function legacyReviewArtifactPaths({ phaseId, featureId, runDir }) {
  const isCheckpoint = phaseId === 'phase5b'
  return {
    reviewNotes: join(
      runDir,
      'context',
      isCheckpoint ? `checkpoint_audit_${featureId}.md` : `review_notes_${featureId}.md`
    ),
    reviewDelta: join(
      runDir,
      'context',
      isCheckpoint ? `checkpoint_delta_${featureId}.md` : `review_delta_${featureId}.md`
    ),
  }
}

export async function resolveReadableReviewRoundPaths(args, options = {}) {
  const primary = reviewRoundPaths(args)
  const legacy = legacyReviewArtifactPaths(args)
  const [hasNotes, hasDelta] = await Promise.all([
    fileExists(primary.reviewNotes),
    fileExists(primary.reviewDelta),
  ])
  if (hasNotes !== hasDelta || (options.allowLegacy === false && !hasNotes)) {
    throw new Error(
      `PARTIAL_REVIEW_ARTIFACTS: round-specific notes/delta are required together: ` +
      `${primary.reviewNotes}, ${primary.reviewDelta}`
    )
  }
  return {
    ...primary,
    reviewNotes: hasNotes ? primary.reviewNotes : legacy.reviewNotes,
    reviewDelta: hasDelta ? primary.reviewDelta : legacy.reviewDelta,
  }
}

export async function resolveNextReviewRound({ phaseId, runDir, task }) {
  if (phaseId === 'phase5a' && task?.review_transition?.action === 'revalidate_current' &&
    task.review_transition.currentPhase === 'phase5a') return Number(task.phase5a_round)
  const taskRound = getNextPhaseRound(task, phaseId)
  const escapedPhase = String(phaseId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const rejectedPattern = new RegExp(`^${escapedPhase}_review_output_r(\\d+)\\.md\\.rejected-`)
  const rejectedRounds = (await readdir(runDir).catch(() => []))
    .flatMap((name) => {
      const match = name.match(rejectedPattern)
      return match ? [Number(match[1])] : []
    })
  const nextAfterRejected = rejectedRounds.length > 0 ? Math.max(...rejectedRounds) + 1 : 1
  const needsFreshLegacyPhase5b = phaseId === 'phase5b' &&
    task?.legacy_review_backedge_migration?.status === 'boundary_revalidated' &&
    Number(task?.phase5b_round) === 0 && Number(task?.phase5b_attempts) >= 1 &&
    (await fileExists(join(runDir, 'phase5b_review_output_r1.md')))
  return Math.max(taskRound, nextAfterRejected, needsFreshLegacyPhase5b ? 2 : 1)
}

export function parseDraftRound(path) {
  const match = String(path || '').match(/qa_plan_phase5[ab]_r(\d+)(?:_reconciled|_repair_a\d+)?\.md$/)
  return match ? Number(match[1]) : 1
}
