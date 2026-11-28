// I/O for automation-review fix folders: <run>/handoff/fix/ holds per case a handoff packet
// <slug>.json, a folder <slug>/ once a fix started and <slug>.result.json once it ended
// (SPEC-verify-areview-cost §4.3). A case is a folder or a result file; a packet alone was never
// attempted. Read-only, size-capped, no symlinks (files.mjs). Each case comes back as the input of
// buildFixRows; a file that fails to read is a quarantine entry and counts as missing.
import { join, relative, sep } from 'node:path'
import { FIX_FILES } from './fixes.mjs'
import { listDirs, listFiles, readChecked } from './files.mjs'

const RESULT = '.result.json'
const asIs = (value) => ({ value })
const posix = (path) => path.split(sep).join('/')

// slug → whether its folder is a real directory (a symlinked folder is never read through).
const slugsOf = (dataRoot, dir) => {
  const folders = new Set(listDirs(dataRoot, dir))
  const results = listFiles(dataRoot, dir).filter((n) => n.endsWith(RESULT)).map((n) => n.slice(0, -RESULT.length))
  return [...new Set([...folders, ...results])].sort().map((slug) => ({ slug, hasFolder: folders.has(slug) }))
}

// → { held: { value, hash } | null, problem: quarantine entry | null }
const readOne = (dataRoot, abs, ref) => {
  const read = readChecked(dataRoot, abs, asIs, 'NOT_JSON')
  if (read === null) return { held: null, problem: null }
  if (read.problem) return { held: null, problem: { ref, reason: read.problem.reason, detail: read.problem.detail ?? null, kind: 'fix' } }
  return { held: { value: read.value, hash: read.hash }, problem: null }
}

const readCase = (dataRoot, dir, runId, { slug, hasFolder }) => {
  const dirRef = posix(relative(join(dataRoot, 'output'), dir))
  const ref = `${dirRef}/${slug}`
  const inFolder = hasFolder ? FIX_FILES.map((name) => [name, join(dir, slug, ...name.split('/')), `output/${ref}/${name}`]) : []
  const named = [
    ...inFolder,
    ['result', join(dir, `${slug}${RESULT}`), `output/${dirRef}/${slug}${RESULT}`],
    ['packet', join(dir, `${slug}.json`), `output/${dirRef}/${slug}.json`],
  ].map(([name, abs, fileRef]) => [name, readOne(dataRoot, abs, fileRef)])
  const { result = null, packet = null, ...files } = Object.fromEntries(named.map(([name, r]) => [name, r.held]))
  return { fix: { runId, slug, ref, files, result, packet }, problems: named.map(([, r]) => r.problem).filter(Boolean) }
}

/** runs: readRuns() output → { cases, quarantine } over every run's handoff/fix/. */
export const readFixCases = (dataRoot, runs) => {
  const read = runs.flatMap((run) => {
    const dir = join(dataRoot, run.ref, 'handoff', 'fix')
    return slugsOf(dataRoot, dir).map((entry) => readCase(dataRoot, dir, run.runId, entry))
  })
  return { cases: read.map((r) => r.fix), quarantine: read.flatMap((r) => r.problems) }
}
