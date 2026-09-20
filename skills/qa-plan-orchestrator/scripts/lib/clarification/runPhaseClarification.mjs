import { nowIso } from '../../../../../lib/json-io.mjs'
import { isFrozenBoundTask } from '../evidence/operatorExtraKeys.mjs'
import { loadState, saveState } from '../workflowState/runStateIO.mjs'
import { clearPhaseHalt, persistPhaseHalt } from '../workflowState/phaseHaltPersistence.mjs'
import { runClarificationGate } from './gate.mjs'
import { recaptureAuthoringEvidence } from './recaptureAuthoring.mjs'
import { parseReaskIds } from './reask.mjs'
import { resealCurrentSpineCoverage } from '../spineEvidence/resealCurrentSpineCoverage.mjs'

const PHASE_ID = 'phase_clarification'

export async function runPhaseClarification(featureId, runDir, env = process.env) {
  const state = await loadState(featureId, runDir)
  try {
    await runClarificationGate({
      featureId,
      runDir,
      resumeVerb: 'resume',
      recapture: () => recaptureAuthoringEvidence({ featureId, runDir, env }),
      reaskIds: parseReaskIds(env.FQPO_REASK_CLARIFICATION),
      workbookPath: env.FQPO_CLARIFICATION_WORKBOOK || null,
      env,
      now: nowIso(),
      askedAt: nowIso(),
      frozenBound: isFrozenBoundTask(state.task),
    })
    await resealCurrentSpineCoverage({ featureId, runDir, env })
  } catch (error) {
    await persistPhaseHalt({ featureId, runDir, phaseId: PHASE_ID, state, error })
    throw error
  }
  clearPhaseHalt({ phaseId: PHASE_ID, state })
  state.task.current_phase = PHASE_ID
  state.task.overall_status = 'in_progress'
  await saveState(state)
  console.log('PHASE_CLARIFICATION_COMPLETE')
}
