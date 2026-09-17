import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import { deepEqual } from './stage2Capture.mjs'

const HASH = /^[a-f0-9]{64}$/
const FIELDS = Object.freeze(['staticSha', 'snapshotId', 'bundleVersion', 'reviewRevision', 'candidateRevision'])
const PROVENANCE = Object.freeze(['sourceManifestSha256', 'fixturePublicationSha256', 'sourceManifestPath', 'fixturePublicationPath', 'sourcePackageRoot', 'fixtureRoot', 'fixtureTreeRevision', 'runtimeBoundary'])
const ROOT = resolve(import.meta.dirname, '../../../../..')
const issue = (code, expected, actual) => ({ code, requirementId: 'R15', evidenceId: 'E7.1', expected, actual })
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const nonempty = (value) => typeof value === 'string' && value.trim().length > 0
const identityFields = (value) => Object.fromEntries(FIELDS.map((field) => [field, value?.[field]]))

export function identityComplete(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value)
    && nonempty(value.candidateRevision)
    && HASH.test(value.staticSha ?? '')
    && nonempty(value.snapshotId)
    && nonempty(value.bundleVersion)
    && Number.isInteger(value.reviewRevision)
}

function preparedIdentityComplete(value) {
  return value?.schema === 'cdt-stage7-capture-identity/v2'
    && HASH.test(value.sourceIdentitySha256 ?? '')
    && identityComplete(value)
}

export function servedIdentityMatches(expected, observed) {
  return FIELDS.every((field) => deepEqual(expected?.[field], observed?.[field]))
}

export function isolatedExpectedIdentity(prepared) {
  return identityFields(prepared)
}

export function observedFromJourneys(journeys) {
  const rows = journeys ?? []
  if (rows.length === 0) return { value: null, issues: [] }
  const incomplete = rows.find((row) => !identityComplete(row.identity))
  if (incomplete) {
    return {
      value: null,
      issues: [issue('INCOMPLETE_JOURNEY_IDENTITY', 'complete raw served identity', incomplete.identity)],
    }
  }
  const value = identityFields(rows[0].identity)
  const mismatch = rows.find((row) => !servedIdentityMatches(value, row.identity))
  return mismatch
    ? {
      value: null,
      issues: [issue('INCONSISTENT_JOURNEY_IDENTITY', value, identityFields(mismatch.identity))],
    }
    : { value, issues: [] }
}

export function readStage7Identity(path) {
  if (!path || !isAbsolute(path) || !existsSync(path)) {
    return { issues: [issue('MISSING_CAPTURE_IDENTITY', 'absolute identity JSON', path)] }
  }
  try {
    const value = JSON.parse(readFileSync(path, 'utf8'))
    return preparedIdentityComplete(value)
      ? { value }
      : { issues: [issue('INVALID_CAPTURE_IDENTITY', 'stage7 identity fields', value)] }
  } catch {
    return { issues: [issue('INVALID_CAPTURE_IDENTITY', 'JSON identity object', path)] }
  }
}

function fixedProvenancePaths(sourceIdentityPath, source) {
  const root = dirname(resolve(sourceIdentityPath))
  const fixed = {
    sourceManifestPath: resolve(root, 'source-manifest.json'),
    fixturePublicationPath: resolve(root, 'fixture-publication.json'),
    sourcePackageRoot: resolve(root, 'source-package'),
    fixtureRoot: resolve(root, 'fixture-root'),
  }
  for (const [name, path] of Object.entries(fixed)) {
    if (resolve(source[name] ?? '') !== path) throw new Error(`Unsafe Stage7 provenance locator: ${name}`)
    const offset = relative(root, path)
    if (offset.startsWith('..') || isAbsolute(offset)) throw new Error(`Escaped Stage7 provenance locator: ${name}`)
    if (existsSync(path) && lstatSync(path).isSymbolicLink()) throw new Error(`Symlink Stage7 provenance locator: ${name}`)
  }
  return fixed
}

function readProvenance(sourceIdentityPath, source) {
  if (source?.schema !== 'cdt-stage7-source-identity/v1') {
    throw new Error('Invalid Stage7 source identity schema')
  }
  const paths = fixedProvenancePaths(sourceIdentityPath, source)
  const sourceManifestBytes = readFileSync(paths.sourceManifestPath)
  const fixturePublicationBytes = readFileSync(paths.fixturePublicationPath)
  const sourceManifest = JSON.parse(sourceManifestBytes)
  const fixturePublication = JSON.parse(fixturePublicationBytes)
  if (digest(sourceManifestBytes) !== source.sourceManifestSha256
    || digest(fixturePublicationBytes) !== source.fixturePublicationSha256) {
    throw new Error('Stage7 provenance manifest digest mismatch')
  }
  const index = sourceManifest.entries?.find(row =>
    row.path === 'skills/customer-defect-trends/static/index.html')
  const aligned = sourceManifest.schema === 'cdt-stage7-source-manifest/v1'
    && fixturePublication.schema === 'cdt-stage7-fixture-publication/v1'
    && resolve(sourceManifest.sourcePackageRoot ?? '') === paths.sourcePackageRoot
    && resolve(fixturePublication.fixtureRoot ?? '') === paths.fixtureRoot
    && sourceManifest.candidateRevision === source.candidateRevision
    && index?.sha256 === source.staticSha
    && fixturePublication.snapshotId === source.snapshotId
    && fixturePublication.bundleVersion === source.bundleVersion
    && fixturePublication.reviewRevision === source.reviewRevision
    && fixturePublication.fixtureTreeRevision === source.fixtureTreeRevision
    && deepEqual(sourceManifest.runtimeBoundary, source.runtimeBoundary)
  if (!aligned) throw new Error('Stage7 source identity disagrees with retained manifests')
  return { paths, sourceManifestBytes, fixturePublicationBytes }
}

function optionalProvenance(input, source) {
  const present = PROVENANCE.filter(field => source[field] != null)
  const claimed = source.schema === 'cdt-stage7-source-identity/v1'
  if (present.length === 0 && !claimed) {
    const assetRoot = input.assetRoot ?? resolve(input.repoRoot ?? ROOT, 'skills/customer-defect-trends/static')
    if (source.staticSha !== digest(readFileSync(resolve(assetRoot, 'index.html')))) {
      throw new Error('Flat source identity does not match retained static bytes')
    }
    return null
  }
  if (present.length !== PROVENANCE.length) throw new Error('Partial Stage7 provenance is invalid')
  return readProvenance(input.sourceIdentityPath, source)
}

export function prepareStage7Identity(input = {}) {
  if (!input.outputPath || !input.sourceIdentityPath
    || resolve(input.outputPath) === resolve(input.sourceIdentityPath)) {
    return {
      valid: false,
      issues: [issue('INVALID_CAPTURE_IDENTITY', 'independent --source-identity and --output', input)],
      identity: null,
    }
  }
  try {
    const sourceBytes = readFileSync(input.sourceIdentityPath)
    const source = JSON.parse(sourceBytes.toString('utf8'))
    const provenance = optionalProvenance(input, source)
    if (!identityComplete(source)) {
      return {
        valid: false, issues: [issue('INVALID_CAPTURE_IDENTITY', 'complete source identity', source)],
        identity: null,
      }
    }
    const identity = {
      schema: 'cdt-stage7-capture-identity/v2',
      sourceIdentitySha256: digest(sourceBytes),
      ...(provenance ? {
        sourceManifestSha256: digest(provenance.sourceManifestBytes),
        fixturePublicationSha256: digest(provenance.fixturePublicationBytes),
        ...provenance.paths, fixtureTreeRevision: source.fixtureTreeRevision,
        runtimeBoundary: structuredClone(source.runtimeBoundary),
      } : {}),
      ...identityFields(source),
    }
    mkdirSync(dirname(input.outputPath), { recursive: true })
    writeFileSync(input.outputPath, `${JSON.stringify(identity, null, 2)}\n`)
    return { valid: true, issues: [], identity }
  } catch (error) {
    return {
      valid: false,
      issues: [issue('INVALID_CAPTURE_IDENTITY', 'readable source identity and retained static bytes', error?.message ?? String(error))],
      identity: null,
    }
  }
}

async function defaultFetch(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

function parseManager(bytes) {
  try { return JSON.parse(Buffer.from(bytes).toString('utf8')) } catch { return null }
}

export async function observeServedIdentity({ url, fetchResource } = {}) {
  const load = fetchResource ?? defaultFetch
  try {
    const page = await load(url)
    const pageBytes = Buffer.isBuffer(page) ? page : Buffer.from(page.body ?? page)
    const origin = new URL(url).origin
    const managerBytes = await load(`${origin}/api/manager`)
    const manager = parseManager(Buffer.isBuffer(managerBytes) ? managerBytes : managerBytes.body)
    return { staticSha: digest(pageBytes), snapshotId: manager?.snapshotId,
      bundleVersion: manager?.bundleVersion, reviewRevision: manager?.reviewRevision,
      candidateRevision: manager?.candidateRevision }
  } catch {
    return null
  }
}
