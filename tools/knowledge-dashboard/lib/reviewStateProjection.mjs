import { createHash } from 'node:crypto'
import { writeDurableAtomic } from './durableAtomic.mjs'
import { isTransitionEvent, validateReviewEvent } from './reviewEventSchema.mjs'
import { isApprovedVisibleStatus, visibleStatus } from './knowledgeInventory.mjs'
import { journeyDigest } from './journeyJournal.mjs'
import { validateReviewStateSnapshot } from './reviewStateSnapshot.mjs'

const digest = value => `sha256:${createHash('sha256').update(JSON.stringify(value)).digest('hex')}`
const transitionStatus = event => ({
  'review.approved': 'needs-process', 'review.rejected': 'rejected',
  'review.change-requested': 'changes-requested', 'review.change-request.retracted': 'needs-review',
  'review.promoted': 'published',
  'processing.completed': 'processed',
}[event.type])

export const eventAppliesToDigest = (event, artifactDigest) => (event.type === 'review.promoted' ? event.resulting_digest : event.artifact_digest) === artifactDigest
export const reduceReviewState = ({ artifact, events = [] }) => {
  const base = visibleStatus(artifact)
  const relevant = events.map(validateReviewEvent).filter(event => isTransitionEvent(event) || event.type === 'processing.completed')
    .filter(event => event.artifact_id === artifact.artifact_id && eventAppliesToDigest(event, artifact.digest ?? artifact.artifact_digest))
  const state = relevant.reduce((current, event) => ({
    ...current, projected_status: transitionStatus(event), latest_event_id: event.event_id,
    latest_action: event.type, comment: event.reason ?? event.comment ?? null,
    actor: event.actor ?? null, updated_at: event.created_at ?? event.updated_at ?? null,
    evidence_refs: Object.freeze([...(event.evidence_refs ?? [])]),
  }), { artifact_id: artifact.artifact_id, artifact_digest: artifact.digest ?? artifact.artifact_digest,
    source_path: artifact.path ?? null,
    base_status: base, projected_status: base, latest_event_id: null, latest_action: null,
    comment: null, actor: null, updated_at: null, evidence_refs: Object.freeze([]) })
  return Object.freeze(state)
}

export const rebuildReviewState = async ({ inventory, journal = [], outputPath }) => {
  const projection = Object.freeze(inventory.map(artifact => reduceReviewState({ artifact, events: journal }))
    .filter(record => isApprovedVisibleStatus(record.projected_status)))
  const payload = { schema_version: 1, journal_digest: journeyDigest(journal), records: projection }
  if (outputPath) validateReviewStateSnapshot(payload)
  const serialized = `${JSON.stringify(payload, null, 2)}\n`
  const digestValue = digest(payload)
  if (outputPath) await writeDurableAtomic(outputPath, serialized)
  return { projection, digest: digestValue, diagnostics: Object.freeze({ events: journal.length, records: projection.length }) }
}
