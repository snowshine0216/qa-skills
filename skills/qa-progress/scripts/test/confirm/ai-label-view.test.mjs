import { afterEach, expect, test } from 'vitest'
import { DAY1, DAY1_BATCH, DAY1_LATER, DAY2, answer } from './fixtures/confirm-space.mjs'
import { B1, aiLabelConfirmSpace, candidate, packageOf } from './fixtures/ai-label-space.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const open = () => { const space = aiLabelConfirmSpace(); spaces.push(space); return space }

test('T13-11 ai-label-confirmations status is read-only and shows one latest row with pending or none', async () => {
  const space = open()
  await space.collectAiLabels(DAY1, packageOf([candidate(), candidate('SYN-102')]))
  await space.batch(DAY1_BATCH)
  await space.confirm(DAY1_LATER, [answer(B1, 'D1', { labels: ['discovered'] }), answer(B1, 'D2', { labels: [] })])
  const before = space.storeHash()
  const view = await space.confirmationView(DAY2)
  expect(view).toMatchObject({ rows: [
    { issueKey: 'SYN-101', labels: ['discovered'], basis: 'owner-answer', labelWrite: 'pending', batchId: B1, itemNo: 'D1', factsDigest: expect.any(String) },
    { issueKey: 'SYN-102', labels: [], basis: 'owner-answer', labelWrite: 'none', batchId: B1, itemNo: 'D2', factsDigest: expect.any(String) }] })
  expect(view.lines).toEqual([
    'SYN-101 · discovered · owner-answer · labelWrite: pending · 2026-10-21-1 D1',
    'SYN-102 · none · owner-answer · labelWrite: none · 2026-10-21-1 D2'])
  expect(space.storeHash()).toBe(before)
  await space.confirm(DAY2, [answer(B1, 'D1', { labels: ['assisted'] })])
  const corrected = await space.confirmationView(DAY2)
  expect(corrected.rows).toHaveLength(2)
  expect(corrected.rows[0].labels).toEqual(['assisted'])
})
