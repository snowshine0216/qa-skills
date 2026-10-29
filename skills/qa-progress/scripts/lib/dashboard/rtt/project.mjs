import { projectVerificationEvidence } from '../../rtt/verification/project.mjs'
import { digest } from '../sync/contract.mjs'

export function projectRttEvidence(data) {
  if (data.schema !== 'qa-progress-rtt-evidence/v1' || !Array.isArray(data.observations) ||
    !Array.isArray(data.sources)) throw new Error('INVALID_RTT_EVIDENCE')
  // Provider/query sidecars and supplied ownership/effective flags are never authority.
  const observations = data.observations.map(({ recordId, physicalRecordIds, effective, ...original }) => original)
  const evidence = { ...data, observations }
  const projection = projectVerificationEvidence(evidence)
  const events = projection.events.map(event => ({ ...event,
    recordId: event.eventId ?? `rtt:unproven:${digest(event.original)}` }))
  const ids = [...new Set(events.map(event => event.recordId))]
  const items = ids.map(id => {
    const event = events.find(candidate => candidate.recordId === id)
    return { id, stream: 'rtt', kind: 'verification', key: event.key,
      eventTime: event.eventTime, observedAt: event.observedAt,
      outcome: event.outcome ? `ai-verify-${event.outcome}` : null, code: event.code, note: event.note,
      sourceRef: event.identity ? `https://${event.identity.site}/browse/${event.key}` : 'retained/Jira-identity-unproven',
      metadata: { provider: event.identity?.site ?? null, issueId: event.identity?.issueId ?? null } }
  })
  return { observedAt: data.observedAt ?? null, items, gaps: projection.gaps,
    // Recomputed from the hash-bound originals, never copied from a source descriptor.
    rttEvidence: { ...evidence, readAt: null },
    coverage: [{ stream: 'rtt', read: data.sources.every(source => source.search?.status === 'complete') ? 'complete' : 'partial',
      historicalCoverage: 'partial', populationKey: 'rtt-current-selector-membership',
      observedAt: data.observedAt ?? null, knowledgeCutoff: data.knowledgeCutoff ?? null,
      gaps: [{ code: 'historical-permission-population-unproven' }] }] }
}
