// Phase order and round-accounting primitives (Batch 4 extraction from workflowState.mjs).
//
// PHASE_ORDER is the Current QPO / comprehensive sequence. phaseOrderFor picks
// the run's list from the generator stamp. isPhasePast/isActiveStatus/getNextPhaseRound
// answer "where are we" questions phase drivers rely on to decide whether to resume, rerun, or
// advance. ROUND_TRACKED_PHASES drives *_disk_round bookkeeping in draftDiscovery.mjs.
export const PHASE_ORDER_COMPREHENSIVE = Object.freeze([
  'phase_0_runtime_setup',
  'phase_0_5_ux_preflight',
  'phase_1_evidence_gathering',
  'phase_2_artifact_index',
  'phase_2_5_coverage_spine',
  'phase_clarification',
  'phase_3_coverage_mapping',
  'phase_4a_subcategory_draft',
  'phase_4c_compress',
  'phase_4b_top_category_draft',
  'phase_4_5_xf_audit',
  'phase_5a_review_refactor',
  'phase_5b_checkpoint_refactor',
  'phase_6_quality_refactor',
  'phase_7_finalization',
])

export const PHASE_ORDER = PHASE_ORDER_COMPREHENSIVE

export const PHASE_ORDER_SIMPLIFIED = Object.freeze([
  'phase_0_runtime_setup',
  'phase_0_5_ux_preflight',
  'phase_1_evidence_gathering',
  'phase_2_artifact_index',
  'phase_2_5_coverage_spine',
  'phase_clarification',
  'phase_v5_analyze',
  'phase_v5_outline',
  'phase_v5_draft',
  'phase_v5_review',
  'phase_v5_refactor',
  'phase_4_5_xf_audit',
  'phase_5b_checkpoint_refactor',
  'phase_7_finalization',
])

// Shared skip order: v5 stages sit between clarification and 3. run.sh never
// calls the other pipeline, so a --resume whose current_phase is 4.5/5b/7 must
// still treat v5 generate as already past. Comprehensive PHASE_ORDER cannot do
// that (unknown ids return false and would re-open v5).
export const PHASE_ORDER_UNION = Object.freeze([
  ...PHASE_ORDER_COMPREHENSIVE.slice(0, 6),
  ...PHASE_ORDER_SIMPLIFIED.slice(6, 11),
  ...PHASE_ORDER_COMPREHENSIVE.slice(6),
])

const PHASE_INDEX = new Map(PHASE_ORDER_UNION.map((phase, index) => [phase, index]))
const ACTIVE_STATUSES = new Set(['in_progress', 'awaiting_approval', 'blocked'])
// Item 003 fix round 3 (finding 1): phase4c is round-tracked like its siblings — it was wired
// into PHASE_ORDER but missing here, so syncTaskDraftState never maintained phase4c_disk_round.
export const ROUND_TRACKED_PHASES = ['phase4a', 'phase4c', 'phase4b', 'phase5a', 'phase5b', 'phase6']

export function phaseOrderFor(generator) {
  return generator === 'simplified' ? PHASE_ORDER_SIMPLIFIED : PHASE_ORDER_COMPREHENSIVE
}

export function isActiveStatus(status) {
  return ACTIVE_STATUSES.has(String(status || '').trim())
}

export function isPhasePast(currentPhase, targetPhase, order = PHASE_ORDER_UNION) {
  const index = order === PHASE_ORDER_UNION ? PHASE_INDEX : new Map(order.map((phase, i) => [phase, i]))
  const currentIndex = index.get(currentPhase)
  const targetIndex = index.get(targetPhase)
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
