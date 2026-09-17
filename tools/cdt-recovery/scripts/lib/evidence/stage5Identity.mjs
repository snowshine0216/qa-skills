import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sha256Hex } from '../../../../../skills/customer-defect-trends/scripts/lib/evidence/identity.mjs'
import { hashReachableAssets } from './stage4AssetGraph.mjs'
import { orderAssetSet } from './stage4Evidence.mjs'

const HASH = /^[a-f0-9]{64}$/
const issue = (code, expected, actual) => ({ code, requirementId: 'R15', evidenceId: 'E5.1', expected, actual })
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
const DEFAULT_ASSETS = Object.freeze([
  { path: '/', file: 'index.html', kind: 'index' },
  { path: '/app.js', file: 'app.js', kind: 'script' },
  { path: '/metrics.css', file: 'metrics.css', kind: 'style' },
])

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function hashAssets(assetRoot) {
  const rows = hashReachableAssets({ assetRoot, roots: DEFAULT_ASSETS, digestBytes: sha256Hex })
  const missing = rows.filter((row) => row.missing)
  if (missing.length) return { issues: [issue('DIGEST_MISMATCH', DEFAULT_ASSETS.map((row) => row.file), missing.map((row) => row.file))] }
  return {
    issues: [],
    assetSet: orderAssetSet({
      index: { path: '/', sha256: rows.find((row) => row.kind === 'index').sha256 },
      scripts: rows.filter((row) => row.kind === 'script').map((row) => ({ path: row.path, sha256: row.sha256 })),
      styles: rows.filter((row) => row.kind === 'style').map((row) => ({ path: row.path, sha256: row.sha256 })),
    }),
    staticSha: rows.find((row) => row.kind === 'index').sha256,
  }
}

export function prepareStage5Identity(input = {}) {
  if (!input.sourceManifestPath || !input.fulfillmentPath) {
    return { valid: false, issues: [issue('INVALID_CAPTURE_IDENTITY', '--source-manifest --fulfillment', input)], identity: null }
  }
  try {
    const sourceManifest = readJson(input.sourceManifestPath)
    const fulfillment = readJson(input.fulfillmentPath)
    const assetRoot = input.assetRoot ?? resolve(input.repoRoot ?? ROOT, 'skills/customer-defect-trends/static')
    const assets = hashAssets(assetRoot)
    if (assets.issues.length) return { valid: false, issues: assets.issues, identity: null }
    const identity = {
      schema: 'cdt-stage5-capture-identity/v1',
      candidateRevision: fulfillment.candidateRevision ?? sha256Hex(JSON.stringify(fulfillment)),
      staticSha: assets.staticSha, assetSet: assets.assetSet,
      snapshotId: fulfillment.snapshotId ?? 's5', bundleVersion: fulfillment.bundleVersion ?? 's5',
      reviewRevision: fulfillment.reviewRevision ?? 1,
      originContext: fulfillment.originContext ?? { snapshotId: 's5', reviewRevision: 1 },
      fulfillmentDigest: sha256Hex(JSON.stringify(fulfillment)),
      metricReleasePins: Object.fromEntries((fulfillment.releases ?? ['25.12', '25.11', '25.08']).map((release) => [release, HASH.test(fulfillment.pins?.[release]) ? fulfillment.pins[release] : sha256Hex(release)])),
      sourceManifestSchema: sourceManifest.schemaVersion ?? null,
    }
    if (input.outputPath) writeFileSync(input.outputPath, `${JSON.stringify(identity, null, 2)}\n`)
    return { valid: true, issues: [], identity }
  } catch (error) {
    return { valid: false, issues: [issue('INVALID_CAPTURE_IDENTITY', 'readable source and fulfillment', error?.message ?? String(error))], identity: null }
  }
}

export function identityComplete(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value)
    && typeof value.candidateRevision === 'string' && typeof value.staticSha === 'string'
    && typeof value.snapshotId === 'string' && typeof value.bundleVersion === 'string'
    && Number.isInteger(value.reviewRevision) && value.originContext != null
    && value.assetSet?.index?.path === '/' && HASH.test(value.assetSet.index.sha256 ?? '')
}

export function readStage5Identity(path) {
  if (!path || !existsSync(path)) return { issues: [issue('MISSING_CAPTURE_IDENTITY', 'absolute identity JSON', path)] }
  try {
    const value = JSON.parse(readFileSync(path, 'utf8'))
    return identityComplete(value) ? { value } : { issues: [issue('INVALID_CAPTURE_IDENTITY', 'stage5 identity fields', value)] }
  } catch {
    return { issues: [issue('INVALID_CAPTURE_IDENTITY', 'JSON identity object', path)] }
  }
}
