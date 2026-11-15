// Test support: one temp folder per scenario = the recorded base fixtures + overrides + the fake
// jira-read.sh. No network: readJira spawns the fake script, which only reads this folder.
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'jira')
const BASE = join(FIXTURES, 'base')

export const fixture = (name) => JSON.parse(readFileSync(join(BASE, `${name}.json`), 'utf8'))

const writeOverride = (dir, name, value) => {
  const path = join(dir, name)
  if (value === null) return rmSync(path, { force: true })
  writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value))
}

// overrides: { 'search-ai-p0.json': {...}, 'fields.exit': '3', 'issue-X.json': null (delete) }
export const makeScenario = (overrides = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-jira-'))
  readdirSync(BASE).forEach((name) => copyFileSync(join(BASE, name), join(dir, name)))
  copyFileSync(join(FIXTURES, 'fake-jira-read.sh'), join(dir, 'jira-read.sh'))
  Object.entries(overrides).forEach(([name, value]) => writeOverride(dir, name, value))
  const log = join(dir, 'calls.log')
  return {
    dir,
    scriptPath: join(dir, 'jira-read.sh'),
    calls: () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  }
}

// A search page built from recorded issues (keeps the recorded shapes, changes only paging).
export const page = (issues, extra = {}) => ({ isLast: true, issues, ...extra })
export const aiIssue = (key) => fixture('search-ai-p0').issues.find((i) => i.key === key)
export const withFields = (issue, fields) => ({ ...issue, fields: { ...issue.fields, ...fields } })
