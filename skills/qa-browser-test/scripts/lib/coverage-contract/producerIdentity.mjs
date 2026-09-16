// Pure: identity a producer artifact carries for consume-compatibility. Username
// only — never a password. Instance-state digest covers view-filter chips, prompt
// answers, and instance id when present.

import { createHash } from 'node:crypto'

function normalizeChips(chips) {
  return [...new Set((chips || []).map(String))].sort()
}

function normalizePromptAnswers(answers) {
  if (answers == null) return null
  if (Array.isArray(answers)) return [...answers].map(String).sort()
  if (typeof answers !== 'object') return answers
  return Object.fromEntries(Object.keys(answers).sort().map((key) => [key, answers[key]]))
}

export function digestInstanceState(state) {
  const canonical = JSON.stringify({
    viewFilterChips: normalizeChips(state?.viewFilterChips ?? state?.filterChips),
    promptAnswers: normalizePromptAnswers(state?.promptAnswers),
    instanceId: state?.instanceId ?? state?.savedOid ?? null,
  })
  return createHash('sha256').update(canonical).digest('hex')
}

export function buildProducerIdentity(input = {}) {
  const instanceState = input.instanceState ?? null
  return {
    fixtureOid: input.fixtureOid ?? null,
    accountUsername: input.accountUsername ?? null,
    instanceStateDigest: instanceState == null ? null : digestInstanceState(instanceState),
    requirement: input.requirement ?? 'saved_object',
  }
}

function identityRecord(value) {
  return {
    fixtureOid: value.fixtureOid ?? null,
    accountUsername: value.accountUsername ?? null,
    instanceStateDigest: value.instanceStateDigest ?? null,
    requirement: value.requirement ?? 'saved_object',
  }
}

export function normalizeProducerIdentity(value) {
  if (value == null) return undefined
  return Object.hasOwn(value, 'instanceStateDigest')
    ? identityRecord(value)
    : buildProducerIdentity(value)
}

export function buildArtifactReadyEvent({
  stage, attempt = 1, unit_id, scratch_fingerprint, timestamp, producer_identity, instance_state,
}) {
  const identity = normalizeProducerIdentity(producer_identity)
  return {
    kind: 'artifact_ready',
    stage,
    attempt,
    id: unit_id,
    unit_id,
    scratch_fingerprint,
    timestamp,
    ...(identity !== undefined ? { producer_identity: identity } : {}),
    ...(instance_state !== undefined ? { instance_state } : {}),
  }
}
