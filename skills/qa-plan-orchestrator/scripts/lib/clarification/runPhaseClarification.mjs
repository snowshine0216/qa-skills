import { nowIso } from '../../../../../lib/json-io.mjs'
import { isFrozenBoundTask } from '../evidence/operatorExtraKeys.mjs'
import { loadState, saveState } from '../workflowState/runStateIO.mjs'
import { clearPhaseHalt, persistPhaseHalt } from '../workflowState/phaseHaltPersistence.mjs'
import { runClarificationGate } from './gate.mjs'
import { recaptureAuthoringEvidence } from './recaptureAuthoring.mjs'
import { parseReaskIds } from './reask.mjs'
import { readFile } from 'node:fs/promises'
import { applyStallRule, clearStall } from '../stall/stallRule.mjs'
import { stallQuestion } from '../stall/stallQuestions.mjs'
import { resealCurrentSpineCoverage } from '../spineEvidence/resealCurrentSpineCoverage.mjs'

const PHASE_ID = 'phase_clarification'

// Stall fingerprint IDs: the question_ids of the packet the halt names.
async function askedQuestionIds(error) {
  const packetPath = /^PACKET: (.+)$/m.exec(error instanceof Error ? error.message : '')?.[1]?.trim()
  if (!packetPath) return []
  try {
    const packet = JSON.parse(await readFile(packetPath, 'utf8'))
    return (packet.items ?? []).map((item) => item.question_id ?? item.id).filter(Boolean)
  } catch {
    return []
  }
}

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
  } catch (caught) {
    const error = await applyStallRule({
      runDir, phaseId: PHASE_ID, error: caught, ids: await askedQuestionIds(caught),
      question: (reasonCode) => stallQuestion({ featureId, phaseId: PHASE_ID, reasonCode }),
    })
    await persistPhaseHalt({ featureId, runDir, phaseId: PHASE_ID, state, error })
    throw error
  }
  await clearStall({ runDir, phaseId: PHASE_ID })
  clearPhaseHalt({ phaseId: PHASE_ID, state })
  state.task.current_phase = PHASE_ID
  state.task.overall_status = 'in_progress'
  await saveState(state)
  console.log('PHASE_CLARIFICATION_COMPLETE')
}
