// Task-metrics file I/O (SPEC D3): the boundary that validates, versions and writes records.
// writeTaskMetrics validates (throws an Error carrying `.errors`), checks every evidence path exists
// in the run folder, keeps a changed previous file in metrics/versions/, then writes atomically
// (temp file + rename). readTaskMetrics reads metrics/*.json (never versions/) with their errors.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { VERSIONS_DIR, metricsDirOf, taskMetricsPath, taskMetricsSlug } from './paths.mjs'
import { validateTaskMetrics } from './validate.mjs'
import { lossErrors } from './noLoss.mjs'

const invalid = (errors) => Object.assign(new Error(`invalid task metrics record: ${errors.join('; ')}`), { errors })

const missingEvidence = (runDir, evidence) =>
  evidence.flatMap((rel, i) => (existsSync(join(runDir, rel)) ? [] : [`evidence[${i}]: does not exist in the run folder`]))

const readOrNull = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null)

const timeSafe = (date) => date.toISOString().replace(/[:.]/g, '-')

// A free versions/ name: the instant, then -2, -3… when one exists already.
const freeVersionPath = (dir, stem) => {
  const candidates = [`${stem}.json`, ...Array.from({ length: 999 }, (_, i) => `${stem}-${i + 2}.json`)]
  return join(dir, candidates.find((name) => !existsSync(join(dir, name))))
}

const keepVersion = (runDir, taskId, path, now) => {
  const dir = join(metricsDirOf(runDir), VERSIONS_DIR)
  mkdirSync(dir, { recursive: true })
  const versionPath = freeVersionPath(dir, `${taskMetricsSlug(taskId)}.${timeSafe(now)}`)
  copyFileSync(path, versionPath)
  return versionPath
}

const writeAtomic = (path, text) => {
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`
  try {
    writeFileSync(tmp, text, { flag: 'wx' })
    renameSync(tmp, path)
  } finally {
    rmSync(tmp, { force: true })
  }
}

const storedRecord = (runDir, taskId) => {
  const text = readOrNull(taskMetricsPath(runDir, taskId))
  if (text === null) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// Read-only: the errors writeTaskMetrics would throw for this record ([] = it would write). Validation errors
// first; then missing evidence files; then a loss (noLoss.mjs): a known cost or model the stored file holds and
// this record would drop, which happens when the session transcript was deleted after the first write.
export const taskMetricsWriteErrors = (runDir, record) => {
  const errors = validateTaskMetrics(record, { runDir })
  if (errors.length > 0) return errors
  const missing = missingEvidence(runDir, record.evidence)
  return missing.length > 0 ? missing : lossErrors(storedRecord(runDir, record.task_id), record)
}

// → { path, versionPath }: versionPath is the kept previous file, or null when none changed.
export const writeTaskMetrics = (runDir, record, { now = new Date() } = {}) => {
  const all = taskMetricsWriteErrors(runDir, record)
  if (all.length > 0) throw invalid(all)
  const path = taskMetricsPath(runDir, record.task_id)
  const text = `${JSON.stringify(record, null, 2)}\n`
  const previous = readOrNull(path)
  if (previous === text) return { path, versionPath: null }
  mkdirSync(metricsDirOf(runDir), { recursive: true })
  const versionPath = previous === null ? null : keepVersion(runDir, record.task_id, path, now)
  writeAtomic(path, text)
  return { path, versionPath }
}

const parseRecord = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

const readOne = (path, runDir) => {
  const record = parseRecord(readFileSync(path, 'utf8'))
  if (record === undefined) return { path, record: null, errors: ['(file): not valid JSON'] }
  return { path, record, errors: validateTaskMetrics(record, { runDir }) }
}

// → [{ path, record, errors }] sorted by file name; [] when the run has no metrics folder.
export const readTaskMetrics = (runDir) => {
  const dir = metricsDirOf(runDir)
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.json'))
    .map((e) => e.name)
    .sort()
    .map((name) => readOne(join(dir, name), runDir))
}
