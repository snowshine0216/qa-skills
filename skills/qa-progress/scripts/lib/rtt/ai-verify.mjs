import { AI_VERIFY_SOURCE_IDS, definitionsFor } from '../sources/definitions.mjs'

// A2-03 (#1117): RTT verification outcomes from the `ai-verify-*` Jira labels plus the Jira Bot reason comment
//   ai-verify: <outcome> [<code>] — <note>
// The label decides the outcome; the comment only adds code and note. Read-only: nothing here writes Jira.
export const VERIFY_CODES = Object.freeze({
  pass: ['not-reproducible'],
  failed: ['fix-not-working', 'regression-found'],
  blocked: ['build-not-deployed', 'env-down', 'access-denied', 'data-missing', 'steps-unclear'],
})
// Derived reason only: callers retain the supplied code as raw evidence.
export function normalizeVerifyCode(outcome, code) {
  if (code == null || (typeof code === 'string' && !code.trim())) return outcome === 'pass' ? null : 'unknown'
  if (typeof code !== 'string') return 'unknown'
  const canonical = code.trim().toLowerCase()
  return VERIFY_CODES[outcome]?.includes(canonical) ? canonical : 'unknown'
}

const LINE = /^\s*ai-verify:\s*(\S+)(.*)$/i
const SEPARATOR = /^\s*(?:—|--)\s*/
const MALFORMED = Object.freeze({ ok: false, reason: 'malformed' })

const verifyLine = text => text.split('\n').map(line => line.match(LINE)).find(Boolean) ?? null
const noteOf = rest => rest.replace(SEPARATOR, '').trim()

function codeAndNote(outcome, rest) {
  const trimmed = rest.trim()
  const fallback = outcome === 'pass' ? null : 'unknown'
  if (trimmed === '' || SEPARATOR.test(trimmed)) return { code: fallback, note: noteOf(trimmed) }
  const [token] = trimmed.split(/\s+/)
  const code = token.toLowerCase()
  if (VERIFY_CODES[outcome].includes(code)) return { code, note: noteOf(trimmed.slice(token.length)) }
  return { code: 'unknown', note: trimmed }
}

// Pure: one comment body → { ok, outcome, code, note } or { ok: false, reason: 'malformed' }.
export function parseVerifyComment(text) {
  if (typeof text !== 'string') return MALFORMED
  const match = verifyLine(text)
  const outcome = match?.[1].toLowerCase()
  if (!outcome || !Object.hasOwn(VERIFY_CODES, outcome)) return MALFORMED
  return { ok: true, outcome, ...codeAndNote(outcome, match[2]) }
}

// Pure: the outcome a label set carries. A new label wins over the transitional `ai-fix-confirmation` (= pass).
export function outcomeOfLabels(labels) {
  if (labels.includes('ai-verify-failed')) return 'failed'
  if (labels.includes('ai-verify-blocked')) return 'blocked'
  if (labels.includes('ai-verify-pass') || labels.includes('ai-fix-confirmation')) return 'pass'
  return null
}

// Pure: the newest well-formed comment whose outcome agrees with the label.
const reasonOf = (outcome, comments) => comments.map(parseVerifyComment)
  .filter(parsed => parsed.ok && parsed.outcome === outcome).at(-1) ?? null

export function verifyItemOf(issue, comments) {
  const outcome = outcomeOfLabels(issue.labels)
  const reason = reasonOf(outcome, comments)
  if (!reason) return { issueKey: issue.key, outcome, code: outcome === 'pass' ? null : 'unknown', note: '', reasonComment: 'missing' }
  return { issueKey: issue.key, outcome, code: reason.code, note: reason.note, reasonComment: 'ok' }
}

export const countOutcomes = items => ({
  pass: items.filter(item => item.outcome === 'pass').length,
  failed: items.filter(item => item.outcome === 'failed').length,
  blocked: items.filter(item => item.outcome === 'blocked').length,
  notReproducible: items.filter(item => item.outcome === 'pass' && item.code === 'not-reproducible').length,
})

const uniqueByKey = issues => [...new Map(issues.map(issue => [issue.key, issue])).values()]
  .sort((left, right) => left.key.localeCompare(right.key, 'en', { numeric: true }))

// Reader boundary: `jira.search(definition)` → issues `{key, labels}`; `jira.comments(key)` → bodies, oldest first.
export async function readVerifyOutcomes(jira) {
  const definitions = definitionsFor(AI_VERIFY_SOURCE_IDS.map(sourceId => ({ sourceId })))
  const found = (await Promise.all(definitions.map(definition => jira.search(definition)))).flat()
  const issues = uniqueByKey(found).filter(issue => outcomeOfLabels(issue.labels))
  const items = await Promise.all(issues.map(async issue => verifyItemOf(issue, await jira.comments(issue.key))))
  return { items, counts: countOutcomes(items) }
}
