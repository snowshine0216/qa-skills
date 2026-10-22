import { afterEach, expect, test } from 'vitest'
import { DAY1, DAY1_BATCH, DAY1_LATER, DAY2, DAY2_BATCH, DAY3_BATCH, answer } from './fixtures/confirm-space.mjs'
import { B1, aiLabelConfirmSpace, aiLabelPackage, candidate, packageOf } from './fixtures/ai-label-space.mjs'
import { storedAiLabelIssue } from '../ai-labels/fixtures/ai-label-package.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const open = () => { const space = aiLabelConfirmSpace(); spaces.push(space); return space }
const batched = async space => {
  await space.collectAiLabels(DAY1, packageOf([candidate()]))
  await space.batch(DAY1_BATCH)
  return space
}

test('T13-11 none is final for its digest; a changed unlabelled digest re-asks pre-filled and does not carry the old question', async () => {
  const space = await batched(open())
  await space.confirm(DAY1_LATER, [answer(B1, 'D1', { labels: [] })])
  await space.collectAiLabels(DAY2, packageOf([candidate()]))
  const before = space.storeHash()
  expect(await space.batch(DAY2_BATCH)).toMatchObject({ batchId: null, written: false, lines: ['Nothing to confirm'] })
  expect(space.storeHash()).toBe(before)
  await space.collectAiLabels(DAY2_BATCH, packageOf([candidate('SYN-101', { issuetype: 'Story' })]))
  const changed = await space.batch(DAY2_BATCH)
  expect(changed).toMatchObject({ batchId: '2026-10-22-1', carriedOver: [], items: [{ factsChanged: true,
    shown: { earlierAnswer: [] } }] })
  expect(changed.lines).toEqual(['Batch 2026-10-22-1',
    'D1 SYN-101 Story · created 10-17 · reported by you · AI labels: none · earlier answer: none · which apply? · facts changed'])
  const carried = await space.batch(DAY3_BATCH)
  expect(carried.carriedOver).toEqual(['D1'])
  expect(carried.lines[1]).toMatch(/facts changed \(from 10-22\)$/)
})

test('T13-11 stale D facts refuse only when re-asked; a pending write accepts a correction against current facts', async () => {
  const space = await batched(open())
  await space.collectAiLabels(DAY2, packageOf([candidate('SYN-101', { issuetype: 'Story' })]))
  const before = space.storeHash()
  expect(await space.confirm(DAY2, [answer(B1, 'D1', { labels: ['discovered'] })])).toMatchObject({ saved: [],
    refused: [{ issueKey: 'SYN-101', itemNo: 'D1', code: 'STALE_REVISION' }], labelWrites: [] })
  expect(space.storeHash()).toBe(before)
  await space.batch(DAY2_BATCH)
  await space.confirm(DAY2_BATCH, [answer('2026-10-22-1', 'D1', { labels: ['discovered'] })])
  await space.collectAiLabels(DAY3_BATCH, packageOf([candidate('SYN-101', { issuetype: 'Task' })]))
  expect(await space.batch(DAY3_BATCH)).toMatchObject({ batchId: null, lines: ['Nothing to confirm'] })
  const corrected = await space.confirm(DAY3_BATCH, [answer(B1, 'D1', { labels: ['assisted'] })])
  expect(corrected).toMatchObject({ refused: [], saved: [{ labels: ['assisted'], revision: 2 }] })
  const current = await storedAiLabelIssue(space, 'SYN-101')
  expect((await space.confirmation('SYN-101')).snapshot).toMatchObject({ factsDigest: current.snapshot.factsDigest,
    candidateRevision: current.revisionId })
  expect(corrected.labelWrites[0].confirmationId).toMatch(/:r2$/)
})

test.each([
  ['labelled', { labels: ['discovered'] }],
  ['gone', { labels: [] }],
])('T13-11 an unanswered candidate that becomes %s accepts its old-batch answer without STALE_REVISION',
  async (state, values) => {
    const space = await batched(open())
    const currentPackage = state === 'labelled'
      ? aiLabelPackage({ labelled: [candidate('SYN-101', { labels: ['ai-discovered'] })], candidates: [] })
      : packageOf([])
    await space.collectAiLabels(DAY2, currentPackage)

    expect(await space.batch(DAY2_BATCH)).toMatchObject({ batchId: null, items: [], lines: ['Nothing to confirm'] })
    const result = await space.confirm(DAY2_BATCH, [answer(B1, 'D1', values)])
    const current = await storedAiLabelIssue(space, 'SYN-101')

    expect(result).toMatchObject({ refused: [], saved: [{ issueKey: 'SYN-101', revision: 1 }], labelWrites: [] })
    expect((await space.confirmation('SYN-101')).snapshot).toMatchObject({
      factsDigest: current.snapshot.factsDigest, candidateRevision: current.revisionId,
    })
  })
