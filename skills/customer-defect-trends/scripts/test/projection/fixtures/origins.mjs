import { buildLineageEdge } from '../../../lib/introduction/history.mjs'
import { trendsRecord } from './record.mjs'

export const snapshot = (value) => JSON.stringify(value)
export const REPORT_BUILD = 'MicroStrategy ONE December 2025'
export const SNAPSHOT_ID = 'snap-s21-origins'
export const PROPOSAL_SOURCE = Object.freeze({ kind: 'feature', id: 'BCIN-9999', release: '25.12' })
export const EARLIER = Object.freeze([
  { key: 'BCDA-9507', source: { kind: 'defect', id: 'DE332316', release: '25.08' } },
  { key: 'BCED-4705', source: { kind: 'defect', id: 'DE332400', release: '25.08' } },
  { key: 'BCIN-6936', source: { kind: 'feature', id: 'BCIN-9122', release: '25.11' } },
  { key: 'BCIN-6968', source: { kind: 'feature', id: 'BCIN-9122', release: '25.11' } },
  { key: 'BCDA-8111', source: { kind: 'feature', id: 'BCIN-8201', release: '25.09' } },
  { key: 'BCDA-8112', source: { kind: 'feature', id: 'BCIN-8202', release: '25.10' } },
])
export const SAME = Object.freeze([
  { key: 'BCDA-8065', source: { kind: 'feature', id: 'BCDA-6766', release: '25.12' } },
  { key: 'BCDA-8120', source: { kind: 'feature', id: 'BCDA-6767', release: '25.12' } },
])
export const LATER = Object.freeze([
  { key: 'BCED-4942', source: { kind: 'other', id: 'NDE-iframe', release: '26.02' } },
])
export const EARLIER_IDS = EARLIER.map((row) => row.key).toSorted()

const REVIEWED_UNKNOWN = 'BCFR-4871'
const PENDING_IDS = Array.from({ length: 57 }, (_, index) => `BCFR-P${String(index + 1).padStart(3, '0')}`)

export const customer = (key, overrides = {}) => trendsRecord({
  key,
  project: key.split('-')[0],
  reportBuild: REPORT_BUILD,
  defectRelease: 'Unscheduled',
  ...overrides,
})

export function acceptedHistory(key, source, proposal = null) {
  const accepted = buildLineageEdge({ key, source, decision: 'accepted' })
  const proposed = proposal == null
    ? null
    : buildLineageEdge({ key, source: proposal, decision: 'proposed', supersedes: accepted.revision })
  const current = proposed ?? accepted
  return {
    key,
    pointer: { revision: current.revision },
    edges: [accepted, proposed].filter(Boolean),
    accepted,
    proposed,
  }
}

function unknownHistory(key) {
  const edge = buildLineageEdge({ key, source: null, decision: 'unknown' })
  return { key, pointer: { revision: edge.revision }, edges: [edge] }
}

function coverageFor(keys) {
  return {
    population: {
      schemaVersion: 'customer-defect-trends-population/v1',
      snapshotId: SNAPSHOT_ID,
      activeKeys: [...keys],
    },
    refreshManifest: {
      schemaVersion: 'customer-defect-trends-refresh-manifest/v1',
      snapshotId: SNAPSHOT_ID,
      digest: 'manifest-digest-s21',
      refreshStatus: 'published',
      assessmentIntegrated: true,
      assessmentStatus: 'complete',
      fullRefreshComplete: true,
    },
    searchReceipt: { complete: true, itemCount: keys.length },
  }
}

export function originContext(overrides = {}) {
  return {
    snapshotId: SNAPSHOT_ID,
    reviewRevision: 4,
    lineageRevision: 'origin-input-digest-s21',
    featureRelease: null,
    bundleVersion: null,
    caseRevision: null,
    definitionVersion: 'customer-origins/v1',
    ...overrides,
  }
}

const lineageRow = (row) => {
  const history = acceptedHistory(row.key, row.source)
  return { key: row.key, pointer: history.pointer, edges: history.edges, legacy: null }
}

export function synthetic67() {
  const proposed = acceptedHistory(EARLIER[0].key, EARLIER[0].source, PROPOSAL_SOURCE)
  const lineage = [
    { key: EARLIER[0].key, pointer: proposed.pointer, edges: proposed.edges, legacy: null },
    ...EARLIER.slice(1).map(lineageRow),
    ...SAME.map(lineageRow),
    ...LATER.map(lineageRow),
    { ...unknownHistory(REVIEWED_UNKNOWN), legacy: null },
  ]
  const activeKeys = [
    ...EARLIER.map((row) => row.key),
    ...SAME.map((row) => row.key),
    ...LATER.map((row) => row.key),
    REVIEWED_UNKNOWN,
    ...PENDING_IDS,
  ]
  return {
    records: [...activeKeys.map((key) => customer(key)), customer('BCFR-H001', { reportBuild: REPORT_BUILD })],
    acceptedDecisions: [],
    lineage,
    proposals: [proposed.proposed],
    scope: { kind: 'report-build', reportBuild: '25.12' },
    context: originContext(),
    ...coverageFor(activeKeys),
    proposed,
    activeKeys,
  }
}

export function smallInput({
  records, lineage = [], proposals = [], acceptedDecisions = [],
  scope = { kind: 'report-build', reportBuild: '25.12' }, context = originContext(), originScope = null,
}) {
  const activeKeys = records.map((row) => row.key)
  return {
    records, acceptedDecisions, lineage, proposals, scope, context, originScope, ...coverageFor(activeKeys),
  }
}

export const bucketIds = (projection, id) => (
  projection.buckets.find((row) => row.id === id)?.memberIds ?? []
)

export const earlierMatrixIds = (projection) => [...new Set(
  projection.matrix.cells
    .filter((cell) => cell.evaluationStatus === 'evaluated'
      && cell.reportBuild === '25.12'
      && typeof cell.sourceRelease === 'string'
      && Number(cell.sourceRelease.slice(0, 2)) * 12 + Number(cell.sourceRelease.slice(3, 5))
        < Number(cell.reportBuild.slice(0, 2)) * 12 + Number(cell.reportBuild.slice(3, 5)))
    .flatMap((cell) => cell.memberIds),
)].toSorted()
