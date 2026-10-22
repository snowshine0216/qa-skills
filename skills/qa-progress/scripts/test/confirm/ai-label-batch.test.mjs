import { afterEach, expect, test } from 'vitest'
import { DAY1, DAY1_BATCH, DAY1_LATER, DAY2, DAY2_BATCH, DAY3_BATCH } from './fixtures/confirm-space.mjs'
import { aiLabelConfirmSpace, aiLabelPackage, candidate, packageOf } from './fixtures/ai-label-space.mjs'
import { closedDefect, aiClosePackage, AI_SOURCES, labelled } from '../rtt/fixtures/ai-close-package.mjs'
import { collectRequest } from '../collection/fixtures/workspace.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const open = () => { const space = aiLabelConfirmSpace(); spaces.push(space); return space }

test('T13-11 D items follow R items, newest created first then key, with approved owner and q4 wording', async () => {
  const space = open()
  const issues = [candidate('SYN-103', { labels: ['xuyin_q4_2026'] }),
    candidate('SYN-102', { labels: ['xuyin_q4_2026'], ownerReported: false, issuetype: 'Story' }),
    candidate('SYN-101', { created: '2026-10-16T17:00:00.000Z' })]
  await space.collectAiLabels(DAY1, packageOf(issues))
  await space.collectCloses(DAY1, [closedDefect(98101, 'SYN-101', { resolved: '2026-10-20T08:00:00.000+0800' })])
  const batch = await space.batch(DAY1_BATCH)
  expect(batch.items.map(({ itemNo, subject, ref }) => [itemNo, subject, ref])).toEqual([
    ['R1', 'ai-close', 'SYN-101'], ['D1', 'ai-label', 'SYN-102'], ['D2', 'ai-label', 'SYN-103'], ['D3', 'ai-label', 'SYN-101']])
  expect(batch.lines.slice(2)).toEqual([
    'D1 SYN-102 Story · created 10-17 · xuyin_q4_2026 · AI labels: none · which apply?',
    'D2 SYN-103 Defect · created 10-17 · reported by you · xuyin_q4_2026 · AI labels: none · which apply?',
    'D3 SYN-101 Defect · created 10-17 · reported by you · AI labels: none · which apply?'])
  expect(batch.items[1]).toMatchObject({ issueKey: 'SYN-102', candidateRevision: expect.any(String),
    factsDigest: expect.stringMatching(/^[0-9a-f]{64}$/), shown: { issuetype: 'Story', createdAt: expect.any(String),
      reporterIsOwner: false, q4Tracked: true, aiLabels: [] } })
})

test('T13-11 showing a D item does not hide a newly labelled R item with the same key', async () => {
  const space = open()
  await space.collectAiLabels(DAY1, packageOf([candidate()]))
  await space.batch(DAY1_BATCH)
  await space.collect(collectRequest(DAY1_LATER, { sources: AI_SOURCES }), aiClosePackage({
    labelledIssues: [labelled(98101, 'SYN-101', { resolved: '2026-10-20T08:00:00.000+0800' })] }))
  const next = await space.batch(DAY1_LATER)
  expect(next.items.map(({ itemNo, subject }) => [itemNo, subject])).toEqual([['R1', 'ai-close'], ['D1', 'ai-label']])
})

test('T13-11 unanswered D items carry oldest batch first, renumber daily, and same-day reruns write only changed sets', async () => {
  const space = open()
  const first = candidate('SYN-101', { created: '2026-10-07T10:00:00.000+0800' })
  const second = candidate('SYN-102', { created: '2026-10-17T10:00:00.000+0800' })
  const newest = candidate('SYN-103', { created: '2026-10-22T10:00:00.000+0800' })
  await space.collectAiLabels(DAY1, packageOf([first]))
  const batch = await space.batch(DAY1_BATCH)
  const before = space.storeHash()
  expect(await space.batch(DAY1_LATER)).toMatchObject({ batchId: batch.batchId, written: false, lines: batch.lines })
  expect(space.storeHash()).toBe(before)
  await space.collectAiLabels(DAY1_LATER, packageOf([first, second]))
  const sameDay = await space.batch(DAY1_LATER)
  expect(sameDay).toMatchObject({ batchId: '2026-10-21-2', written: true, carriedOver: ['D1'] })
  expect(sameDay.lines.every(line => !line.includes('(from '))).toBe(true)
  await space.collectAiLabels(DAY2, packageOf([first, second, newest]))
  const next = await space.batch(DAY2_BATCH)
  expect(next.items.map(({ itemNo, issueKey, firstAskedIn }) => [itemNo, issueKey, firstAskedIn])).toEqual([
    ['D1', 'SYN-101', '2026-10-21-1'], ['D2', 'SYN-102', '2026-10-21-2'], ['D3', 'SYN-103', '2026-10-22-1']])
  expect(next.carriedOver).toEqual(['D1', 'D2'])
  expect(next.lines[1]).toMatch(/\(from 10-21\)$/)
  expect((await space.batch(DAY3_BATCH)).items.map(item => item.issueKey)).toEqual(['SYN-101', 'SYN-102', 'SYN-103'])
})

test('T13-11 D items first asked together keep created-desc ordering when carried', async () => {
  const space = open()
  const older = candidate('SYN-101', { created: '2026-10-16T10:00:00.000+0800' })
  const newer = candidate('SYN-102', { created: '2026-10-17T10:00:00.000+0800' })
  await space.collectAiLabels(DAY1, packageOf([older, newer]))

  const first = await space.batch(DAY1_BATCH)
  expect(first.items.map(({ issueKey, firstAskedIn }) => [issueKey, firstAskedIn])).toEqual([
    ['SYN-102', '2026-10-21-1'], ['SYN-101', '2026-10-21-1'],
  ])

  await space.collectAiLabels(DAY2, packageOf([older, newer]))
  const carried = await space.batch(DAY2_BATCH)
  expect(carried.carriedOver).toEqual(['D1', 'D2'])
  expect(carried.items.map(({ itemNo, issueKey, firstAskedIn }) => [itemNo, issueKey, firstAskedIn])).toEqual([
    ['D1', 'SYN-102', '2026-10-21-1'], ['D2', 'SYN-101', '2026-10-21-1'],
  ])
})

test('T13-11 D items first asked together use issue key to break carried created-at ties', async () => {
  const space = open()
  const higherKey = candidate('SYN-106')
  const lowerKey = candidate('SYN-105')
  await space.collectAiLabels(DAY1, packageOf([higherKey, lowerKey]))

  const first = await space.batch(DAY1_BATCH)
  expect(first.items.map(item => item.issueKey)).toEqual(['SYN-105', 'SYN-106'])

  await space.collectAiLabels(DAY2, packageOf([higherKey, lowerKey]))
  const carried = await space.batch(DAY2_BATCH)
  expect(carried.carriedOver).toEqual(['D1', 'D2'])
  expect(carried.items.map(({ itemNo, issueKey, firstAskedIn }) => [itemNo, issueKey, firstAskedIn])).toEqual([
    ['D1', 'SYN-105', '2026-10-21-1'], ['D2', 'SYN-106', '2026-10-21-1'],
  ])
})

test('T13-11 labelled and gone issues are excluded; changed D digests create a new same-day question identity', async () => {
  const space = open()
  await space.collectAiLabels(DAY1, packageOf([candidate()]))
  const first = await space.batch(DAY1_BATCH)
  await space.collectAiLabels(DAY1_LATER, packageOf([candidate('SYN-101', { issuetype: 'Story' })]))
  const changed = await space.batch(DAY1_LATER)
  expect(changed).toMatchObject({ batchId: '2026-10-21-2', written: true, carriedOver: [] })
  expect(changed.items[0].factsDigest).not.toBe(first.items[0].factsDigest)
  await space.collectAiLabels(DAY2, packageOf([]))
  expect(await space.batch(DAY2_BATCH)).toMatchObject({ batchId: null, items: [], lines: ['Nothing to confirm'] })
  await space.collectAiLabels(DAY3_BATCH, aiLabelPackage({ labelled: [candidate('SYN-101', { labels: ['ai-discovered'] })], candidates: [] }))
  expect(await space.batch(DAY3_BATCH)).toMatchObject({ batchId: null, written: false, items: [] })
})
