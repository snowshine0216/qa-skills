import { readReviewedEvidence, reviewExactRevision } from '../review/workflow.mjs'
import { appendEvidenceCorrection } from '../review/correction.mjs'
import { reviewFailure } from '../review/failure.mjs'
import { validateSource } from '../progress/source.mjs'
import { validateProgress } from '../progress/contract.mjs'
import { validateConcern } from './contract.mjs'
export function validateSnapshot(snapshot, kind, id) {
  kind === 'risk-concern' ? validateConcern(snapshot.facts, id) : validateProgress(snapshot.facts, id)
  validateSource(snapshot.facts, snapshot.source)
}
async function ownedRecord(id, store) {
  if (!store?.read) throw new Error('MISSING_DEPENDENCY')
  const record = await store.read(id)
  if (!record) throw new Error('RECORD_NOT_FOUND')
  if (!['risk-concern', 'progress-event'].includes(record.kind)) throw new Error('IDENTITY_CONFLICT')
  return record
}
export async function readRiskEvidence(id, dependencies = {}) {
  try {
    const saved = await ownedRecord(id, dependencies.store)
    const result = await readReviewedEvidence(id, dependencies)
    if (result.exitCode === 0) validateSnapshot(result.snapshot, saved.kind, id)
    const original = saved.history.find(item => item.revisionId === result.resultRevisionId)
    return { ...result, aggregateKind: saved.kind, recordedAt: original?.recordedAt ?? null, actor: original?.actor ?? null }
  } catch (error) { return reviewFailure(error) }
}
export async function reviewRiskEvidence(request, dependencies = {}) {
  try {
    const saved = await ownedRecord(request.id, dependencies.store)
    validateSnapshot(saved.snapshot, saved.kind, request.id)
    return await reviewExactRevision(request, dependencies)
  } catch (error) { return reviewFailure(error) }
}
export async function correctRiskEvidence(request, dependencies = {}) {
  try {
    const saved = await ownedRecord(request.id, dependencies.store)
    if (!request.changes || Object.keys(request.changes).some(key => !['facts', 'source'].includes(key))) throw new Error('INVALID_CORRECTION')
    return await appendEvidenceCorrection(request, { ...dependencies, normalizeCorrection: (previous, candidate) => {
      validateSnapshot(candidate, saved.kind, request.id)
      if (saved.kind === 'progress-event' && (previous.facts.concernId !== candidate.facts.concernId ||
        JSON.stringify(previous.facts.jiraKeys) !== JSON.stringify(candidate.facts.jiraKeys))) throw new Error('RELATED_WORK_REQUIRED')
      return candidate
    } })
  } catch (error) { return reviewFailure(error) }
}
