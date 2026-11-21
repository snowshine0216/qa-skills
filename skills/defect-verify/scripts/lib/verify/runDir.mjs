// Pure naming and location rules for a defect-verify run folder:
// <MAIN>/output/defect-verify/<KEY>/<yyyymmddThhmmZ>-<runtime>/
import { isAbsolute, sep } from 'node:path'

export const VERIFY_OUTPUT = Object.freeze(['output', 'defect-verify'])

const ISSUE_KEY = /^[A-Z][A-Z0-9]+-\d+$/
const RUNTIME = /^[a-z]+$/
// <yyyymmddThhmmZ>-<runtime>, with -2, -3 ... when that minute's name is taken.
const RUN_NAME = /^\d{8}T\d{4}Z-[a-z]+(?:-\d+)?$/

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

// PURE: the first of base, base-2, base-3 ... not in `existing` (the names already in the key folder).
// Among existing.length + 1 suffixed candidates at least one is free.
export const firstFreeRunName = (base, existing) => {
  const taken = new Set(existing)
  if (!taken.has(base)) return base
  const n = Array.from({ length: taken.size + 1 }, (_, i) => i + 2).find((i) => !taken.has(`${base}-${i}`))
  return `${base}-${n}`
}

// { key, run } for an absolute path ending in output/defect-verify/<KEY>/<run>, else null.
// The one rule for a run folder: the key folder, _migrated/ and paths below a run are not runs.
export const parseRunDir = (path) => {
  if (typeof path !== 'string' || !isAbsolute(path)) return null
  const parts = path.split(sep).filter(Boolean)
  if (parts.length < 4 || parts.includes('..') || parts.includes('.')) return null
  const [out, skill, key, run] = parts.slice(-4)
  if (out !== VERIFY_OUTPUT[0] || skill !== VERIFY_OUTPUT[1]) return null
  return isIssueKey(key) && RUN_NAME.test(run) ? { key, run } : null
}

export const isVerifyRunDir = (path) => parseRunDir(path) !== null
