// I/O: live Dynamic-template-v5 generate. One recorded action per run_phase /
// --resume. Mechanical prepare runs inside the first analyze visit.
import { nextAction } from '../../../benchmarks/dynamic-template-v5/lib/workflow.mjs'
import { loadState, saveState } from '../workflowState/runStateIO.mjs'
import { aliasV5Draft } from './aliasV5Draft.mjs'
import { prepareLiveSnapshot } from './liveSnapshotPrepare.mjs'
import { requestedSnapshotFamilies } from './requestedSnapshotFamilies.mjs'
import { completeV5Action, dispatchV5Spawn } from './v5SpawnTranslate.mjs'

const ACTION_FOR_PHASE = Object.freeze({
  phase_v5_analyze: 'analyze',
  phase_v5_draft: 'draft',
  phase_v5_review: 'review',
  phase_v5_refactor: 'refactor',
})

async function stampCurrentPhase(featureId, runDir, phaseId) {
  const state = await loadState(featureId, runDir)
  await saveState({ ...state, task: { ...state.task, current_phase: phaseId } })
}

async function aliasIfComplete(expected, next, { featureId, runDir }) {
  if (expected === 'analyze' || next.action !== 'complete') return
  await aliasV5Draft({ featureId, runDir })
}

async function completePending({ featureId, runDir, phaseId, expected, requiredFamilies }) {
  await dispatchV5Spawn({ runDir, phaseId, requiredFamilies })
  const next = await completeV5Action({ runDir, action: expected, requiredFamilies })
  await stampCurrentPhase(featureId, runDir, phaseId)
  await aliasIfComplete(expected, next, { featureId, runDir })
}

export async function runPhaseV5Generate(phaseId, featureId, runDir) {
  await prepareLiveSnapshot({ featureId, runDir })
  const state = await loadState(featureId, runDir)
  const requiredFamilies = requestedSnapshotFamilies(state.task)
  const expected = ACTION_FOR_PHASE[phaseId]
  if (!expected) throw new Error(`unsupported v5 phase: ${phaseId}`)

  if (state.task.pending_action?.action === expected) {
    await completePending({ featureId, runDir, phaseId, expected, requiredFamilies })
    return
  }

  const decision = nextAction(state.task.dynamic_state)
  if (decision.action !== expected) {
    await aliasIfComplete(expected, decision, { featureId, runDir })
    return
  }

  await dispatchV5Spawn({ runDir, phaseId, requiredFamilies })
}
