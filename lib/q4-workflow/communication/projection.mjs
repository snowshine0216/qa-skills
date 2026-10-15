import { unknown } from './contract.mjs'
import { digestValue } from '../evidence/codec.mjs'
import { eventProof } from './events.mjs'

export function projectCommunication(result) {
  const events = result.snapshot.events ?? [], fingerprint = digestValue(result.snapshot.draft)
  const proof = type => eventProof(events, type, fingerprint)
  const value = event => event && result.integrity.valid ? { state: 'known', actualAt: event.actualAt,
    actor: event.actor, source: event.source, eventId: event.eventId } : unknown('Compatible verified event proof absent or conflicting')
  const usefulness = proof('feedback') ?? proof('action') ?? proof('decision')
  return { ...result, communication: { discovery: value(proof('discovery')), delivery: value(proof('human-send')),
    acknowledgment: value(proof('acknowledgment')),
    feedback: value(proof('feedback')), action: value(proof('action')), decision: value(proof('decision')),
    usefulness: { ...value(usefulness), judgment: usefulness?.judgment ?? 'unknown' } } }
}
