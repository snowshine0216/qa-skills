// The result body of a `run` that finds nothing to review in the round (SPEC D2). Pure. No run folder is written.
//   ROUND_ALREADY_REVIEWED  every finished failing build of the round was reviewed by an earlier run
//   ROUND_PENDING           nothing finished and failing; some round jobs are building, queued or awaiting
//   NO_ROUND                no parent multijob carries a platform version (or none at the requested one)
import { roundOutcome } from '../adapters/wdio-jenkins/roundJobs.mjs'

const RESULTS = Object.freeze({ 'already-reviewed': 'ROUND_ALREADY_REVIEWED', pending: 'ROUND_PENDING', 'no-round': 'NO_ROUND' })

const NOTES = Object.freeze({
  ROUND_ALREADY_REVIEWED: 'every finished failing build of this round was reviewed by an earlier run; nothing to do',
  ROUND_PENDING: 'no finished failing build to review yet; the pending jobs are listed. A later run picks them up',
  NO_ROUND: 'no parent multijob carries a platform version (or none at the requested --platform-version); see stragglers',
})

/** @returns {object | null} the body to return, or null when the round has failing builds to review */
export const roundSkipBody = (round, pipeline) => {
  const result = RESULTS[roundOutcome(round)]
  if (!result) return null
  return {
    exitCode: 0, command: 'run', result, pipeline, roundId: round.roundId, platformVersion: round.platformVersion, message: NOTES[result],
    alreadyReviewed: round.alreadyReviewed.length, pending: round.pending, stragglers: round.stragglers.length, excluded: round.excluded.length,
    ...(round.warnings?.length > 0 ? { warnings: round.warnings } : {}),
  }
}
