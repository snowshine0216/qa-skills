// Task 7 (coverage-contract v3): sanitized knowledge-feedback recording
// (plan-constraints "Fixture observability and knowledge provenance").
// knowledge_feedback_results.json is populated ONLY from real run results,
// with allowlisted fields, a relative result_ref, and a mandatory secret/
// redaction scan — schema or redaction failures REJECT the record visibly
// (fail-closed), never silently strip or persist it. The provenance ladder:
// one success verifies exactly the recorded surface/route/environment/build;
// one failure stays `unverified`; `unsupported` requires two reproducible
// clean-session failures with the SAME diagnosed product limitation. Only a
// successful capability-bearing object ever becomes an inventory candidate —
// unsupported/failed authorability stays reviewable and never creates a fake
// object. Pure except writeFeedbackResults (atomic write at the I/O edge).
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { redactEvidence } from '../../../../../lib/redaction.mjs'
import { containsSecret } from '../../../../../lib/strategy-test/findingPromotion.mjs'

export const FEEDBACK_RESULTS_FILENAME = 'knowledge_feedback_results.json'
export const FEEDBACK_ALLOWED_FIELDS = Object.freeze([
  'probe_id', 'status', 'observed_at', 'surface', 'route', 'environment_alias',
  'build', 'result_ref', 'inventory_recorded',
])
export const FEEDBACK_STATUSES = Object.freeze(['verified', 'unverified', 'unsupported'])

const PROBE_ID_RE = /^probe_[0-9a-f]{8}$/
const SCREENSHOT_RE = /\.(png|jpe?g|gif|webp)$|(^|\/)screenshots\//i
const REQUIRED_STRING_FIELDS = Object.freeze(['surface', 'route', 'environment_alias', 'build'])

function allowlistFailures(record) {
  return Object.keys(record ?? {})
    .filter((key) => !FEEDBACK_ALLOWED_FIELDS.includes(key))
    .map((key) => `field "${key}" is outside the sanitized allowlist — raw bodies, screenshots, and unrestricted error text never enter feedback`)
}

function shapeFailures(record) {
  const failures = []
  if (!PROBE_ID_RE.test(record?.probe_id ?? '')) failures.push('probe_id is not a canonical probe_<8-hex> semantic id')
  if (!FEEDBACK_STATUSES.includes(record?.status)) failures.push(`status must be one of ${FEEDBACK_STATUSES.join('/')}`)
  if (typeof record?.observed_at !== 'string' || Number.isNaN(Date.parse(record.observed_at))) failures.push('observed_at must be a parseable timestamp')
  if (typeof record?.inventory_recorded !== 'boolean') failures.push('inventory_recorded must be boolean')
  return [
    ...failures,
    ...REQUIRED_STRING_FIELDS
      .filter((key) => typeof record?.[key] !== 'string' || record[key].trim() === '')
      .map((key) => `${key} is required`),
  ]
}

function resultRefFailures(ref) {
  if (typeof ref !== 'string' || ref.trim() === '') return ['result_ref must be a non-empty relative path']
  const failures = []
  if (ref.startsWith('/') || /^[A-Za-z]:[\\/]/.test(ref)) failures.push('result_ref must be relative, never absolute')
  if (ref.split(/[\\/]/).includes('..')) failures.push('result_ref must not traverse outside the run dir')
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(ref)) failures.push('result_ref must be a relative path, never a URL')
  if (SCREENSHOT_RE.test(ref)) failures.push('screenshots are not allowed as feedback evidence')
  return failures
}

// Redaction scan: a value the shared redactor would rewrite (credentials,
// auth tokens in URLs, internal hosts/IPs) or the secret scanner flags is
// rejected outright — feedback never carries a "[REDACTED]" placeholder,
// because a record that NEEDED redaction should not have been built.
function secretScanFailures(record) {
  return FEEDBACK_ALLOWED_FIELDS.flatMap((key) => {
    const value = record?.[key]
    if (typeof value !== 'string') return []
    if (containsSecret(value)) return [`field "${key}" failed the secret scan`]
    if (redactEvidence(value) !== value) return [`field "${key}" carries credential/authenticated-URL/internal-host content`]
    return []
  })
}

// Pure: validate + project one feedback record onto the exact allowlist.
export function sanitizeFeedbackRecord(record) {
  const failures = [
    ...allowlistFailures(record),
    ...shapeFailures(record),
    ...resultRefFailures(record?.result_ref),
    ...secretScanFailures(record),
  ]
  if (failures.length > 0) return { ok: false, record: null, failures }
  return { ok: true, failures: [], record: Object.fromEntries(FEEDBACK_ALLOWED_FIELDS.map((k) => [k, record[k]])) }
}

// Pure: is this ref usable as authoritative unsupported-ladder evidence? Same
// bar as result_ref (relative, non-traversing, never a URL/screenshot) PLUS
// the same redaction/secret-scan gate every allowlisted feedback field passes
// — a ref that would itself need redacting can never confirm a limitation.
function isCleanEvidenceRef(ref) {
  if (typeof ref !== 'string' || ref.trim() === '') return false
  if (resultRefFailures(ref).length > 0) return false
  if (containsSecret(ref)) return false
  if (redactEvidence(ref) !== ref) return false
  return true
}

// Pure: the verified/unverified/unsupported ladder over real run attempts.
// `unsupported` is reachable two ways (plan-constraints "Fixture observability
// and knowledge provenance": "unsupported requires authoritative evidence OR
// two reproducible clean-session failures"): a SINGLE failure carrying a clean
// authoritative_evidence_ref, OR two reproducible clean-session failures
// sharing one diagnosis. Neither path fabricates evidence — the ref/diagnosis
// must already be present on a real attempt.
export function deriveProbeOutcome(attempts) {
  const list = (attempts ?? []).filter(Boolean)
  const success = list.find((a) => a.outcome === 'success')
  if (success) {
    return {
      status: 'verified',
      scope: { surface: success.surface, route: success.route, environment_alias: success.environment_alias, build: success.build },
      diagnosis: null,
    }
  }
  const failures = list.filter((a) => a.outcome === 'failure')
  const authoritative = failures.find((a) => isCleanEvidenceRef(a.authoritative_evidence_ref))
  if (authoritative) return { status: 'unsupported', scope: null, diagnosis: authoritative.diagnosis ?? null }

  const cleanFailures = failures.filter((a) => a.clean_session === true
    && typeof a.diagnosis === 'string' && a.diagnosis.trim() !== '')
  const byDiagnosis = new Map()
  for (const a of cleanFailures) byDiagnosis.set(a.diagnosis, (byDiagnosis.get(a.diagnosis) ?? 0) + 1)
  const confirmed = [...byDiagnosis.entries()].find(([, count]) => count >= 2)
  if (confirmed) return { status: 'unsupported', scope: null, diagnosis: confirmed[0] }
  return { status: 'unverified', scope: null, diagnosis: cleanFailures[0]?.diagnosis ?? null }
}

// Pure: only a VERIFIED capability-bearing creation flows toward inventory —
// failed/unsupported probes return null so no fake object is ever recorded.
export function inventoryCandidateForProbe({ probe, attempts }) {
  if (deriveProbeOutcome(attempts).status !== 'verified') return null
  const success = (attempts ?? []).find((a) => a?.outcome === 'success')
  const capability = String(probe?.capability ?? '').trim()
  if (!success || capability === '') return null
  return {
    status: 'created',
    object_name: success.object_name ?? probe.fixture,
    observed_capabilities: [capability],
    run_id: success.run_id ?? null,
    location: success.object_id ?? null,
  }
}

// Pure: sanitized records for every probe that has REAL run attempts; probes
// with no attempts are omitted (never fabricated). Sanitization failures land
// in `rejections` — visible, never persisted.
export function buildFeedbackResults({ contract, attemptsByProbe = {} }) {
  return (contract?.knowledge_feedback ?? []).reduce((acc, probe) => {
    const attempts = attemptsByProbe[probe.probe_id] ?? []
    if (attempts.length === 0) return acc
    const outcome = deriveProbeOutcome(attempts)
    const governing = attempts.find((a) => a.outcome === 'success') ?? attempts[attempts.length - 1]
    const { ok, record, failures } = sanitizeFeedbackRecord({
      probe_id: probe.probe_id,
      status: outcome.status,
      observed_at: governing.observed_at,
      surface: governing.surface,
      route: governing.route,
      environment_alias: governing.environment_alias,
      build: governing.build,
      result_ref: governing.result_ref,
      // The v3 runner only emits sanitized feedback. A later inventory writer
      // may consume inventoryCandidateForProbe, but this function must not
      // claim that external persistence happened merely because a candidate exists.
      inventory_recorded: false,
    })
    return ok
      ? { ...acc, records: [...acc.records, record] }
      : { ...acc, rejections: [...acc.rejections, { probe_id: probe.probe_id, failures }] }
  }, { records: [], rejections: [] })
}

// I/O: atomically persist the sanitized results next to the run's other
// artifacts. Rejected records are surfaced by probe_id + failure reasons only
// — their (unsanitized) contents are never written.
export async function writeFeedbackResults(runDir, { records = [], rejections = [] } = {}) {
  const path = join(runDir, FEEDBACK_RESULTS_FILENAME)
  await writeJsonAtomic(path, {
    generated_at: new Date().toISOString(),
    records,
    rejected: rejections.map(({ probe_id, failures }) => ({ probe_id, failures })),
  })
  return { path, written: records.length, rejected: rejections.length }
}
