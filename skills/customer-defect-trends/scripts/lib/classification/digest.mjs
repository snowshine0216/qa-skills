import { sha256Hex } from '../evidence/identity.mjs'

const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export function canonicalJson(value) {
  if (value === undefined) return 'null'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`
  const keys = Object.keys(value).toSorted()
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
}

function identityOf(source) {
  return source?.identity ?? source ?? null
}

function scenarioIdentity(scenario) {
  return { id: scenario?.id ?? null, title: scenario?.title ?? null }
}

function attemptId(attempt) {
  return attempt?.id ?? attempt?.attemptId ?? null
}

export function sourceBundleMaterial(lookup = {}) {
  return {
    complaintKey: lookup.complaintKey ?? null,
    cutoffAt: lookup.cutoffAt ?? null,
    search: lookup.search ?? null,
    sourceIdentities: (lookup.sources ?? []).map(identityOf),
    plannedStatus: lookup.planned?.status ?? null,
    plannedScenarios: (lookup.planned?.scenarios ?? []).map(scenarioIdentity),
    executedStatus: lookup.executed?.status ?? null,
    attemptIds: (lookup.executed?.attempts ?? []).map(attemptId),
    applicability: lookup.applicability ?? null,
    evidenceStatus: lookup.evidenceStatus ?? null,
  }
}

export function sourceBundleDigest(lookup) {
  return sha256Hex(canonicalJson(sourceBundleMaterial(lookup)))
}

function proposedValues(assessment) {
  const proposed = assessment?.proposed ?? {}
  return {
    deliverySurface: proposed.deliverySurface?.values ?? null,
    capability: proposed.capability?.values ?? null,
    rca: proposed.rca?.value ?? null,
    gist: proposed.rca?.gist ?? null,
  }
}

export function assessmentIdentityDigest(assessment = {}) {
  const material = {
    key: assessment.key ?? null,
    snapshotId: assessment.snapshotId ?? null,
    sourceBundleDigest: assessment.sourceBundleDigest ?? null,
    proposed: proposedValues(assessment),
    testingGapSubtype: assessment.proposed?.rca?.testingGapSubtype ?? null,
    outcome: assessment.outcome ?? null,
  }
  return sha256Hex(canonicalJson(material))
}

export function valuesEqual(left, right) {
  if (left === right) return true
  if (isPlainObject(left) || isPlainObject(right) || Array.isArray(left) || Array.isArray(right)) {
    return canonicalJson(left) === canonicalJson(right)
  }
  return false
}
