import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { collectDaily } from '../../lib/daily/collect.mjs'
import { daily } from '../../lib/daily/run.mjs'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { queryIndex } from '../../lib/dashboard/query.mjs'
it('public daily records actual acquisition order independently of window time and never reclocks replay', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'daily-acquisition-')))
  let calls = 0, clockCalls = 0, title = 'First actual read'
  const observedTimes = ['2026-11-01T01:00:00Z', '2026-11-02T01:00:00Z']
  const jira = async () => { calls++; return { issues: [{ id: '123', key: 'SYN-1', self: 'https://example.atlassian.net/rest/api/3/issue/123',
    fields: { summary: title, labels: ['ai-verify-pass'], status: { name: 'Done' }, comment: { comments: [], total: 0 } } }], isLast: true } }
  const clock = () => observedTimes[clockCalls++]
  const request = (runId, now) => ({ runId, now, actor: 'fixture', principal: 'fixture', sources: [{ sourceId: 'ai-verify-pass' }] })
  const firstInput = request('first', '2026-10-26T18:00:00+08:00')
  try {
    const deps = { fixtureRoot: root, store: createEvidenceStore({ fixtureRoot: root }), readers: () => ({ jira, clock }) }
    const first = await daily(firstInput, deps)
    title = 'Second actual read'
    const second = await daily(request('second', '2026-10-25T18:00:00+08:00'), deps)
    const reports = [first, second].map(result => JSON.parse(readFileSync(result.paths.reportPath)))
    expect(reports.map(report => report.items[0].observedAt)).toEqual(observedTimes)
    expect(reports.every(report => report.items[0].eventTime === null)).toBe(true)
    for (const [index, result] of [first, second].entries()) {
      const collection = JSON.parse(readFileSync(join(result.paths.runDir, 'source/collection.json')))
      expect(collection.knownItems[0].observedAt).toBe(observedTimes[index])
      expect(collection.sources[0].observedAt).toBe(observedTimes[index])
      expect(collection.receipts[0].observedAt).toBe(observedTimes[index])
    }
    const indexed = queryIndex(second.reviewIndex)
    expect(indexed.items).toHaveLength(1)
    expect(indexed.items[0]).toMatchObject({ title: 'Second actual read', eventTime: null, observedAt: observedTimes[1], revisionStatus: 'latest-observed' })
    expect(indexed.items[0].revisions).toHaveLength(4)
    expect(indexed.sources.map(source => source.updatedAt).sort()).toEqual([...observedTimes, ...observedTimes].sort())
    const paths = [first.paths.reportPath, first.paths.zipPath, join(first.paths.runDir, 'source/collection.json')]
    const before = paths.map(path => readFileSync(path))
    expect((await daily(firstInput, deps)).replay).toBe(true)
    expect(paths.map(path => readFileSync(path))).toEqual(before)
    expect({ calls, clockCalls }).toEqual({ calls: 2, clockCalls: 2 })
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('production source reads stamp timed and untimed facts with actual time, while unconfigured sources stay unknown', async () => {
  const before = Date.now()
  const window = { start: '2024-01-01T00:00:00Z', end: '2024-01-02T00:00:00Z' }
  const issues = ['untimed', 'timed'].map((key, index) => ({ id: String(index + 1), key, fields: { labels: ['ai-verify-pass'],
    comment: { total: index, comments: index ? [{ created: '2024-01-01T12:00:00Z', body: 'ai-verify: pass verified — confirmed' }] : [] } } }))
  const input = { sources: [{ sourceId: 'ai-verify-pass' }], now: window.end, observedAt: '2099-01-01T00:00:00Z' }
  const collection = await collectDaily(input, { window, readers: { jira: async () => ({ issues, isLast: true }) } })
  expect(collection.knownItems).toHaveLength(1)
  expect(collection.observations).toHaveLength(1)
  for (const item of [...collection.knownItems, ...collection.observations]) {
    expect(Date.parse(item.observedAt)).toBeGreaterThanOrEqual(before)
    expect(Date.parse(item.observedAt)).toBeLessThanOrEqual(Date.now())
  }
  expect(collection.knownItems[0].time).toBeNull()
  expect(collection.observations[0].time).toBe('2024-01-01T12:00:00.000Z')
  const absent = await collectDaily(input, { window, readers: { clock: () => { throw new Error('NOT_ACQUIRED') } } })
  expect(absent.observedAt).toBeNull()
  expect(absent.sources[0].observedAt).toBeNull()
})
