import { join } from 'node:path'
import { digestOf } from '../delivery/digest.mjs'
import { validateFindingsArtifact } from '../investigation/findingsEnvelope.mjs'
import { isReleaseToken } from './releaseJql.mjs'
export const RELEASE_BUNDLE_SCHEMA_VERSION = 'customer-defect-trends-release-bundle/v2'
export const LEGACY_RELEASE_BUNDLE_SCHEMA_VERSION = 'customer-defect-trends-release-bundle/v1'
export const RELEASE_BUNDLE_V3_SCHEMA_VERSION = 'customer-defect-trends-release-bundle/v3'
export const RELEASE_AVAILABILITY = Object.freeze([
  'full-inventory', 'lineage-only', 'not-collected', 'stale', 'partial', 'failed',
])
const AVAILABILITY = new Set(RELEASE_AVAILABILITY)
const FULL_INVENTORY_ARTIFACTS = Object.freeze([
  'analytics.json', 'features.json', 'prs.json', 'pr-evidence.json', 'metric-reconciliation.json',
  'evidence-ledgers.json', 'evidence-attempts.json', 'findings.json', 'prevention.json',
])
const safeSegment = (value, label) => {
  if (typeof value !== 'string' || value === '' || value.includes('/') || value.includes('\\') || value.includes('..')) {
    throw new Error(`unsafe ${label}: ${value}`)
  }
  return value
}
const release = (value) => {
  if (!isReleaseToken(value)) throw new Error(`invalid release token: ${value}`)
  return value
}
const normalizedAvailability = (value) => String(value ?? 'not-collected')
  .trim().toLowerCase().replaceAll(/[_\s]+/g, '-')
const object = (value) => value != null && typeof value === 'object' && !Array.isArray(value)
const keys = (value) => object(value) ? Object.keys(value).sort() : []
const expectedDigest = (artifacts, name) => digestOf(artifacts[name])
const SHA256 = /^[a-f0-9]{64}$/
export function normalizeReleaseAvailability(value) {
  const normalized = normalizedAvailability(value)
  if (!AVAILABILITY.has(normalized)) throw new Error(`invalid release availability: ${value}`)
  return normalized
}
export function releaseBundleVersionDir(snapshotRoot, featureRelease, version) {
  return join(snapshotRoot, 'cohorts', release(featureRelease), 'bundles', safeSegment(version, 'bundle version'))
}
export function releaseBundleManifestPath(snapshotRoot, featureRelease, version) {
  return join(releaseBundleVersionDir(snapshotRoot, featureRelease, version), 'manifest.json')
}
export function releaseBundleCurrentPointerPath(snapshotRoot, featureRelease) {
  return join(snapshotRoot, 'cohorts', release(featureRelease), 'bundles', 'current.json')
}
export function contentDerivedBundleVersion({
  sources, prs, lineage, introductions, definitionFingerprint, calculatedArtifacts,
  schemaVersion = RELEASE_BUNDLE_SCHEMA_VERSION,
} = {}) {
  return digestOf({ sources: sources?.input ?? sources, prs, lineage, introductions,
    definitionFingerprint, calculatedArtifacts, schemaVersion }).slice(0, 24)
}
function artifactDigests(artifacts) {
  if (!object(artifacts)) throw new Error('release bundle artifacts must be an object')
  return Object.fromEntries(keys(artifacts).map((name) => [safeSegment(name, 'artifact name'), expectedDigest(artifacts, name)]))
}
function cohortIdentity(input, featureRelease) {
  const cohort = input.cohort ?? {}
  return {
    snapshotId: cohort.snapshotId ?? null,
    featureRelease,
    reportBuildScope: cohort.reportBuildScope ?? null,
    attributionRevision: cohort.attributionRevision ?? null,
    definitionPolicy: cohort.definitionPolicy ?? null,
    sourceDigests: { ...(cohort.sourceDigests ?? {}) },
    observationWindow: cohort.observationWindow ?? null,
  }
}
export function createReleaseBundleManifest(input = {}) {
  const featureRelease = release(input.release)
  const schemaVersion = input.schemaVersion ?? RELEASE_BUNDLE_SCHEMA_VERSION
  const metadata = schemaVersion === RELEASE_BUNDLE_V3_SCHEMA_VERSION ? {
    inventory: { ...(input.inventory ?? {}) },
    evidenceAvailability: { ...(input.evidenceAvailability ?? {}) },
    migration: { ...(input.migration ?? {}), sourceDigests: { ...(input.migration?.sourceDigests ?? {}) } },
  } : {}
  return {
    schemaVersion,
    version: safeSegment(input.version, 'bundle version'),
    availability: normalizeReleaseAvailability(input.availability),
    cohort: cohortIdentity(input, featureRelease),
    artifacts: artifactDigests(input.artifacts),
    ...metadata,
  }
}
export function migrateReleaseBundleManifest(manifest, { sourceDigests } = {}) {
  if (!object(manifest) || !object(manifest.cohort)) throw new Error('invalid release bundle manifest')
  if (manifest.schemaVersion !== LEGACY_RELEASE_BUNDLE_SCHEMA_VERSION) return { ...manifest }
  const digests = { ...(sourceDigests ?? {}) }
  if (manifest.availability === 'full-inventory' && keys(digests).length === 0) {
    throw new Error('legacy full inventory migration requires sourceDigests')
  }
  return {
    ...manifest,
    schemaVersion: RELEASE_BUNDLE_SCHEMA_VERSION,
    cohort: { ...manifest.cohort, sourceDigests: digests },
  }
}
function shapeErrors(manifest) {
  if (!object(manifest)) return ['release bundle manifest must be an object']
  const full = manifest.availability === 'full-inventory'
  const current = [RELEASE_BUNDLE_SCHEMA_VERSION, RELEASE_BUNDLE_V3_SCHEMA_VERSION]
    .includes(manifest.schemaVersion)
  const nonEmptyString = (value) => typeof value === 'string' && value.trim() !== ''
  const validWindow = object(manifest.cohort?.observationWindow)
    && nonEmptyString(manifest.cohort.observationWindow.asOf)
    && Number.isFinite(Date.parse(manifest.cohort.observationWindow.asOf))
    && Number.isFinite(manifest.cohort.observationWindow.days)
    && manifest.cohort.observationWindow.days > 0
  const validSourceDigests = keys(manifest.cohort?.sourceDigests).length > 0
    && Object.values(manifest.cohort.sourceDigests).every(nonEmptyString)
  return [
    ...([RELEASE_BUNDLE_SCHEMA_VERSION, RELEASE_BUNDLE_V3_SCHEMA_VERSION, LEGACY_RELEASE_BUNDLE_SCHEMA_VERSION].includes(manifest.schemaVersion) ? [] : ['unsupported release bundle schema']),
    ...(isReleaseToken(manifest.cohort?.featureRelease) ? [] : ['invalid manifest feature release']),
    ...(typeof manifest.version === 'string' && manifest.version !== '' ? [] : ['invalid manifest version']),
    ...(() => {
      try { normalizeReleaseAvailability(manifest.availability); return [] } catch { return ['invalid manifest availability'] }
    })(),
    ...(object(manifest.artifacts) ? [] : ['manifest artifacts must be an object']),
    ...(full && (!current ? manifest.cohort?.snapshotId == null : !nonEmptyString(manifest.cohort?.snapshotId)) ? ['full inventory requires cohort snapshotId'] : []),
    ...(full && (!current ? manifest.cohort?.attributionRevision == null : !nonEmptyString(manifest.cohort?.attributionRevision)) ? ['full inventory requires cohort attributionRevision'] : []),
    ...(full && current && !nonEmptyString(manifest.cohort?.definitionPolicy) ? ['full inventory requires cohort definitionPolicy'] : []),
    ...(full && current && !validWindow ? ['full inventory requires valid observationWindow'] : []),
    ...(full && current && !validSourceDigests ? ['full inventory requires valid cohort sourceDigests'] : []),
    ...(full ? FULL_INVENTORY_ARTIFACTS.filter((name) => manifest.artifacts?.[name] == null).map((name) => `full inventory missing artifact: ${name}`) : []),
  ]
}
const validInventoryCompleteness = (value) => ['complete', 'partial', 'unknown'].includes(value)
const validEvidenceStatus = (value) => ['collected', 'unavailable', 'not-collected'].includes(value)
const featureMembers = (artifacts) => artifacts?.['features.json']?.features
const sourceDigestValues = (manifest) => Object.values(manifest.migration?.sourceDigests ?? {})
const validSourceDigest = (manifest, role, value) => SHA256.test(value ?? '')
  && Object.entries(manifest.migration?.sourceDigests ?? {}).some(([path, digest]) =>
    (path === `${role}.json` || path.endsWith(`/${role}.json`)) && digest === value)
function featureInventoryErrors(manifest, artifacts) {
  const inventory = manifest.inventory?.features
  const members = featureMembers(artifacts)
  if (!object(inventory)) return ['v3 requires feature inventory metadata']
  if (!Array.isArray(members)) return ['v3 requires a Feature artifact membership array']
  const memberKeys = members.map((row) => row?.key)
  const unique = new Set(memberKeys)
  return [
    ...(inventory.status === 'captured' ? [] : ['v3 feature inventory must be captured']),
    ...(Number.isInteger(inventory.count) && inventory.count >= 0 ? [] : ['v3 feature inventory requires a non-negative count']),
    ...(validInventoryCompleteness(inventory.completeness) ? [] : ['v3 feature inventory has invalid completeness']),
    ...(validSourceDigest(manifest, 'features', inventory.sourceDigest) ? [] : ['v3 feature inventory source digest is unbound']),
    ...(members.every((row) => object(row) && typeof row.key === 'string' && row.key !== '') ? [] : ['v3 feature inventory contains invalid members']),
    ...(unique.size === members.length ? [] : ['v3 feature inventory contains duplicate members']),
    ...(inventory.count === unique.size ? [] : ['v3 feature inventory count does not match members']),
    ...(artifacts?.['features.json']?.release === manifest.cohort?.featureRelease ? [] : ['v3 feature artifact release mismatch']),
  ]
}
function prInventoryErrors(manifest, artifacts) {
  const inventory = manifest.inventory?.prs
  const artifact = artifacts?.['prs.json'], members = artifact?.features
  if (!Array.isArray(members)) return ['v3 requires a PR artifact membership array']
  const rows = featureMembers(artifacts), featureKeys = new Set((Array.isArray(rows) ? rows : []).filter(object).map((row) => row.key)), memberKeys = members.map((row) => row?.key)
  return [
    ...(object(inventory) && inventory.status === 'captured' && validInventoryCompleteness(inventory.completeness) ? [] : ['v3 requires captured PR inventory metadata']),
    ...(validSourceDigest(manifest, 'prs', inventory?.sourceDigest) ? [] : ['v3 PR inventory source digest is unbound']),
    ...(artifact.release == null || artifact.release === manifest.cohort?.featureRelease ? [] : ['v3 PR artifact release mismatch']),
    ...(members.every((row) => object(row) && typeof row.key === 'string' && featureKeys.has(row.key)) ? [] : ['v3 PR inventory contains invalid members']),
    ...(new Set(memberKeys).size === members.length ? [] : ['v3 PR inventory contains duplicate members']),
  ]
}
function v3MetadataErrors(manifest, artifacts) {
  if (manifest.schemaVersion !== RELEASE_BUNDLE_V3_SCHEMA_VERSION) return []
  const migrationDigests = sourceDigestValues(manifest)
  return [
    ...featureInventoryErrors(manifest, artifacts),
    ...prInventoryErrors(manifest, artifacts),
    ...(manifest.availability === 'full-inventory' ? ['v3 full inventory certification is unsupported'] : []),
    ...(object(manifest.evidenceAvailability) ? [] : ['v3 requires evidence availability']),
    ...(validEvidenceStatus(manifest.evidenceAvailability?.requirements) ? [] : ['v3 requirements availability is invalid']),
    ...(validEvidenceStatus(manifest.evidenceAvailability?.attempts) ? [] : ['v3 attempts availability is invalid']),
    ...(object(manifest.migration) ? [] : ['v3 requires migration provenance']),
    ...(['legacy-sidecars', 'release-bundle-v2'].includes(manifest.migration?.from) ? [] : ['v3 migration origin is invalid']),
    ...(migrationDigests.length > 0 && migrationDigests.every((value) => SHA256.test(value)) ? [] : ['v3 migration source digests are invalid']),
    ...(manifest.migration?.previousBundleVersion == null || (typeof manifest.migration.previousBundleVersion === 'string' && manifest.migration.previousBundleVersion !== '') ? [] : ['v3 previous bundle version is invalid']),
  ]
}
function digestErrors(manifest, artifacts, missingArtifactNames) {
  if (!object(manifest?.artifacts) || !object(artifacts)) return []
  const missingNames = new Set(missingArtifactNames ?? [])
  const missingValues = [...missingNames].map((name) => `missing artifact value: ${name}`)
  const missing = keys(artifacts).filter((name) => manifest.artifacts[name] == null).map((name) => `missing artifact digest: ${name}`)
  const mismatches = keys(artifacts)
    .filter((name) => !missingNames.has(name) && manifest.artifacts[name] != null && manifest.artifacts[name] !== expectedDigest(artifacts, name))
    .map((name) => `artifact digest mismatch: ${name}`)
  const unexpected = keys(manifest.artifacts).filter((name) => !(name in artifacts)).map((name) => `unexpected artifact digest: ${name}`)
  return [...missingValues, ...missing, ...mismatches, ...unexpected]
}
export function validateReleaseBundleManifest(manifest, artifacts, { missingArtifactNames } = {}) {
  const findingsErrors = !object(artifacts) || !('findings.json' in artifacts) ? [] : validateFindingsArtifact(
    artifacts['findings.json'],
  ).errors.map((error) => `findings.json: ${error}`)
  const errors = [...shapeErrors(manifest), ...digestErrors(manifest, artifacts, missingArtifactNames),
    ...findingsErrors, ...v3MetadataErrors(manifest, artifacts)]
  return { valid: errors.length === 0, errors }
}
