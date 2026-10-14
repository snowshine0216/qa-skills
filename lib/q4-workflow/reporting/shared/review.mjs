import { reportProfile, assertProfileRecord } from './profile.mjs'
import { validateReportSnapshot } from './snapshot.mjs'
import { reviewExactRevision } from '../../review/workflow.mjs'
import { validateReview, validateCorrection, meaningful } from '../../review/contract.mjs'
import { appendEvidenceCorrection } from '../../review/correction.mjs'
import { reviewFailure } from '../../review/failure.mjs'
import { assertReportBinding, reconcileBindings, materialChanges } from './bindings.mjs'
import { requireReport, validateAdoption } from './contract.mjs'
import { adoptedDocuments } from './documents.mjs'
import { readReport } from './workflow.mjs'
import { reviewResourceFact, reviewResourceView } from './resources.mjs'
import { readCustomerFacts } from '../customer-facts/read.mjs'

export async function reviewReport(request, dependencies = {}, selector = 'weekly') {
  try {
    reportProfile(selector)
    validateReview(request)
    requireReport(!Object.hasOwn(request, 'reason') || meaningful(request.reason))
    if (!dependencies.store?.read || !dependencies.store?.append) throw new Error('MISSING_DEPENDENCY')
    const saved = await dependencies.store.read(request.id)
    assertProfileRecord(saved, selector)
    validateReportSnapshot(saved.snapshot, saved.id, selector)
    requireReport(saved.snapshot.phase === 'draft', 'INVALID_REPORT_PHASE')
    assertReportBinding(request.binding, saved.snapshot)
    const reconciliation = await reconcileBindings(saved.snapshot, dependencies)
    requireReport(reconciliation.state !== 'required', 'STALE_EVIDENCE')
    const result = await reviewExactRevision({ ...request, reviewResources: reviewResourceFact(request.reviewResources) }, dependencies)
    return result.exitCode === 0 ? { ...result, review: reviewResourceView(result.review) } : result
  } catch (error) { return reviewFailure(error) }
}

export async function correctReport(request, dependencies = {}, selector = 'weekly') {
  try {
    reportProfile(selector)
    requireReport(request?.permitted === true && !Object.hasOwn(request, 'changes'))
    validateAdoption({ ...request, adoptedAt: request.recordedAt })
    const current = await readReport({ id: request.id }, dependencies, selector)
    if (current.exitCode !== 0) return current
    requireReport(current.snapshot.phase === 'draft', 'INVALID_REPORT_PHASE')
    assertReportBinding(request.binding, current.snapshot)
    const reconciliation = await reconcileBindings(current.snapshot, dependencies)
    requireReport(reconciliation.state !== 'required', 'STALE_EVIDENCE')
    const customerFacts = await readCustomerFacts(current.snapshot, dependencies)
    const documents = adoptedDocuments(request.authored, current.snapshot, selector, customerFacts)
    const changes = { ...documents, origin: request.authored.origin, adoptedAt: request.recordedAt,
      selectedResults: request.authored.selectedResults, claims: request.authored.claims,
      materialChanges: materialChanges(current.snapshot, current.snapshot.projection, true, selector) }
    const supplied = { ...request, changes }
    validateCorrection(supplied)
    const result = await appendEvidenceCorrection(supplied, dependencies)
    if (result.exitCode !== 0) return result
    return await readReport({ id: request.id }, dependencies, selector)
  } catch (error) { return reviewFailure(error) }
}
