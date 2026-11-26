// The round, selected BEFORE a run folder exists (SPEC D2): `run` asks it first so an already-reviewed or
// still-pending round writes no folder. I/O through `io.jenkins` and the pipeline's own run folders only.
import { selectRoundLive } from '../adapters/wdio-jenkins/roundGather.mjs'
import { snapshotViews } from '../adapters/wdio-jenkins/gather.mjs'
import { reviewedBuilds } from './roundHistory.mjs'

export const pipelineOf = (profile) => profile.pipeline ?? profile.id

/** @returns {Promise<{ snapshots, round } | { error: Error }>} the view snapshots and the selected round */
export const preselectRound = async ({ profile, io, profileDir, platformVersion = null }) => {
  try {
    const snapshots = await snapshotViews(profile, io)
    const reviewedFor = (roundId) => reviewedBuilds({ profileDir, roundId })
    const round = await selectRoundLive({ pipeline: pipelineOf(profile), snapshots, io, platformVersion, reviewedFor })
    return { snapshots, round }
  } catch (error) {
    return { error }
  }
}
