import { loadState } from '../workflowState/runStateIO.mjs'
import { runReviewRefactorRound } from '../reviewLoop/runReviewRefactorRound.mjs'

export async function dispatchPhase5bReviewReturn(featureId, runDir) {
  const { task } = await loadState(featureId, runDir)
  await runReviewRefactorRound({ phaseId: 'phase5b', featureId, runDir, task })
  throw new Error('PHASE5B_REVIEW_RETURN: expected SPAWN_MANIFEST for the next review round')
}
