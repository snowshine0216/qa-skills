// The agent-written ticket text of `run.sh file` (SPEC-actions F4 "Who writes what"), pure:
//   handoff/jira/<slug>.ticket.json { summary, description, steps, expected, actual, environment, comment }
// Every field is non-empty text; the summary is one line of at most 255 characters (Jira's limit).
// No text may hold a template placeholder (<…>, TODO, TBD, FIXME, {{…}}), a written password
// ("password: …", "pwd=…", or prose: "the password is X", "with password "X""; L8), a local file path (/Users/…,
// /tmp/…, /var/folders/…, ~/…, /Volumes/…, /opt/…), a link outside the case's hosts or a Jira mention (M5,
// file/ticketLinks.mjs), or a secret value: the hand secrets, the case file's secret fields and the env secrets
// (hand/outputs.mjs handSecretValues, tokenFindings secretEnvValues), long ones anywhere and short ones as a whole
// token (hand/scrub.mjs). Errors name the field only, never the value.
import { scrubHand } from '../hand/scrub.mjs'
import { tokenFindings } from '../../../../../lib/tokenFindings.mjs'
import { linkHosts, linksOutside, mentionsAccount } from './ticketLinks.mjs'

export { linkHosts }
export const TICKET_FIELDS = Object.freeze(['summary', 'description', 'steps', 'expected', 'actual', 'environment', 'comment'])
export const SUMMARY_MAX = 255

// <open URL>, <user>: an angle-bracket word group (the review contract's placeholder, spaces allowed).
const PLACEHOLDERS = Object.freeze([/<[a-z][\w -]*>/i, /\b(?:TODO|TBD|FIXME)\b/, /\{\{[\s\S]*?\}\}/])
const PASSWORD_ASSIGN = /\b(?:password|passwd|pwd|passcode)\s*[:=]/i
// "password is X" / "password X": the word after it, quoted or not (L8).
const PASSWORD_PROSE = /\b(?:password|passwd|pwd|passcode)\s+(is\s+|was\s+)?(["'`])?([^\s"'`,;]+)/gi
// Words that describe a password rather than give it ("the password is rejected", "Password is required").
const DESCRIBES = Object.freeze(new Set(['not', 'never', 'no', 'still', 'also', 'now', 'too', 'the', 'a', 'an', 'and', 'or', 'but',
  'empty', 'blank', 'wrong', 'correct', 'incorrect', 'invalid', 'valid', 'required', 'optional', 'mandatory', 'missing', 'shown',
  'hidden', 'set', 'reset', 'same', 'different', 'ok', 'fine', 'case', 'known', 'unknown', 'weak', 'strong', 'long', 'short',
  'field', 'box', 'input', 'prompt', 'dialog', 'page', 'screen', 'policy', 'rule', 'rules', 'change', 'expiry', 'in', 'on', 'at',
  'for', 'from', 'of', 'to', 'with', 'is', 'was', 'being', 'none', 'null', 'again', 'there', 'here']))
const DESCRIPTIVE_SUFFIX = /(?:ed|ing|ly|able|ible|ion|ment)$/
// The local-path denylist of jira-cli's comment builder, plus the macOS temp, volume, tool and home-relative shapes (L8).
const LOCAL_PATH = /\/Users\/|\/home\/|\/tmp\/|\/private\/var\/|[A-Za-z]:\\Users\\|(?<![\w.:/-])\/(?:var\/folders|Volumes|opt)\/|(?<![\w/~])~\//

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isText = (v) => typeof v === 'string' && v.trim() !== ''
const holdsSecret = (text, secrets) => secrets.length > 0 && scrubHand(text, secrets) !== text

// After "is" / "was": any word that does not describe it. Without a verb: only a quoted or credential-shaped word
// (letters mixed with digits or symbols), so "enter the password 3 times" passes.
const givesPassword = ([, verb, quote, raw]) => {
  const word = raw.replace(/^[([]+/, '').replace(/[.!?:)\]]+$/, '')
  if (quote) return true
  const symbols = /[^A-Za-z]/.test(word)
  if (verb === undefined) return symbols && /[A-Za-z]/.test(word)
  const plain = word.toLowerCase()
  return symbols || (!DESCRIBES.has(plain) && !DESCRIPTIVE_SUFFIX.test(plain))
}

const writesPassword = (text) => PASSWORD_ASSIGN.test(text) || [...text.matchAll(PASSWORD_PROSE)].some(givesPassword)

/** The placeholder, password, path, link, mention and secret errors of one text (a ticket field or a composed body). */
export const textErrors = (path, text, secrets, hosts = linkHosts({})) => {
  if (PLACEHOLDERS.some((p) => p.test(text))) return [`${path}: contains a template placeholder`]
  if (writesPassword(text)) return [`${path}: writes a password`]
  if (LOCAL_PATH.test(text)) return [`${path}: holds a local file path`]
  if (linksOutside(text, hosts)) return [`${path}: links outside the allowed hosts`]
  if (mentionsAccount(text)) return [`${path}: mentions a Jira account`]
  if (holdsSecret(text, secrets)) return [`${path}: holds a secret value`]
  return tokenFindings(text).map((kind) => `${path}: holds ${kind}`)
}

const summaryErrors = (summary) => {
  if (/[\r\n]/.test(summary)) return ['summary: must be one line']
  return summary.length > SUMMARY_MAX ? [`summary: must be at most ${SUMMARY_MAX} characters`] : []
}

const fieldErrors = (ticket, field, secrets, hosts) => {
  const value = ticket[field]
  if (!isText(value)) return [`${field}: must be non-empty text`]
  const shape = field === 'summary' ? summaryErrors(value) : []
  return shape.length > 0 ? shape : textErrors(field, value, secrets, hosts)
}

/** hosts = linkHosts(kase). @returns {string[]} one error per bad field ([] = a ticket run.sh file may send) */
export const ticketErrors = (ticket, secrets = [], hosts = linkHosts({})) => {
  if (!isObject(ticket)) return [`ticket: must be { ${TICKET_FIELDS.join(', ')} }`]
  return TICKET_FIELDS.flatMap((field) => fieldErrors(ticket, field, secrets, hosts))
}
