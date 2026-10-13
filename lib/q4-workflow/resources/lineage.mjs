import { digestValue } from '../evidence/codec.mjs'

export function activeEnvelopes(envelopes) {
  return envelopes.reduce((active, envelope) => {
    const same = active.find(item => item.sourceId === envelope.sourceId)
    if (same && digestValue(same) !== digestValue(envelope)) throw new Error('RESOURCE_SOURCE_CONFLICT')
    if (same) return active
    const replaced = envelope.correction?.replacesSourceId
    if (replaced && !active.some(item => item.sourceId === replaced)) throw new Error('CORRECTION_SOURCE_NOT_FOUND')
    return [...active.filter(item => item.sourceId !== replaced), envelope]
  }, [])
}
export function resourceEnvelopes(snapshot) {
  const attempts = snapshot.attempts?.length ? snapshot.attempts : [snapshot]
  return [...attempts.flatMap(attempt => attempt.usage?.envelope ? [attempt.usage.envelope] : []), ...(snapshot.resourceImports ?? [])]
}

export function missingResourceAttempts(snapshot) {
  return (snapshot.attempts ?? []).filter(attempt => !attempt.usage?.envelope).map(attempt => attempt.attemptId)
}
