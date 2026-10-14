import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'

const SUBTYPES = new Set(['readiness', 'diagnosis', 'reprobe'])
const SHA = /^[a-f0-9]{64}$/
const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })

const ENVELOPE_KEYS = ['schema_version', 'run_id', 'subtype', 'scope', 'reset_epoch',
  'parent_planned_ids', 'body', 'budgets', 'lease_requirements']
const proposalEnvelope = (input) => Object.fromEntries(ENVELOPE_KEYS
  .filter((key) => Object.hasOwn(input ?? {}, key)).map((key) => [key, input[key]]))

export const auxiliaryProposalDigest = (input) => sha256Bytes(canonicalLeanJson(proposalEnvelope(input)))

export function auxiliaryIdentity(input) {
  const identity = {
    run_id: input.run_id, subtype: input.subtype, scope: input.scope,
    reset_epoch: input.reset_epoch, proposal_digest: input.proposal_digest,
  }
  return `aux-${sha256Bytes(canonicalLeanJson(identity))}`
}

function validReprobeBinding(body) {
  return typeof body?.blocker_id === 'string' && body.blocker_id.length > 0
    && typeof body?.request_id === 'string' && body.request_id.length > 0
}

const same = (left, right) => canonicalLeanJson(left) === canonicalLeanJson(right)
const exactCoordinates = (event, source) => event?.reset_epoch === source.reset_epoch
  && same(event?.scope, source.scope)
const resolutionFor = (events, source, requestId, coordinatePolicy) => [...events].reverse()
  .find((event) => event.type === 'blocker_resolved' && event.successful === true
    && event.blocker_id === source.blocker_id
    && (requestId === undefined || event.request_id === requestId)
    && (coordinatePolicy === 'blocker-id' || exactCoordinates(event, source))) ?? null

export function latestBlockerRequestResolution(events, source, { legacyPolicy = 'request-required' } = {}) {
  const request = [...events].reverse().find((event) => (
    event.type === 'blocker_resolution_requested' && event.blocker_id === source.blocker_id
  )) ?? null
  if (request) {
    const resolution = exactCoordinates(request, source)
      ? resolutionFor(events, source, request.request_id, 'strict') : null
    return { request, resolution, successful: resolution !== null }
  }
  const coordinatePolicy = legacyPolicy === 'strict' ? 'strict'
    : legacyPolicy === 'blocker-id' ? 'blocker-id' : null
  const resolution = coordinatePolicy
    ? resolutionFor(events, source, undefined, coordinatePolicy) : null
  return { request: null, resolution, successful: resolution !== null }
}

export function reprobeRequestAuthority(manifest, events) {
  if (manifest.subtype !== 'reprobe') return null
  if (manifest.body?.blocker_id === undefined && manifest.body?.request_id === undefined) return null
  if (!validReprobeBinding(manifest.body)) {
    throw fail('AUXILIARY_REPROBE_REQUEST_INVALID', 'passed reprobe lacks a frozen request binding')
  }
  const request = events.find((event) => event.type === 'blocker_resolution_requested'
    && event.request_id === manifest.body.request_id)
  const exact = request?.blocker_id === manifest.body.blocker_id
    && request.reset_epoch === manifest.reset_epoch
    && canonicalLeanJson(request.scope) === canonicalLeanJson(manifest.scope)
  if (!exact) {
    throw fail('AUXILIARY_REPROBE_REQUEST_INVALID', 'frozen request does not match controller authority')
  }
  const current = latestBlockerRequestResolution(events, { blocker_id: manifest.body.blocker_id,
    scope: manifest.scope, reset_epoch: manifest.reset_epoch })
  return { request, superseded: current.request?.request_id !== request.request_id }
}

export function validateAuxiliaryWork(input) {
  if (input?.schema_version !== 'qbt-auxiliary/v1') {
    throw fail('AUXILIARY_SCHEMA_INVALID', 'expected qbt-auxiliary/v1')
  }
  if (!SUBTYPES.has(input.subtype)) {
    throw fail('AUXILIARY_SUBTYPE_UNSUPPORTED', `unsupported subtype ${input.subtype}`)
  }
  if (!input.run_id || !input.scope || !input.reset_epoch || !SHA.test(input.proposal_digest ?? '')
      || !Array.isArray(input.parent_planned_ids) || !input.body?.oracle
      || input.budgets?.max_active_seconds !== 300 || input.budgets?.max_attempts !== 2) {
    throw fail('AUXILIARY_SCHEMA_INVALID', 'frozen identity, body, and fixed budgets are required')
  }
  const hasReprobeBinding = input.body?.blocker_id !== undefined || input.body?.request_id !== undefined
  if (input.subtype === 'reprobe' && hasReprobeBinding && !validReprobeBinding(input.body)) {
    throw fail('AUXILIARY_SCHEMA_INVALID', 'reprobe request binding must contain non-empty blocker and request IDs')
  }
  if (input.proposal_digest !== auxiliaryProposalDigest(input)) {
    throw fail('AUXILIARY_PROPOSAL_DIGEST_INVALID', 'proposal digest does not bind the complete envelope')
  }
  const auxId = auxiliaryIdentity(input)
  if (input.aux_id !== undefined && input.aux_id !== auxId) {
    throw fail('AUXILIARY_IDENTITY_INVALID', 'provided aux_id does not match frozen identity')
  }
  const suppliedFingerprint = input.source_fingerprint
  const frozen = { ...structuredClone(proposalEnvelope(input)),
    proposal_digest: input.proposal_digest, aux_id: auxId }
  const sourceFingerprint = sha256Bytes(canonicalLeanJson(frozen))
  if (suppliedFingerprint !== undefined && suppliedFingerprint !== sourceFingerprint) {
    throw fail('AUXILIARY_SOURCE_FINGERPRINT_INVALID', 'source fingerprint differs from frozen authority')
  }
  return Object.freeze({ ...frozen, source_fingerprint: sourceFingerprint })
}

export const auxiliaryAttemptPath = (runDir, auxId, generation) => (
  `${runDir}/auxiliary/${auxId}/attempts/${generation}/result.json`
)
