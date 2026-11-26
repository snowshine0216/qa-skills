// Pure naming and location rules for a pilot folder: <MAIN>/output/defect-verify/_pilot/<yyyymmddThhmmZ>-<runtime>/
// It is not a per-defect run folder (runDir.mjs), so step/apply/end/report refuse it.
import { isAbsolute, sep } from 'node:path'
import { VERIFY_OUTPUT } from '../verify/runDir.mjs'

export const PILOT_SEGMENT = '_pilot'
export const SAMPLE_FILE = 'sample.json'
export const ASSESSMENTS_FILE = 'assessments.json'
export const SUMMARY_FILE = 'summary.json'
export const PILOT_OUTPUT = Object.freeze([...VERIFY_OUTPUT, PILOT_SEGMENT])

const RUNTIME = /^[a-z]+$/
const RUN_NAME = /^\d{8}T\d{4}Z-[a-z]+(?:-\d+)?$/
const pad = (n) => String(n).padStart(2, '0')

const utcMinute = (d) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}Z`

export const pilotFolderName = ({ now, runtime }) => {
  if (typeof runtime !== 'string' || !RUNTIME.test(runtime)) throw new Error(`invalid runtime: ${JSON.stringify(runtime)}`)
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) throw new Error('invalid now: expected a valid Date')
  return `${utcMinute(now)}-${runtime}`
}

export const isPilotDir = (path) => {
  if (typeof path !== 'string' || !isAbsolute(path)) return false
  const parts = path.split(sep).filter(Boolean)
  if (parts.length < 4 || parts.includes('..') || parts.includes('.')) return false
  const [out, skill, pilot, run] = parts.slice(-4)
  return out === PILOT_OUTPUT[0] && skill === PILOT_OUTPUT[1] && pilot === PILOT_SEGMENT && RUN_NAME.test(run)
}
