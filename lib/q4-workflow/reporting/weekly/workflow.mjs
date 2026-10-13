import { validateRequest } from '../shared/contract.mjs'
import { readInventory, readSources } from '../shared/sources.mjs'
import { checkpoint, authoringManifest } from '../shared/authoring.mjs'
import { reviewFailure } from '../../review/failure.mjs'
import { weeklyPeriod } from './period.mjs'
import { weeklyProjection } from './projection.mjs'
import { saveReport, replayReport } from '../shared/workflow.mjs'
export { adoptReport as continueWeeklyAlignment, readReport as readWeeklyAlignment } from '../shared/workflow.mjs'
export { reviewReport as reviewWeeklyAlignment, correctReport as correctWeeklyAlignment } from '../shared/review.mjs'
export { importReport as importWeeklyAlignment } from '../shared/recovery.mjs'

export async function runWeeklyAlignment(request, dependencies = {}) {
  try {
    validateRequest(request)
    if (!dependencies.store?.read || !dependencies.store?.append) throw new Error('MISSING_DEPENDENCY')
    const previous = await dependencies.store.read(request.id)
    const replay = await replayReport(request, 'preparationRequestDigest', previous, dependencies)
    if (replay) return replay
    const inventory = await readInventory(request.inventoryRef, dependencies)
    const records = await readSources(request.sourceRefs, dependencies)
    const period = weeklyPeriod(request.weekStart, request.asOf)
    const projection = weeklyProjection(request, inventory, records, period)
    const payload = checkpoint(request, period, projection, previous)
    const saved = await saveReport({ id: request.id, kind: 'weekly-report', expectedRevision: request.expectedRevision,
      sourceKey: request.sourceKey, actor: request.actor, recordedAt: request.preparedAt, payload }, dependencies)
    if (saved.exitCode) return saved
    return { apiVersion: 'q4-workflow/v1', exitCode: 0, status: 'awaiting-authoring', id: saved.id,
      revisionId: saved.revisionId, digest: saved.digest, snapshot: saved.snapshot, save: saved.receipt,
      manifest: authoringManifest(payload) }
  } catch (error) { return reviewFailure(error) }
}
