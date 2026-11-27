// The files a plan folder's TLA+ and PBT machine time comes from (SPEC-plan-run-metrics M2). Read-only.
//   tlcRuns: the run.json (formal-tlc-run/v1) each <feature-dir>/formal/runs.jsonl pointer names; the
//            pointer's `run` is relative to the main root. A bad line, a missing file, a pointer that
//            escapes the main root, or a symlinked run.json is skipped.
//   coverage: <feature-dir>/formal/coverage.json (formal-coverage/v1), or null.
//   pbtRuns: <main>/output/qa-formal/pbt/*/summary.json (formal-pbt-run/v1, where pbt-summary.mjs writes
//            them) whose featureKey is this folder's key; a surface run (featureKey null) never counts.
// Every file is read with lstat first (never through a symlink) and under a size cap; the pointer list
// and the PBT scan are capped too. Unreadable input is skipped, never thrown: machineByRound treats a
// missing run as no machine time.
//   activity: the ISO timestamps of agent work these files prove (each TLC run's startedAt, the coverage
//            `at`, each attributed PBT run's startedAt), for the record builder's unstamped-activity rule.
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'

const MAX_JSON_BYTES = 256 * 1024
const MAX_LIST_BYTES = 1024 * 1024
const MAX_POINTERS = 1000
const MAX_PBT_DIRS = 1000
const POINTER_SCHEMA = 'formal-tlc-run-pointer/v1'
const PBT_DIR = join('output', 'qa-formal', 'pbt')

const regularFileOf = (path, maxBytes) => {
  try {
    const stat = lstatSync(path)
    return stat.isFile() && stat.size <= maxBytes ? readFileSync(path, 'utf8') : null
  } catch {
    return null
  }
}

const parseOrNull = (text) => {
  try {
    return text === null ? null : JSON.parse(text)
  } catch {
    return null
  }
}

const readJson = (path) => parseOrNull(regularFileOf(path, MAX_JSON_BYTES))

const inside = (root, path) => {
  const rel = relative(root, path)
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

// A pointer's run file, only when it stays under the main root after symlinks resolve.
const pointedRun = (realRoot) => (pointer) => {
  if (pointer?.schema !== POINTER_SCHEMA || typeof pointer.run !== 'string' || isAbsolute(pointer.run)) return null
  const path = resolve(realRoot, pointer.run)
  if (!inside(realRoot, path) || !existsSync(path)) return null
  try {
    return inside(realRoot, realpathSync(path)) ? readJson(path) : null
  } catch {
    return null
  }
}

const tlcRunsOf = (featureDir, realRoot) => {
  const text = regularFileOf(join(featureDir, 'formal', 'runs.jsonl'), MAX_LIST_BYTES)
  if (text === null || realRoot === null) return []
  return text.split('\n').filter((l) => l.trim()).slice(0, MAX_POINTERS)
    .map(parseOrNull).map(pointedRun(realRoot)).filter(Boolean)
}

const pbtRunsOf = (realRoot, featureKey) => {
  const dir = realRoot === null ? null : join(realRoot, PBT_DIR)
  if (featureKey === null || dir === null || !existsSync(dir) || !lstatSync(dir).isDirectory()) return []
  return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).slice(0, MAX_PBT_DIRS)
    .map((e) => readJson(join(dir, e.name, 'summary.json')))
    .filter((run) => run?.featureKey === featureKey)
}

const realOrNull = (path) => {
  try {
    return realpathSync(path)
  } catch {
    return null
  }
}

const activityOf = ({ tlcRuns, coverage, pbtRuns }) => [
  ...tlcRuns.map((run) => run?.startedAt), coverage?.at, ...pbtRuns.map((run) => run?.startedAt),
].filter((ts) => typeof ts === 'string')

/** { featureDir, mainRoot, featureKey } → { tlcRuns, coverage, pbtRuns } for machineByRound, plus activity. Never throws. */
export const readMachineInputs = ({ featureDir, mainRoot, featureKey }) => {
  const realRoot = realOrNull(mainRoot)
  const inputs = {
    tlcRuns: tlcRunsOf(featureDir, realRoot),
    coverage: readJson(join(featureDir, 'formal', 'coverage.json')),
    pbtRuns: pbtRunsOf(realRoot, featureKey),
  }
  return { ...inputs, activity: activityOf(inputs) }
}
