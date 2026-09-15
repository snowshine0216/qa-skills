import { validateArtifactEquivalence } from './equivalence.mjs'

const copyIdentity = (value) => {
  if (!value || typeof value !== 'object') return null
  const source = value.env_build_identity ?? value
  const identity = {
    component: source.component ?? null,
    version: source.version ?? null,
    digest: source.digest ?? null,
    sourceRevision: source.sourceRevision ?? null,
  }
  if (Object.values(identity).every((field) => field == null)) return null
  return identity
}

const isV3Manifest = (manifest) =>
  manifest?.coverage_contract_version === 3 || manifest?.execution_contract_schema_version != null

const testedIdentity = ({ manifest, testedArtifact }) =>
  copyIdentity(testedArtifact) ?? (manifest?.env_build_identity ? copyIdentity(manifest) : null)

const result = (status, reason, tested, delivered) => ({ status, reason, tested, delivered })

export function resolveArtifactApplicability({
  manifest,
  testedArtifact,
  deliveredArtifact,
  equivalence,
} = {}) {
  const tested = testedIdentity({ manifest, testedArtifact })
  const delivered = copyIdentity(deliveredArtifact)
  if (isV3Manifest(manifest) && !manifest.env_build_identity && tested == null) {
    return result('unknown', 'missing-product-identity', null, delivered)
  }
  if (tested?.digest == null || delivered?.digest == null) {
    return result('unknown', 'absent-identity', tested, delivered)
  }
  if (tested.digest === delivered.digest) {
    return result('applicable', null, tested, delivered)
  }
  const proof = validateArtifactEquivalence(equivalence, { tested, delivered })
  if (proof.status === 'applicable_equivalent') {
    return result('applicable_equivalent', proof.reason, tested, delivered)
  }
  if (equivalence != null) return result('unknown', proof.reason, tested, delivered)
  return result('artifact_gap', 'identity-mismatch', tested, delivered)
}

const isRelevant = (relevantDiff) => {
  if (relevantDiff === true) return true
  if (!relevantDiff || typeof relevantDiff !== 'object') return false
  if (relevantDiff.relevant === true) return true
  return Array.isArray(relevantDiff.paths) && relevantDiff.paths.length > 0
}

const isPostTest = ({ testedAt, deliveredAt, relevantDiff }) => {
  if (!isRelevant(relevantDiff)) return false
  if (relevantDiff?.afterTest === true) return true
  if (testedAt && deliveredAt) return Date.parse(deliveredAt) > Date.parse(testedAt)
  return true
}

export function resolveRevalidation({
  testedArtifact,
  deliveredArtifact,
  testedAt,
  deliveredAt,
  relevantDiff,
  equivalence,
  executionInventoryComplete = true,
} = {}) {
  if (copyIdentity(testedArtifact)?.digest == null || copyIdentity(deliveredArtifact)?.digest == null) {
    return { status: 'unknown', reason: 'absent-identity' }
  }
  const proof = validateArtifactEquivalence(equivalence, {
    tested: copyIdentity(testedArtifact),
    delivered: copyIdentity(deliveredArtifact),
  })
  if (proof.status === 'applicable_equivalent') {
    return { status: 'applicable_equivalent', reason: proof.reason }
  }
  if (equivalence != null) return { status: 'unknown', reason: proof.reason }
  if (isPostTest({ testedAt, deliveredAt, relevantDiff })) {
    if (executionInventoryComplete === false) {
      return { status: 'unknown', reason: 'execution-inventory-incomplete' }
    }
    return { status: 'unvalidated_change', reason: 'relevant-post-test-diff' }
  }
  if (copyIdentity(testedArtifact).digest === copyIdentity(deliveredArtifact).digest) {
    return { status: 'applicable', reason: null }
  }
  return { status: 'artifact_gap', reason: 'identity-mismatch' }
}
