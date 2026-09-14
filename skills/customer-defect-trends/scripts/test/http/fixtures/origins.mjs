import { writeJsonAtomic } from '../../../../../../lib/json-io.mjs'
import { join } from 'node:path'
import { digestOf } from '../../../lib/delivery/digest.mjs'
import { appendLineageEdge } from '../../../lib/introduction/history.mjs'
import { INTRODUCTION_SCHEMA_VERSION } from '../../../lib/introduction/schema.mjs'
import { writeIntroductionStamp } from '../../../lib/introduction/stamps.mjs'
import { writeIssuePreview } from '../../../lib/customer/preview.mjs'
import { writeRecord } from '../../../lib/record/persist.mjs'
import { writeCurrent } from '../../../lib/refresh/pointer.mjs'
import { snapshotDir } from '../../../lib/refresh/store.mjs'
import { trendsRecord } from '../../projection/fixtures/record.mjs'

export const JIRA_BASE = 'https://jira.example.invalid'
export const SNAPSHOT_A = 'snap-s22-a'
export const EARLIER = Object.freeze([
  { key: 'BCDA-9507', source: { kind: 'defect', id: 'DE332316', release: '25.08' } },
  { key: 'BCED-4705', source: { kind: 'defect', id: 'DE332400', release: '25.08' } },
])
export const PROPOSAL_SOURCE = Object.freeze({ kind: 'feature', id: 'BCIN-9999', release: '25.12' })
export const PENDING = 'BCFR-P001'
export const HASH_REF = `sha256:${'a'.repeat(64)}`
export const PATH_REF = '/Users/xuyin/secret/evidence.json'
export const DIRTY_SUMMARY = [
  'dashboard <b>ok</b> Acme Fixture Co INC999',
  'password: hunter2 /Users/xuyin/secret/mstr.sqlite',
  'https://evil.example/leak token=supersecret',
].join(' ')
export const LEAK = /Acme Fixture Co|INC999|hunter2|supersecret|\/Users\/xuyin|evil\.example|Ada Reviewer|file:\/\//

export const customer = (key, overrides = {}) => trendsRecord({
  key, project: key.split('-')[0], reportBuild: 'MicroStrategy ONE December 2025',
  defectRelease: 'Unscheduled', ...overrides,
})

const stampOf = (key, source) => ({
  schemaVersion: INTRODUCTION_SCHEMA_VERSION,
  key, release: '25.12', introducedByFeature: 'BCIN-9122',
  decision: 'in-cohort', gist: 'published accepted stamp', source,
})

async function writeCoverage(published, { snapshotId, reviewRevision, activeKeys, originScope }) {
  const digest = digestOf([...activeKeys].toSorted())
  await writeJsonAtomic(join(published, 'population.json'), {
    schemaVersion: 'customer-defect-trends-population/v1', snapshotId,
    activeKeys: [...activeKeys], digest,
  })
  await writeJsonAtomic(join(published, 'refresh-manifest.json'), {
    schemaVersion: 'customer-defect-trends-refresh-manifest/v1', snapshotId,
    reviewRevision, digest: `manifest-${snapshotId}`, refreshStatus: 'published',
    assessmentIntegrated: true, assessmentStatus: 'complete', fullRefreshComplete: true,
  })
  await writeJsonAtomic(join(published, 'receipts', 'search.json'), {
    schemaVersion: 'customer-defect-trends-source-receipt/v1', complete: true,
    itemCount: activeKeys.length,
  })
  if (originScope) await writeJsonAtomic(join(published, 'receipts', 'origin-scope.json'), originScope)
}

export async function seedCampaign(outputRoot, overrides = {}) {
  const snapshotId = overrides.snapshotId ?? SNAPSHOT_A
  const reviewRevision = overrides.reviewRevision ?? 4
  const records = overrides.records ?? [customer(EARLIER[0].key), customer(EARLIER[1].key), customer(PENDING)]
  const activeKeys = overrides.activeKeys ?? records.map((row) => row.key)
  await writeCurrent(outputRoot, {
    snapshotId, reviewRevision, refreshStatus: 'published', assessmentStatus: 'complete',
    assessmentIntegrated: true, fullRefreshComplete: true,
  })
  const published = snapshotDir(outputRoot, snapshotId)
  for (const record of records) await writeRecord(published, record)
  await writeCoverage(published, {
    snapshotId, reviewRevision, activeKeys, originScope: overrides.originScope ?? null,
  })
  await writeIssuePreview(published, overrides.preview ?? activeKeys.map((key) => ({
    key, summary: DIRTY_SUMMARY, status: 'Done', customers: ['Acme Fixture Co'],
  })))
  for (const row of (overrides.stamps ?? EARLIER)) {
    await writeIntroductionStamp(published, stampOf(row.key, row.source))
  }
  const evidenceRefs = [HASH_REF, PATH_REF]
  const accepted = await appendLineageEdge(outputRoot, {
    key: EARLIER[0].key, source: EARLIER[0].source, decision: 'accepted',
    evidenceRefs, reviewer: 'Ada Reviewer',
  })
  await appendLineageEdge(outputRoot, {
    key: EARLIER[0].key, source: PROPOSAL_SOURCE, decision: 'proposed',
    supersedes: accepted.revision, evidenceRefs,
  })
  await appendLineageEdge(outputRoot, {
    key: EARLIER[1].key, source: EARLIER[1].source, decision: 'accepted', evidenceRefs,
  })
  return { snapshotId, reviewRevision, published, activeKeys }
}
