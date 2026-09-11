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
    instanceId: state?.instanceId ?? null,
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
