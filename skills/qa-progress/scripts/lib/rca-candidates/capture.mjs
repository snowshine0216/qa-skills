import { existsSync } from 'node:fs'
import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { liveRequest, packageRequest } from '../sources/adapters.mjs'
import { readSearch } from '../sources/search.mjs'
import { assertCandidateSnapshot } from './schema.mjs'
import { candidateSnapshot } from './snapshot.mjs'
import { confinedPath, immutableJson, readJson, verifiedJson } from './storage.mjs'
function priorSnapshot(root, reference) {
  if (!reference) return null
  return assertCandidateSnapshot(verifiedJson(root, reference))
}
function replayCapture(root, paths, parsed, sourcePackage) {
  if (!existsSync(confinedPath(root, paths.requestPath))) return null
  const bound = readJson(confinedPath(root, paths.requestPath))
  if (bound.requestFingerprint !== digestValue(parsed.request) ||
    (sourcePackage && bound.sourcePackageDigest !== digestValue(sourcePackage))) throw new Error('CAPTURE_REQUEST_CONFLICT')
  if (!existsSync(confinedPath(root, paths.receiptPath))) throw new Error('INCOMPLETE_CAPTURE_USE_NEW_ID')
  const receipt = readJson(confinedPath(root, paths.receiptPath))
  if (receipt.schema !== 'qa-progress-rca-capture/v1' || receipt.captureId !== parsed.request.captureId ||
    receipt.request?.path !== paths.requestPath || receipt.snapshot?.path !== paths.snapshotPath) throw new Error('INVALID_RECEIPT')
  verifiedJson(root, receipt.request)
  const snapshot = assertCandidateSnapshot(verifiedJson(root, receipt.snapshot))
  if (receipt.status !== snapshot.coverage.status || receipt.observedAt !== snapshot.observedAt) throw new Error('INVALID_RECEIPT')
  if (snapshot.source.queryFingerprint !== parsed.definition.queryFingerprint) throw new Error('CAPTURE_REQUEST_CONFLICT')
  return { snapshot, receipt, replay: true }
}
export async function captureCandidates(root, paths, parsed, options, deps) {
  const existing = replayCapture(root, paths, parsed, options.sourcePackage)
  if (existing) return existing
  const prior = priorSnapshot(root, parsed.request.priorSnapshot)
  if (parsed.request.intakeManifest) {
    const manifest = verifiedJson(root, parsed.request.intakeManifest)
    if (manifest.schema !== 'qa-progress-dashboard-intake/v1' || !Array.isArray(manifest.sources)) throw new Error('INVALID_MANIFEST')
  }
  const requestRecord = immutableJson(root, paths.requestPath, { schema: 'qa-progress-rca-request/v1',
    request: parsed.request, requestFingerprint: digestValue(parsed.request), sourcePackageDigest: options.sourcePackage ? digestValue(options.sourcePackage) : null })
  const startedAt = deps.clock()
  const request = deps.request ?? (options.sourcePackage ? packageRequest(options.sourcePackage) : liveRequest())
  const search = request ? await readSearch(parsed.definition, request) :
    { status: 'unavailable', terminalReached: false, issues: [], pages: [] }
  const observedAt = deps.clock()
  const snapshot = candidateSnapshot({ ...parsed, search, prior, priorRef: parsed.request.priorSnapshot ?? null,
    observedAt, generatedAt: deps.clock(), sourceRef: paths.snapshotPath })
  const snapshotRecord = immutableJson(root, paths.snapshotPath, snapshot)
  const receipt = { schema: 'qa-progress-rca-capture/v1', captureId: parsed.request.captureId,
    request: requestRecord, snapshot: snapshotRecord, status: snapshot.coverage.status,
    startedAt, observedAt, generatedAt: deps.clock(), pages: search.pages, terminalReached: search.terminalReached }
  immutableJson(root, paths.receiptPath, receipt)
  return { snapshot, receipt, replay: false }
}
