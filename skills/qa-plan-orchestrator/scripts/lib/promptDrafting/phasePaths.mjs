import { join } from 'node:path'
import { fileExists, readJson } from '../../../../../lib/json-io.mjs'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'
import { getSkillRoot } from '../workflowState/runStateIO.mjs'
import { normalizeIssueKeys, normalizeRequestedSourceFamilies } from '../workflowState/runtimeInputNormalization.mjs'
import {
  parseDraftRound,
  resolveReadableReviewRoundPaths,
  reviewRoundPaths,
} from '../reviewLoop/reviewRoundPaths.mjs'
import {
  fallbackPhase5bDraftName,
  isSimplifiedGenerator,
  phase5bPrerequisiteFiles,
} from '../generator/simplifiedSkip.mjs'

export {
  parseDraftRound,
  resolveReadableReviewRoundPaths,
  reviewRoundPaths,
} from '../reviewLoop/reviewRoundPaths.mjs'

// Batch-5: split out of promptBuilders.mjs -- phase input/output PATH resolution
// (draft paths, output files, prerequisite files) and the phase-4a/4c spawn-output-file
// naming contract. Pure path logic except assertPhasePrerequisites/readRequiredJson,
// which are the I/O edge that checks those paths actually exist.

export const ROUND_TRACKED_PHASES = new Set(['phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6'])

export function resolvePhaseOutputFile(phaseId, runDir, task = {}, kind = 'agent', options = {}) {
  if (!ROUND_TRACKED_PHASES.has(phaseId)) return join(runDir, `${phaseId}_output.md`)
  const round = options.round ?? getNextPhaseRound(task, phaseId)
  const suffix = kind === 'review' ? 'review_output' : 'output'
  return join(runDir, `${phaseId}_${suffix}_r${round}.md`)
}

// Pure: the agent output file(s) a phase's spawn would write, without building
// the agent (so it works even when phase prerequisites are absent). Single
// source of truth for cached-output detection in the max-attempts guardrail —
// keeps naming in lock-step with buildPhase1Agents / resolvePhaseOutputFile.
export function resolvePhaseSpawnOutputFiles(phaseId, featureId, runDir, task = {}, options = {}) {
  if (phaseId === 'phase1') {
    const requestedSources = normalizeRequestedSourceFamilies(task.requested_source_families)
    const families = requestedSources.map((sourceFamily) => join(runDir, `phase1_${sourceFamily}_output.md`))
    const supporting = normalizeIssueKeys(task.supporting_issue_keys)
      .map((key) => join(runDir, `phase1_supporting_${key}_output.md`))
    return [...families, ...supporting]
  }
  // Item 003 (RD-Q3): exhaustive-4a shard slugs are persisted into task
  // (postValidatePhase3) so this stays a pure fn of task, mirroring phase1's
  // requested_source_families enumeration.
  if (phaseId === 'phase4a' && Array.isArray(task.phase4a_shards) && task.phase4a_shards.length > 0) {
    const round = options.round ?? getNextPhaseRound(task, 'phase4a')
    return task.phase4a_shards.map((slug) => join(runDir, 'drafts', `qa_plan_phase4a_shard_${slug}_r${round}.md`))
  }
  // Item 003: per-group phase4c compress output files (task.compress_groups persisted
  // post-4a by spawnPhase4cAgents), mirroring the phase4a shard branch above.
  if (phaseId === 'phase4c' && Array.isArray(task.compress_groups) && task.compress_groups.length > 0) {
    const round = options.round ?? getNextPhaseRound(task, 'phase4c')
    return task.compress_groups.map((g) => join(runDir, `compress_group_${g.gid}_r${round}.json`))
  }
  // Item 003 fix round 1 (finding 6): the ZERO-groups 4c path never dispatches a per-group
  // agent — spawnPhase4cAgents writes the candidate draft verbatim to
  // drafts/qa_plan_phase4c_r<round>.md and returns. Falling through to the generic
  // single-output resolver below would guess `phase4c_output.md`, a file NEITHER 4c path ever
  // writes — making isCachedOutputResume permanently report "not cached" (every resume of an
  // already-complete zero-groups round would count as a fresh guardrail attempt) and
  // archiveFailedRoundOutputs silently archive nothing on a real post-validation failure.
  if (phaseId === 'phase4c' && Array.isArray(task.compress_groups) && task.compress_groups.length === 0) {
    const round = options.round ?? getNextPhaseRound(task, 'phase4c')
    return [join(runDir, 'drafts', `qa_plan_phase4c_r${round}.md`)]
  }
  const kind = phaseId === 'phase5a' || phaseId === 'phase5b' ? 'review' : 'agent'
  return [resolvePhaseOutputFile(phaseId, runDir, task, kind, options)]
}

export function resolvePhasePaths(phaseId, featureId, runDir, task = {}) {
  const currentDraft = resolveLatestDraftPath(task, runDir)
  const outputDrafts = {
    phase4a: join(runDir, 'drafts', `qa_plan_phase4a_r${getNextPhaseRound(task, 'phase4a')}.md`),
    phase4b: join(runDir, 'drafts', `qa_plan_phase4b_r${getNextPhaseRound(task, 'phase4b')}.md`),
    phase5a: join(runDir, 'drafts', `qa_plan_phase5a_r${getNextPhaseRound(task, 'phase5a')}.md`),
    phase5b: join(runDir, 'drafts', `qa_plan_phase5b_r${getNextPhaseRound(task, 'phase5b')}.md`),
    phase6: join(runDir, 'drafts', `qa_plan_phase6_r${getNextPhaseRound(task, 'phase6')}.md`),
  }

  return {
    inputDraftPath: currentDraft || fallbackInputDraft(phaseId, featureId, runDir, task),
    outputDraftPath: outputDrafts[phaseId] || null,
    reviewRubricPath: join(getSkillRoot(), 'references', 'review-rubric-phase5b.md'),
  }
}

/** Pure transformed-draft outputs owned by Phase 4b and Phase 6 producers. */
export function resolveDraftMaterialOutputs(phaseId, featureId, runDir, task = {}, options = {}) {
  const round = options.round ?? getNextPhaseRound(task, phaseId)
  if (phaseId === 'phase4b') return [join(runDir, 'drafts', `qa_plan_phase4b_r${round}.md`)]
  if (phaseId !== 'phase6') return []
  return [
    join(runDir, 'drafts', `qa_plan_phase6_r${round}.md`),
    join(runDir, 'context', `quality_delta_${featureId}.md`),
    ...(task.phase6_preservation_audit_written === true
      ? [join(runDir, `coverage_preservation_audit_phase6_r${round}.json`)]
      : []),
  ]
}

function resolveLatestDraftPath(task, runDir) {
  const draftPath = String(task?.latest_draft_path || '').trim()
  if (!draftPath) return ''
  return draftPath.startsWith(runDir) ? draftPath : join(runDir, draftPath)
}

function fallbackInputDraft(phaseId, featureId, runDir, task = {}) {
  if (phaseId === 'phase4b') return join(runDir, 'drafts', `qa_plan_phase4a_r1.md`)
  if (phaseId === 'phase5a') return join(runDir, 'drafts', `qa_plan_phase4b_r1.md`)
  if (phaseId === 'phase5b') return join(runDir, 'drafts', fallbackPhase5bDraftName(task))
  if (phaseId === 'phase6') return join(runDir, 'drafts', `qa_plan_phase5b_r1.md`)
  return ''
}

async function readRequiredJson(path, label) {
  const parsed = await readJson(path, null)
  if (!parsed) throw new Error(`Missing required ${label} at ${path}`)
  return parsed
}

/**
 * Pure: the files `phaseId` requires on disk before it may run — the phase's
 * own input contract, in the order the prerequisite check enforces it.
 *
 * Extracted from assertPhasePrerequisites (S3) so the trace can DECLARE a
 * phase's inputs from the same source that enforces them. A hand-written second
 * list would drift, and a declared path nothing ever reads is worse than no
 * declaration at all: it manufactures a permanent completeness violation.
 */
export function resolvePhasePrerequisiteFiles(phaseId, featureId, runDir, task = {}) {
  const paths = resolvePhasePaths(phaseId, featureId, runDir, task)
  const requiredFiles = {
    phase3: [join(runDir, 'context', `artifact_lookup_${featureId}.md`)],
    phase4a: [join(runDir, 'context', `artifact_lookup_${featureId}.md`)],
    phase4b: [paths.inputDraftPath],
    phase5a: [
      join(runDir, 'context', `artifact_lookup_${featureId}.md`),
      paths.inputDraftPath,
    ],
    phase5b: phase5bPrerequisiteFiles({
      featureId, runDir, task, inputDraftPath: paths.inputDraftPath,
    }),
    phase6: [
      join(runDir, 'context', `artifact_lookup_${featureId}.md`),
      join(runDir, 'context', `review_notes_${featureId}.md`),
      join(runDir, 'context', `review_delta_${featureId}.md`),
      join(runDir, 'context', `checkpoint_audit_${featureId}.md`),
      join(runDir, 'context', `checkpoint_delta_${featureId}.md`),
      paths.inputDraftPath,
    ],
  }

  return requiredFiles[phaseId] || []
}

export async function resolveReadablePhasePrerequisiteFiles(phaseId, featureId, runDir, task) {
  const required = resolvePhasePrerequisiteFiles(phaseId, featureId, runDir, task)
  if (phaseId !== 'phase5b' && phaseId !== 'phase6') return required
  if (phaseId === 'phase5b' && isSimplifiedGenerator(task)) return required

  const paths = resolvePhasePaths(phaseId, featureId, runDir, task)
  const phase5a = await resolveReadableReviewRoundPaths({
    phaseId: 'phase5a',
    featureId,
    runDir,
    round: Number(task.phase5a_round || parseDraftRound(paths.inputDraftPath)),
  })
  const phase5b = await resolveReadableReviewRoundPaths({
    phaseId: 'phase5b',
    featureId,
    runDir,
    round: Number(task.phase5b_round || parseDraftRound(paths.inputDraftPath)),
  })
  const replacements = new Map([
    [join(runDir, 'context', `review_notes_${featureId}.md`), phase5a.reviewNotes],
    [join(runDir, 'context', `review_delta_${featureId}.md`), phase5a.reviewDelta],
    [join(runDir, 'context', `checkpoint_audit_${featureId}.md`), phase5b.reviewNotes],
    [join(runDir, 'context', `checkpoint_delta_${featureId}.md`), phase5b.reviewDelta],
  ])
  return required.map((path) => replacements.get(path) || path)
}

export async function assertPhasePrerequisites(phaseId, featureId, runDir) {
  const task = await readRequiredJson(join(runDir, 'task.json'), 'task.json')
  for (const filePath of await resolveReadablePhasePrerequisiteFiles(phaseId, featureId, runDir, task)) {
    if (!(await fileExists(filePath))) {
      throw new Error(`Missing required prerequisite for ${phaseId}: ${filePath}`)
    }
  }
}
