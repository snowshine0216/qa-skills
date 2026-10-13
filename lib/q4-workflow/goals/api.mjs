import { exportEvidence } from '../recovery/export.mjs'
import { importEvidence } from '../recovery/import.mjs'
import { readReviewedEvidence, reviewExactRevision } from '../review/workflow.mjs'
import { appendEvidenceCorrection } from '../review/correction.mjs'
import { reviewFailure } from '../review/failure.mjs'
import { validateImport, validateSnapshot, validateRead } from './contract.mjs'
import { requireValue } from './values.mjs'
import { reconcileSources } from './reconciliation.mjs'
import { projectGoals } from './projection.mjs'

export async function importGoalEvidence(request, dependencies = {}) {
  try { validateImport(request) } catch (error) { return reviewFailure(error) }
  if (request.bundle) return imported(await importEvidence(request, dependencies))
  const exported = exportEvidence(request)
  if (exported.exitCode !== 0) return exported
  return imported(await importEvidence({ apiVersion: request.apiVersion, permitted: request.permitted, bundle: exported.export }, dependencies))
}
function imported(result) {
  return result.status === 'conflict' ? { ...result, recoveryStatus: result.status, status: 'reconciliation-required' } : result
}
function projected(result, currentSources) {
  if (result.exitCode !== 0) return result
  validateSnapshot(result.snapshot)
  requireValue(result.id === result.snapshot.inventoryId)
  const sourceReconciliation = reconcileSources(result.snapshot, currentSources)
  const stale = sourceReconciliation.state === 'required' && !result.historical
  const current = { ...result, review: { ...result.review, state: stale && result.review.state === 'accepted' ? 'stale' : result.review.state },
    integrity: stale ? { ...result.integrity, valid: false, reviewable: false } : result.integrity }
  return { ...current, sourceReconciliation, ...projectGoals(current) }
}
export async function readGoalEvidence(request, dependencies = {}) {
  try {
    validateRead(request)
    if (!dependencies.store?.read) throw new Error('MISSING_DEPENDENCY')
    const saved = await dependencies.store.read(request.id)
    if (saved && saved.kind !== 'goal-inventory') throw new Error('INVALID_GOAL_KIND')
    const result = await readReviewedEvidence(request.id, { ...dependencies, revision: request.revision, cutoff: request.cutoff })
    return projected(result, request.currentSources)
  } catch (error) { return reviewFailure(error) }
}
export async function reviewGoalEvidence(request, dependencies = {}) {
  try {
    validateRead(request)
    const current = await readGoalEvidence({ id: request.id, ...(request.currentSources === undefined ? {} : { currentSources: request.currentSources }) }, dependencies)
    if (current.exitCode !== 0) return current
    if (current.sourceReconciliation.state === 'required') throw new Error('STALE_EVIDENCE')
    return projected(await reviewExactRevision(request, dependencies), request.currentSources)
  } catch (error) { return reviewFailure(error) }
}
export async function correctGoalEvidence(request, dependencies = {}) {
  try {
    validateRead(request)
    const current = await readGoalEvidence({ id: request.id }, dependencies)
    if (current.exitCode !== 0) return current
    requireValue(request.changes && Object.keys(request.changes).every(key => ['goals', 'sources', 'asOf', 'authorities'].includes(key)))
    return projected(await appendEvidenceCorrection(request, { ...dependencies, normalizeCorrection: (_, candidate) => validateSnapshot(candidate) }))
  } catch (error) { return reviewFailure(error) }
}
