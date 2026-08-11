// Post-validation dispatcher, extracted out of runPhase.mjs (batch-8,
// postValidate domain seam). All eight postValidatePhaseN leaves are now
// physically homed (batch-8 steps 8-19); this is the thin dispatch table
// runSpawnPhase calls after a phase's agent output is on disk.
import { loadState } from '../workflowState/runStateIO.mjs'
import { postValidatePhase1 } from './postValidatePhase1.mjs'
import { postValidatePhase3 } from './postValidatePhase3.mjs'
import { postValidatePhase4a } from './postValidatePhase4a.mjs'
import { postValidatePhase4b } from './postValidatePhase4b.mjs'
import { postValidatePhase4c } from './postValidatePhase4c.mjs'
import { postValidatePhase5a } from './postValidatePhase5a.mjs'
import { postValidatePhase5b } from './postValidatePhase5b.mjs'
import { postValidatePhase6 } from './postValidatePhase6.mjs'
import { readFrozenRuntime } from '../frozenEvidence/runtime.mjs'
import { assertFrozenPostValidationGate } from '../frozenEvidence/frozenGapGate.mjs'

export async function runPostValidation(featureId, runDir, phaseId, phaseDurationMs = 0) {
  const runtime = await readFrozenRuntime({ runDir })
  await assertFrozenPostValidationGate({ runDir, phaseId, runtime })
  const state = await loadState(featureId, runDir)
  if (phaseId === 'phase1') {
    await postValidatePhase1(state)
  } else if (phaseId === 'phase3') {
    await postValidatePhase3(featureId, runDir, state)
  } else if (phaseId === 'phase4a') {
    await postValidatePhase4a(featureId, runDir, state, phaseDurationMs)
  } else if (phaseId === 'phase4c') {
    await postValidatePhase4c(featureId, runDir, state)
  } else if (phaseId === 'phase4b') {
    await postValidatePhase4b(runDir, state)
  } else if (phaseId === 'phase5a') {
    await postValidatePhase5a(featureId, runDir, state)
  } else if (phaseId === 'phase5b') {
    await postValidatePhase5b(featureId, runDir, state)
  } else if (phaseId === 'phase6') {
    await postValidatePhase6(runDir, state)
  } else {
    throw new Error(`Unsupported post phase: ${phaseId}`)
  }
}
