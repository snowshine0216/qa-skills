import { actualInstant, meaningful } from '../review/contract.mjs'
import { digestValue } from '../evidence/codec.mjs'

export function projectTiming(result, basis, now) {
  const { source, ...facts } = basis
  const stages = result.communication
  const compatible = source.status === 'complete' &&
    ((facts.type === 'commitment' && facts.explicit === true && source.authority === 'explicit-commitment') ||
      (facts.type === 'procedure' && facts.verified === true && source.authority === 'existing-procedure')) &&
    [facts.owner, facts.recipients].every(meaningful) && actualInstant(facts.deadline) &&
    digestValue(facts.concern) === digestValue(result.snapshot.draft.concern)
  const unknown = { state: 'unknown', reason: 'Compatible discovery/deadline/send proof unavailable',
    delivery: stages.delivery.state === 'known' ? 'evidenced' : 'unverified' }
  if (!compatible || stages.discovery.state !== 'known' || stages.delivery.state !== 'known') return {
    ...unknown, ...(compatible && actualInstant(now) ? { deadlineOverdue: Date.parse(now) > Date.parse(facts.deadline) } : {}) }
  const discovery = Date.parse(stages.discovery.actualAt), sent = Date.parse(stages.delivery.actualAt)
  if (sent < discovery || Date.parse(facts.deadline) < discovery ||
    stages.delivery.source.facts.recipients !== facts.recipients) return unknown
  return { state: 'known', notificationLagMinutes: (sent - discovery) / 60000,
    commitment: sent <= Date.parse(facts.deadline) ? 'met' : 'late', discoveryAt: stages.discovery.actualAt,
    sentAt: stages.delivery.actualAt, deadline: facts.deadline, basis: structuredClone(basis) }
}
