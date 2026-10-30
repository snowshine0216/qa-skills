import { verificationEvents } from './event.mjs'
import { reconcileIdentities } from './identity.mjs'
import { historicalVerificationEvents } from './history-events.mjs'
import { qualifyCommentEdits } from './comment-edits.mjs'

export function projectVerificationEvidence(evidence) {
  const identities = reconcileIdentities(evidence.observations)
  const events = qualifyCommentEdits(evidence.observations.flatMap((observation, index) => {
    const resolved = identities[index], current = verificationEvents(observation, resolved.identity)
    const acquisitionGaps = observation.history?.terminalReached ? [] : [{ code: 'history-incomplete',
      key: observation.issue.key, action: 'History is partial; simple complete comment-clock facts remain supported.' }]
    const historical = historicalVerificationEvents(observation, resolved.identity)
    return [...current, ...historical.events].map(item => ({ ...item,
      acquisitionGaps: [...acquisitionGaps, ...historical.gaps], gaps: [...item.gaps, ...resolved.gaps] }))
  }))
  return { schema: 'qa-progress-rtt-projection/v1', events, sources: evidence.sources ?? [],
    coverage: evidence.coverage ?? null, readAt: evidence.readAt ?? null, observedAt: evidence.observedAt ?? null,
    knowledgeCutoff: evidence.knowledgeCutoff ?? null,
    gaps: [...(evidence.coverage?.gaps ?? []), ...events.flatMap(event => [...event.gaps, ...event.acquisitionGaps])] }
}
