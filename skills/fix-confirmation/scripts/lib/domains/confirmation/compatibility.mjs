import { digestBytes, digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'

export const checkFingerprint = (check, state) => digestValue({ target: state.target, scope: state.scope,
  check, symptom: state.symptom, expectedBehavior: state.expectedBehavior,
  executionFingerprint: state.executionFingerprint ?? null, evidenceFingerprint: state.evidenceFingerprint ?? null })

export async function carryObservations(state, previous, evidenceReader) {
  if (![state.executionFingerprint, state.evidenceFingerprint].every(value => typeof value === 'string' && value.trim())) return []
  const selected = await Promise.all(state.checks.map(async check => {
    const observation = previous.observations.find(item => item.checkId === check.id)
    if (!observation || observation.status !== 'pass' || observation.compatibilityFingerprint !== checkFingerprint(check, state) ||
      !observation.matchingTarget || digestValue(observation.target ?? null) !== digestValue(state.target) || !observation.evidence?.length) return null
    const verified = await Promise.all(observation.evidence.map(async evidence => {
      if (evidence.inaccessible || !evidence.accessible || !evidence.integrity || !evidence.matchingTarget ||
        digestValue(evidence.target ?? null) !== digestValue(state.target) || evidence.sanitized !== true) return false
      try {
        const content = evidenceReader ? await evidenceReader(structuredClone(evidence), { workId: state.workId, checkId: check.id }) : evidence.content
        return typeof content === 'string' && digestBytes(content) === evidence.sha256
      } catch { return false }
    }))
    return verified.every(Boolean) ? { ...observation, carriedFrom: { attemptId: observation.attemptId } } : null
  }))
  return selected.filter(Boolean)
}
