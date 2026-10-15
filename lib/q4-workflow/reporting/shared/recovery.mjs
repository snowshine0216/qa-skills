import { reportProfile, assertProfileRecord } from './profile.mjs'
import { reconcileBindings } from './bindings.mjs'
import { importEvidence } from '../../recovery/import.mjs'
import { reviewFailure } from '../../review/failure.mjs'
import { requireReport } from './contract.mjs'
import { readReport } from './workflow.mjs'
import { authoringManifest } from './authoring.mjs'
import { validateReportSnapshot } from './snapshot.mjs'

export async function importReport(request, dependencies = {}, selector = 'weekly') {
  try {
    const profile = reportProfile(selector)
    assertProfileRecord(request.bundle, selector)
    requireReport(request.bundle.snapshot?.domainVersion === 'q4-report/v1')
    validateReportSnapshot(request.bundle.snapshot, request.bundle.id, selector)
    if (profile.selector === 'monthly') {
      const reconciliation = await reconcileBindings(request.bundle.snapshot, dependencies)
      requireReport(reconciliation.state !== 'required', 'STALE_EVIDENCE')
    }
    const imported = await importEvidence(request, dependencies)
    if (imported.exitCode !== 0) return imported
    const result = await readReport({ id: imported.id }, dependencies, selector)
    return { ...result, save: { ...result.save, replay: imported.save.replay },
      ...(result.snapshot?.phase === 'awaiting-authoring' ? { manifest: authoringManifest(result.snapshot, selector) } : {}) }
  } catch (error) { return reviewFailure(error) }
}
