import { readRiskEvidence } from '../risk/workflow.mjs'
import { readReviewedEvidence, reviewExactRevision } from '../review/workflow.mjs'
import { appendEvidenceCorrection } from '../review/correction.mjs'
import { reviewFailure } from '../review/failure.mjs'
import { validateOperation } from './contract.mjs'
import { draftSnapshot } from './draft.mjs'
import { projectCommunication } from './projection.mjs'
import { validateEvent } from './events.mjs'
import { digestValue } from '../evidence/codec.mjs'
import { validateSource } from '../progress/source.mjs'
import { inspectEvidence } from '../review/integrity.mjs'
import { projectTiming } from './timing.mjs'
import { bindCurrentConcern } from './linkage.mjs'
import { persistCommunication } from './persistence.mjs'
import { importCommunicationBundle as importBundle, validateCommunicationSnapshot } from './recovery.mjs'
import { readConcern } from './concern.mjs'
export { recordConcernDecision, readConcern, reviewConcernDecision, reopenConcern } from './concern.mjs'
export { summarizeConcernScope } from './summary.mjs'

export async function selectedConcern(reference, dependencies) {
  const result = await readRiskEvidence(reference?.id, dependencies)
  if (result.exitCode) throw new Error(result.error)
  if (result.aggregateKind !== 'risk-concern' || result.resultRevisionId !== reference.revisionId ||
    result.digest !== reference.digest || result.headRevisionId !== reference.expectedRevision) throw new Error('STALE_REVIEW')
  if (!result.integrity.valid) throw new Error('STALE_EVIDENCE')
  return result
}
export async function readCommunication(id, dependencies = {}) {
  try {
    const saved = await dependencies.store?.read(id)
    if (!saved) throw new Error(dependencies.store ? 'RECORD_NOT_FOUND' : 'MISSING_DEPENDENCY')
    if (saved.kind !== 'risk-communication') throw new Error('IDENTITY_CONFLICT')
    const result = await readReviewedEvidence(id, dependencies)
    if (result.exitCode === 0) validateCommunicationSnapshot(result.snapshot)
    return result.exitCode ? result : projectCommunication(await bindCurrentConcern(result, dependencies))
  } catch (error) { return reviewFailure(error) }
}
export async function draftRiskCommunication(request, dependencies = {}) {
  try {
    validateOperation(request)
    const supplied = structuredClone(request)
    const existing = await dependencies.store?.read(supplied.id)
    const replay = existing?.history.find(item => item.sourceKey === supplied.sourceKey)
    if (replay) {
      if (existing.kind !== 'risk-communication' || replay.snapshot.draftRequestDigest !== digestValue(supplied)) throw new Error('SOURCE_CONFLICT')
      const current = await readCommunication(supplied.id, dependencies)
      return { ...current, save: { ...current.save, replay: true } }
    }
    const concern = await selectedConcern(supplied.concern, dependencies)
    const committed = await persistCommunication({ id: supplied.id, kind: 'risk-communication', expectedRevision: supplied.expectedRevision,
      sourceKey: supplied.sourceKey, actor: supplied.actor, recordedAt: supplied.recordedAt,
      payload: { ...draftSnapshot(supplied, concern), draftRequestDigest: digestValue(supplied) } }, dependencies)
    if (committed.exitCode) return committed
    return await readCommunication(supplied.id, dependencies)
  } catch (error) { return reviewFailure(error) }
}
export async function reviewCommunication(request, dependencies = {}) {
  try {
    validateOperation(request)
    const current = await readCommunication(request.id, dependencies)
    if (current.exitCode) return current
    if (current.linkedConcern !== 'matching') throw new Error('STALE_EVIDENCE')
    const result = await reviewExactRevision(request, dependencies)
    return result.exitCode ? result : projectCommunication(result)
  } catch (error) { return reviewFailure(error) }
}
export async function correctCommunication(request, dependencies = {}) {
  try {
    validateOperation(request)
    const current = await readCommunication(request.id, dependencies)
    if (current.exitCode) return current
    if (!request.changes || Object.keys(request.changes).some(key =>
      !['recipients', 'owner', 'deadline', 'action'].includes(key))) throw new Error('INVALID_CORRECTION')
    const supplied = { ...structuredClone(request), changes: { draft: { ...current.snapshot.draft,
      ...request.changes, revisedAt: request.recordedAt } } }
    const result = await appendEvidenceCorrection(supplied, { ...dependencies, normalizeCorrection: (previous, candidate) => {
      const projected = draftSnapshot({ ...candidate.draft, concern: candidate.draft.concern,
        recordedAt: candidate.draft.createdAt }, { snapshot: candidate.concernSnapshot, review: { state: candidate.draft.sourceReview } })
      return { ...candidate, draft: { ...projected.draft, revisedAt: candidate.draft.revisedAt } }
    } })
    return result.exitCode ? result : projectCommunication(result)
  } catch (error) { return reviewFailure(error) }
}
export async function importCommunicationEvent(request, dependencies = {}) {
  try {
    validateOperation(request)
    const current = await readCommunication(request.id, dependencies)
    if (current.exitCode) return current
    const saved = await dependencies.store.read(request.id)
    const replay = saved.history.find(item => item.sourceKey === request.sourceKey)
    if (replay) {
      if (replay.snapshot.communicationImportDigest !== digestValue(request)) throw new Error('SOURCE_CONFLICT')
      return { ...current, save: { ...current.save, replay: true } }
    }
    const event = await validateEvent(request.event, saved, dependencies.evidenceReader)
    if (current.snapshot.events.some(item => item.eventId === event.eventId)) throw new Error('SOURCE_CONFLICT')
    const { reviewOperation, correction, ...previous } = saved.snapshot
    const committed = await persistCommunication({ id: request.id, kind: saved.kind, expectedRevision: request.expectedRevision,
      sourceKey: request.sourceKey, actor: request.actor, recordedAt: request.recordedAt,
      payload: { ...previous, communicationImportDigest: digestValue(request),
        events: [...previous.events, { ...event, recordedAt: request.recordedAt }] } }, dependencies)
    if (committed.exitCode) return committed
    return await readCommunication(request.id, dependencies)
  } catch (error) { return reviewFailure(error) }
}
export async function importCommunicationBundle(request, dependencies = {}) {
  const result = await importBundle(request, dependencies)
  if (result.exitCode) return result
  const projection = request.bundle.kind === 'risk-concern' ?
    await readConcern(result.id, dependencies) : await readCommunication(result.id, dependencies)
  return { ...projection, save: result.save }
}
export async function assessCommunicationTiming(id, basis, dependencies = {}) {
  try {
    const result = await readCommunication(id, dependencies)
    if (result.exitCode) return result
    const { source, ...facts } = basis
    validateSource(facts, source)
    const integrity = await inspectEvidence({ evidence: source.evidence }, dependencies.evidenceReader)
    if (!integrity.valid) return { state: 'unknown', reason: 'Timing source evidence unverified' }
    return projectTiming(result, basis, dependencies.now)
  } catch (error) { return reviewFailure(error) }
}
