import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../../lib/json-io.mjs'
import { writeRecord } from '../../../lib/record/persist.mjs'
import { writeCurrent } from '../../../lib/refresh/pointer.mjs'
import { assessmentPath, evidencePath, historyRoot, snapshotDir } from '../../../lib/refresh/store.mjs'
import {
  CURRENT_CALENDAR_POLICY,
  SHIFTED_CALENDAR_POLICY,
} from '../../../lib/series/calendarPolicy.mjs'
import { trendsRecord } from '../../projection/fixtures/record.mjs'

export const FROM_SNAPSHOT = 'snap-legacy'
export const TO_SNAPSHOT = 'snap-shadow'
export const DROPPED_KEY = 'BCFR-K003'

const overlay = (acceptedAt = null) => ({
  deliverySurfaceAcceptedAt: null,
  capabilityAcceptedAt: null,
  rcaAcceptedAt: acceptedAt,
})

export function axisRecord(overrides = {}) {
  return {
    key: 'BCFR-K001',
    defectRelease: '25.07',
    reportBuild: 'MicroStrategy ONE June 2025',
    created: '2026-01-01T00:00:00.000Z',
    firstToDoneAt: '2026-01-11T00:00:00.000Z',
    statusCategory: 'done',
    rcaClass: 'missed-test',
    deliverySurface: ['Library'],
    capability: [],
    overlay: overlay(),
    ...overrides,
  }
}

export function calendarPlant() {
  return [
    axisRecord({ key: 'BCFR-M001', defectRelease: '25.07', reportBuild: 'MicroStrategy ONE June 2025' }),
    axisRecord({ key: 'BCFR-M002', defectRelease: '26.07', reportBuild: 'MicroStrategy ONE June 2025' }),
    axisRecord({ key: 'BCFR-M003', defectRelease: '26.07', reportBuild: 'MicroStrategy ONE October 2025' }),
    axisRecord({ key: 'BCFR-M004', defectRelease: '25.07', reportBuild: '11.4.1200.01506' }),
    axisRecord({ key: 'BCFR-M005', defectRelease: '25.07', reportBuild: '' }),
    axisRecord({ key: 'BCFR-M006', defectRelease: '25.07', reportBuild: 'MicroStrategy ONE September 2025' }),
  ]
}

export function baselineBundle() {
  return {
    snapshotId: FROM_SNAPSHOT,
    calendarPolicy: SHIFTED_CALENDAR_POLICY,
    receiptDigest: 'receipt-legacy',
    records: [
      axisRecord({
        key: 'BCFR-K001',
        overlay: overlay('2026-08-01T00:00:00.000Z'),
      }),
      axisRecord({
        key: 'BCFR-K002',
        reportBuild: 'MicroStrategy ONE October 2025',
        rcaClass: null,
        deliverySurface: [],
      }),
      axisRecord({
        key: DROPPED_KEY,
        defectRelease: '26.07',
        reportBuild: '',
        rcaClass: 'process-gap',
        rcaGist: 'coverage note',
      }),
    ],
    historyRecords: [],
    decisions: {
      'BCFR-K001': 'human_accepted',
      'BCFR-K002': 'proposed',
      [DROPPED_KEY]: 'proposed',
    },
    drafts: { 'BCFR-K002': { rcaClass: 'missed-test' } },
    evidence: {
      'BCFR-K001': { status: 'complete', digest: 'ev-k001' },
      'BCFR-K002': { status: 'unknown', digest: 'ev-k002' },
      [DROPPED_KEY]: { status: 'complete', digest: 'ev-k003' },
    },
  }
}

export function shadowBundle() {
  return {
    snapshotId: TO_SNAPSHOT,
    calendarPolicy: CURRENT_CALENDAR_POLICY,
    receiptDigest: 'receipt-shadow',
    records: [
      axisRecord({
        key: 'BCFR-K001',
        overlay: overlay('2026-08-01T00:00:00.000Z'),
      }),
      axisRecord({
        key: 'BCFR-K002',
        reportBuild: 'MicroStrategy ONE October 2025',
        firstToDoneAt: '2026-02-01T00:00:00.000Z',
        rcaClass: null,
        deliverySurface: [],
      }),
      axisRecord({
        key: 'BCFR-K004',
        reportBuild: 'MicroStrategy ONE September 2025',
        rcaClass: null,
        deliverySurface: [],
        firstToDoneAt: null,
        statusCategory: 'new',
      }),
    ],
    historyRecords: [
      axisRecord({
        key: DROPPED_KEY,
        defectRelease: '26.07',
        reportBuild: '',
        rcaClass: 'process-gap',
      }),
    ],
    decisions: {
      'BCFR-K001': 'conflicted',
      'BCFR-K002': 'proposed',
      'BCFR-K004': 'proposed',
    },
    drafts: { 'BCFR-K002': { rcaClass: 'missed-test' } },
    evidence: {
      'BCFR-K001': { status: 'complete', digest: 'ev-k001' },
      'BCFR-K002': { status: 'truncated', digest: 'ev-k002-new' },
      'BCFR-K004': { status: 'complete', digest: 'ev-k004' },
    },
  }
}

const plantedRecord = (overrides = {}) => trendsRecord({
  project: 'BCFR',
  defectRelease: '25.07',
  reportBuild: 'MicroStrategy ONE June 2025',
  created: '2026-01-01T00:00:00.000Z',
  firstToDoneAt: '2026-01-11T00:00:00.000Z',
  statusCategory: 'done',
  ...overrides,
})

export async function plantSnapshotTree(root, bundle) {
  const records = bundle.records ?? []
  const historyRecords = bundle.historyRecords ?? []
  for (const record of records) {
    await writeRecord(root, plantedRecord(record))
  }
  for (const record of historyRecords) {
    await writeRecord(historyRoot(root), plantedRecord(record))
  }
  for (const [key, lookup] of Object.entries(bundle.evidence ?? {})) {
    await writeJsonAtomic(evidencePath(root, key), {
      evidenceStatus: lookup.status === 'optional-unavailable' ? 'unavailable' : lookup.status,
      truncated: lookup.status === 'truncated',
      sourceBundleDigest: lookup.digest ?? null,
    })
  }
  for (const [key, assessment] of Object.entries(bundle.assessments ?? {})) {
    await writeJsonAtomic(assessmentPath(root, key), assessment)
  }
  await writeJsonAtomic(join(root, 'population.json'), {
    schemaVersion: 'customer-defect-trends-population/v1',
    snapshotId: bundle.snapshotId ?? null,
    calendarPolicy: bundle.calendarPolicy ?? CURRENT_CALENDAR_POLICY,
    activeKeys: records.map((record) => record.key),
    inactive: historyRecords.map((record) => ({
      key: record.key,
      reason: 'absent-from-current-query',
    })),
  })
  await writeJsonAtomic(join(root, 'receipts', 'search.json'), {
    retrievedAt: '2026-09-01T00:00:00.000Z',
    itemCount: records.length,
    digest: bundle.receiptDigest ?? null,
  })
  await writeJsonAtomic(join(root, 'receipts', 'optional.json'), [])
  return root
}

export async function plantOutputRoot(outputRoot, {
  snapshotId,
  bundle,
  pointer = true,
} = {}) {
  const root = snapshotDir(outputRoot, snapshotId)
  await plantSnapshotTree(root, { ...bundle, snapshotId })
  if (pointer) {
    await writeCurrent(outputRoot, {
      snapshotId,
      publishedAt: '2026-09-01T00:00:00.000Z',
      reviewRevision: 2,
    })
  }
  return root
}

export async function plantAuditFiles(outputRoot, {
  overlayLine = '{"key":"BCFR-K001","accepted":true}\n',
  reviewLine = '{"schemaVersion":"customer-defect-trends-review-event/v1","outcome":"accept"}\n',
} = {}) {
  await mkdir(join(outputRoot, 'reviews'), { recursive: true })
  await writeFile(join(outputRoot, 'overlay-accepts.jsonl'), overlayLine, 'utf8')
  await writeFile(join(outputRoot, 'reviews', 'events.jsonl'), reviewLine, 'utf8')
  return { overlayLine, reviewLine }
}
