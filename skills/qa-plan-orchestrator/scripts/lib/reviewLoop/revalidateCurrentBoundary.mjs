import { loadState } from '../workflowState/runStateIO.mjs'

export async function runRevalidateCurrentBoundary({ featureId, runDir, phaseId, postValidate }) {
  if (phaseId !== 'phase5a') return false
  const state = await loadState(featureId, runDir)
  if (state.task.review_transition?.action !== 'revalidate_current') return false
  await postValidate(featureId, runDir, phaseId, 0)
  return true
}
