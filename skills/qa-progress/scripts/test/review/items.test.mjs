import { expect, test } from 'vitest'
import { reviewItems } from '../../lib/review/items.mjs'
import { dailyModel } from '../../lib/daily/model.mjs'
const window = { start: '2026-10-23T00:00:00Z', end: '2026-10-24T00:00:00Z' }
test('audit-shaped replay retains ten untimed Done memberships and twelve merged PR deliveries', () => {
  const knownItems = Array.from({ length: 10 }, (_, i) => ({ key: `SYN-${i}`, kind: 'ai-verify',
    sourceId: 'ai-verify-pass', time: null, status: 'Done', labels: ['ai-verify-pass'], outcome: 'pass' }))
  const observations = Array.from({ length: 12 }, (_, i) => ({ key: `synthetic#${i}`, kind: 'pull-request',
    title: i ? `QAC-569; Synthetic repair ${i}` : 'SYN-70: WDIO coverage for synthetic feature',
    sourceId: 'automation-prs', state: 'merged', time: '2026-10-23T09:00:00Z',
    authorLogin: 'human-fixture', assistance: { state: 'unrecorded' } }))
  const collection = { window, knownItems, observations, sources: [], gaps: [] }
  const before = JSON.stringify(collection)
  const items = reviewItems(collection)
  expect(items.filter(item => item.stream === 'rtt')).toHaveLength(10)
  expect(items.filter(item => item.automationKind === 'ai-fix')).toHaveLength(11)
  expect(items.filter(item => item.automationKind === 'new-automation')).toHaveLength(1)
  expect(items.find(item => item.automationKind === 'new-automation')).toMatchObject({ outcome: 'merged',
    metadata: { author: 'human-fixture', assistance: { state: 'unrecorded' }, kindBasis: 'title-guess' } })
  expect(items.some(item => item.metadata.tcsFixed || item.metadata.jobsFixed)).toBe(false)
  expect(dailyModel({ input: { runId: 'synthetic' }, window, collection }).items).toEqual(items)
  expect(reviewItems({ ...collection, observations: [...observations].reverse() })).toEqual(items)
  expect(JSON.stringify(collection)).toBe(before)
})
test('RCA selector snapshot retains nineteen candidates with unrecorded stage evidence and no discovery event', () => {
  const knownItems = Array.from({ length: 19 }, (_, i) => ({ key: `SYN-${i}`, kind: 'rca-candidate',
    sourceId: 'customer-selector', title: 'Synthetic candidate', observedAt: window.end,
    sourceRef: `capture:fixture/${i}`, stages: { analysis: null, commissioned: null, posted: null } }))
  const items = reviewItems({ knownItems })
  expect(items).toHaveLength(19)
  expect(items.every(item => item.eventTime === null && item.outcome === null)).toBe(true)
  expect(items[0]).toMatchObject({ stream: 'rca', observedAt: window.end,
    metadata: { stages: { analysis: null, commissioned: null, posted: null } } })
})
test('supplied metadata evidence survives when no top-level field replaces it', () => {
  const [item] = reviewItems({ knownItems: [{ key: 'SYN-91', kind: 'rca-candidate',
    metadata: { assistance: { state: 'owner-confirmed' }, stages: { analysis: 'unrecorded', posted: null },
      lineage: { executionId: 'SYN-9/original' } } }] })
  expect(item.metadata).toMatchObject({ assistance: { state: 'owner-confirmed' },
    stages: { analysis: 'unrecorded', posted: null }, lineage: { executionId: 'SYN-9/original' } })
})
