import { createHash } from 'node:crypto'
import { canonicalJson } from './clarificationIdentity.mjs'
import { extraOrMissingKeys } from './automationRequirementsSchema.mjs'

export const CLOSURE_SCHEMA_VERSION = 'qa-clarification-closure/v1'
export const CLOSURE_FILENAME = 'qa_clarification_closure.json'
export const CLOSURE_TOP_LEVEL_KEYS = Object.freeze([
  'schema_version', 'feature_id', 'plan_sha256', 'status', 'closed_at',
  'clarification_sha256', 'claims',
])
export const CLOSURE_CLAIM_KEYS = Object.freeze([
  'claim_key', 'covering_kind', 'covering_ids', 'expected_sha256', 'properties',
])
export const CLOSURE_PROPERTY_KEYS = Object.freeze([
  'implicated_property', 'question_id', 'closure_kind', 'closing_value',
  'evidence_binding_sha256',
])
export const COVERING_KINDS = Object.freeze([
  'executable', 'deferred', 'manual', 'lower_level', 'out_of_scope',
])
export const CLOSURE_KINDS = Object.freeze([
  'source_evidence', 'clarification_decision', 'vacated',
])

const HEX64 = /^[0-9a-f]{64}$/
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export function clarificationDigest(claims) {
  return createHash('sha256').update(canonicalJson(claims ?? [])).digest('hex')
}

export function evidenceBindingSha256(refs = []) {
  const identities = [...refs]
    .map((ref) => ({ locator: ref.locator, sha256: ref.sha256, source_kind: ref.source_kind }))
    .sort((a, b) => canonicalJson(a).localeCompare(canonicalJson(b)))
  return createHash('sha256').update(canonicalJson(identities)).digest('hex')
}

export function expectedSha256(expected) {
  if (expected == null) return null
  return createHash('sha256').update(String(expected), 'utf8').digest('hex')
}

export function buildClarificationClosure({
  featureId,
  planSha256,
  claims = [],
  now = new Date().toISOString(),
} = {}) {
  return {
    schema_version: CLOSURE_SCHEMA_VERSION,
    feature_id: featureId,
    plan_sha256: planSha256,
    status: 'closed',
    closed_at: now,
    clarification_sha256: clarificationDigest(claims),
    claims,
  }
}

function keyFailures(value, allowed, label, fail) {
  const { extra, missing } = extraOrMissingKeys(value, allowed)
  missing.forEach((key) => fail(`${label} missing key "${key}"`))
  extra.forEach((key) => fail(`${label} has unknown key "${key}"`))
}

export function validateClarificationClosure(closure) {
  if (!isRecord(closure)) return { ok: false, failures: ['closure must be an object'] }
  const failures = []
  const fail = (message) => failures.push(message)
  keyFailures(closure, CLOSURE_TOP_LEVEL_KEYS, 'closure', fail)
  if (closure.schema_version !== CLOSURE_SCHEMA_VERSION) {
    fail(`schema_version must be ${CLOSURE_SCHEMA_VERSION}`)
  }
  if (closure.status !== 'closed') fail('publication closure status must be closed')
  if (!HEX64.test(String(closure.plan_sha256 || ''))) fail('plan_sha256 must be 64 hex')
  if (!HEX64.test(String(closure.clarification_sha256 || ''))) fail('clarification_sha256 must be 64 hex')
  if (closure.clarification_sha256 !== clarificationDigest(closure.claims)) {
    fail('clarification_sha256 must digest canonical claims')
  }
  if (!Array.isArray(closure.claims)) fail('claims must be an array')
  return { ok: failures.length === 0, failures }
}
