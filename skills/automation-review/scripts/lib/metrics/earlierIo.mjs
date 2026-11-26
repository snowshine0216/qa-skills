// The record of the same task in an earlier fire of the same round (SPEC D4 re-review / re-run). I/O edge, read-only.
// Fires of one round are the profile's run folders `<date>`, `<date>-2` …; the newest earlier record is authoritative
// until this run writes its own (the scorecard dedupes by task_id within a round and reads the newest file).
import { join } from 'node:path'
import { readTaskMetrics, taskMetricsPath } from '../../../../../lib/task-metrics/index.mjs'
import { readJsonOrNull } from '../runstate/runFiles.mjs'
import { listNames } from '../runstate/runFolder.mjs'

const parentOf = (run) => (run?.round?.parents ?? []).map((p) => `${p.project}#${p.build}`).join(',')

/** @returns {Promise<{ record, parentChanged } | null>} */
export const earlierRecord = async ({ runDir, run, taskId, roundId }) => {
  const profileDir = join(runDir, '..')
  const folders = (await listNames(profileDir)).filter((n) => /^\d{4}-\d{2}-\d{2}(-\d+)?$/.test(n) && join(profileDir, n) !== runDir)
  const earlier = []
  for (const name of folders.sort()) {
    const dir = join(profileDir, name)
    const found = readTaskMetrics(dir).find((r) => r.path === taskMetricsPath(dir, taskId) && r.errors.length === 0 && r.record.round_id === roundId)
    if (found && dir < runDir) earlier.push({ dir, record: found.record })
  }
  const newest = earlier.at(-1)
  if (!newest) return null
  const before = await readJsonOrNull(join(newest.dir, 'run.json'))
  return { record: newest.record, parentChanged: parentOf(before) !== '' && parentOf(before) !== parentOf(run) }
}
