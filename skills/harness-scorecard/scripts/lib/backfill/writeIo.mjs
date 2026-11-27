// The backfill's write edge (design-backfill.md T35, decision 10). planWrites only reads: per record its target
// (relative to output/) and a status: write; unchanged (the file already holds this exact text, so writeTaskMetrics
// would write nothing); LIVE_RECORD (the folder holds a record of the skill without context.backfill_from, or one
// that does not parse: never overwritten); OUTSIDE_OUTPUT (the folder, its metrics/ or metrics/versions/ resolves
// outside realpath(output/)); MISSING_FOLDER; INVALID (taskMetricsWriteErrors: exactly what writeTaskMetrics would
// refuse, evidence files included, with the errors). Any status but write or unchanged is a blocking problem
// (planProblems), so --write is all or nothing. applyWrites writes the 'write' ones in order through
// writeTaskMetrics and stops at the first throw, returning the paths written so far and the error.
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'
import { VERSIONS_DIR, metricsDirOf, taskMetricsPath } from '../../../../../lib/task-metrics/paths.mjs'
import { readTaskMetrics, taskMetricsWriteErrors, writeTaskMetrics } from '../../../../../lib/task-metrics/writeIo.mjs'

const WRITABLE = Object.freeze(['write', 'unchanged'])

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

// An existing path must resolve inside the root; a missing one is fine (writeTaskMetrics creates it there).
const existingInside = (realRoot, path) => !existsSync(path) || isInside(realRoot, realOrNull(path) ?? '')

const folderStatus = (realRoot, runDir) => {
  const real = realOrNull(runDir)
  if (real === null) return 'MISSING_FOLDER'
  const metrics = metricsDirOf(runDir)
  const inside = isInside(realRoot, real) && existingInside(realRoot, metrics) && existingInside(realRoot, join(metrics, VERSIONS_DIR))
  return inside ? null : 'OUTSIDE_OUTPUT'
}

const holdsLive = (runDir, skill) => readTaskMetrics(runDir)
  .some((r) => r.record === null || (r.record?.skill === skill && !r.record?.context?.backfill_from))

const textOf = (record) => `${JSON.stringify(record, null, 2)}\n`
const readOrNull = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null)

const statusOf = (realRoot, runDir, item) => {
  const folder = folderStatus(realRoot, runDir)
  if (folder) return { status: folder }
  if (holdsLive(runDir, item.skill)) return { status: 'LIVE_RECORD' }
  const errors = taskMetricsWriteErrors(runDir, item.record)
  if (errors.length > 0) return { status: 'INVALID', errors }
  return { status: readOrNull(taskMetricsPath(runDir, item.record.task_id)) === textOf(item.record) ? 'unchanged' : 'write' }
}

const relPath = (outputRoot, path) => relative(outputRoot, path).split(sep).join('/')

/** { outputRoot, items ([{ skill, targetRunDir, record, … }]) } → items with { target, status, errors? }. Read-only. */
export const planWrites = ({ outputRoot, items }) => {
  const realRoot = realOrNull(outputRoot)
  return items.map((item) => {
    const runDir = join(outputRoot, item.targetRunDir)
    const target = relPath(outputRoot, taskMetricsPath(runDir, item.record.task_id))
    return { ...item, target, ...(realRoot === null ? { status: 'MISSING_FOLDER' } : statusOf(realRoot, runDir, item)) }
  })
}

/** plans → one blocking problem per plan that cannot be written (code = its status, detail = its target). Pure. */
export const planProblems = (plans) => plans.filter((p) => !WRITABLE.includes(p.status)).map((p) => ({
  skill: p.skill, runDir: p.runDir, code: p.status, detail: p.errors?.length ? `${p.target}: ${p.errors.join('; ')}` : p.target,
}))

const messageOf = (err) => (err instanceof Error ? err.message : String(err))

/** { outputRoot, plans (planWrites) } → { written: paths relative to output/, error: null | text of the first failed write }. */
export const applyWrites = ({ outputRoot, plans }) => plans.filter((p) => p.status === 'write').reduce((acc, p) => {
  if (acc.error) return acc
  try {
    const { path } = writeTaskMetrics(join(outputRoot, p.targetRunDir), p.record, { now: new Date(p.record.recorded_at) })
    return { ...acc, written: [...acc.written, relPath(outputRoot, path)] }
  } catch (err) {
    return { ...acc, error: `${p.record.task_id}: ${messageOf(err)}` }
  }
}, { written: [], error: null })
