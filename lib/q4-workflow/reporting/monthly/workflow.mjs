import { validateRequest, requireReport } from '../shared/contract.mjs'
import { readInventory } from '../shared/sources.mjs'
import { readMonthlySources } from './sources.mjs'
import { checkpoint, authoringManifest } from '../shared/authoring.mjs'
import { saveReport, replayReport, adoptReport, readReport } from '../shared/workflow.mjs'
import { reviewReport, correctReport } from '../shared/review.mjs'
import { importReport } from '../shared/recovery.mjs'
import { validateReportSnapshot } from '../shared/snapshot.mjs'
import { reviewFailure } from '../../review/failure.mjs'
import { monthlyPeriod } from './period.mjs'
import { monthlyProjection } from './projection.mjs'

export const continueMonthlyScorecard = (request, deps) => adoptReport(request, deps, 'monthly')
export const readMonthlyScorecard = (request, deps) => readReport(request, deps, 'monthly')
export const reviewMonthlyScorecard = (request, deps) => reviewReport(request, deps, 'monthly')
export const correctMonthlyScorecard = (request, deps) => correctReport(request, deps, 'monthly')
export const importMonthlyScorecard = (request, deps) => importReport(request, deps, 'monthly')

export async function runMonthlyScorecard(request, dependencies = {}) {
  try {
    validateRequest(request)
    requireReport(request.id.startsWith('monthly-'), 'INVALID_MONTHLY_ID')
    if (!dependencies.store?.read || !dependencies.store?.append) throw new Error('MISSING_DEPENDENCY')
    const previous = await dependencies.store.read(request.id)
    requireReport(!previous || previous.kind === 'monthly-report', 'INVALID_REPORT_KIND')
    const replay = await replayReport(request, 'preparationRequestDigest', previous, dependencies, 'monthly')
    if (replay) return replay
    const inventory = await readInventory(request.inventoryRef, dependencies)
    const records = await readMonthlySources(request.sourceRefs, dependencies)
    const period = monthlyPeriod(request.monthStart, request.asOf)
    const projection = monthlyProjection(request, inventory, records, period)
    const payload = checkpoint(request, period, projection, previous, 'monthly')
    validateReportSnapshot(payload, request.id, 'monthly')
    const saved = await saveReport({ id: request.id, kind: 'monthly-report', expectedRevision: request.expectedRevision,
      sourceKey: request.sourceKey, actor: request.actor, recordedAt: request.preparedAt, payload }, dependencies, 'monthly')
    if (saved.exitCode) return saved
    return { apiVersion: 'q4-workflow/v1', exitCode: 0, status: 'awaiting-authoring', id: saved.id,
      revisionId: saved.revisionId, digest: saved.digest, snapshot: saved.snapshot, save: saved.receipt,
      manifest: authoringManifest(saved.snapshot, 'monthly') }
  } catch (error) { return reviewFailure(error) }
}
