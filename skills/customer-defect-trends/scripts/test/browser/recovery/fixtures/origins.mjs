import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../../../lib/json-io.mjs'
import { digestOf } from '../../../../lib/delivery/digest.mjs'
import { readIssuePreview, writeIssuePreview } from '../../../../lib/customer/preview.mjs'
import { appendLineageEdge } from '../../../../lib/introduction/history.mjs'
import { managerProjectionPath } from '../../../../lib/projection/write.mjs'
import { publishReleaseBundle } from '../../../../lib/refresh/releaseBundle.mjs'
import { writeRecord } from '../../../../lib/record/persist.mjs'
import { trendsRecord } from '../../../projection/fixtures/record.mjs'

const REPORT_BUILD = 'MicroStrategy ONE December 2025'
const HASH_REF = `sha256:${'a'.repeat(64)}`
const PROVENANCE = Object.freeze({
  synthetic: true,
  illustration: '67/9/58/10 is a dated fixture count, not a live invariant',
})
const PROPOSAL = Object.freeze({ kind: 'feature', id: 'BCIN-9999', release: '25.12' })
const EARLIER = Object.freeze([
  { key: 'BCDA-9507', source: { kind: 'defect', id: 'DE332316', release: '25.08' } },
  { key: 'BCED-4705', source: { kind: 'defect', id: 'DE332400', release: '25.08' } },
  { key: 'BCIN-6936', source: { kind: 'feature', id: 'BCIN-9122', release: '25.11' } },
  { key: 'BCIN-6968', source: { kind: 'feature', id: 'BCIN-9122', release: '25.11' } },
  { key: 'BCDA-8111', source: { kind: 'feature', id: 'BCIN-8201', release: '25.09' } },
  { key: 'BCDA-8112', source: { kind: 'feature', id: 'BCIN-8202', release: '25.10' } },
])
const SAME = Object.freeze([
  { key: 'BCDA-8065', source: { kind: 'feature', id: 'BCDA-6766', release: '25.12' } },
  { key: 'BCDA-8120', source: { kind: 'feature', id: 'BCDA-6767', release: '25.12' } },
])
const LATER = Object.freeze([
  { key: 'BCED-4942', source: { kind: 'other', id: 'NDE-iframe', release: '26.02' } },
])
const REVIEWED_UNKNOWN = 'BCFR-4871'
const PENDING = Object.freeze(Array.from(
  { length: 57 },
  (_, index) => `BCFR-P${String(index + 1).padStart(3, '0')}`,
))
const FEATURES = Object.freeze({ '25.12': ['F12-A', 'F12-B'], '25.11': ['F11-A'], '25.08': ['F08-A'] })

const accepted = () => [...EARLIER, ...SAME, ...LATER]
const activeKeys = () => [
  ...accepted().map((row) => row.key), REVIEWED_UNKNOWN, ...PENDING,
]

const customer = (key) => trendsRecord({
  key, project: key.split('-')[0], reportBuild: REPORT_BUILD, defectRelease: 'Unscheduled',
})

const edge = (key, source, decision) => ({
  key, source, decision, evidenceRefs: [HASH_REF], provenance: PROVENANCE,
})

const artifactsFor = (release, keys) => ({
  'analytics.json': { metrics: [], memberships: {} },
  'features.json': { release, features: keys.map((key) => ({ key, summary: `${key} summary` })) },
  'prs.json': { release, features: keys.map((key) => ({ key, prs: [] })) },
  'pr-evidence.json': [], 'metric-reconciliation.json': {},
  'evidence-ledgers.json': {}, 'evidence-attempts.json': {},
  'findings.json': {}, 'prevention.json': { actions: [] },
})

async function publishInventory(snapshotRoot, snapshotId, release) {
  const keys = FEATURES[release]
  return publishReleaseBundle({
    snapshotRoot, release, version: `s2-${release}`, artifacts: artifactsFor(release, keys),
    availability: 'full-inventory',
    cohort: {
      snapshotId, attributionRevision: digestOf(`origin-fixture-${release}`),
      definitionPolicy: 's2-origin-fixture-v1', sourceDigests: { features: digestOf(keys) },
      observationWindow: { asOf: '2026-09-14T00:00:00.000Z', days: 90 },
    },
  })
}

async function writeCoverage(snapshotRoot, snapshotId, keys) {
  const digest = digestOf([...keys].toSorted())
  await writeJsonAtomic(join(snapshotRoot, 'population.json'), {
    schemaVersion: 'customer-defect-trends-population/v1', snapshotId, activeKeys: keys, digest,
  })
  await writeJsonAtomic(join(snapshotRoot, 'receipts', 'search.json'), {
    schemaVersion: 'customer-defect-trends-source-receipt/v1', complete: true, itemCount: keys.length,
  })
  await writeJsonAtomic(join(snapshotRoot, 'receipts', 'origin-scope.json'), {
    schemaVersion: 'customer-defect-trends-origin-scope/v1', snapshotId, complete: true,
    reportBuilds: ['25.10'], populationDigest: digest,
  })
  await writeJsonAtomic(join(snapshotRoot, 'receipts', 'origin-fixture.json'), {
    schemaVersion: 'customer-defect-trends-origin-fixture/v1', synthetic: true,
    illustration: PROVENANCE.illustration, population: 67, knownOrigin: 9, unknownOrigin: 58, reviewed: 10,
  })
}

async function writeLineage(outputRoot) {
  for (const row of accepted()) await appendLineageEdge(outputRoot, edge(row.key, row.source, 'accepted'))
  await appendLineageEdge(outputRoot, edge(EARLIER[0].key, PROPOSAL, 'proposed'))
  await appendLineageEdge(outputRoot, edge(REVIEWED_UNKNOWN, null, 'unknown'))
}

async function writePreviews(snapshotRoot, keys) {
  const existing = await readIssuePreview(snapshotRoot)
  const origin = keys.map((key) => ({
    key, status: 'Done', customers: ['Fixture Customer'],
    summary: key === 'BCDA-9507' || key === 'BCED-4705'
      ? `Earlier 25.08 member ${key}`
      : `Synthetic origin member ${key}`,
  }))
  await writeIssuePreview(snapshotRoot, [...(existing?.entries ?? []), ...origin])
}

async function selectDefaultRelease(snapshotRoot) {
  const path = managerProjectionPath(snapshotRoot)
  const projection = await readJson(path, null)
  await writeJsonAtomic(path, { ...projection, featureRelease: '25.12' })
}

export async function seedOriginFixture({ outputRoot, snapshotRoot, snapshotId }) {
  const keys = activeKeys()
  for (const key of keys) await writeRecord(snapshotRoot, customer(key))
  await writeCoverage(snapshotRoot, snapshotId, keys)
  await writeLineage(outputRoot)
  await writePreviews(snapshotRoot, keys)
  await Promise.all(Object.keys(FEATURES).map((release) => publishInventory(snapshotRoot, snapshotId, release)))
  await selectDefaultRelease(snapshotRoot)
  return { keys, counts: { population: 67, knownOrigin: 9, unknownOrigin: 58, reviewed: 10 } }
}
