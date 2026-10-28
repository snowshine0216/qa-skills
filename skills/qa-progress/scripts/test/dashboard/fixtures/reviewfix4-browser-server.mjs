import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rebuildIndex } from '../../../lib/dashboard/index.mjs'
import { admitApplicationRecords, correctRetainedRecord } from '../../../lib/dashboard/record-store.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'

const hash = 'a'.repeat(64)
const baseClaim = {
  stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
  read: 'complete', historicalCoverage: 'complete',
  window: { start: '2026-10-26T16:00:00.000Z', end: '2026-10-27T16:00:00.000Z',
    bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
  observedAt: '2026-10-28T00:00:00Z', knowledgeCutoff: '2026-10-30T00:00:00Z',
  proofRefs: [{ path: 'synthetic/valid-proof.json', sha256: hash }], gaps: [],
}

function snapshot(path, item) {
  return JSON.stringify({ schema: 'qa-progress-review-items/v1', sourceRef: path,
    observedAt: '2026-10-28T00:00:00Z', inputs: [], items: item ? [item] : [] }, null, 2)
}

function source(root, id, path, item) {
  const bytes = snapshot(path, item)
  writeFileSync(join(root, path), bytes)
  return { id, type: 'item-snapshot', path, sha256: sha256(bytes) }
}

const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-1151-reviewfix4-browser-')))
const valid = source(root, 'valid-complete-source', 'valid.json', {
  id: 'jira:reviewfix4-valid', key: 'SYN-REVIEWFIX4', stream: 'rtt', kind: 'verification',
  title: 'Retained verification keeps its owner correction', outcome: 'ai-verify-failed',
  eventTime: '2026-10-27T01:00:00Z', sourceRef: 'synthetic/valid-record.json',
  metadata: { issueId: 'reviewfix4-valid' },
})
const malformed = source(root, 'malformed-retained-source', 'malformed.json')
const nullClaims = source(root, 'explicit-null-claims-source', 'null-claims.json')
const nullDiagnostics = source(root, 'explicit-null-diagnostics-source', 'null-diagnostics.json')
const coverage = new Map([
  [valid.id, { schema: 'qa-progress-calendar-coverage/v1', claims: [baseClaim], diagnostics: [] }],
  [malformed.id, { schema: 'qa-progress-calendar-coverage/v1', claims: [
    { ...baseClaim, observedAt: '2026-10-29T00:00:00Z',
      proofRefs: [{ path: 'synthetic/shadow.json', sha256: { toString: null } }] },
    { ...baseClaim, stream: { toString: null }, read: { toString: 'producer text' },
      observedAt: '2026-10-29T00:00:00Z' },
    'RETAINED SCALAR <CLAIM> & "quoted"',
  ], diagnostics: [{ code: { toString: null },
    action: { toJSON: 'retained data', html: '<inspect source>' } }] }],
  [nullClaims.id, { schema: 'qa-progress-calendar-coverage/v1', claims: null, diagnostics: [] }],
  [nullDiagnostics.id, { schema: 'qa-progress-calendar-coverage/v1',
    claims: [baseClaim], diagnostics: null }],
])
const dbPath = join(root, 'review.sqlite')
const appDbPath = join(root, 'metrics.sqlite')
const sources = [valid, malformed, nullClaims, nullDiagnostics]
await rebuildIndex({ root, dbPath,
  manifest: { schema: 'qa-progress-dashboard-intake/v1', sources } })
await admitApplicationRecords({ root, dbPath: appDbPath, sources,
  coverageNormalizer: admitted => coverage.get(admitted.id) })
correctRetainedRecord({ dbPath: appDbPath, recordId: 'jira:reviewfix4-valid', expectedRevision: 1,
  mutationId: 'reviewfix4-owner-pass', value: 'ai-verify-pass',
  reason: 'Owner retained the verified pass while inspecting malformed coverage.' })
const running = await startServer({ root, dbPath, appDbPath, port: 0 })
process.stdout.write(`${JSON.stringify({ url: running.url, root, scenario: 'reviewfix4',
  provenance: sources.map(({ id, path, sha256: digest }) => ({ id, path, sha256: digest })) })}\n`)

const close = () => running.server.close(() => {
  rmSync(root, { recursive: true, force: true })
  process.exit(0)
})
process.on('SIGINT', close)
process.on('SIGTERM', close)
