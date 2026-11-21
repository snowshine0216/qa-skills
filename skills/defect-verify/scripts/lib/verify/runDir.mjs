// Pure naming and location rules for a defect-verify run folder:
// <MAIN>/output/defect-verify/<KEY>/<yyyymmddThhmmZ>-<runtime>/
import { isAbsolute, sep } from 'node:path'

export const VERIFY_OUTPUT = Object.freeze(['output', 'defect-verify'])

const ISSUE_KEY = /^[A-Z][A-Z0-9]+-\d+$/
const RUNTIME = /^[a-z0-9-]+$/

export const isIssueKey = (value) => typeof value === 'string' && ISSUE_KEY.test(value)

const pad = (n) => String(n).padStart(2, '0')

const utcMinute = (d) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}Z`

export const runFolderName = ({ key, now, runtime }) => {
  if (!isIssueKey(key)) throw new Error(`invalid issue key: ${JSON.stringify(key)} (expected e.g. BCVE-123)`)
  if (typeof runtime !== 'string' || !RUNTIME.test(runtime)) throw new Error(`invalid runtime: ${JSON.stringify(runtime)}`)
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) throw new Error('invalid now: expected a valid Date')
  return `${key}/${utcMinute(now)}-${runtime}`
}

// True when `path` is absolute, has no `..`, and names a folder strictly below output/defect-verify/.
export const isVerifyRunDir = (path) => {
  if (typeof path !== 'string' || !isAbsolute(path)) return false
  const parts = path.split(sep).filter(Boolean)
  if (parts.includes('..') || parts.includes('.')) return false
  const at = parts.findIndex((p, i) => p === VERIFY_OUTPUT[0] && parts[i + 1] === VERIFY_OUTPUT[1])
  return at >= 0 && parts.length > at + 2
}
