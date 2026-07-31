import { join } from 'node:path'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'

/** Pure paths written by the Phase 4.5 orchestration, excluding cached agent output. */
export function resolveXfMaterialOutputs(runDir, task = {}, options = {}) {
  if (task.phase4_5_material_outputs_written !== true) return []
  const round = options.round ?? getNextPhaseRound(task, 'phase4_5')
  return [
    join(runDir, 'xf_feature_keyword_bag.json'),
    join(runDir, 'drafts', `qa_plan_phase4_5_r${round}.md`),
    join(runDir, 'xf_audit_summary.json'),
    join(runDir, 'invariants.json'),
  ]
}
