import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { canonicalJson } from '../../../../../skills/customer-defect-trends/scripts/lib/classification/digest.mjs'
import { sha256Hex } from '../../../../../skills/customer-defect-trends/scripts/lib/evidence/identity.mjs'
import { hashReachableAssets } from './stage4AssetGraph.mjs'
import { orderAssetSet, PILOT_KEYS, SOURCE_FAMILIES } from './stage4Evidence.mjs'

const HASH = /^[a-f0-9]{64}$/
const issue = (code, expected, actual) => ({ code, requirementId: 'R15', evidenceId: 'E4.1', expected, actual })
const isObject = value => value != null && typeof value === 'object' && !Array.isArray(value)
const listed = value => (Array.isArray(value) ? value : [])
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
const DEFAULT_ASSETS = Object.freeze([
  { path: '/', file: 'index.html', kind: 'index' },
  { path: '/investigation/events.mjs', file: 'investigation/events.mjs', kind: 'script' },
  { path: '/investigation/render.mjs', file: 'investigation/render.mjs', kind: 'script' },
  { path: '/investigation/investigation.css', file: 'investigation/investigation.css', kind: 'style' },
  { path: '/test-evidence/matrix.mjs', file: 'test-evidence/matrix.mjs', kind: 'script' },
  { path: '/test-evidence/matrix.css', file: 'test-evidence/matrix.css', kind: 'style' },
])

function pointers(value) {
  if (Array.isArray(value)) return value.flatMap(pointers)
  if (!isObject(value)) return []
  const path = value.path ?? value.packetPath
  const digest = value.digest ?? value.sha256 ?? value.packetDigest
  const self = typeof path === 'string' && HASH.test(digest ?? '') ? [{ path, digest }] : []
  return [...self, ...Object.values(value).flatMap(item => (typeof item === 'object' && item != null ? pointers(item) : []))]
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function digestBytes(bytes) {
  return sha256Hex(bytes)
}

function verifyPointers(rows) {
  return rows.flatMap(row => {
    if (/(?:^|\/)CURRENT\.json$/.test(row.path)) return [issue('PRODUCTION_MUTATION_FORBIDDEN', 'no CURRENT.json', row.path)]
    if (!row.path.startsWith('/') || row.path.startsWith('http')) return []
    if (!existsSync(row.path)) return [issue('DIGEST_MISMATCH', row.digest, null)]
    const actual = digestBytes(readFileSync(row.path))
    return actual === row.digest ? [] : [issue('DIGEST_MISMATCH', row.digest, actual)]
  })
}

function hashAssets(assetRoot) {
  const rows = hashReachableAssets({ assetRoot, roots: DEFAULT_ASSETS, digestBytes })
  const missing = rows.filter(row => row.missing)
  if (missing.length) return { issues: [issue('DIGEST_MISMATCH', DEFAULT_ASSETS.map(row => row.file), missing.map(row => row.file))] }
  const scripts = rows.filter(row => row.kind === 'script').map(row => ({ path: row.path, sha256: row.sha256 }))
  const styles = rows.filter(row => row.kind === 'style').map(row => ({ path: row.path, sha256: row.sha256 }))
  const index = rows.find(row => row.kind === 'index')
  return { issues: [], assetSet: orderAssetSet({ index: { path: '/', sha256: index.sha256 }, scripts, styles }), staticSha: index.sha256 }
}

function familyIssues(manifest) {
  const cases = listed(manifest?.cases)
  const missing = PILOT_KEYS.flatMap(key => {
    const row = cases.find(item => item.caseKey === key)
    const families = listed(row?.sourceFamilies).map(item => item.family)
    return SOURCE_FAMILIES.filter(family => !families.includes(family)).map(family => ({ key, family }))
  })
  return missing.length ? [issue('MISSING_FAMILY_RECEIPT', SOURCE_FAMILIES, missing)] : []
}

function collapseIssues(publication) {
  const digest = publication?.releaseBundlePins?.digest
  const pins = publication?.casePins ?? {}
  if (digest && PILOT_KEYS.some(key => pins[key]?.caseRevision === digest)) {
    return [issue('CASE_BUNDLE_REVISION_COLLAPSE', 'distinct caseRevision and bundle digest', digest)]
  }
  return []
}

function publicPins(publication) {
  const casePins = Object.fromEntries(PILOT_KEYS.map(key => [key, {
    caseRevision: publication.casePins[key].caseRevision,
    artifactDigest: publication.casePins[key].artifactDigest,
  }]))
  const testEvidencePins = Object.fromEntries(PILOT_KEYS.map(key => [key, { ...publication.testEvidencePins[key] }]))
  const sourcePins = Object.fromEntries(SOURCE_FAMILIES.map(family => [family, {
    family, digest: publication.sourcePins?.[family]?.digest ?? publication.releaseBundlePins?.digest,
  }]))
  return { casePins, testEvidencePins, sourcePins }
}

function defaultHead(env) {
  if (env?.CDT_RECOVERY_HEAD_SHA) return env.CDT_RECOVERY_HEAD_SHA
  return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', cwd: ROOT }).trim()
}

function evidenceIndexOf(sourceManifest, publication) {
  return {
    schema: 'cdt-s4-evidence-index/v1',
    cases: Object.fromEntries(PILOT_KEYS.map(key => {
      const families = listed(listed(sourceManifest.cases).find(row => row.caseKey === key)?.sourceFamilies)
      return [key, {
        locators: publication.casePins[key]?.packetPath
          ? [{ kind: 'case-packet', path: publication.casePins[key].packetPath }] : [],
        familyLocators: Object.fromEntries(families.flatMap(row => {
          const path = row.locators?.[0]?.path
          return path ? [[row.family, { path }]] : []
        })),
        receiptIds: listed(publication.casePins[key]?.receiptIds),
      }]
    })),
  }
}

function identityFrom(publication, assets, owned, headSha, sourceManifest) {
  const pins = publicPins(publication)
  return {
    schema: 'cdt-stage4-capture-identity/v1',
    candidateRevision: publication.candidateRevision, headSha,
    ownedSourceManifestDigest: sha256Hex(canonicalJson(owned)),
    staticSha: assets.staticSha, assetSet: assets.assetSet,
    snapshotId: publication.snapshotId, bundleVersion: publication.bundleVersion,
    reviewRevision: publication.reviewRevision,
    originContext: { ...publication.originContext }, queueContext: { ...publication.originContext },
    casePins: pins.casePins, testEvidencePins: pins.testEvidencePins,
    releaseBundlePins: { ...publication.releaseBundlePins }, sourcePins: pins.sourcePins,
    evidenceIndex: evidenceIndexOf(sourceManifest, publication),
  }
}

export function buildStage4CaptureIdentity(input = {}) {
  const env = input.env ?? process.env
  if (!input.sourceManifestPath || !input.publicationReceiptPath) {
    return { valid: false, issues: [issue('INVALID_CAPTURE_IDENTITY', '--source-manifest --publication-receipt', input)], identity: null }
  }
  try {
    const sourceManifest = readJson(input.sourceManifestPath)
    const publication = readJson(input.publicationReceiptPath)
    const assetRoot = input.assetRoot ?? env.CDT_RECOVERY_ASSET_ROOT
      ?? resolve(input.repoRoot ?? ROOT, 'skills/customer-defect-trends/static')
    const assets = hashAssets(assetRoot)
    const issues = [
      ...verifyPointers(pointers({ sourceManifest, publication })),
      ...familyIssues(sourceManifest), ...collapseIssues(publication), ...assets.issues,
    ]
    if (issues.length) return { valid: false, issues, identity: null }
    const owned = listed(sourceManifest.ownedSources).map(row => ({ path: row.path, sha256: row.sha256 ?? row.digest }))
      .toSorted((left, right) => left.path.localeCompare(right.path))
    const identity = identityFrom(publication, assets, owned, (input.readHead ?? (() => defaultHead(env)))(), sourceManifest)
    return { valid: true, issues: [], identity }
  } catch (error) {
    return { valid: false, issues: [issue('INVALID_CAPTURE_IDENTITY', 'readable manifests', error?.message ?? String(error))], identity: null }
  }
}

function driftIssues(expected, observed) {
  if (!isObject(observed)) return [issue('IDENTITY_DRIFT', 'observed identity object', observed)]
  const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
  const fields = ['candidateRevision', 'staticSha', 'snapshotId', 'bundleVersion', 'reviewRevision', 'originContext', 'assetSet', 'casePins']
  return fields.some(field => !same(expected[field], observed[field]))
    ? [issue('IDENTITY_DRIFT', expected, observed)] : []
}

export function prepareStage4CaptureIdentity(input = {}) {
  const built = buildStage4CaptureIdentity(input)
  if (!built.valid) return built
  if (input.outputPath) writeFileSync(input.outputPath, `${JSON.stringify(built.identity, null, 2)}\n`)
  return built
}

export function validateStage4CaptureIdentity(input = {}) {
  const expected = buildStage4CaptureIdentity({ ...input, outputPath: undefined })
  if (!expected.valid) return expected
  const issues = driftIssues(expected.identity, input.observed)
  return { valid: issues.length === 0, issues, expected: expected.identity }
}
