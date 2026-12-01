import { lstatSync, mkdirSync } from 'fs'
import { isAbsolute, join, relative, resolve } from 'path'
import { homedir } from 'os'
import { resolveMainRepoRoot } from './run-trace/paths.mjs'

// Pure: format a date as YYYY-MM-DD
function formatDate(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

// --- Daily-summary skills (date-keyed, QA_SKILLS_HOME-rooted) ---
// Use for skills that produce periodic reports (e.g. qa-summary).

// Pure: build the output path for a date-based skill run
export function buildOutputPath(home, skillName, date = new Date()) {
  return join(home, 'output', skillName, formatDate(date))
}

// I/O: resolve and create the date-based output directory for a skill run
export function resolveOutputDir(skillName) {
  const home = process.env.QA_SKILLS_HOME ?? resolve(homedir(), '.qa-skills')
  const dir = buildOutputPath(home, skillName)
  mkdirSync(dir, { recursive: true })
  return dir
}

// --- Per-issue skills (issue-key-keyed, repo-root) ---
// Use for skills that operate on a single Jira issue (e.g. rca, single-defects-analysis).

// Pure: build the output path for a per-issue skill run
export function buildSkillRunPath(repoRoot, skillName, runKey) {
  return join(repoRoot, 'output', skillName, runKey)
}

export function buildAuthoritativeOutputRoot(mainRoot) {
  if (!isAbsolute(mainRoot)) throw new Error('Authoritative output requires an absolute main worktree root')
  return join(mainRoot, 'output')
}

export function assertNoSymlinkComponents(root, candidate) {
  const offset = relative(root, candidate)
  let current = root
  for (const component of ['', ...offset.split('/').filter(Boolean)]) {
    current = component ? join(current, component) : current
    try {
      if (lstatSync(current).isSymbolicLink()) {
        throw new Error(`Authoritative output path contains a symlink: ${current}`)
      }
    } catch (error) {
      if (error.code === 'ENOENT') break
      throw error
    }
  }
  return candidate
}

export function resolveAuthoritativeOutputPath(mainRoot, ...parts) {
  const outputRoot = buildAuthoritativeOutputRoot(mainRoot)
  const candidate = resolve(outputRoot, ...parts)
  const offset = relative(outputRoot, candidate)
  if (!offset || (!offset.startsWith('..') && !isAbsolute(offset))) {
    return assertNoSymlinkComponents(outputRoot, candidate)
  }
  throw new Error('Authoritative output path must remain beneath the main worktree output directory')
}

// I/O: create and return the output dir for a per-issue skill run.
// Data root is the primary checkout (or an explicit fixture override), never
// this module's location — a managed clone must not mint output/ locally.
export function resolveSkillRunDir(skillName, runKey, options = {}) {
  const repoRoot = options.mainRoot || resolveMainRepoRoot({
    env: options.env,
    cwd: options.cwd,
    lookupManagedSourceRepo: options.lookupManagedSourceRepo,
  })
  const dir = buildSkillRunPath(repoRoot, skillName, runKey)
  mkdirSync(dir, { recursive: true })
  return dir
}
