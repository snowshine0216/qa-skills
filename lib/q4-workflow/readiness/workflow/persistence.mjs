import { exportEvidence } from '../../recovery/export.mjs'
import { importEvidence } from '../../recovery/import.mjs'
import { reviewFailure } from '../../review/failure.mjs'

export async function persist(request, dependencies, read) {
  const exported = exportEvidence(request)
  if (exported.exitCode !== 0) return exported
  const saved = await importEvidence({ apiVersion: request.apiVersion, permitted: request.permitted, bundle: exported.export }, dependencies)
  if (saved.exitCode !== 0) return { ...saved, export: exported.export, operationalProof: false, actualActivation: { state: 'unverified' } }
  const detail = await read({ id: saved.id }, dependencies)
  return { ...detail, save: { ...detail.save, replay: saved.save?.replay ?? false } }
}
export async function guarded(operation) {
  try { return await operation() } catch (error) { return reviewFailure(error) }
}
