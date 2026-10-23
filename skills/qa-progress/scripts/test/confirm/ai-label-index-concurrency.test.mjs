import { afterEach, expect, test } from 'vitest'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { confirm } from '../../lib/confirm/confirm.mjs'
import { B1, aiLabelConfirmSpace, candidate, packageOf } from './fixtures/ai-label-space.mjs'
import { DAY1, DAY1_BATCH, DAY1_LATER, answer, REPORTER, REVIEWER, SOURCE_REF } from './fixtures/confirm-space.mjs'

const INDEX_ID = 'qp-index-ai-label-confirmations'
const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const run = (store, itemNo, labels = ['discovered']) => confirm({ now: DAY1_LATER, actor: REPORTER,
  reviewer: REVIEWER, sourceRef: SOURCE_REF, answers: [answer(B1, itemNo, { labels })] },
{ store, approvedReviewer: REVIEWER })

async function open(count) {
  const space = aiLabelConfirmSpace()
  spaces.push(space)
  await space.collectAiLabels(DAY1, packageOf(Array.from({ length: count }, (_, index) => candidate(`SYN-${101 + index}`))))
  await space.batch(DAY1_BATCH)
  return { space, store: createEvidenceStore({ fixtureRoot: space.store, collection: 'progress' }) }
}

// Delay one real index read or atomic append; confirmation and status logic stay real.
function pausedIndex(store, boundary) {
  let reached, resume, pending = true
  const paused = new Promise(resolve => { reached = resolve })
  const released = new Promise(resolve => { resume = resolve })
  const pause = async id => {
    if (id !== INDEX_ID || !pending) return
    pending = false
    reached()
    await released
  }
  const delayed = boundary === 'read' ? { ...store, read: async (id, options) => {
    const value = await store.read(id, options)
    await pause(id)
    return value
  } } : { ...store, append: async request => {
    await pause(request.id)
    return store.append(request)
  } }
  return { store: delayed, paused, resume }
}

test.each([
  ['read', false], ['append', false], ['read', true], ['append', true],
])('distinct D confirmations at index %s (existing=%s) retain every successful answer and replay without writes',
  async (boundary, existing) => {
    const { space, store } = await open(3)
    if (existing) await run(store, 'D3')
    const delay = pausedIndex(store, boundary)
    const overlapping = run(delay.store, 'D2', ['filed'])
    await delay.paused
    let first
    try { first = await run(store, 'D1') }
    finally { delay.resume() }
    const second = await overlapping
    expect(first).toMatchObject({ saved: [{ issueKey: 'SYN-101', revision: 1, replay: false }], refused: [] })
    expect(second).toMatchObject({ saved: [{ issueKey: 'SYN-102', revision: 1, replay: false }], refused: [] })
    const expected = existing ? ['SYN-101', 'SYN-102', 'SYN-103'] : ['SYN-101', 'SYN-102']
    const index = await store.read(INDEX_ID)
    expect(index.snapshot.entries).toHaveLength(expected.length)
    expect(new Set(index.snapshot.entries).size).toBe(expected.length)
    const view = await space.confirmationView(DAY1_LATER)
    expect(view.rows.map(row => row.issueKey)).toEqual(expected)
    expect(view.rows.slice(0, 2)).toMatchObject([
      { issueKey: 'SYN-101', labels: ['discovered'], labelWrite: 'pending' },
      { issueKey: 'SYN-102', labels: ['filed'], labelWrite: 'pending' },
    ])
    const before = space.storeHash()
    const replay = await run(store, 'D2', ['filed'])
    expect(replay.saved).toMatchObject([{ issueKey: 'SYN-102', revision: 1, replay: true }])
    expect(replay.labelWrites).toEqual(second.labelWrites)
    expect(space.storeHash()).toBe(before)
  })

test('index contention stops after three attempts with STALE_REVISION; explicit replay repairs visibility without revising the answer', async () => {
  const { space, store } = await open(4)
  let attempts = 0
  const winners = ['D1', 'D3', 'D4']
  const delayed = { ...store, append: async request => {
    if (request.id === INDEX_ID) {
      const itemNo = winners[attempts++]
      if (itemNo) expect(await run(store, itemNo)).toMatchObject({ saved: [{ replay: false }], refused: [] })
    }
    return store.append(request)
  } }
  await expect(run(delayed, 'D2', ['filed'])).rejects.toThrow('STALE_REVISION')
  expect(attempts).toBe(3)
  expect((await space.confirmationView(DAY1_LATER)).rows.map(row => row.issueKey)).toEqual(['SYN-101', 'SYN-103', 'SYN-104'])
  const repaired = await run(store, 'D2', ['filed'])
  expect(repaired).toMatchObject({ saved: [{ issueKey: 'SYN-102', revision: 1, replay: true }], refused: [] })
  const confirmation = await space.confirmation('SYN-102')
  expect(confirmation.history).toHaveLength(1)
  expect((await store.read(INDEX_ID)).snapshot.entries).toHaveLength(4)
  expect((await space.confirmationView(DAY1_LATER)).rows.map(row => row.issueKey)).toEqual(['SYN-101', 'SYN-102', 'SYN-103', 'SYN-104'])
  const before = space.storeHash()
  expect((await run(store, 'D2', ['filed'])).labelWrites).toEqual(repaired.labelWrites)
  expect(space.storeHash()).toBe(before)
})
