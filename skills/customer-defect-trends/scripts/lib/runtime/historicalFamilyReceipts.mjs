import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import {
  buildAcquisitionReceipt, receiptDigest,
} from '../evidence/acquisitionReceipt.mjs'
import { sha256Hex } from '../evidence/identity.mjs'

const listed = (value) => (Array.isArray(value) ? value : [])
const PLANNER_KINDS = new Set(['planner-plan', 'confluence-page', 'portal-plan', 'xmind-attachment'])

function isPlannerKind(row) {
  return PLANNER_KINDS.has(row?.kind)
}

function isExecutionRow(row) {
  if (row == null || isPlannerKind(row)) return false
  if (row.kind === 'execution-source' || row.kind === 'execution') return true
  return row.unitId != null || row.unit_id != null || row.checkId != null || row.scenarioId != null
    || listed(row.locators).length > 0 || row.result != null
}

function executionRows(lookup) {
  return [
    ...listed(lookup?.laterEvidence).filter(isExecutionRow),
    ...listed(lookup?.discoveredAttempts),
    ...listed(lookup?.executed?.attempts),
  ]
}

function hasKind(lookup, kind) {
  return listed(lookup?.sources).some((row) => row.identity?.kind === kind)
}

function familyStatus(family, lookup) {
  if (lookup == null) return 'not-attempted'
  if (family === 'execution-source') {
    if (lookup.executionSearch?.status) return lookup.executionSearch.status
    return executionRows(lookup).length > 0 ? 'captured' : 'not-attempted'
  }
  if (family === 'planner-plan') {
    if (listed(lookup.planned?.scenarios).length > 0) return 'captured'
    if (listed(lookup.laterEvidence).some((row) => row.kind === 'planner-plan')) return 'captured'
    return 'not-attempted'
  }
  if (family === 'portal-plan') return hasKind(lookup, 'portal') || hasKind(lookup, 'jira-link') ? 'captured' : 'not-attempted'
  if (family === 'confluence-page') return hasKind(lookup, 'confluence') ? 'captured' : 'not-attempted'
  if (family === 'xmind-attachment') return hasKind(lookup, 'xmind') ? 'captured' : 'not-attempted'
  return 'not-attempted'
}

function pickCount(provenance, search, field) {
  if (provenance && Object.hasOwn(provenance, field)) return provenance[field]
  if (search && Object.hasOwn(search, field)) return search[field]
  return null
}

function countsOf(family, lookup, provenance, status) {
  const search = family === 'execution-source' ? lookup?.executionSearch : null
  const requestCount = pickCount(provenance, search, 'requestCount')
  return {
    pageCount: pickCount(provenance, search, 'pageCount'),
    itemCount: pickCount(provenance, search, 'itemCount'),
    requestCount: status === 'not-attempted' && requestCount == null ? 0 : requestCount,
  }
}

function queryOf(family, lookup, provenance, status) {
  if (status === 'not-attempted') return null
  if (provenance && Object.hasOwn(provenance, 'query')) return provenance.query
  const featureKey = family === 'execution-source' ? lookup?.executionSearch?.scope?.featureKey : null
  return featureKey == null ? null : { featureKey }
}

export function historicalFamilyReceipt({ familyRow, caseKey, lookup, now: _now }) {
  const provenance = lookup?.familyAcquisitions?.[familyRow.family]
  const status = provenance?.status ?? familyStatus(familyRow.family, lookup)
  const counts = countsOf(familyRow.family, lookup, provenance, status)
  const complete = provenance?.scope?.complete === true
  const digests = provenance?.contentDigests
    ?? (familyRow.family === 'execution-source' ? lookup?.executionSearch?.contentDigests : null)
    ?? []
  return buildAcquisitionReceipt({
    sourceKind: familyRow.family,
    sourceLocator: { kind: familyRow.family, caseKey },
    status,
    reason: provenance?.reason ?? familyRow.reason ?? (status === 'not-attempted' ? 'family-not-captured' : null),
    nextAction: familyRow.nextAction,
    scope: {
      caseKeys: [caseKey], sourceKeys: [caseKey],
      complete,
      missingDimensions: provenance?.scope?.missingDimensions
        ?? (complete ? [] : [familyRow.family]),
    },
    query: queryOf(familyRow.family, lookup, provenance, status),
    startedAt: provenance?.startedAt ?? null,
    finishedAt: provenance?.finishedAt ?? null,
    pageCount: counts.pageCount, itemCount: counts.itemCount,
    serverHasMore: false, truncated: status === 'truncated' || provenance?.truncated === true,
    limits: provenance?.limits ?? {},
    contentDigests: digests,
    dependentCaseKeys: [caseKey],
    requestCount: counts.requestCount, continuation: null, resultingFields: [],
  })
}

export async function persistHistoricalFamilyReceipts({
  captureRoot, sourceManifest, prepared, keys, now,
} = {}) {
  const byKey = new Map(listed(prepared).map((row) => [row.packet?.caseKey, row]))
  const jobs = (sourceManifest.cases ?? [])
    .filter((row) => keys.includes(row.caseKey))
    .flatMap((row) => listed(row.sourceFamilies).map((familyRow) => ({ row, familyRow })))
  async function writeAll(items, written) {
    if (items.length === 0) return written
    const [head, ...rest] = items
    const preparedRow = byKey.get(head.row.caseKey)
    const path = join(captureRoot, 'family-receipts', head.row.caseKey, `${head.familyRow.family}.json`)
    await writeJsonAtomic(path, historicalFamilyReceipt({
      familyRow: head.familyRow, caseKey: head.row.caseKey,
      lookup: preparedRow?.familyAcquisitions
        ? { ...preparedRow.lookup, familyAcquisitions: preparedRow.familyAcquisitions }
        : preparedRow?.lookup,
      now,
    }))
    return writeAll(rest, [...written, path])
  }
  return { written: await writeAll(jobs, []) }
}

export function reconcileHistoricalFamilyReceipts({ predecessors = [], reconstructed = [] } = {}) {
  const derived = new Map(reconstructed.map((row) => [`${row.caseKey}:${row.sourceKind}`, row]))
  const affected = predecessors.flatMap((row) => {
    const next = derived.get(`${row.caseKey}:${row.sourceKind}`)
    if (next == null) return []
    const predecessorDigest = row.digest ?? sha256Hex(row.bytes)
    const reconstructedDigest = receiptDigest(next.receipt)
    if (row.receipt?.status === next.receipt?.status && predecessorDigest === reconstructedDigest) return []
    return [{
      caseKey: row.caseKey,
      sourceKind: row.sourceKind,
      predecessorDigest,
      reconstructedDigest,
      predecessorStatus: row.receipt?.status ?? null,
      reconstructedStatus: next.receipt?.status ?? null,
    }]
  })
  return {
    schemaVersion: 'cdt-historical-search-provenance/v1',
    predecessors: predecessors.map((row) => ({
      caseKey: row.caseKey, sourceKind: row.sourceKind,
      digest: row.digest ?? sha256Hex(row.bytes),
      byteLength: row.bytes?.byteLength ?? row.bytes?.length ?? 0,
    })),
    affected,
  }
}
