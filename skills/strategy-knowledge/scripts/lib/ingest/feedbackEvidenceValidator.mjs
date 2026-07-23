// Task 8 Step 6: typed, redacted feedback-evidence validation — the gate every
// knowledge_feedback_results.json passes BEFORE strategy-knowledge collects it
// (plan-constraints "Fixture observability and knowledge provenance": feedback
// uses an allowlisted schema, relative result_ref, and alias/hashed
// environment; it contains no credentials, authenticated URLs, cookies,
// tokens, raw HTTP bodies, screenshots, or unrestricted error text).
//
// The per-record allowlist is IMPORTED from the producer (qa-browser-test's
// feedbackRecorder.mjs) — the repo's cross-skill import precedent
// (executionContractV3.mjs importing the producer schema) — so producer and
// consumer can never drift on what "sanitized" means. Pure — no I/O.
import {
  FEEDBACK_ALLOWED_FIELDS,
  FEEDBACK_STATUSES,
} from '../../../../qa-browser-test/scripts/lib/coverage-contract/feedbackRecorder.mjs'
import { redactEvidence } from '../../../../../lib/redaction.mjs'
import { containsSecret } from '../../../../../lib/strategy-test/findingPromotion.mjs'

// A produced sidecar carries { generated_at, records[], rejected[] }; the
// probe-capture form carries { probes[] }. Anything else at the top level is an
// unrestricted runtime payload and is refused.
const TOP_LEVEL_ALLOWED = Object.freeze(['generated_at', 'records', 'rejected', 'probes'])
const ENTRY_ARRAYS = Object.freeze(['records', 'probes'])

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
  ]
  if (errors.length > 0) return { ok: false, errors, sanitized: null }
  const sanitized = {
    ...(typeof document.generated_at === 'string' ? { generated_at: document.generated_at } : {}),
    ...Object.fromEntries(ENTRY_ARRAYS
      .filter((arrayName) => Array.isArray(document[arrayName]))
      .map((arrayName) => [arrayName, document[arrayName].map(projectEntry)])),
  }
  return { ok: true, errors: [], sanitized }
}
