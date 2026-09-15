// Pure: may this consumer use this producer artifact? Wrong-account retained live
// state is never consumed. Stale filters fail a fresh_instance oracle unless a
// contract-preserving recovery (unfiltered saved object → remove all filters) is
// declared. Matching retained live state must not be cleared.

import { checkInitialState } from './initialStateCheck.mjs'
import { digestInstanceState } from './producerIdentity.mjs'

function sameAccount(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false
  const a = left.trim().toLowerCase()
  const b = right.trim().toLowerCase()
  return a.length > 0 && a === b
}

function chipKey(chips) {
  return JSON.stringify([...(chips || [])].map(String).sort())
}

function liveInstanceId(record) {
  return record?.instanceId
    ?? record?.savedOid
    ?? record?.instanceState?.instanceId
    ?? record?.instanceState?.savedOid
    ?? null
}

function matchingLiveInstance(producer, observed) {
  const producerId = liveInstanceId(producer)
  const observedId = liveInstanceId(observed)
  if (producerId && observedId) return producerId === observedId
  const producerChips = producer?.viewFilterChips ?? producer?.instanceState?.viewFilterChips
  const observedChips = observed?.viewFilterChips ?? observed?.filterChips
  if (producerChips && observedChips) return chipKey(producerChips) === chipKey(observedChips)
  if (producer?.instanceStateDigest && observed) {
    return producer.instanceStateDigest === digestInstanceState(observed)
  }
  return true
}

function retainedLive({ producer, consumer, observed }) {
  const consumerAccount = consumer?.accountUsername
  if (typeof consumerAccount === 'string' && consumerAccount.trim() !== '') {
    if (!sameAccount(producer?.accountUsername, consumerAccount)) {
      return { compatible: false, reason: 'wrong_account', recovery: null }
    }
  }
  if (!matchingLiveInstance(producer, observed)) {
    return { compatible: false, reason: 'wrong_instance', recovery: null }
  }
  return { compatible: true, reason: 'retained_live_match', recovery: null }
}

function freshInstance({ consumer, observed }) {
  const initial = checkInitialState({
    observed,
    required: consumer?.requiredInitialState ?? { viewFilterChips: [] },
    requirement: 'fresh_instance',
    oracle: consumer?.oracle,
  })
  if (initial.ok) return { compatible: true, reason: 'fresh_instance', recovery: null }
  if (initial.recovery) {
    return { compatible: true, reason: 'recoverable_stale_filters', recovery: initial.recovery }
  }
  return { compatible: false, reason: 'stale_filters', recovery: null }
}

function savedObject({ producer, consumer, observed }) {
  const from = producer?.fixtureOid ?? null
  const to = consumer?.fixtureOid ?? null
  if (from && to && from !== to) return { compatible: false, reason: 'wrong_fixture', recovery: null }
  const producerDigest = producer?.instanceStateDigest ?? null
  const observedDigest = observed == null ? null : digestInstanceState(observed)
  if (producerDigest != null && observedDigest != null && producerDigest !== observedDigest) {
    return { compatible: false, reason: 'wrong_instance', recovery: null }
  }
  return { compatible: true, reason: 'saved_object', recovery: null }
}

export function isConsumeCompatible({ producer, consumer, observed } = {}) {
  const requirement = consumer?.requirement ?? producer?.requirement ?? 'saved_object'
  if (requirement === 'retained_live_instance') return retainedLive({ producer, consumer, observed })
  if (requirement === 'fresh_instance') return freshInstance({ consumer, observed })
  return savedObject({ producer, consumer, observed })
}
