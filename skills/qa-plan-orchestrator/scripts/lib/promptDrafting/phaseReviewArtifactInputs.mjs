import {
  parseDraftRound,
  resolveReadableReviewRoundPaths,
} from '../reviewLoop/reviewRoundPaths.mjs'

export async function resolveDescriptionReviewArtifacts(phaseId, featureId, runDir, task, paths) {
  if (phaseId !== 'phase6') return {}
  const reviewArtifacts = await resolveReadableReviewRoundPaths({
    phaseId: 'phase5a', featureId, runDir,
    round: Number(task.phase5a_round || parseDraftRound(paths.inputDraftPath)),
  })
  const checkpointArtifacts = await resolveReadableReviewRoundPaths({
    phaseId: 'phase5b', featureId, runDir,
    round: Number(task.phase5b_round || parseDraftRound(paths.inputDraftPath)),
  })
  return { reviewArtifacts, checkpointArtifacts }
}
