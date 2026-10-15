import { importEvidence } from '../recovery/import.mjs'
import { validateBundle } from '../recovery/contract.mjs'
import { validateChoice } from './contract.mjs'
import { validateSource } from '../progress/source.mjs'
import { validateConcern } from '../risk/contract.mjs'
import { actualInstant, meaningful } from '../review/contract.mjs'
import { reviewFailure } from '../review/failure.mjs'
import { decisionProof } from './concern.mjs'
import { digestValue } from '../evidence/codec.mjs'
import { draftSnapshot } from './draft.mjs'

export function validateCommunicationSnapshot(snapshot) {
  if (!snapshot?.draft || !Array.isArray(snapshot.events) || !Array.isArray(snapshot.gaps) ||
    !Array.isArray(snapshot.evidence) || !snapshot.evidence.length || !actualInstant(snapshot.draft.createdAt) ||
    !meaningful(snapshot.draft.text) || !meaningful(snapshot.draft.action)) throw new Error('INVALID_COMMUNICATION')
  ;[snapshot.draft.recipients, snapshot.draft.owner, snapshot.draft.deadline].forEach(validateChoice)
  validateConcern(snapshot.concernSnapshot?.facts, snapshot.draft.concern?.id)
  validateSource(snapshot.concernSnapshot.facts, snapshot.concernSnapshot.source)
  if (!['pending', 'accepted', 'correction-requested', 'rejected', 'stale'].includes(snapshot.draft.sourceReview) ||
    draftSnapshot({ ...snapshot.draft, recordedAt: snapshot.draft.createdAt }, { snapshot: snapshot.concernSnapshot,
      review: { state: snapshot.draft.sourceReview } }).draft.text !== snapshot.draft.text) throw new Error('INVALID_COMMUNICATION')
  snapshot.events.forEach(event => {
    const { source, recordedAt, draftFingerprint, ...facts } = event
    validateSource(facts, source)
  })
}
export async function importCommunicationBundle(request, dependencies = {}) {
  try {
    validateBundle(request.bundle)
    if (request.bundle.snapshot.reviewOperation !== undefined) throw new Error('INVALID_REVIEW_IMPORT')
    if (request.bundle.kind === 'risk-communication') validateCommunicationSnapshot(request.bundle.snapshot)
    else if (request.bundle.kind === 'risk-concern') {
      const { facts, source } = request.bundle.snapshot
      validateConcern(facts, request.bundle.id)
      validateSource(facts, source)
      const { communication, ...originalFacts } = facts
      validateSource(originalFacts, communication?.originalSource)
      if (!communication?.decisions?.length) throw new Error('INVALID_CONCERN_DECISION')
      for (const item of communication.decisions) {
        if (item.decision.concern.id !== request.bundle.id) throw new Error('IDENTITY_CONFLICT')
        await decisionProof(item.decision, dependencies)
      }
      const previous = await dependencies.store?.read(request.bundle.id)
      if (!previous || digestValue(previous.snapshot.facts.communication?.originalSource ?? previous.snapshot.source) !==
        digestValue(communication.originalSource)) throw new Error('IDENTITY_CONFLICT')
    } else throw new Error('IDENTITY_CONFLICT')
    return await importEvidence(request, dependencies)
  } catch (error) { return reviewFailure(error) }
}
