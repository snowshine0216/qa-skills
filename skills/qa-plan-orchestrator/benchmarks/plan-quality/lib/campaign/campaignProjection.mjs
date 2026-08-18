import { applyReplayEvent } from './replayProjection.mjs'

const keyFor = identity => `${identity.case_id}/${identity.lane}/${identity.trial}/${identity.attempt}`
const failure = message => { throw new Error(`CAMPAIGN_PROJECTION: ${message}`) }
const deepFreeze = value => {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value
  Object.values(value).forEach(deepFreeze)
  return Object.freeze(value)
}
const validIdentity = identity => typeof identity?.case_id === 'string' && identity.case_id.length > 0
  && typeof identity.lane === 'string' && identity.lane.length > 0 && Number.isInteger(identity.trial) && identity.trial > 0
  && Number.isInteger(identity.attempt) && identity.attempt > 0
const canonicalize = value => {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).toSorted().map(key => [key, canonicalize(value[key])]))
}
const semanticEqual = (left, right) => JSON.stringify(canonicalize(left)) === JSON.stringify(canonicalize(right))
const SHA = /^[0-9a-f]{64}$/
const recoverableRelayFailureMarkers = ['FROZEN_EVIDENCE_GAP:', 'PARTIAL_REVIEW_ARTIFACTS:']
const lifecycle = (prior, event, stages, message) => {
  if (!prior || !stages.includes(prior.stage)) failure(message ?? 'requires a started same-attempt lifecycle')
}
const matchingDigest = (event, prior, name) => {
  if (!SHA.test(event[name] ?? '') || event[name] !== prior[name]) failure(`requires matching ${name}`)
}

const transition = (prior, event) => {
  if (prior?.terminal) failure(`terminal attempt ${keyFor(event.identity)} is immutable`)
  if (event.type === 'attempt_started') {
    if (prior) failure(`attempt ${keyFor(event.identity)} already exists; use a new attempt identity`)
    return { stage: 'qpo_running', terminal: false }
  }
  if (event.type === 'qpo_paused') {
    lifecycle(prior, event, ['qpo_running', 'qpo_paused', 'qpo_authorized'], 'qpo pause requires a started same-attempt lifecycle')
    return { ...prior, stage: 'qpo_paused', terminal: false, ...(event.reason ? { pause_reason: event.reason } : {}), ...(event.qpo_run_id ? { qpo_run_id: event.qpo_run_id } : {}) }
  }
  if (event.type === 'qpo_halted') {
    lifecycle(prior, event, ['qpo_running', 'qpo_paused', 'qpo_authorized'], 'qpo halt requires a started same-attempt lifecycle')
    return { ...prior, stage: 'qpo_halted', terminal: false, ...(event.qpo_run_id ? { qpo_run_id: event.qpo_run_id } : {}) }
  }
  if (['operator_resume_authorized', 'qpo_resume_authorized'].includes(event.type)) {
    lifecycle(prior, event, ['qpo_paused', 'qpo_halted'], 'operator resume requires a paused or halted same-attempt lifecycle')
    if (!SHA.test(event.receipt_digest ?? '')) failure('operator resume requires a durable receipt digest')
    if (typeof event.halted_event_id !== 'string' || event.halted_event_id.length === 0) failure('operator resume requires the halted event identity')
    return { ...prior, stage: 'qpo_authorized', terminal: false, receipt_digest: event.receipt_digest, authorization_halted_event_id: event.halted_event_id, ...(event.qpo_run_id ? { qpo_run_id: event.qpo_run_id } : {}) }
  }
  if (event.type === 'qpo_bound') {
    lifecycle(prior, event, ['qpo_running', 'qpo_authorized', 'qpo_paused'], 'qpo binding requires a started same-attempt lifecycle')
    if (prior.stage === 'qpo_paused' && (prior.pause_reason !== 'spawn_manifest' || !SHA.test(prior.receipt_digest ?? ''))) {
      failure('qpo binding from a pause requires an authorized relay lifecycle')
    }
    if (!SHA.test(event.binding_digest ?? '')) failure('QPO binding requires a durable binding digest')
    if (prior.receipt_digest && event.receipt_digest !== prior.receipt_digest) failure('qpo binding requires matching receipt_digest')
    if (event.receipt_digest && !SHA.test(event.receipt_digest)) failure('qpo binding requires a durable receipt digest')
    return { ...prior, stage: 'qpo_bound', terminal: false, binding_digest: event.binding_digest, ...(event.receipt_digest ? { receipt_digest: event.receipt_digest } : {}) }
  }
  if (event.type === 'qpo_completed') {
    if (!prior) failure('QPO completion requires a started same-attempt lifecycle')
    if (prior.stage !== 'qpo_bound') failure('QPO completion requires a matching bound lifecycle')
    matchingDigest(event, prior, 'binding_digest')
    if (prior.receipt_digest) matchingDigest(event, prior, 'receipt_digest')
    return { ...prior, stage: 'qpo_completed', terminal: false }
  }
  if (event.type === 'evaluation_started') {
    if (prior?.stage !== 'qpo_completed' || !SHA.test(prior.binding_digest ?? '')) failure('evaluation requires the same attempt QPO completed binding')
    return { stage: 'evaluating', terminal: false, binding_digest: prior.binding_digest, ...(prior.exact_digest ? { exact_digest: prior.exact_digest } : {}) }
  }
  if (event.type === 'exact_completed') {
    if (prior?.stage !== 'evaluating') failure('exact completion requires active evaluation')
    if (!SHA.test(event.exact_digest ?? '')) failure('exact completion requires an issued exact digest')
    return { stage: 'qpo_completed', terminal: false, binding_digest: prior.binding_digest, exact_digest: event.exact_digest, exact: 'valid' }
  }
  if (event.type === 'exact_issued') {
    if (prior?.stage !== 'evaluating' || !SHA.test(event.exact_digest ?? '')) failure('exact issue requires active evaluation and an issued digest')
    return { ...prior, stage: 'evaluating', terminal: false, exact_digest: event.exact_digest, exact: 'valid' }
  }
  if (event.type === 'evaluation_paused') {
    if (prior?.stage !== 'evaluating' || !SHA.test(prior.exact_digest ?? '')) failure('evaluation pause requires active evaluation with an issued exact digest')
    if (event.exact_digest !== undefined) matchingDigest(event, prior, 'exact_digest')
    return { stage: 'qpo_completed', terminal: false, binding_digest: prior.binding_digest, exact_digest: prior.exact_digest, exact: 'valid' }
  }
  if (event.type === 'evaluation_failed') {
    if (prior?.stage !== 'evaluating' || prior.exact_digest || !String(event.reason ?? '').startsWith('EXACT_ATTEMPT:')) failure('evaluation failure must be an exact-reader failure before receipt issuance')
    return { stage: 'qpo_completed', terminal: false, binding_digest: prior.binding_digest, evaluation_failure: event.reason }
  }
  if (event.type === 'evaluation_terminal') {
    if (prior?.stage !== 'evaluating') failure('evaluation terminal requires active evaluation')
    if (!prior.exact_digest && event.terminal === 'invalid' && event.exact_digest === undefined) {
      return { stage: 'qpo_completed', terminal: false, binding_digest: prior.binding_digest, evaluation_failure: event.reason ?? 'unbound_exact_invalid' }
    }
    if (event.exact_digest !== undefined && !SHA.test(event.exact_digest)) failure('evaluation terminal exact digest is invalid')
    if (prior.exact_digest && event.exact_digest !== undefined) matchingDigest(event, prior, 'exact_digest')
    return { ...prior, stage: 'terminal', terminal: true, ...(event.exact_digest ? { exact_digest: event.exact_digest } : {}) }
  }
  if (event.type === 'attempt_terminal') {
    lifecycle(prior, event, ['qpo_running', 'qpo_paused', 'qpo_halted', 'qpo_bound', 'qpo_completed'], 'attempt terminal requires a started same-attempt lifecycle')
    return { ...prior, stage: 'terminal', terminal: true }
  }
  failure(`unsupported lifecycle event ${event.type}`)
}

const projectEvent = (state, event) => {
  const replayed = applyReplayEvent(state, event)
  if (replayed !== undefined) return replayed
  if (!event?.event_id || !event?.type || !validIdentity(event.identity)) failure('complete event identity is required')
  const key = keyFor(event.identity)
  const prior = state.attempts[key]
  const pauseReason = String(event.reason ?? '')
  const recoverableQpoFailure = pauseReason.startsWith('CAMPAIGN_RUNTIME: QPO exited')
    && recoverableRelayFailureMarkers.some((marker) => pauseReason.includes(marker))
  const relayResumeFailure = event.type === 'qpo_paused' && prior?.stage === 'qpo_paused' && prior.pause_reason === 'spawn_manifest'
    && event.reason !== 'spawn_manifest'
    && (!pauseReason.startsWith('CAMPAIGN_RUNTIME: QPO exited') || recoverableQpoFailure)
  if (relayResumeFailure) return state
  const next = transition(prior, event)
  const status = next.terminal ? (event.terminal ?? 'completed') : next.stage
  return { ...state, attempts: { ...state.attempts, [key]: { ...prior, identity: { ...event.identity }, ...next, status, lastEventId: event.event_id } } }
}

export const projectCampaignEvents = events => deepFreeze(events.reduce(projectEvent, { attempts: {} }))
export const campaignProjectionDrift = (expected, observed) => deepFreeze({ drift: !semanticEqual(expected, observed), expected: canonicalize(expected), observed: canonicalize(observed) })
