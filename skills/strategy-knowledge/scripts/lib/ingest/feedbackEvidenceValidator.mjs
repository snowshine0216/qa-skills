// Task 8 Step 6: typed, redacted feedback-evidence validation — the gate every
// knowledge_feedback_results.json passes BEFORE strategy-knowledge collects it
// (plan-constraints "Fixture observability and knowledge provenance": feedback
// uses an allowlisted schema, relative result_ref, and alias/hashed
// environment; it contains no credentials, authenticated URLs, cookies,
// tokens, raw HTTP bodies, screenshots, or unrestricted error text).
//
// The per-record allowlist used to be imported from qa-browser-test's
// feedbackRecorder.mjs. That producer is retired, so the allowlist is owned
// here; it still gates sidecars already on disk. Pure — no I/O.
import { redactEvidence } from '../../../../../lib/redaction.mjs'
import { containsSecret } from '../../../../../lib/strategy-test/findingPromotion.mjs'

export const FEEDBACK_ALLOWED_FIELDS = Object.freeze([
  'probe_id', 'status', 'observed_at', 'surface', 'route', 'environment_alias',
  'build', 'result_ref', 'inventory_recorded',
])
export const FEEDBACK_STATUSES = Object.freeze(['verified', 'unverified', 'unsupported'])

// A produced sidecar carries { generated_at, records[], rejected[] }; the
// probe-capture form carries { probes[] }. Anything else at the top level is an
// unrestricted runtime payload and is refused.
const TOP_LEVEL_ALLOWED = Object.freeze(['generated_at', 'records', 'rejected', 'probes'])
const ENTRY_ARRAYS = Object.freeze(['records', 'probes'])

// `rejected[]` carries the honest producer shape from feedbackRecorder.mjs's
// writeFeedbackResults: { probe_id, failures[] } ONLY — a rejection is not a
// record, it never carries surface/route/result_ref, and it must never become
// a side door for the very raw_error/http_body payloads records are refused
// for. `failures` are producer-authored diagnostic strings (e.g. "field
// \"build\" is required") and still pass the same secret scan as any other
// string that could enter knowledge/raw/.
const REJECTED_ALLOWED_FIELDS = Object.freeze(['probe_id', 'failures'])

const PROBE_ID_RE = /^probe_[0-9a-f]{8}$/
const SCREENSHOT_RE = /\.(png|jpe?g|gif|webp)$|(^|\/)screenshots?\//i
const REQUIRED_STRING_FIELDS = Object.freeze(['surface', 'route', 'environment_alias', 'build'])

const resultRefErrors = (label, ref) => {
  if (typeof ref !== 'string' || ref.trim() === '') return [`${label}: result_ref must be a non-empty relative result_ref`]
  return [
    ...(ref.startsWith('/') || /^[A-Za-z]:[\\/]/.test(ref) ? [`${label}: result_ref must be a relative result_ref inside the run dir, never absolute`] : []),
    ...(ref.split(/[\\/]/).includes('..') ? [`${label}: result_ref must be a relative result_ref that never traverses outside the run dir`] : []),
    ...(/^[a-z][a-z0-9+.-]*:\/\//i.test(ref) ? [`${label}: result_ref must be a relative result_ref, never a URL`] : []),
    ...(SCREENSHOT_RE.test(ref) ? [`${label}: screenshots are not allowed as feedback evidence`] : []),
  ]
}

const typedFieldErrors = (label, entry) => [
  ...(PROBE_ID_RE.test(entry?.probe_id ?? '') ? [] : [`${label}: probe_id is not a canonical probe_<8-hex> semantic id`]),
  ...(FEEDBACK_STATUSES.includes(entry?.status) ? [] : [`${label}: status must be one of ${FEEDBACK_STATUSES.join('/')}`]),
  ...(typeof entry?.observed_at === 'string' && !Number.isNaN(Date.parse(entry.observed_at)) ? [] : [`${label}: observed_at must be a parseable timestamp`]),
  ...(typeof entry?.inventory_recorded === 'boolean' ? [] : [`${label}: inventory_recorded must be boolean`]),
  ...REQUIRED_STRING_FIELDS
    .filter((key) => typeof entry?.[key] !== 'string' || entry[key].trim() === '')
    .map((key) => `${label}: ${key} is required (environment must be an alias or hash, never a raw host)`),
]

// A value the shared redactor would rewrite (credentials, tokens in URLs,
// internal hosts/IPs) or the secret scanner flags never enters knowledge.
const secretScanErrors = (label, entry) => FEEDBACK_ALLOWED_FIELDS.flatMap((key) => {
  const value = entry?.[key]
  if (typeof value !== 'string') return []
  return [
    ...(containsSecret(value) ? [`${label}: field "${key}" failed the secret scan`] : []),
    ...(!containsSecret(value) && redactEvidence(value) !== value
      ? [`${label}: field "${key}" carries credential/authenticated-URL/internal-host content — use an environment alias or hash`] : []),
  ]
})

const entryErrors = (label, entry) => {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return [`${label}: must be an object`]
  const forbidden = Object.keys(entry)
    .filter((key) => !FEEDBACK_ALLOWED_FIELDS.includes(key))
    .map((key) => `${label}: forbidden field "${key}" — raw errors, HTTP bodies, screenshots, cookies, and tokens never enter strategy-knowledge`)
  return [
    ...forbidden,
    ...typedFieldErrors(label, entry),
    ...resultRefErrors(label, entry.result_ref),
    ...secretScanErrors(label, entry),
  ]
}

// Same trust boundary as entryErrors, but for the { probe_id, failures[] }
// rejection shape: unknown fields are forbidden, probe_id must be canonical,
// failures must be an array of strings, and every failure string passes the
// secret scan / redaction check before it may sit in knowledge/raw/.
const rejectedEntryErrors = (label, entry) => {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return [`${label}: must be an object`]
  const forbidden = Object.keys(entry)
    .filter((key) => !REJECTED_ALLOWED_FIELDS.includes(key))
    .map((key) => `${label}: forbidden field "${key}" — rejected entries carry only probe_id/failures, never raw errors, HTTP bodies, or other runtime payload fields`)
  const probeIdErrors = PROBE_ID_RE.test(entry?.probe_id ?? '')
    ? []
    : [`${label}: probe_id is not a canonical probe_<8-hex> semantic id`]
  const failuresIsStringArray = Array.isArray(entry?.failures) && entry.failures.every((f) => typeof f === 'string')
  const failuresShapeErrors = failuresIsStringArray ? [] : [`${label}: failures must be an array of strings`]
  const failuresSecretErrors = failuresIsStringArray
    ? entry.failures.flatMap((value, i) => [
      ...(containsSecret(value) ? [`${label}: failures[${i}] failed the secret scan`] : []),
      ...(!containsSecret(value) && redactEvidence(value) !== value
        ? [`${label}: failures[${i}] carries credential/authenticated-URL/internal-host content`] : []),
    ])
    : []
  return [...forbidden, ...probeIdErrors, ...failuresShapeErrors, ...failuresSecretErrors]
}

const projectRejectedEntry = (entry) => Object.fromEntries(
  REJECTED_ALLOWED_FIELDS.filter((key) => key in entry).map((key) => [key, entry[key]]),
)

const projectEntry = (entry) => Object.fromEntries(
  FEEDBACK_ALLOWED_FIELDS.filter((key) => key in entry).map((key) => [key, entry[key]]),
)

/**
 * Validate one feedback document before it may enter knowledge/raw/.
 * @returns {{ ok: boolean, errors: string[], sanitized: object | null }}
 */
export function validateFeedbackEvidence(document) {
  if (!document || typeof document !== 'object' || Array.isArray(document)) {
    return { ok: false, errors: ['feedback document must be a JSON object'], sanitized: null }
  }
  const errors = [
    ...Object.keys(document)
      .filter((key) => !TOP_LEVEL_ALLOWED.includes(key))
      .map((key) => `forbidden field "${key}" at the document top level — only ${TOP_LEVEL_ALLOWED.join('/')} are allowed`),
    ...ENTRY_ARRAYS.flatMap((arrayName) => {
      const entries = document[arrayName]
      if (entries === undefined) return []
      if (!Array.isArray(entries)) return [`${arrayName} must be an array`]
      return entries.flatMap((entry, i) => entryErrors(`${arrayName}[${i}]`, entry))
    }),
    ...(document.rejected === undefined
      ? []
      : !Array.isArray(document.rejected)
        ? ['rejected must be an array']
        : document.rejected.flatMap((entry, i) => rejectedEntryErrors(`rejected[${i}]`, entry))),
    ...(document.generated_at === undefined
      ? []
      : typeof document.generated_at !== 'string' || Number.isNaN(Date.parse(document.generated_at))
        ? ['generated_at must be a parseable ISO-8601 timestamp string']
        : []),
  ]
  if (errors.length > 0) return { ok: false, errors, sanitized: null }
  const sanitized = {
    ...(typeof document.generated_at === 'string' ? { generated_at: document.generated_at } : {}),
    ...Object.fromEntries(ENTRY_ARRAYS
      .filter((arrayName) => Array.isArray(document[arrayName]))
      .map((arrayName) => [arrayName, document[arrayName].map(projectEntry)])),
    ...(Array.isArray(document.rejected) ? { rejected: document.rejected.map(projectRejectedEntry) } : {}),
  }
  return { ok: true, errors: [], sanitized }
}
