// I/O: find and read every output/**/metrics/*.json (SPEC D6). Read-only, bounded depth, no symlinks,
// never metrics/versions/ (only the files directly in a metrics folder are read), size-capped.
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { validateTaskMetrics } from '../../../../../../lib/task-metrics/validate.mjs'
import { readCandidate } from '../shared/files.mjs'

const METRICS = 'metrics'
// Folders between output/ and a metrics folder: automation-review/<profile>/<run>/handoff/fix/<slug> is 6.
const MAX_ANCESTORS = 6
const MAX_BYTES = 1024 * 1024
const SKIP = new Set(['node_modules', '.git'])

const entriesOf = (dir) => {
  try {
    return readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

const dirsOf = (entries) => entries.filter((e) => e.isDirectory() && !e.isSymbolicLink() && !SKIP.has(e.name)).map((e) => e.name).sort()

// segments: folders below output/. → POSIX paths of the .json files directly inside metrics folders.
const walk = (outputRoot, segments, allowReview) => {
  const entries = entriesOf(join(outputRoot, ...segments))
  const own = segments.at(-1) === METRICS
    ? entries.filter((e) => e.isFile() && !e.isSymbolicLink() && e.name.endsWith('.json')).map((e) => [...segments, e.name].join('/')).sort()
    : []
  if (own.length > 0 || segments.at(-1) === METRICS || segments.length > MAX_ANCESTORS) return own
  const next = dirsOf(entries).filter((name) => allowReview || segments.length > 0 || name !== 'automation-review')
  return next.flatMap((name) => walk(outputRoot, [...segments, name], allowReview))
}

export const metricsFiles = (outputRoot, { allowReview = true } = {}) => walk(outputRoot, [], allowReview)

const problem = (ref, detail) => ({ ref, reason: 'INVALID_TASK_METRICS', detail })
const firstLine = (text) => String(text).split('\n')[0]

/** → { record, hash } | { problem }. A file that is unreadable, not JSON or not valid is a problem. */
export const readMetricsFile = (outputRoot, ref) => {
  let file
  try {
    file = readCandidate(join(outputRoot, ...ref.split('/')), { maxBytes: MAX_BYTES })
  } catch (error) {
    return { problem: problem(ref, /^CANDIDATE_/.test(error.message) ? error.message : 'UNREADABLE') }
  }
  let record
  try {
    record = JSON.parse(file.text)
  } catch {
    return { problem: problem(ref, 'not valid JSON') }
  }
  const errors = validateTaskMetrics(record)
  return errors.length ? { problem: problem(ref, firstLine(errors[0])) } : { record, hash: file.hash }
}
