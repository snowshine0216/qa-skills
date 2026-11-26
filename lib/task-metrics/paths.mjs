// Where a task's metrics record lives: <runDir>/metrics/<slug>.json (SPEC D3). Pure.
// The slug is filesystem-safe and deterministic. When any character had to be replaced (or the id
// was capped), a short sha1 of the raw id is appended so ids differing only there stay apart.
import { createHash } from 'node:crypto'
import { join } from 'node:path'

const UNSAFE = /[^A-Za-z0-9._-]/g
const MAX_STEM = 120
const HASH_LENGTH = 8

const shortHash = (text) => createHash('sha1').update(text).digest('hex').slice(0, HASH_LENGTH)

// A leading dot would hide the file or make it `.`/`..`.
const safeStem = (taskId) => taskId.replace(UNSAFE, '_').replace(/^\./, '_').replace(/^_\./, '__')

export const taskMetricsSlug = (taskId) => {
  if (typeof taskId !== 'string' || taskId === '') throw new Error('taskMetricsSlug: task id must be a non-empty string')
  const stem = safeStem(taskId)
  const changed = stem !== taskId || stem.length > MAX_STEM
  return changed ? `${stem.slice(0, MAX_STEM)}-${shortHash(taskId)}` : stem
}

export const METRICS_DIR = 'metrics'
export const VERSIONS_DIR = 'versions'

export const metricsDirOf = (runDir) => join(runDir, METRICS_DIR)

export const taskMetricsPath = (runDir, taskId) => join(metricsDirOf(runDir), `${taskMetricsSlug(taskId)}.json`)
