import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { captureHistory } from '../../lib/history/capture.mjs'
import { rebuildIndex } from '../../lib/dashboard/index.mjs'
import { queryIndex } from '../../lib/dashboard/query.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'
it('verified retained capture uses actual acquisition time rather than a future projection cutoff', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'review-capture-')))
  try {
    const capture = await captureHistory({ captureId: 'one', from: '2026-10-19', until: '2026-10-26', timeZone: 'Asia/Shanghai',
      actor: 'fixture', principal: 'fixture', sources: [{ sourceId: 'qa-plans' }] }, { fixtureRoot: root,
      clock: () => '2026-10-27T00:00:00Z', readers: { qaPlans: async () => ({ status: 'complete', skipped: [], runs: [{
        issueId: 'SYN-1/run', key: 'SYN-1/run', feature: 'SYN-1', run: 'run', startedAt: '2026-10-20T00:00:00Z',
        summary: { tc: { total: 1, pass: 1, fail: 0, blocked: 0, notRun: 0 }, trueFails: [], falseFails: [], awaiting: [], blocked: [] } }] }) } })
    const path = join(capture.capturePath, 'ledger/capture.json')
    const dbPath = join(root, 'review.sqlite')
    await rebuildIndex({ root, dbPath, manifest: { schema: 'qa-progress-dashboard-intake/v1', sources: [{ id: 'capture', type: 'capture-receipt',
      path: relative(root, path), sha256: sha256(readFileSync(path)), window: capture.window, knowledgeCutoff: '2099-01-01T00:00:00Z' }] } })
    const result = queryIndex({ dbPath })
    expect(result.items).toHaveLength(1)
    expect(result.items[0].observedAt).toBe('2026-10-27T00:00:00.000Z')
    expect(result.sources[0].updatedAt).toBe('2026-10-27T00:00:00.000Z')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
it('collection projection never promotes its knowledge cutoff into source observation time', async () => {
  const { projectSource } = await import('../../lib/dashboard/adapters.mjs')
  const data = { schema: 'qa-progress-daily-collection/v1', knowledgeCutoff: '2099-01-01T00:00:00Z', sources: [], gaps: [],
    knownItems: [{ id: 'candidate', key: 'SYN-1', kind: 'rca-candidate', observedAt: '2026-10-26T00:00:00Z' }], observations: [] }
  const result = await projectSource(data, { id: 'collection', type: 'collection' }, '/unused')
  expect(result.observedAt).toBe('2026-10-26T00:00:00Z')
  expect(result.items[0].observedAt).toBe('2026-10-26T00:00:00Z')
})
