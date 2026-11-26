// Human-effort log I/O (SPEC-contract-ext C2): append to and read <run-dir>/metrics/human-effort.jsonl.
// The run folder must exist; the metrics folder and the log are never written through a symlink.
import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { metricsDirOf } from './paths.mjs'
import { EFFORT_FILE, validateEffortEntry } from './effort.mjs'

const isSymlink = (path) => existsSync(path) && lstatSync(path).isSymbolicLink()

export const effortPathOf = (runDir) => join(metricsDirOf(runDir), EFFORT_FILE)

/** Appends one validated entry; throws on an invalid entry, a missing run folder or a symlink. → the log path. */
export const appendEffort = (runDir, entry) => {
  const errors = validateEffortEntry(entry)
  if (errors.length) throw new Error(`invalid effort entry: ${errors.join('; ')}`)
  if (!existsSync(runDir) || !lstatSync(runDir).isDirectory()) throw new Error(`run folder does not exist: ${runDir}`)
  const dir = metricsDirOf(runDir)
  const path = effortPathOf(runDir)
  if (isSymlink(dir) || isSymlink(path)) throw new Error('refusing to write the effort log through a symlink')
  mkdirSync(dir, { recursive: true })
  appendFileSync(path, `${JSON.stringify(entry)}\n`)
  return path
}

const parseLine = (line, i) => {
  try {
    const entry = JSON.parse(line)
    const errors = validateEffortEntry(entry)
    return errors.length ? { error: `line ${i + 1}: ${errors.join('; ')}` } : { entry }
  } catch {
    return { error: `line ${i + 1}: not JSON` }
  }
}

/** → { entries, errors }: valid entries in order, and one error per bad line. A missing log is empty. */
export const readEffort = (runDir) => {
  const path = effortPathOf(runDir)
  if (!existsSync(path) || isSymlink(path)) return { entries: [], errors: [] }
  const parsed = readFileSync(path, 'utf8').split('\n').map((line, i) => (line.trim() ? parseLine(line, i) : null)).filter(Boolean)
  return { entries: parsed.filter((p) => p.entry).map((p) => p.entry), errors: parsed.filter((p) => p.error).map((p) => p.error) }
}
