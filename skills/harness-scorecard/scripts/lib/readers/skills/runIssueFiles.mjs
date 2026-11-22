// readRunIssueFiles: a run folder's `findings/issues/I-xx.md` files. I/O edge; read-only.
// Only reads inside the run folder: a symlink is followed only when its real path stays inside,
// and the issues folder itself must resolve inside the run folder.
import { readdirSync, realpathSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { readCandidate } from '../shared/files.mjs'
import { issueIdOf } from './runIssues.mjs'

const ISSUES = join('findings', 'issues')
const ISSUE_FILE = /^I-\d+(?:[-.][^/]*)?\.md$/

const inside = (base, path) => {
  const rel = relative(base, path)
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !rel.startsWith(sep)
}

const realOrNull = (path) => {
  try {
    return realpathSync(path)
  } catch {
    return null
  }
}

const entriesOf = (dir) => {
  try {
    return readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

// → { id, rel, text, hash } | { id, rel, error }
const readOne = (realRun, dir, name) => {
  const rel = `findings/issues/${name}`
  const real = realOrNull(join(dir, name))
  if (!real || !inside(realRun, real)) return { id: issueIdOf(name), rel, error: 'OUTSIDE_RUN_DIR' }
  try {
    return { id: issueIdOf(name), rel, ...readCandidate(real) }
  } catch (error) {
    return { id: issueIdOf(name), rel, error: /^CANDIDATE_/.test(error.message) ? error.message : 'UNREADABLE' }
  }
}

const byId = (a, b) => Number(a.id.slice(2)) - Number(b.id.slice(2)) || a.rel.localeCompare(b.rel)

export const readRunIssueFiles = (runDir) => {
  const realRun = realOrNull(runDir)
  const dir = join(runDir, ISSUES)
  const realDir = realOrNull(dir)
  if (!realRun || !realDir || !inside(realRun, realDir)) return []
  return entriesOf(dir)
    .filter((e) => ISSUE_FILE.test(e.name) && (e.isFile() || e.isSymbolicLink()))
    .map((e) => readOne(realRun, dir, e.name))
    .sort(byId)
}
