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

// Pure: build the output path for a skill run
export function buildOutputPath(home, skillName, date = new Date()) {
  return join(home, 'output', skillName, formatDate(date))
}

// I/O: resolve and create the output directory for a skill run
export function resolveOutputDir(skillName) {
  const home = process.env.QA_SKILLS_HOME ?? resolve(homedir(), '.qa-skills')
  const dir = buildOutputPath(home, skillName)
  mkdirSync(dir, { recursive: true })
  return dir
}
