// --human-minutes <n> (SPEC-author-metrics "Human effort") — PURE. The owner's minutes spent on the stop a
// resume answers: a plain decimal from 0 to 1440 (lib/task-metrics MAX_MINUTES). A new run answers no
// stop, so the flag needs --resume. → the problem text, or null when the flag is valid or absent.
import { MAX_MINUTES } from '../../../../../lib/task-metrics/effort.mjs'

const DECIMAL = /^\d+(\.\d+)?$/

const outOfRange = (raw) => !DECIMAL.test(raw) || Number(raw) > MAX_MINUTES

/** parsed (parseArgs fields, humanMinutes still the raw text) → a usage problem, or null. */
export const humanMinutesProblem = (parsed) => {
  if (parsed.humanMinutes === undefined) return null
  if (outOfRange(String(parsed.humanMinutes))) return `--human-minutes must be a number of minutes from 0 to ${MAX_MINUTES}`
  return parsed.resume ? null : '--human-minutes answers a stop and needs --resume'
}

/** parsed → the same fields with humanMinutes as a number (absent stays absent). */
export const withHumanMinutes = (parsed) => (parsed.humanMinutes === undefined
  ? parsed : { ...parsed, humanMinutes: Number(parsed.humanMinutes) })
