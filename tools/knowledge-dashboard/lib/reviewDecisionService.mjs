import { validateBundleDecision } from './reviewBundles.mjs'
import { deriveReviewState, validateReviewTransition } from './reviewLifecycle.mjs'

export function createReviewDecisionService({ bundleReader, artifactReader, journal, rebuildProjection }) {
  const isBundleId = value => /^(domain|operational|cross-functional|xmind-waiver|golden):/.test(value ?? '')
  const decide = async (bundleId, input) => {
    const bundle = await bundleReader.get(bundleId)
    const decision = validateBundleDecision(bundle, input)
    const event = await journal.append({
      schema_version: 2, type: decision.event_type, actor: decision.actor, summary: decision.summary,
      bundle_id: decision.bundle_id, artifact_id: decision.bundle_id, artifact_digest: decision.artifact_digest,
      application_state: decision.application_state, reason: decision.reason, status: decision.status,
      previous_status: decision.previous_status, resulting_status: decision.resulting_status,
      source_path: decision.source_path,
    })
    return { event, bundle: { ...bundle, decision_state: input.decision, application_state: 'not-applied' } }
  }
  const list = async () => {
    const events = (await journal.read()).filter(event => event.type.startsWith('review.'))
    for (const event of events.filter(item => ['review.approved', 'review.rejected'].includes(item.type) && isBundleId(item.artifact_id))) {
      const alreadyStale = events.some(item => item.type === 'review.stale' && item.evidence_refs?.includes(event.event_id))
      const current = alreadyStale ? null : await bundleReader.get(event.artifact_id)
      if (current && current.bundle_digest !== event.artifact_digest) events.push(await journal.append({
        schema_version: 1, type: 'review.stale', actor: 'dashboard', summary: `Decision ${event.event_id} is stale`,
        bundle_id: event.artifact_id, artifact_digest: current.bundle_digest,
        evidence_refs: [event.event_id], application_state: 'not-applied',
      }))
    }
    return events
  }
  const artifactState = async artifactId => {
    const artifact = await artifactReader.inventoryPreview(artifactId)
    const events = (await journal.read()).filter(event => event.artifact_id === artifactId && event.type.startsWith('review.'))
    const projection = rebuildProjection ? await rebuildProjection() : null
    const projected = projection?.projection.find(item => item.artifact_id === artifactId && item.artifact_digest === artifact.digest)
    return { artifact, events, review: projected ? { ...deriveReviewState({ artifact, events }), status: projected.projected_status, projected } : deriveReviewState({ artifact, events }) }
  }
  const reviewArtifact = async (artifactId, input) => {
    const { artifact, events, review } = await artifactState(artifactId)
    const transition = validateReviewTransition({ artifact, current: review, ...input })
    const event = await journal.append({
      schema_version: 1, ...transition,
      actor: input.reviewer,
      summary: transition.type === 'review.approved' ? `Approved ${artifact.title}; queued for apply`
        : transition.type === 'review.rejected' ? `Rejected ${artifact.title}; source evidence preserved`
          : transition.type === 'review.change-requested' ? `Requested changes to ${artifact.title}: ${transition.reason}`
            : `Retracted change request for ${artifact.title}`,
    })
    const projection = rebuildProjection ? await rebuildProjection() : null
    const projected = projection?.projection.find(item => item.artifact_id === artifactId && item.artifact_digest === artifact.digest)
    return { event, review: projected ? { ...deriveReviewState({ artifact, events: [...events, event] }), status: projected.projected_status, projected } : deriveReviewState({ artifact, events: [...events, event] }) }
  }
  return { decide, list, artifactState, reviewArtifact }
}
