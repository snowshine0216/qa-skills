// Phase order and round-accounting primitives (Batch 4 extraction from workflowState.mjs).
//
// PHASE_ORDER is the canonical pipeline sequence; isPhasePast/isActiveStatus/getNextPhaseRound
// answer "where are we" questions phase drivers rely on to decide whether to resume, rerun, or
// advance. ROUND_TRACKED_PHASES drives *_disk_round bookkeeping in draftDiscovery.mjs.
export const PHASE_ORDER = [
  'phase_0_runtime_setup',
  'phase_0_5_ux_preflight',
  'phase_1_evidence_gathering',
  'phase_2_artifact_index',
  'phase_2_5_coverage_spine',
  'phase_3_coverage_mapping',
  'phase_4a_subcategory_draft',
  'phase_4c_compress',
  'phase_4b_top_category_draft',
  'phase_4_5_xf_audit',
  'phase_5a_review_refactor',
  'phase_5b_checkpoint_refactor',
  'phase_6_quality_refactor',
  'phase_7_finalization',
]

const PHASE_INDEX = new Map(PHASE_ORDER.map((phase, index) => [phase, index]))
const ACTIVE_STATUSES = new Set(['in_progress', 'awaiting_approval', 'blocked'])
// Item 003 fix round 3 (finding 1): phase4c is round-tracked like its siblings — it was wired
// into PHASE_ORDER but missing here, so syncTaskDraftState never maintained phase4c_disk_round.
export const ROUND_TRACKED_PHASES = ['phase4a', 'phase4c', 'phase4b', 'phase5a', 'phase5b', 'phase6']

export function isActiveStatus(status) {
  return ACTIVE_STATUSES.has(String(status || '').trim())
}

export function isPhasePast(currentPhase, targetPhase) {
  const currentIndex = PHASE_INDEX.get(currentPhase)
  const targetIndex = PHASE_INDEX.get(targetPhase)
  if (currentIndex == null || targetIndex == null) return false
  return currentIndex > targetIndex
}

export function getNextPhaseRound(task, phaseId) {
  const round = Number(task?.[`${phaseId}_round`] || 0)
  const diskRound = Number(task?.[`${phaseId}_disk_round`] || 0)
  // If an unvalidated draft is sitting on disk (disk_round ahead of validated
  // round), target it for post-validation. Otherwise spawn the next round.
  if (diskRound > round) return diskRound
  return round + 1
}
