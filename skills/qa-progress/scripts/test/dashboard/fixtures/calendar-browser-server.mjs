import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { captureHistory } from '../../../lib/history/capture.mjs'
import { publishCapture } from '../../../lib/history/manifest.mjs'
import { rebuildIndex } from '../../../lib/dashboard/index.mjs'
import { admitApplicationRecords, correctRetainedRecord } from '../../../lib/dashboard/record-store.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { loadNodeSqlite } from '../../../../../../lib/nodeSqlite.mjs'

const primary = '/Users/xuyin/Documents/Repository/qa-skills'
const retainedPath = 'output/qa-progress/reporting-corrections/runs/20261026/reports/dashboard/pilot-items.json'

const syntheticCoverage = () => ({
  schema: 'qa-progress-calendar-coverage/v1',
  claims: [{ stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
    read: 'complete', historicalCoverage: 'complete',
    window: { start: '2026-10-26T16:00:00.000Z', end: '2026-10-28T16:00:00.000Z',
      bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
    observedAt: '2026-10-29T00:00:00.000Z', knowledgeCutoff: '2026-10-29T00:00:00.000Z',
    proofRefs: [{ path: 'synthetic/coverage-proof.json', sha256: 'a'.repeat(64) }], gaps: [] }],
  diagnostics: [],
})

const reviewfix2Coverage = () => {
  const complete = syntheticCoverage().claims[0]
  return { schema: 'qa-progress-calendar-coverage/v1', claims: [
    complete,
    { ...complete, observedAt: '2026-10-29', knowledgeCutoff: '2026-10-30T00:00:00.000Z',
      proofRefs: [{ path: 'synthetic/date-precision-proof.json', sha256: 'b'.repeat(64) }] },
    { ...complete, window: null, read: 'failed', historicalCoverage: 'partial',
      observedAt: '2026-10-29T00:00:00.000Z', knowledgeCutoff: '2026-10-30T00:00:00.000Z',
      proofRefs: [{ path: 'synthetic/failed-proof.json', sha256: 'c'.repeat(64) }],
      gaps: [{ code: 'failed-history' }] },
  ], diagnostics: [] }
}

const precisionCoverage = () => {
  const complete = syntheticCoverage().claims[0]
  return { schema: 'qa-progress-calendar-coverage/v1', claims: [
    complete,
    { ...complete, observedAt: '2026-10-29T00:00:00.0001Z',
      knowledgeCutoff: '2026-10-30T00:00:00.0002Z',
      proofRefs: [{ path: 'synthetic/microfraction-proof.json', sha256: 'd'.repeat(64) }] },
    { ...complete, window: { ...complete.window, start: '2026-10-26T16:00:00.0001Z' },
      observedAt: '2026-10-29T00:00:00.000Z', knowledgeCutoff: '2026-10-30T00:00:00.000Z',
      proofRefs: [{ path: 'synthetic/sub-millisecond-window.json', sha256: 'e'.repeat(64) }] },
  ], diagnostics: [] }
}

const qualificationCoverage = () => {
  const complete = { ...syntheticCoverage().claims[0],
    observedAt: '2026-10-29T00:00:00.000Z', knowledgeCutoff: '2026-10-29T00:00:00.000Z' }
  return { schema: 'qa-progress-calendar-coverage/v1', claims: [
    complete,
    { ...complete, observedAt: '2026-10-30T00:00:00.000Z',
      knowledgeCutoff: '2026-10-30T00:00:00.000Z', gaps: { length: 0 } },
    { ...complete, stream: 'feature-testing', proofRefs: [null] },
    { ...complete, populationKey: null, read: 'failed', historicalCoverage: 'partial',
      observedAt: '2026-10-30T00:00:00.000Z', gaps: [{ code: 'failed-history' }] },
  ], diagnostics: [] }
}

function repair2Items() {
  return [
    { id: 'jira:browser-unknown', key: 'SYN-BROWSER-UNKNOWN', stream: 'rtt', kind: 'verification',
      title: 'Timed retained record with unresolved outcome', eventTime: '2026-10-28T07:00:00Z',
      sourceRef: 'synthetic/SYN-BROWSER-UNKNOWN.json', metadata: { issueId: 'browser-unknown' } },
    { id: 'jira:untimed\ridentity', key: 'UNTIMED-CR', stream: 'rtt', kind: 'verification',
      title: 'Untimed CR identity', outcome: 'ai-verify-failed',
      sourceRef: 'synthetic/UNTIMED-CR.json', metadata: { issueId: 'untimed-cr' } },
    { id: 'jira:untimed\nidentity', key: 'UNTIMED-LF', stream: 'rtt', kind: 'verification',
      title: 'Untimed LF identity', outcome: 'ai-verify-blocked',
      sourceRef: 'synthetic/UNTIMED-LF.json', metadata: { issueId: 'untimed-lf' } },
  ]
}

function syntheticSource(root, includeRepair2 = false, coverageNormalizer = syntheticCoverage,
  streams = undefined) {
  const upstream = JSON.stringify({ fixture: 'hash-bound upstream evidence' })
  const retainedPackage = 'synthetic retained package bytes'
  writeFileSync(join(root, 'upstream.json'), upstream)
  writeFileSync(join(root, 'evidence.zip'), retainedPackage)
  const data = { schema: 'qa-progress-review-items/v1', sourceRef: 'synthetic/browser-source.json',
    observedAt: '2026-10-28T08:00:00Z', coverage: { fixture: 'explicit-exhaustive-rtt' },
    ...(streams === undefined ? {} : { streams }),
    inputs: [{ path: 'upstream.json', sha256: sha256(upstream) }], items: [
      { id: 'jira:browser-1', key: 'SYN-BROWSER-1', stream: 'rtt', kind: 'verification',
        title: 'Retained verification corrected by the owner', outcome: 'ai-verify-failed',
        eventTime: '2026-10-28T01:00:00Z', sourceRef: 'synthetic/SYN-BROWSER-1.json',
        metadata: { issueId: 'browser-1' } },
      { id: 'jira:browser-2', key: 'SYN-BROWSER-2', stream: 'rtt', kind: 'verification',
        title: 'Second retained verification', outcome: 'ai-verify-blocked',
        eventTime: '2026-10-28T05:00:00Z', sourceRef: 'synthetic/SYN-BROWSER-2.json',
        metadata: { issueId: 'browser-2' } },
      { id: 'jira:browser-excluded', key: 'SYN-BROWSER-EXCLUDED', stream: 'rtt',
        kind: 'verification', title: 'Timed evidence with qualified identity',
        outcome: 'ai-verify-pass', eventTime: '2026-10-28T06:00:00Z',
        sourceRef: 'synthetic/SYN-BROWSER-EXCLUDED.json', metadata: {} },
      ...(includeRepair2 ? repair2Items() : []),
    ] }
  const bytes = JSON.stringify(data, null, 2)
  writeFileSync(join(root, 'browser-source.json'), bytes)
  return { descriptor: { id: 'synthetic-calendar-browser', type: 'item-snapshot',
    path: 'browser-source.json', sha256: sha256(bytes),
    downloads: [{ path: 'evidence.zip', sha256: sha256(retainedPackage) }] },
    coverageNormalizer }
}

function retainedSource(root) {
  const original = join(primary, retainedPath)
  const bytes = readFileSync(original)
  const data = JSON.parse(bytes)
  const paths = [retainedPath, ...(data.inputs ?? []).map(input => input.path)]
  for (const path of paths) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    copyFileSync(join(primary, path), join(root, path))
  }
  return { descriptor: { id: 'audit-supplement-20261026', type: 'item-snapshot',
    path: retainedPath, sha256: sha256(bytes) }, coverageNormalizer: undefined,
    original: { path: original, sha256: sha256(bytes) } }
}

async function contradictoryCaptureSource(root) {
  const capture = await captureHistory({ captureId: 'caption-current-state', from: '2026-10-27',
    until: '2026-10-28', timeZone: 'Asia/Shanghai', actor: 'fixture', principal: 'fixture',
    sources: [{ sourceId: 'ai-verify-pass' }] }, { fixtureRoot: root,
    clock: () => '2026-10-29T00:00:00Z', readers: { jira: async () => ({ issues: [] }) } })
  const ref = capture.receipts[0]
  const receiptPath = join(capture.capturePath, ref.path)
  const original = JSON.parse(readFileSync(receiptPath))
  const receipt = { ...original, historicalCoverage: 'complete', gaps: [] }
  const bytes = `${JSON.stringify(receipt)}\n`
  writeFileSync(receiptPath, bytes)
  const updated = { ...ref, hash: sha256(bytes) }
  const key = digestValue(receipt.definition).slice(0, 24)
  writeFileSync(join(capture.capturePath, 'ledger', `${key}.json`), JSON.stringify({ attempts: [updated] }))
  publishCapture(capture.capturePath, { ...capture, sources: [receipt], receipts: [updated] })
  const seal = join(capture.capturePath, 'ledger/capture.json')
  const descriptor = { id: 'caption-current-state', type: 'capture-receipt',
    path: relative(root, seal), sha256: sha256(readFileSync(seal)), window: capture.window,
    knowledgeCutoff: '2026-10-30T00:00:00Z' }
  return { descriptor, coverageNormalizer: undefined,
    original: { kind: 'hash-valid contradictory current-state capture', sha256: descriptor.sha256 } }
}

const scenario = ['retained', 'repair2', 'reviewfix1', 'reviewfix2', 'precision', 'qualification', 'caption']
  .includes(process.argv[2]) ? process.argv[2] : 'synthetic'
const root = realpathSync(mkdtempSync(join(tmpdir(), `avm-calendar-${scenario}-`)))
const source = scenario === 'retained' ? retainedSource(root) : scenario === 'caption'
  ? await contradictoryCaptureSource(root) : syntheticSource(root, scenario === 'repair2',
    scenario === 'reviewfix2' ? reviewfix2Coverage :
      scenario === 'precision' ? precisionCoverage :
        scenario === 'qualification' ? qualificationCoverage : syntheticCoverage,
    scenario === 'qualification' ? [{ id: 'rtt' }] : undefined)
const dbPath = join(root, 'review.sqlite'), appDbPath = join(root, 'metrics.sqlite')
const manifest = { schema: 'qa-progress-dashboard-intake/v1', sources: [source.descriptor] }
await rebuildIndex({ root, dbPath, manifest })
await admitApplicationRecords({ root, dbPath: appDbPath, sources: [source.descriptor],
  ...(source.coverageNormalizer ? { coverageNormalizer: source.coverageNormalizer } : {}) })
if (!['retained', 'caption'].includes(scenario)) correctRetainedRecord({ dbPath: appDbPath,
  recordId: 'jira:browser-1', expectedRevision: 1, mutationId: 'browser-owner-pass',
  value: 'ai-verify-pass', reason: 'Owner verified the deployed fix before calendar review.' })
if (scenario === 'reviewfix1') {
  const { DatabaseSync } = loadNodeSqlite()
  const legacy = new DatabaseSync(appDbPath)
  legacy.exec('DROP TABLE retained_source_envelopes; PRAGMA user_version = 1')
  legacy.close()
}
const running = await startServer({ root, dbPath, appDbPath, port: 0 })
if (scenario === 'reviewfix1') {
  await admitApplicationRecords({ root, dbPath: appDbPath, sources: [source.descriptor],
    coverageNormalizer: source.coverageNormalizer })
  correctRetainedRecord({ dbPath: appDbPath, recordId: 'jira:browser-1', expectedRevision: 1,
    mutationId: 'browser-owner-pass', value: 'ai-verify-pass',
    reason: 'Owner verified the deployed fix before calendar review.' })
}
process.stdout.write(JSON.stringify({ url: running.url, root, scenario,
  provenance: source.original ?? { kind: 'explicit synthetic coverage fixture', sha256: source.descriptor.sha256 } }) + '\n')

const close = () => running.server.close(() => {
  rmSync(root, { recursive: true, force: true })
  process.exit(0)
})
process.on('SIGINT', close)
process.on('SIGTERM', close)
