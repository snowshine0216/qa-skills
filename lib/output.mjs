import { mkdirSync } from 'fs'
import { join, resolve } from 'path'
import { homedir } from 'os'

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
// Use for skills that operate on a single Jira issue (e.g. rca, explain-defect).

// Pure: build the output path for a per-issue skill run
export function buildSkillRunPath(repoRoot, skillName, runKey) {
  return join(repoRoot, 'output', skillName, runKey)
}

// I/O: create and return the output dir for a per-issue skill run.
// Detects repo root from import.meta.url — only works when invoked directly (never bundled).
export function resolveSkillRunDir(skillName, runKey) {
  const repoRoot = new URL('..', import.meta.url).pathname
  const dir = buildSkillRunPath(repoRoot, skillName, runKey)
  mkdirSync(dir, { recursive: true })
  return dir
}
