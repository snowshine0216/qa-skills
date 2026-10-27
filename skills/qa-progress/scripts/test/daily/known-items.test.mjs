import { expect, test } from 'vitest'
import { normalizeRead } from '../../lib/daily/normalize.mjs'
import { dailyModel } from '../../lib/daily/model.mjs'
const window = { start: '2026-10-23T00:00:00Z', end: '2026-10-24T00:00:00Z' }
test('untimed labeled Done membership remains known without entering event totals', () => {
  const definition = { sourceId: 'ai-verify-pass', kind: 'ai-verify' }
  const issues = [{ id: '7', key: 'SYN-7', fields: { summary: 'Synthetic retained verification',
    status: { name: 'Done' }, labels: ['ai-verify-pass'], resolutiondate: '2026-10-22T08:00:00Z',
    comment: { comments: [], total: 0 } } }]
  const read = normalizeRead({ definition, search: { status: 'complete', issues, pages: [] }, histories: [], window })
  expect(read.observed).toEqual([])
  expect(read.knownItems).toEqual([expect.objectContaining({ key: 'SYN-7', time: null,
    title: 'Synthetic retained verification', status: 'Done', labels: ['ai-verify-pass'],
    resolvedAt: '2026-10-22T08:00:00Z', outcome: 'pass' })])
  const collection = { sources: [{ id: definition.sourceId, state: read.status }], observations: [],
    knownItems: read.knownItems, gaps: read.gaps }
  const report = dailyModel({ input: { runId: 'synthetic' }, window, collection, confirmation: {} })
  expect(report.items).toContainEqual(expect.objectContaining({ key: 'SYN-7', eventTime: null }))
  expect(report.streams[0].handled).toBeNull()
})
test('untimed matching comment keeps its recorded reason independently of verification time', () => {
  const definition = { sourceId: 'ai-verify-blocked', kind: 'ai-verify' }
  const issue = { id: '8', key: 'SYN-8', fields: { labels: ['ai-verify-blocked'], comment: { total: 1,
    comments: [{ body: 'ai-verify: blocked env-down — synthetic service unavailable' }] } } }
  const read = normalizeRead({ definition, search: { status: 'complete', issues: [issue], pages: [] }, histories: [], window })
  expect(read.observed).toEqual([])
  expect(read.knownItems[0]).toMatchObject({ time: null, code: 'env-down', note: 'synthetic service unavailable' })
})
test('a report window does not invent the observation timestamp of retained membership', () => {
  const definition = { sourceId: 'ai-verify-pass', kind: 'ai-verify' }
  const search = { status: 'complete', pages: [], issues: [{ id: '9', key: 'SYN-9',
    fields: { labels: ['ai-verify-pass'], comment: { total: 0, comments: [] } } }] }
  const read = normalizeRead({ definition, search, histories: [], window })
  const report = dailyModel({ input: { runId: 'synthetic' }, window, collection: {
    window, knownItems: read.knownItems, observations: [], sources: [], gaps: [] } })
  expect(report.items[0].observedAt).toBeNull()
})
