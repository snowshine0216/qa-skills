import { validateBundleDecision } from './reviewBundles.mjs'

export function createReviewDecisionService({ bundleReader, journal }) {
  const isBundleId = value => /^(domain|operational|cross-functional|xmind-waiver|golden):/.test(value ?? '')
  const decide = async (bundleId, input) => {
    const bundle = await bundleReader.get(bundleId)
    const decision = validateBundleDecision(bundle, input)
    const event = await journal.append({
      type: decision.event_type, actor: decision.actor, summary: decision.summary,
      bundle_id: decision.bundle_id, artifact_digest: decision.artifact_digest,
      application_state: decision.application_state,
    })
    return { event, bundle: { ...bundle, decision_state: input.decision, application_state: 'not-applied' } }
  }
  const list = async () => {
    const events = (await journal.read()).filter(event => event.type.startsWith('review.'))
    for (const event of events.filter(item => ['review.approved', 'review.rejected'].includes(item.type) && isBundleId(item.artifact_id))) {
      const alreadyStale = events.some(item => item.type === 'review.stale' && item.evidence_refs?.includes(event.event_id))
      const current = alreadyStale ? null : await bundleReader.get(event.artifact_id)
      if (current && current.bundle_digest !== event.artifact_digest) events.push(await journal.append({
        type: 'review.stale', actor: 'dashboard', summary: `Decision ${event.event_id} is stale`,
        bundle_id: event.artifact_id, artifact_digest: current.bundle_digest,
        evidence_refs: [event.event_id], application_state: 'not-applied',
      }))
    }
    return events
  }
  return { decide, list }
}
