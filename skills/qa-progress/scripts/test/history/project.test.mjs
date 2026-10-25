import { afterEach, expect, test } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureHistory } from '../../lib/history/capture.mjs'
import { dailyModel } from '../../lib/daily/model.mjs'
const roots = []
const space = () => { const path = realpathSync(mkdtempSync(join(tmpdir(), 'history-project-'))); roots.push(path); return path }
afterEach(() => roots.forEach(path => rmSync(path, { recursive: true, force: true })))
const request = overrides => ({ captureId: 'one', from: '2026-10-19', until: '2026-10-26', timeZone: 'Asia/Shanghai',
  actor: 'fixture', principal: 'fixture', sources: [{ sourceId: 'qa-plans' }], ...overrides })
const run = (name, startedAt, counts = {}) => ({ issueId: `BCIN-1/${name}`, key: `BCIN-1/${name}`,
  feature: 'BCIN-1', run: name, startedAt, runState: 'finished', inProgress: false,
  summary: { tc: { total: 10, notRun: 2, pass: 7, fail: 1, blocked: 0, ...counts }, trueFails: [], falseFails: [], awaiting: [], blocked: [] } })
test('overlapping captures supply direct deduplicated facts to actual dailyModel at week/month windows', async () => {
  const { readHistoryWindow, historyDailyCollection } = await import('../../lib/history/index.mjs')
  const root = space(), readers = { qaPlans: async () => ({ status: 'complete', runs: [
    run('in-window', '2026-10-20T00:00:00Z'), run('excluded', '2026-10-26T00:00:00Z'),
  ], skipped: [], dailyTotal: 900000, packageTotal: 800000 }) }
  const first = await captureHistory(request(), { fixtureRoot: root, readers, clock: () => '2026-10-27T00:00:00Z' })
  const second = await captureHistory(request({ captureId: 'two', from: '2026-10-20' }), { fixtureRoot: root, readers, clock: () => '2026-10-28T00:00:00Z' })
  const captures = [first.capturePath, second.capturePath]
  for (const window of [{ start: '2026-10-18T16:00:00Z', end: '2026-10-25T16:00:00Z' },
    { start: '2026-09-30T16:00:00Z', end: '2026-10-25T16:00:00Z' }]) {
    const projected = readHistoryWindow({ captures, window, knowledgeCutoff: '2026-10-29T00:00:00Z' })
    expect(projected.observations).toHaveLength(1)
    expect(projected.observations[0].observedAt).toBe('2026-10-27T00:00:00.000Z')
    expect(projected.provenance).toHaveLength(2)
    const model = dailyModel({ input: { runId: 'consumer' }, window, collection: historyDailyCollection(projected), confirmation: {} })
    expect(model.streams.find(stream => stream.id === 'feature-testing')).toMatchObject({ state: 'partial', handled: 8, succeeded: 7, failed: 1 })
  }
})

test('knowledge cutoff selects latest eligible snapshot once and keeps earlier history unavailable', async () => {
  const { readHistoryWindow, historyDailyCollection } = await import('../../lib/history/index.mjs')
  const root = space(), window = { start: '2026-10-19T00:00:00+08:00', end: '2026-10-26T00:00:00+08:00' }
  const capture = async (captureId, observedAt, counts) => captureHistory(request({ captureId }), { fixtureRoot: root,
    clock: () => observedAt, readers: { qaPlans: async () => ({ status: 'complete', runs: [run('run', '2026-10-20T00:00:00Z', counts)], skipped: [] }) } })
  const first = await capture('one', '2026-10-27T00:00:00Z', {})
  const second = await capture('two', '2026-10-28T00:00:00Z', { notRun: 0, pass: 8, fail: 2 })
  const captures = [first.capturePath, second.capturePath]
  const before = readHistoryWindow({ captures, window, knowledgeCutoff: '2026-10-26T23:59:59Z' })
  expect(before.observations).toEqual([])
  expect(before.sources[0].state).toBe('unavailable')
  expect(before.coverage[0].readStates).toEqual([])
  for (const [knowledgeCutoff, handled] of [['2026-10-27T00:00:00Z', 8], ['2026-10-29T00:00:00Z', 10]]) {
    const projected = readHistoryWindow({ captures, window, knowledgeCutoff })
    expect(projected.observations).toHaveLength(1)
    const model = dailyModel({ input: { runId: 'consumer' }, window, collection: historyDailyCollection(projected), confirmation: {} })
    expect(model.streams.find(stream => stream.id === 'feature-testing').handled).toBe(handled)
  }
})
test('complete empty current read differs from unavailable and exact unavailable replay preserves time', async () => {
  const { readHistoryWindow } = await import('../../lib/history/index.mjs')
  const root = space(); let calls = 0
  const unavailable = { fixtureRoot: root, readers: { qaPlans: async () => { calls++; return { status: 'unavailable', runs: [], skipped: [], error: { code: 'SOURCE_UNCONFIGURED' } } } } }
  const first = await captureHistory(request(), unavailable)
  expect(await captureHistory(request(), unavailable)).toEqual(first)
  expect(calls).toBe(1)
  const empty = await captureHistory(request({ captureId: 'empty' }), { fixtureRoot: root,
    readers: { qaPlans: async () => ({ status: 'complete', runs: [], skipped: [] }) } })
  const window = first.window, knowledgeCutoff = '2099-01-01T00:00:00Z'
  const missing = readHistoryWindow({ captures: [first.capturePath], window, knowledgeCutoff })
  const present = readHistoryWindow({ captures: [empty.capturePath], window, knowledgeCutoff })
  expect(missing.coverage[0]).toMatchObject({ state: 'unavailable', readStates: ['unavailable'] })
  expect(present.coverage[0]).toMatchObject({ state: 'partial', readStates: ['complete'], uncovered: [] })
})

test('adjacent Sunday and month-end captures admit boundaries once and preserve uncovered intervals', async () => {
  const { readHistoryWindow } = await import('../../lib/history/index.mjs')
  const root = space()
  const readers = { qaPlans: async () => ({ status: 'complete', runs: [
    run('start', '2026-10-31T00:00:00+08:00'), run('sunday', '2026-11-01T00:00:00+08:00'),
    run('end', '2026-11-02T00:00:00+08:00'),
  ], skipped: [] }) }
  const first = await captureHistory(request({ captureId: 'october', from: '2026-10-31', until: '2026-11-01' }), { fixtureRoot: root, readers })
  const second = await captureHistory(request({ captureId: 'november', from: '2026-11-01', until: '2026-11-02' }), { fixtureRoot: root, readers })
  const projected = readHistoryWindow({ captures: [first.capturePath, second.capturePath],
    window: { start: '2026-10-30T00:00:00+08:00', end: '2026-11-02T00:00:00+08:00' }, knowledgeCutoff: '2099-01-01T00:00:00Z' })
  expect(projected.observations.map(fact => fact.payload.run)).toEqual(['start', 'sunday'])
  expect(projected.coverage[0].uncovered).toEqual([{ start: '2026-10-29T16:00:00.000Z', end: '2026-10-30T16:00:00.000Z' }])
})
test('selector aliases share fact identity and independent corrupt immutable revisions are refused', async () => {
  const { readHistoryWindow } = await import('../../lib/history/index.mjs')
  const root = space(), jira = async () => ({ issues: [{ id: '7', key: 'SYN-7', fields: { labels: ['ai-discovered'], created: '2026-10-20T00:00:00Z' } }] })
  const result = await captureHistory(request({ sources: [{ sourceId: 'ai-labels' }, { sourceId: 'ai-label-candidates' }] }), { fixtureRoot: root, readers: { jira } })
  const projected = readHistoryWindow({ captures: [result.capturePath], window: result.window, knowledgeCutoff: '2099-01-01T00:00:00Z' })
  expect(projected.observations).toHaveLength(1)
  expect(projected.provenance.map(item => item.sourceId)).toEqual(['ai-labels', 'ai-label-candidates'])
  const pull = async (id, fixtureRoot) => captureHistory(request({ sources: [{ sourceId: 'automation-prs' }] }), { fixtureRoot,
    readers: { github: Object.assign(async () => ({ items: [{ id, number: 1 }], total_count: 1 }),
      { pullDetail: async () => ({ merged_at: '2026-10-20T00:00:00Z' }) }) } })
  const one = await pull('1', space()), two = await pull('2', space())
  expect(() => readHistoryWindow({ captures: [one.capturePath, two.capturePath], window: one.window,
    knowledgeCutoff: '2099-01-01T00:00:00Z' })).toThrow('SOURCE_CONFLICT')
})
