// Human effort (SPEC-contract-ext C2). Pure. A skill records each owner answer as one qa-human-effort/v1
// line in <run-dir>/metrics/human-effort.jsonl (effortIo.mjs). Record builders sum those lines into
// human_intervention_minutes and a flat context key per activity; gateSecondsOf gives the gate clock
// (the open -> close wall time of the owner gates in a stage trace).
import { secretErrors } from './safety.mjs'
import { isIsoWithOffset } from './checks.mjs'

export const EFFORT_SCHEMA = 'qa-human-effort/v1'
export const EFFORT_FILE = 'human-effort.jsonl'
export const MAX_MINUTES = 1440
export const MAX_NOTE = 300

const SLUG = /^[a-z0-9-]+$/
const ROUND = /^[A-Za-z0-9._@:-]{1,120}$/
const KEYS = Object.freeze(['schema', 'at', 'skill', 'activity', 'minutes', 'round', 'note'])

const slugErrors = (v, name) => (typeof v === 'string' && SLUG.test(v) ? [] : [`${name}: must match ^[a-z0-9-]+$`])
const minutesErrors = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_MINUTES ? [] : [`minutes: must be a number from 0 to ${MAX_MINUTES}`])
const roundErrors = (v) => (v === null || (typeof v === 'string' && ROUND.test(v)) ? [] : ['round: must be letters, digits and . _ @ : - (at most 120)'])

const noteErrors = (v) => {
  if (v === null) return []
  if (typeof v !== 'string' || v === '') return ['note: must be a non-empty string or null']
  if (v.length > MAX_NOTE) return [`note: must be at most ${MAX_NOTE} characters`]
  return secretErrors({ note: v })
}

/** A stored entry's errors ([] = valid). */
export const validateEffortEntry = (entry) => {
  if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return ['(root): must be an object']
  return [
    ...(entry.schema === EFFORT_SCHEMA ? [] : [`schema: must be "${EFFORT_SCHEMA}"`]),
    ...(isIsoWithOffset(entry.at) ? [] : ['at: must be an ISO-8601 timestamp with an offset']),
    ...slugErrors(entry.skill, 'skill'), ...slugErrors(entry.activity, 'activity'),
    ...minutesErrors(entry.minutes), ...roundErrors(entry.round), ...noteErrors(entry.note),
    ...Object.keys(entry).filter((k) => !KEYS.includes(k)).map((k) => `${k}: unknown key`),
  ]
}

/** → { entry, errors }; entry is null when there is any error (a secret-looking note is refused, never stored). */
export const buildEffortEntry = ({ at, skill, activity, minutes, round = null, note = null }) => {
  const entry = { schema: EFFORT_SCHEMA, at, skill, activity, minutes, round, note }
  const errors = validateEffortEntry(entry)
  return errors.length ? { entry: null, errors } : { entry, errors: [] }
}

/** entries → { minutes, byActivity }, only the given round when one is named. */
export const effortOf = (entries, { round } = {}) => entries
  .filter((e) => round === undefined || e.round === round)
  .reduce((acc, e) => ({
    minutes: acc.minutes + e.minutes,
    byActivity: { ...acc.byActivity, [e.activity]: (acc.byActivity[e.activity] ?? 0) + e.minutes },
  }), { minutes: 0, byActivity: {} })

/** byActivity → { human_minutes_<activity>: n } (dashes become underscores). */
export const effortContext = (byActivity) => Object.fromEntries(Object.entries(byActivity)
  .map(([activity, minutes]) => [`human_minutes_${activity.replaceAll('-', '_')}`, minutes]))

/** steps (stepsFromTrace) → seconds spent in closed gate steps. */
export const gateSecondsOf = (steps, gateNames) => Math.round(steps
  .filter((s) => gateNames.includes(s.name) && s.closedAt)
  .reduce((sum, s) => sum + Math.max(0, Date.parse(s.closedAt) - Date.parse(s.openedAt)), 0) / 1000)
