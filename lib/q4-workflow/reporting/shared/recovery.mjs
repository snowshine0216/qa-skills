import { importEvidence } from '../../recovery/import.mjs'
import { reviewFailure } from '../../review/failure.mjs'
import { requireReport } from './contract.mjs'
import { readReport } from './workflow.mjs'
import { authoringManifest } from './authoring.mjs'
import { validateReportSnapshot } from './snapshot.mjs'

export async function importReport(request, dependencies = {}) {
  try {
    requireReport(request.bundle?.kind === 'weekly-report' && request.bundle.snapshot?.domainVersion === 'q4-report/v1')
    validateReportSnapshot(request.bundle.snapshot, request.bundle.id)
    const imported = await importEvidence(request, dependencies)
    if (imported.exitCode !== 0) return imported
    const result = await readReport({ id: imported.id }, dependencies)
    return { ...result, save: { ...result.save, replay: imported.save.replay },
      ...(result.snapshot?.phase === 'awaiting-authoring' ? { manifest: authoringManifest(result.snapshot) } : {}) }
  } catch (error) { return reviewFailure(error) }
}
