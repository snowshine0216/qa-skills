import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rebuildIndex } from '../../../lib/dashboard/index.mjs'
import { admitApplicationRecords } from '../../../lib/dashboard/record-store.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'

const claim = changes => ({
  stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
  read: 'complete', historicalCoverage: 'complete', gaps: [],
  window: { start: '2026-10-26T16:00:00Z', end: '2026-10-27T16:00:00Z',
    bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
  observedAt: '2026-10-28T00:00:00Z', knowledgeCutoff: '2026-10-28T00:00:00Z',
  proofRefs: [{ path: 'synthetic/reviewfix5-proof.json', sha256: 'a'.repeat(64) }],
  ...changes,
})

const claims = [
  claim({}),
  claim({ window: null, observedAt: '2026-10-30T00:00:00Z',
    knowledgeCutoff: '2026-10-30T00:00:00Z' }),
  claim({ window: { start: '2026-10-30T16:00:00Z', end: '2026-10-31T16:00:00Z',
    bounds: '[start,end)', timeZone: 'Asia/Shanghai' }, observedAt: null }),
  claim({ window: { start: '2026-10-27T16:00:00Z', end: '2026-10-28T16:00:00Z',
    bounds: '[start,end)', timeZone: 'Asia/Shanghai' }, observedAt: '2026-10-29T00:00:00Z',
  knowledgeCutoff: '2026-10-29T00:00:00Z' }),
  claim({ window: { start: '2026-10-27T16:00:00Z', end: '2026-10-28T16:00:00Z',
    bounds: '[start,end)', timeZone: 'Asia/Shanghai' }, observedAt: null,
  knowledgeCutoff: '2026-10-29T00:00:00Z' }),
]

const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-1151-reviewfix5-browser-')))
const coverage = new Map()
const sources = claims.map((value, index) => {
  const id = `reviewfix5-source-${index}`
  const path = `${id}.json`
  const bytes = JSON.stringify({ schema: 'qa-progress-review-items/v1', sourceRef: path,
    observedAt: '2026-10-30T00:00:00Z', items: [] }, null, 2)
  writeFileSync(join(root, path), bytes)
  coverage.set(id, { schema: 'qa-progress-calendar-coverage/v1', claims: [value], diagnostics: [] })
  return { id, type: 'item-snapshot', path, sha256: sha256(bytes) }
})
const dbPath = join(root, 'review.sqlite')
const appDbPath = join(root, 'metrics.sqlite')
await rebuildIndex({ root, dbPath,
  manifest: { schema: 'qa-progress-dashboard-intake/v1', sources } })
await admitApplicationRecords({ root, dbPath: appDbPath, sources,
  coverageNormalizer: source => coverage.get(source.id) })
const running = await startServer({ root, dbPath, appDbPath, port: 0 })
process.stdout.write(`${JSON.stringify({ url: running.url, root, scenario: 'reviewfix5',
  provenance: sources.map(({ id, path, sha256: digest }) => ({ id, path, sha256: digest })) })}\n`)

const close = () => running.server.close(() => {
  rmSync(root, { recursive: true, force: true })
  process.exit(0)
})
process.on('SIGINT', close)
process.on('SIGTERM', close)
