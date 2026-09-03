import { writeArtifactLookup } from '../artifact/artifactLookup.mjs'
import { isFrozenBoundTask } from '../evidence/operatorExtraKeys.mjs'
import { resolveDecisionContext } from '../featureRouting/decisionContext.mjs'
import { redispatchStaleSourceEvidence } from '../refine/redispatchStaleSourceEvidence.mjs'
import { resolveRefineSpine } from '../refine/resolveRefineSpine.mjs'
import { loadState } from '../workflowState/runStateIO.mjs'

export async function recaptureAuthoringEvidence({ featureId, runDir, env = process.env }) {
  const state = await loadState(featureId, runDir)
  if (isFrozenBoundTask(state.task)) return
  await redispatchStaleSourceEvidence({ featureId, runDir, task: state.task, run: state.run })
  await writeArtifactLookup(featureId, runDir)
  const decisionContext = await resolveDecisionContext({
    featureId,
    task: state.task,
    env,
    allowTaskSelfHeal: false,
  })
  if (!decisionContext.ok) {
    const error = new Error(decisionContext.haltText)
    error.code = 5
    throw error
  }
  await resolveRefineSpine(featureId, runDir, decisionContext)
}
