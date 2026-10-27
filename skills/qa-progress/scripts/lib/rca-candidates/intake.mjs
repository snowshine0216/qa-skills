import { randomUUID } from 'node:crypto'
import { immutableJson, verifiedJson } from './storage.mjs'
export async function registerCapture(root, paths, capture, parsed, deps) {
  const source = { id: `rca-candidates:${parsed.request.captureId}`, type: 'item-snapshot', ...capture.receipt.snapshot,
    observedAt: capture.snapshot.observedAt }
  const manifest = parsed.request.intakeManifest ? verifiedJson(root, parsed.request.intakeManifest) :
    { schema: 'qa-progress-dashboard-intake/v1', sources: [] }
  if (manifest.schema !== 'qa-progress-dashboard-intake/v1' || !Array.isArray(manifest.sources)) throw new Error('INVALID_MANIFEST')
  const sources = [...manifest.sources, source]
  const manifestRef = immutableJson(root, `${paths.capturePath}/intake/manifest.json`, {
    schema: 'qa-progress-dashboard-intake/v1', sources })
  let status = 'pending', index = null
  try {
    const appendIntake = deps.intake ?? (await import('../dashboard/registry.mjs')).appendIntake
    index = await appendIntake({ root, sources })
    status = index.status === 'indexed' ? 'indexed' : 'pending'
  } catch { /* Capture remains independently usable; verified replay retries the shared registry. */ }
  const attempt = immutableJson(root, `${paths.capturePath}/intake/attempt-${randomUUID()}.json`, {
    schema: 'qa-progress-rca-intake/v1', generatedAt: deps.clock(), status, snapshot: capture.receipt.snapshot,
    manifest: manifestRef, ...(status === 'pending' ? { gap: { code: 'index-rebuild-pending' } } : {}) })
  return { status, manifest: manifestRef, attempt, dbPath: index?.dbPath ?? null }
}
