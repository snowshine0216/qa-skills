import { freezeDeep, requirementCellIdOf } from './coverageCellIdentity.mjs'
import { extractRequirementRows } from './requirementInventoryParse.mjs'

function listed(value) {
  return Array.isArray(value) ? value : []
}

function emptyInventory({ sourceIdentity, reason, admission }) {
  return freezeDeep({
    kind: 'behavioral-requirements',
    sourceId: sourceIdentity?.id ?? null,
    version: sourceIdentity?.version ?? null,
    digest: sourceIdentity?.digest ?? null,
    completeness: 'unknown',
    requiredCellIds: [],
    requirements: [],
    admission: admission ?? null,
    reason,
    evidenceIds: listed(admission?.evidenceIds),
  })
}

function hasCensusAuthority(admission) {
  const censusIds = listed(admission?.censusStatement?.evidenceIds)
  const reviewedIds = listed(admission?.reviewedInventory?.evidenceIds)
  const admissionIds = listed(admission?.evidenceIds)
  if (censusIds.length > 0 || reviewedIds.length > 0) return true
  return Boolean(admission?.censusStatement && admissionIds.length > 0)
}

function coordinateKey(row) {
  return [row.requirementId, row.behaviorId, row.surface, row.configuration,
    row.dataUpgrade?.data, row.dataUpgrade?.upgrade].join('\u001f')
}

function admitRows(extracted, sourceIdentity, evidenceIds) {
  const accepted = []
  const seen = new Map()
  let skipped = false
  let conflict = false
  for (const item of listed(extracted.rows)) {
    if (item.skipped) {
      skipped = true
      continue
    }
    const key = item.row.requirementId
    const coords = coordinateKey(item.row)
    if (seen.has(key) && seen.get(key) !== coords) {
      conflict = true
      continue
    }
    if (seen.has(key)) continue
    seen.set(key, coords)
    const requirement = {
      ...item.row,
      evidenceIds,
      requirementCellId: requirementCellIdOf({ sourceIdentity, requirement: item.row }),
    }
    accepted.push(requirement)
  }
  return { accepted, skipped, conflict }
}

function completenessOf({ admission, accepted, skipped, conflict, extracted }) {
  if (conflict) return { completeness: 'unknown', reason: 'conflicting-requirement-coordinates' }
  if (!hasCensusAuthority(admission)) {
    if (accepted.length > 0) return { completeness: 'partial', reason: 'extraction-without-census-authority' }
    return { completeness: 'unknown', reason: extracted.reason ?? 'independent-requirement-source-unavailable' }
  }
  if (skipped || extracted.reason) return { completeness: 'partial', reason: extracted.reason ?? 'partial-requirement-table' }
  return { completeness: 'complete', reason: null }
}

export function readRequirementInventory({
  sourceIdentity = null,
  sources = [],
  admission = null,
} = {}) {
  if (admission?.sourceKind === 'test-plan') {
    return emptyInventory({
      sourceIdentity, admission, reason: 'test-plan-rejected-for-behavioral-census',
    })
  }
  if (listed(sources).length === 0) {
    return emptyInventory({
      sourceIdentity, admission, reason: 'independent-requirement-source-unavailable',
    })
  }
  const merged = listed(sources).map((source) => {
    const identity = source.identity ?? sourceIdentity
    const extracted = extractRequirementRows(source)
    const evidenceIds = [...new Set([
      ...listed(source.evidenceIds), ...listed(admission?.evidenceIds),
    ])]
    return { identity, extracted, ...admitRows(extracted, identity, evidenceIds) }
  })
  const accepted = merged.flatMap((item) => item.accepted)
  const skipped = merged.some((item) => item.skipped)
  const conflict = merged.some((item) => item.conflict)
  const extracted = merged.find((item) => item.extracted.reason)?.extracted ?? { rows: accepted, reason: null }
  if (extracted.reason === 'structured-requirement-inventory-unavailable' && accepted.length === 0) {
    return emptyInventory({
      sourceIdentity, admission, reason: 'structured-requirement-inventory-unavailable',
    })
  }
  const decided = completenessOf({ admission, accepted, skipped, conflict, extracted })
  const identity = merged[0]?.identity ?? sourceIdentity
  return freezeDeep({
    kind: 'behavioral-requirements',
    sourceId: identity?.id ?? null,
    version: identity?.version ?? null,
    digest: identity?.digest ?? identity?.capturedDigest ?? admission?.sourceDigest ?? null,
    completeness: decided.completeness,
    requiredCellIds: accepted.map((row) => row.requirementCellId),
    requirements: accepted,
    admission,
    reason: decided.reason,
    evidenceIds: [...new Set(accepted.flatMap((row) => listed(row.evidenceIds)))],
  })
}
