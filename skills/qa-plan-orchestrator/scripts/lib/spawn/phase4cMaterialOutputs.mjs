import { join } from 'node:path'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'

/** Pure paths written after Phase 4c applies all group dispositions. */
export function resolvePhase4cMaterialOutputs(featureId, runDir, task = {}, options = {}) {
  const round = options.round ?? getNextPhaseRound(task, 'phase4c')
  return [
    join(runDir, 'drafts', `qa_plan_phase4c_r${round}.md`),
    join(runDir, 'context', `coverage_preservation_audit_phase4c_r${round}.json`),
  ]
}
