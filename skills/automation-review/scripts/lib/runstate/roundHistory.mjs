// Which round builds earlier runs of a pipeline already reviewed (SPEC D2 "build filter against history").
// Reads the OWN profile's run.json files only: legacy profiles have no `round`. The pure half is reviewedFrom.
import { join } from 'node:path'
import { readJsonOrNull } from './runFiles.mjs'
import { listNames } from './runFolder.mjs'

const keyOf = (r) => `${r.job}#${r.build}`

/** Pure: the union of `round.reviewed` and `round.passed` (a clean round's green builds) over the runs of `roundId`, each build once, in first-seen order. */
export const reviewedFrom = (runs, roundId) => {
  const all = runs.filter((r) => r?.round?.roundId === roundId).flatMap((r) => [...(r.round.reviewed ?? []), ...(r.round.passed ?? [])])
  return all.filter((r, i) => all.findIndex((s) => keyOf(s) === keyOf(r)) === i).map((r) => ({ job: r.job, build: r.build }))
}

export const reviewedBuilds = async ({ profileDir: dir, roundId }) => {
  const folders = (await listNames(dir)).toSorted()
  const runs = await Promise.all(folders.map((f) => readJsonOrNull(join(dir, f, 'run.json'))))
  return reviewedFrom(runs, roundId)
}
