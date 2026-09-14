import { isDeepStrictEqual } from 'node:util'
import { digestOf } from '../delivery/digest.mjs'
import {
  RELEASE_BUNDLE_SCHEMA_VERSION,
  RELEASE_BUNDLE_V3_SCHEMA_VERSION,
  createReleaseBundleManifest,
  validateReleaseBundleManifest,
} from '../analytics/releaseBundle.mjs'
import { isReleaseToken } from '../analytics/releaseJql.mjs'

const SHA256 = /^[a-f0-9]{64}$/
const object = (value) => value != null && typeof value === 'object' && !Array.isArray(value)
const sorted = (values) => [...values].sort()
const sourceDigests = (hashes = {}) => Object.fromEntries(Object.entries(hashes)
  .sort(([left], [right]) => left.localeCompare(right)))
const bindingsFor = (digests, name) => Object.entries(digests)
  .filter(([path]) => path.split('/').at(-1) === name)
const roleDigest = (digests, name) => {
  const bindings = bindingsFor(digests, name)
  if (bindings.length > 1) throw new Error(`ambiguous ${name} source bindings`)
  if (bindings.length === 0) throw new Error(`missing ${name} source binding`)
  return bindings[0][1]
}

function assertSources(hashes) {
  const digests = sourceDigests(hashes)
  for (const [path, digest] of Object.entries(digests)) {
    if (typeof path !== 'string' || path === '' || path.startsWith('/')
      || path.includes('\\') || path.split('/').includes('..')) throw new Error('invalid migration source path')
    if (!SHA256.test(digest)) throw new Error('invalid migration source digest')
  }
  for (const name of ['features.json', 'prs.json']) {
    if (!SHA256.test(roleDigest(digests, name))) throw new Error(`invalid ${name} source digest`)
  }
  return digests
}

function featureKeys(release, artifact) {
  if (!isReleaseToken(release) || artifact?.release !== release || !Array.isArray(artifact?.features)) {
    throw new Error('legacy Feature release identity mismatch')
  }
  const keys = artifact.features.map((row) => row?.key)
  if (!artifact.features.every((row) => object(row) && typeof row.key === 'string'
    && row.key !== '' && (row.release == null || row.release === release))) {
    throw new Error('legacy Feature members are malformed')
  }
  if (new Set(keys).size !== keys.length) throw new Error('duplicate Feature key')
  return sorted(keys)
}

function assertPrs(release, artifact, keys) {
  if (artifact?.release !== release) throw new Error('legacy PR release identity mismatch')
  if (!Array.isArray(artifact?.features)) throw new Error('legacy PR list is malformed')
  const featureSet = new Set(keys), prKeys = artifact.features.map((row) => row?.key)
  const valid = artifact.features.every((row) => object(row) && featureSet.has(row.key)
    && Array.isArray(row.storyKeys) && Array.isArray(row.prs)
    && row.storyKeys.every((key) => typeof key === 'string')
    && row.prs.every((pr) => object(pr) && (typeof pr.url === 'string' || Number.isInteger(pr.number))))
  if (!valid) throw new Error('legacy PR list is malformed')
  if (new Set(prKeys).size !== prKeys.length) throw new Error('duplicate PR Feature key')
}

function analyticsIsBound(analytics, release, keys, digests) {
  const cohort = analytics?.cohort
  if (cohort?.featureRelease !== release || !isDeepStrictEqual(sorted(cohort.featureKeys ?? []), keys)) return false
  try {
    const bound = sourceDigests(cohort.sourceDigests)
    return ['features.json', 'prs.json'].every((name) => roleDigest(bound, name) === roleDigest(digests, name))
  } catch {
    return false
  }
}

const inventoryFor = (keys, digests) => ({
  features: {
    status: 'captured', count: keys.length, completeness: 'unknown',
    reason: 'legacy-query-receipt-missing', sourceDigest: roleDigest(digests, 'features.json'),
  },
  prs: { status: 'captured', completeness: 'partial', sourceDigest: roleDigest(digests, 'prs.json') },
})
const evidenceAvailability = { requirements: 'not-collected', attempts: 'not-collected' }

function candidate(input, origin, artifacts, digests, keys) {
  const migration = {
    from: origin, sourceDigests: digests,
    previousBundleVersion: input.current?.version ?? null,
  }
  const cohort = {
    ...(input.current?.cohort ?? {}), featureRelease: input.release,
    sourceDigests: { ...(input.current?.cohort?.sourceDigests ?? {}) },
  }
  const inventory = inventoryFor(keys, digests)
  const artifactDigests = Object.fromEntries(Object.keys(artifacts).sort()
    .map((name) => [name, digestOf(artifacts[name])]))
  const version = digestOf({
    schemaVersion: RELEASE_BUNDLE_V3_SCHEMA_VERSION, cohort, artifacts: artifactDigests,
    inventory, evidenceAvailability, migration,
  }).slice(0, 24)
  const publishInput = {
    schemaVersion: RELEASE_BUNDLE_V3_SCHEMA_VERSION, release: input.release,
    version, availability: 'partial', cohort, artifacts, inventory,
    evidenceAvailability, migration,
  }
  const manifest = createReleaseBundleManifest(publishInput)
  const check = validateReleaseBundleManifest(manifest, artifacts)
  if (!check.valid) throw new Error(`migration candidate invalid: ${check.errors.join(', ')}`)
  return { ...publishInput, manifest, sourceHashes: digests }
}

export function buildLegacyReleaseCandidate(input = {}) {
  const digests = assertSources(input.sourceHashes)
  const keys = featureKeys(input.release, input.features)
  assertPrs(input.release, input.prs, keys)
  const includeAnalytics = analyticsIsBound(input.analytics, input.release, keys, digests)
  const artifacts = {
    'features.json': input.features, 'prs.json': input.prs,
    ...(includeAnalytics ? { 'analytics.json': input.analytics } : {}),
  }
  return {
    ...candidate(input, 'legacy-sidecars', artifacts, digests, keys),
    withheld: includeAnalytics || input.analytics == null ? [] : [
      { artifact: 'analytics.json', reason: 'legacy-cohort-unverified' },
    ],
  }
}

export function buildValidatedReleaseUpgradeCandidate(input = {}) {
  const current = input.current
  const currentRelease = current?.release ?? current?.manifest?.cohort?.featureRelease
  if (current?.manifest?.schemaVersion !== RELEASE_BUNDLE_SCHEMA_VERSION
    || current.availability !== 'partial' || currentRelease !== input.release) {
    throw new Error('only a current partial v2 release bundle can be upgraded')
  }
  const check = validateReleaseBundleManifest(current.manifest, current.artifacts)
  if (!check.valid) throw new Error(`source v2 bundle invalid: ${check.errors.join(', ')}`)
  const digests = assertSources(input.sourceHashes)
  const keys = featureKeys(input.release, current.artifacts['features.json'])
  assertPrs(input.release, current.artifacts['prs.json'], keys)
  return candidate(input, 'release-bundle-v2', current.artifacts, digests, keys)
}

const keysFrom = (bundle) => sorted((bundle?.artifacts?.['features.json']?.features ?? [])
  .map((row) => row?.key).filter((key) => typeof key === 'string'))
export function reconcileLegacyRelease(before, after) {
  const previous = keysFrom(before), next = keysFrom(after)
  const previousSet = new Set(previous), nextSet = new Set(next)
  return {
    beforeFeatureKeys: previous, afterFeatureKeys: next,
    addedFeatureKeys: next.filter((key) => !previousSet.has(key)),
    removedFeatureKeys: previous.filter((key) => !nextSet.has(key)),
    sourceDigests: { ...(after?.migration?.sourceDigests ?? {}) },
  }
}
