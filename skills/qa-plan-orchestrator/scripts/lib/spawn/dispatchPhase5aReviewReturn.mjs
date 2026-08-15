import { loadState } from '../workflowState/runStateIO.mjs'
import { runReviewRefactorRound } from '../reviewLoop/runReviewRefactorRound.mjs'

export async function dispatchPhase5aReviewReturn(featureId, runDir) {
  const { task } = await loadState(featureId, runDir)
  await runReviewRefactorRound({ phaseId: 'phase5a', featureId, runDir, task })
  throw new Error('PHASE5A_REVIEW_RETURN: expected SPAWN_MANIFEST for the next review round')
}
