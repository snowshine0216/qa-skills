import { canonicalJson } from '../classification/digest.mjs'
import { sha256Hex } from './identity.mjs'

function listed(value) {
  return Array.isArray(value) ? value : []
}

export function hashIdentity(value) {
  return sha256Hex(canonicalJson(value))
}

export function freezeDeep(value) {
  if (Array.isArray(value)) return Object.freeze(value.map(freezeDeep))
  if (value == null || typeof value !== 'object') return value
  return Object.freeze(Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, freezeDeep(item)]),
  ))
}

function completePlanIdentity(identity) {
  if (!identity?.kind || !identity?.origin || !identity?.id) return null
  if (!identity.version || !identity.digest) return null
  return {
    kind: identity.kind,
    origin: identity.origin,
    id: identity.id,
    version: identity.version,
    digest: identity.digest,
  }
}

export function planRefOf(identity = {}) {
  const fields = completePlanIdentity(identity)
  if (!fields) return null
  return {
    planRef: hashIdentity(fields),
    identity: fields,
    availableAt: identity.availableAt ?? identity.versionAvailableAt ?? null,
  }
}

export function assertionRefOf({ planRef, assertionId, locator } = {}) {
  if (!planRef || !assertionId || locator == null) return null
  return hashIdentity({ planRef, assertionId, locator })
}

export function requirementCellIdOf({ sourceIdentity = {}, requirement = {} } = {}) {
  if (!sourceIdentity.id || !requirement.requirementId) return null
  return hashIdentity({
    source: {
      kind: sourceIdentity.kind ?? null,
      origin: sourceIdentity.origin ?? null,
      id: sourceIdentity.id,
      version: sourceIdentity.version ?? null,
      digest: sourceIdentity.digest ?? null,
    },
    requirementId: requirement.requirementId,
    behaviorId: requirement.behaviorId ?? null,
    surface: requirement.surface ?? null,
    configuration: requirement.configuration ?? null,
    data: requirement.dataUpgrade?.data ?? requirement.data ?? null,
    upgrade: requirement.dataUpgrade?.upgrade ?? requirement.upgrade ?? null,
  })
}

export function caseScopeIdOf({
  caseKey, sourceIdentity = {}, revision = null, product = null, context = null, cutoffAt = null,
} = {}) {
  if (!caseKey) return null
  return hashIdentity({
    caseKey,
    source: {
      kind: sourceIdentity.kind ?? null,
      origin: sourceIdentity.origin ?? null,
      id: sourceIdentity.id ?? null,
      version: sourceIdentity.version ?? null,
      digest: sourceIdentity.digest ?? null,
    },
    revision,
    product,
    context,
    cutoffAt,
  })
}

export function caseCellIdOf({ caseScopeId, requirementCellId } = {}) {
  if (!caseScopeId || !requirementCellId) return null
  return hashIdentity({ caseScopeId, requirementCellId })
}

export function evidenceScopeIdOf({
  sourceRelease, inventoryIdentity = {}, product = null, configuration = null, cutoffAt = null,
} = {}) {
  return hashIdentity({
    sourceRelease: sourceRelease ?? null,
    inventory: {
      id: inventoryIdentity.id ?? inventoryIdentity.sourceId ?? null,
      version: inventoryIdentity.version ?? null,
      digest: inventoryIdentity.digest ?? null,
    },
    product,
    configuration,
    cutoffAt,
  })
}

export function sourceIdentityRefOf(sourceIdentity = {}, sourceRelease = null) {
  if (!sourceIdentity.kind || !sourceIdentity.id) return null
  return hashIdentity({
    kind: sourceIdentity.kind,
    id: sourceIdentity.id,
    release: sourceRelease ?? sourceIdentity.release ?? null,
  })
}

export function buildCoverageCellIdentity({
  caseKey, sourceIdentity, revision, product, context, cutoffAt, requirement,
} = {}) {
  const requirementCellId = requirementCellIdOf({ sourceIdentity, requirement })
  const caseScopeId = caseScopeIdOf({
    caseKey, sourceIdentity, revision, product, context, cutoffAt,
  })
  return freezeDeep({
    id: caseCellIdOf({ caseScopeId, requirementCellId }),
    requirementCellId,
    caseScopeId,
    requirementId: requirement?.requirementId ?? null,
    behaviorId: requirement?.behaviorId ?? null,
    surface: requirement?.surface ?? null,
    configuration: requirement?.configuration ?? null,
    dataUpgrade: requirement?.dataUpgrade ?? {
      data: requirement?.data ?? null,
      upgrade: requirement?.upgrade ?? null,
    },
  })
}

export function evidenceIdsOf(...groups) {
  return [...new Set(groups.flatMap((group) => listed(group)).filter(Boolean))]
}
