// I/O helper: the earlier runs of a profile and its legacy profiles, merged (SPEC D1). Each run keeps its own
// profile id, folder and run folder directory; `sources` is the view filter of the profile it came from.
import { join } from 'node:path'
import { earlierRuns, MAX_RUNS, runOrder } from './historyAssemble.mjs'
import { historySources } from './historySources.mjs'
import { listNames } from './runFolder.mjs'

const defaultDirOf = (dataRoot, profileId) => join(dataRoot, 'output', 'automation-review', profileId)

/** Earlier runs than `runId` across the profile and its legacy profiles, latest first by reviewDate then n. */
export const listEarlierRuns = async ({ dataRoot, profile, runId, list = listNames, dirOf = defaultDirOf }) => {
  const per = await Promise.all(historySources(profile).map(async ({ profileId, sources }) => {
    const dir = dirOf(dataRoot, profileId)
    const names = await list(dir)
    return earlierRuns(names, profileId, runId, { limit: Infinity }).map((r) => ({ ...r, profileId, sources, profileDir: dir, dir: join(dir, r.folder) }))
  }))
  return per.flat().toSorted(runOrder).slice(0, MAX_RUNS)
}
