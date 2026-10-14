import { assertProfileRecord, reportProfile } from './profile.mjs'
import { digestValue } from '../../evidence/codec.mjs'
import { readReviewedEvidence } from '../../review/workflow.mjs'
import { reviewFailure } from '../../review/failure.mjs'
import { requireReport, validateAdoption } from './contract.mjs'
import { adoptedDocuments } from './documents.mjs'
import { reconcileBindings, reviewBinding } from './bindings.mjs'
import { exportEvidence } from '../../recovery/export.mjs'
import { inspectEvidence } from '../../review/integrity.mjs'
import { validateReportSnapshot } from './snapshot.mjs'
import { reviewResourceView } from './resources.mjs'
import { readCustomerFacts } from '../customer-facts/read.mjs'

export async function replayReport(request, field, saved, dependencies, selector = 'weekly') {
  reportProfile(selector)
  if (saved) assertProfileRecord(saved, selector)
  const replay = saved?.history.find(record => record.sourceKey === request.sourceKey)
  if (!replay) return null
  requireReport(replay.snapshot[field] === digestValue(request), 'SOURCE_CONFLICT')
  const result = await readReport({ id: request.id }, dependencies, selector)
  return { ...result, save: { ...result.save, replay: true } }
}

export async function saveReport(append, { store }, selector = 'weekly') {
  const profile = reportProfile(selector)
  requireReport(append.kind === profile.kind, 'INVALID_REPORT_KIND')
  validateReportSnapshot(append.payload, append.id, selector)
  try {
    const saved = await store.append(append)
    const readback = await store.read(saved.id, { revision: saved.revisionId })
    requireReport(readback?.receipt.verified === true && readback.digest === digestValue(append.payload) &&
      readback.digest === saved.digest && readback.revisionId === saved.revisionId, 'REPORT_READBACK_FAILURE')
    return readback
  } catch (error) {
    const exported = exportEvidence({ apiVersion: 'q4-workflow/v1', permitted: true, append })
    return { ...reviewFailure(error), ...(exported.exitCode === 0 ? { export: exported.export,
      save: { status: 'unsaved', verified: false }, capture: exported.capture } : {}) }
  }
}
export async function readReport(request, dependencies = {}, selector = 'weekly') {
  try {
    reportProfile(selector)
    if (!dependencies.store?.read) throw new Error('MISSING_DEPENDENCY')
    const saved = await dependencies.store.read(request.id, { revision: request.revision })
    assertProfileRecord(saved, selector)
    const result = await readReviewedEvidence(request.id, { ...dependencies, revision: request.revision, cutoff: request.cutoff })
    if (result.exitCode !== 0) return result
    validateReportSnapshot(result.snapshot, result.id, selector)
    const sourceReconciliation = result.historical ? { state: 'frozen-historical-snapshot', gaps: [] } :
      await reconcileBindings(result.snapshot, dependencies)
    const stale = sourceReconciliation.state === 'required' || !result.integrity.reviewable
    return { ...result, status: result.snapshot.phase, documents: result.snapshot.documents, sourceReconciliation,
      binding: reviewBinding(result.snapshot),
      review: reviewResourceView({ ...result.review,
        state: stale && !result.historical && result.review.state === 'accepted' ? 'stale' : result.review.state }) }
  } catch (error) { return reviewFailure(error) }
}
export async function adoptReport(request, dependencies = {}, selector = 'weekly') {
  try {
    reportProfile(selector)
    validateAdoption(request)
    if (!dependencies.store?.read || !dependencies.store?.append) throw new Error('MISSING_DEPENDENCY')
    const saved = await dependencies.store.read(request.id)
    assertProfileRecord(saved, selector)
    validateReportSnapshot(saved.snapshot, saved.id, selector)
    const replay = await replayReport(request, 'adoptionRequestDigest', saved, dependencies, selector)
    if (replay) return replay
    requireReport(saved.revisionId === request.expectedRevision, 'STALE_REVISION')
    const reconciliation = await reconcileBindings(saved.snapshot, dependencies)
    requireReport(reconciliation.state !== 'required', 'STALE_EVIDENCE')
    const sourceIntegrity = await inspectEvidence(saved.snapshot.projection, dependencies.evidenceReader)
    requireReport(sourceIntegrity.reviewable, 'STALE_EVIDENCE')
    requireReport(saved.snapshot.phase === 'awaiting-authoring', 'INVALID_REPORT_PHASE')
    const customerFacts = await readCustomerFacts(saved.snapshot, dependencies)
    const adopted = adoptedDocuments(request.authored, saved.snapshot, selector, customerFacts)
    const payload = { ...saved.snapshot, ...adopted, phase: 'draft', adoptedAt: request.adoptedAt,
      adoptionRequestDigest: digestValue(request),
      origin: structuredClone(request.authored.origin), selectedResults: structuredClone(request.authored.selectedResults ?? []),
      claims: structuredClone(request.authored.claims ?? []) }
    const committed = await saveReport({ id: request.id, kind: saved.kind, expectedRevision: request.expectedRevision, sourceKey: request.sourceKey,
      actor: request.actor, recordedAt: request.adoptedAt, payload }, dependencies, selector)
    if (committed.exitCode) return committed
    return await readReport({ id: request.id }, dependencies, selector)
  } catch (error) { return reviewFailure(error) }
}
