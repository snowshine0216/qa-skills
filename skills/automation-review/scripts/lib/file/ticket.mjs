// The agent-written ticket text of `run.sh file` (SPEC-actions F4 "Who writes what"), pure:
//   handoff/jira/<slug>.ticket.json { summary, description, steps, expected, actual, environment, comment }
// Every field is non-empty text; the summary is one line of at most 255 characters (Jira's limit).
// No text may hold a template placeholder (<…>, TODO, TBD, FIXME, {{…}}), a written password
// ("password: …", "pwd=…"), a local file path (/Users/…, /tmp/…) or a secret value: the hand secrets and the case file's secret fields
// (hand/outputs.mjs handSecretValues), long ones anywhere and short ones as a whole token (hand/scrub.mjs).
// Errors name the field only, never the value.
import { scrubHand } from '../hand/scrub.mjs'
import { tokenFindings } from '../../../../../lib/tokenFindings.mjs'

export const TICKET_FIELDS = Object.freeze(['summary', 'description', 'steps', 'expected', 'actual', 'environment', 'comment'])
export const SUMMARY_MAX = 255

// <open URL>, <user>: an angle-bracket word group (the review contract's placeholder, spaces allowed).
const PLACEHOLDERS = Object.freeze([/<[a-z][\w -]*>/i, /\b(?:TODO|TBD|FIXME)\b/, /\{\{[\s\S]*?\}\}/])
const PASSWORD = /\b(?:password|passwd|pwd)\s*[:=]/i
// The local-path denylist of jira-cli's comment builder: a home, temp or Windows user folder never leaves the Mac.
const LOCAL_PATH = /\/Users\/|\/home\/|\/tmp\/|\/private\/var\/|[A-Za-z]:\\Users\\/

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isText = (v) => typeof v === 'string' && v.trim() !== ''
const holdsSecret = (text, secrets) => secrets.length > 0 && scrubHand(text, secrets) !== text

/** The placeholder, password and secret errors of one text (a ticket field or a composed body). */
export const textErrors = (path, text, secrets) => {
  if (PLACEHOLDERS.some((p) => p.test(text))) return [`${path}: contains a template placeholder`]
  if (PASSWORD.test(text)) return [`${path}: writes a password`]
  if (LOCAL_PATH.test(text)) return [`${path}: holds a local file path`]
  if (holdsSecret(text, secrets)) return [`${path}: holds a secret value`]
  return tokenFindings(text).map((kind) => `${path}: holds ${kind}`)
}

const summaryErrors = (summary) => {
  if (/[\r\n]/.test(summary)) return ['summary: must be one line']
  return summary.length > SUMMARY_MAX ? [`summary: must be at most ${SUMMARY_MAX} characters`] : []
}

const fieldErrors = (ticket, field, secrets) => {
  const value = ticket[field]
  if (!isText(value)) return [`${field}: must be non-empty text`]
  const shape = field === 'summary' ? summaryErrors(value) : []
  return shape.length > 0 ? shape : textErrors(field, value, secrets)
}

/** @returns {string[]} one error per bad field ([] = a ticket run.sh file may send) */
export const ticketErrors = (ticket, secrets = []) => {
  if (!isObject(ticket)) return [`ticket: must be { ${TICKET_FIELDS.join(', ')} }`]
  return TICKET_FIELDS.flatMap((field) => fieldErrors(ticket, field, secrets))
}
