// The backfill's write edge (design-backfill.md T35, decision 10). planWrites only reads: per record its target
// (relative to output/) and a status: write, unchanged (the file already holds this exact text, so writeTaskMetrics
// would write nothing), LIVE_RECORD (the folder holds a record of the skill without context.backfill_from, or one
// that does not parse: never overwritten, the whole folder is skipped for that skill), OUTSIDE_OUTPUT (the folder
// or its metrics/ resolves outside realpath(output/)) or MISSING_FOLDER. applyWrites writes the 'write' ones
// through lib/task-metrics writeTaskMetrics (validated, atomic) and returns the paths written.
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'
import { metricsDirOf, taskMetricsPath } from '../../../../../lib/task-metrics/paths.mjs'
import { readTaskMetrics, writeTaskMetrics } from '../../../../../lib/task-metrics/writeIo.mjs'

const realOrNull = (path) => {
  try {
    return realpathSync(path)
  } catch {
    return null
  }
}

const isInside = (root, path) => {
  const rel = relative(root, path)
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

const folderStatus = (realRoot, runDir) => {
  const real = realOrNull(runDir)
  if (real === null) return 'MISSING_FOLDER'
  const metrics = metricsDirOf(runDir)
  const realMetrics = existsSync(metrics) ? realOrNull(metrics) : null
  if (!isInside(realRoot, real) || (realMetrics !== null && !isInside(realRoot, realMetrics))) return 'OUTSIDE_OUTPUT'
  return null
}

const holdsLive = (runDir, skill) => readTaskMetrics(runDir)
  .some((r) => r.record === null || (r.record?.skill === skill && !r.record?.context?.backfill_from))

const textOf = (record) => `${JSON.stringify(record, null, 2)}\n`
const readOrNull = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null)

const statusOf = (realRoot, runDir, item) => {
  const folder = folderStatus(realRoot, runDir)
  if (folder) return folder
  if (holdsLive(runDir, item.skill)) return 'LIVE_RECORD'
  return readOrNull(taskMetricsPath(runDir, item.record.task_id)) === textOf(item.record) ? 'unchanged' : 'write'
}

const relPath = (outputRoot, path) => relative(outputRoot, path).split(sep).join('/')

/** { outputRoot, items ([{ skill, targetRunDir, record, … }]) } → items with { target, status }. Read-only. */
export const planWrites = ({ outputRoot, items }) => {
  const realRoot = realOrNull(outputRoot)
  return items.map((item) => {
    const runDir = join(outputRoot, item.targetRunDir)
    const target = relPath(outputRoot, taskMetricsPath(runDir, item.record.task_id))
    return { ...item, target, status: realRoot === null ? 'MISSING_FOLDER' : statusOf(realRoot, runDir, item) }
  })
}

/** { outputRoot, plans (planWrites) } → paths (relative to output/) written. */
export const applyWrites = ({ outputRoot, plans }) => plans
  .filter((p) => p.status === 'write')
  .map((p) => relPath(outputRoot, writeTaskMetrics(join(outputRoot, p.targetRunDir), p.record, { now: new Date(p.record.recorded_at) }).path))
