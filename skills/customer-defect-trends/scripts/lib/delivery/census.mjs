import { digestOf } from './digest.mjs'
import { classifyChangeRole } from './roles.mjs'
import { SCHEMA_VERSION } from './schema.mjs'

export function releasedChangeId(row) {
  if (row?.changeId) return row.changeId
  return `${row.product}:${row.repo}:${row.commitSha ?? row.inventoryId}`
}

const emptyMembership = () => ({
  nAll: 0,
  nWithoutFeatureTicket: 0,
  nEscape: 0,
  nNoKnownEscape: 0,
  nUnresolved: 0,
  nImmature: 0,
  nExcludedCarriedForward: 0,
})

const uncertifiedCensus = ({ snapshotId, sourceDigests }) => ({
  schemaVersion: SCHEMA_VERSION,
  snapshotId,
  status: 'uncertified',
  reason: 'defect-only-input',
  sourceDigests,
  changes: [],
  membership: emptyMembership(),
  exclusions: [],
})

const copyArtifact = (artifact) => {
  if (!artifact) return null
  return {
    component: artifact.component,
    version: artifact.version,
    digest: artifact.digest,
    sourceRevision: artifact.sourceRevision,
  }
}

const linkedTo = (defects, changeId) =>
  defects.filter((defect) => defect.linkedChangeId === changeId)

const couldBelong = (defects, changeId) =>
  defects.filter((defect) => (defect.couldBelongTo ?? []).includes(changeId))

export function labelOutcome({ changeId, defects, outcomeSources, window }) {
  const linked = linkedTo(defects, changeId)
  if (linked.some((defect) => defect.attribution === 'resolved')) {
    return { outcome: 'escape', knownCustomerEscape: true }
  }
  if (window?.mature !== true) {
    return { outcome: 'immature', knownCustomerEscape: false }
  }
  if (outcomeSources?.complete !== true || couldBelong(defects, changeId).length > 0 || linked.length > 0) {
    return { outcome: 'unresolved', knownCustomerEscape: 'unresolved' }
  }
  return { outcome: 'no-known-escape', knownCustomerEscape: false }
}

const roleOf = (row) =>
  classifyChangeRole({
    linkedChanges: [{ id: row.inventoryId, kind: row.category, category: row.category }],
    cdaProof: row.cdaProof,
  }).role

function toReleasedChange(row, context) {
  const changeId = releasedChangeId(row)
  const { outcome, knownCustomerEscape } = labelOutcome({ changeId, ...context })
  return {
    changeId,
    product: row.product,
    repo: row.repo,
    commitSha: row.commitSha ?? null,
    featureKey: row.featureKey ?? null,
    category: row.category,
    deliveredAt: row.deliveredAt,
    artifact: copyArtifact(row.artifact),
    surfaces: [...(row.surfaces ?? [])],
    knownCustomerEscape,
    outcome,
    role: roleOf(row),
    source: {
      inventoryId: row.inventoryId,
      digest: row.digest,
      retrievedAt: row.retrievedAt,
    },
  }
}

function summarizeMembership(changes, exclusions) {
  const count = (outcome) => changes.filter((row) => row.outcome === outcome).length
  return {
    nAll: changes.length,
    nWithoutFeatureTicket: changes.filter((row) => row.featureKey == null).length,
    nEscape: count('escape'),
    nNoKnownEscape: count('no-known-escape'),
    nUnresolved: count('unresolved'),
    nImmature: count('immature'),
    nExcludedCarriedForward: exclusions.length,
  }
}

export function buildReleasedChangeCensus({
  inventory,
  defects,
  outcomeSources,
  window,
  snapshotId,
} = {}) {
  const sourceDigests = {
    inventory: digestOf(inventory ?? []),
    outcomeSources: digestOf(outcomeSources ?? null),
  }
  if (!Array.isArray(inventory) || inventory.length === 0) {
    return uncertifiedCensus({ snapshotId, sourceDigests })
  }
  const exclusions = inventory
    .filter((row) => row?.carriedForward === true)
    .map((row) => ({ changeId: releasedChangeId(row), reason: 'carried-forward' }))
  const changes = inventory
    .filter((row) => row?.carriedForward !== true)
    .map((row) => toReleasedChange(row, {
      defects: Array.isArray(defects) ? defects : [],
      outcomeSources,
      window,
    }))
  return {
    schemaVersion: SCHEMA_VERSION,
    snapshotId,
    status: 'certified',
    reason: null,
    sourceDigests,
    changes,
    membership: summarizeMembership(changes, exclusions),
    exclusions,
  }
}
