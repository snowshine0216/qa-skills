import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { DAY1, DAY1_BATCH, DAY1_LATER, DAY2, DAY2_BATCH, DAY3, DAY3_BATCH, answer } from './fixtures/confirm-space.mjs'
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

test('T13-11 corrections add only absent labels; dropping landed labels writes nothing and preserves candidate labels', async () => {
  const space = await batched(open())
  await space.confirm(DAY1_LATER, [answer(B1, 'D1', { labels: ['discovered', 'filed'] })])
  const landed = candidate('SYN-101', { labels: ['ai-discovered', 'ai-filed'] })
  await space.collectAiLabels(DAY2, aiLabelPackage({ labelled: [landed], candidates: [] }))
  const partlyNew = await space.confirm(DAY2, [answer(B1, 'D1', { labels: ['discovered', 'assisted'] })])
  expect(partlyNew).toMatchObject({ refused: [], saved: [{ revision: 2 }], labelWrites: [{ addLabels: ['ai-assisted'] }] })
  const dropped = await space.confirm(DAY2_BATCH, [answer(B1, 'D1', { labels: [] })])
  expect(dropped).toMatchObject({ refused: [], saved: [{ labels: [], revision: 3 }], labelWrites: [] })
  const record = await space.confirmation('SYN-101')
  expect(record.history).toHaveLength(3)
  expect(record.snapshot).toMatchObject({ labels: [], labelWrite: null, basis: 'owner-answer' })
  expect((await storedAiLabelIssue(space, 'SYN-101')).snapshot.aiLabels).toEqual(['ai-discovered', 'ai-filed'])
  expect(await space.batch(DAY3_BATCH)).toMatchObject({ batchId: null, lines: ['Nothing to confirm'] })
})

test('T13-11 a changed unlabelled issue pre-fills nonempty earlier labels and ok all keeps their canonical order', async () => {
  const space = await batched(open())
  await space.confirm(DAY1_LATER, [answer(B1, 'D1', { labels: ['filed', 'discovered'] })])
  await space.collectAiLabels(DAY2, aiLabelPackage({ labelled: [candidate('SYN-101', { labels: ['ai-discovered', 'ai-filed'] })], candidates: [] }))
  const rebound = await space.confirm(DAY2_BATCH, [answer(B1, 'D1', { labels: ['discovered', 'filed'] })])
  expect(rebound).toMatchObject({ refused: [], saved: [{ revision: 2 }], labelWrites: [] })
  expect((await space.confirmation('SYN-101')).snapshot.labelWrite).toBeNull()
  await space.collectAiLabels(DAY3, packageOf([candidate()]))
  const reasked = await space.batch(DAY3_BATCH)
  expect(reasked.lines[1]).toBe('D1 SYN-101 Defect · created 10-17 · reported by you · AI labels: none · earlier answer: discovered filed · which apply? · facts changed (from 10-21)')
  const kept = await space.confirm(DAY3_BATCH, [answer(reasked.batchId, 'D1')], { okAll: true })
  expect(kept).toMatchObject({ refused: [], saved: [{ labels: ['discovered', 'filed'], basis: 'owner-answer', revision: 3 }],
    labelWrites: [{ addLabels: ['ai-discovered', 'ai-filed'] }] })
})

test('T13-11 a D replay repairs an interrupted confirmation index without appending another confirmation', async () => {
  const space = await batched(open())
  const first = await space.confirm(DAY1_LATER, [answer(B1, 'D1', { labels: ['assisted'] })])
  rmSync(join(space.store, 'qp-index-ai-label-confirmations.json'))
  const replay = await space.confirm(DAY2, [answer(B1, 'D1', { labels: ['AI-Assisted'] })])
  expect(replay).toMatchObject({ saved: [{ revision: 1, replay: true }], labelWrites: first.labelWrites })
  expect((await space.confirmationView(DAY2)).rows).toHaveLength(1)
  expect((await space.confirmation('SYN-101')).history).toHaveLength(1)
})

test('T13-11 answering the same D question through two batches refuses the entire reply before writes', async () => {
  const space = await batched(open())
  const second = await space.batch(DAY2_BATCH)
  const before = space.storeHash()
  expect(await space.confirm(DAY2_BATCH, [answer(B1, 'D1', { labels: ['discovered'] }),
    answer(second.batchId, 'D1', { labels: [] })])).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  expect(space.storeHash()).toBe(before)
})
