import { afterEach, expect, test } from 'vitest'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { confirm } from '../../lib/confirm/confirm.mjs'
import { B1, aiLabelConfirmSpace, candidate, packageOf } from './fixtures/ai-label-space.mjs'
import { DAY1, DAY1_BATCH, DAY1_LATER, answer, REPORTER, REVIEWER, SOURCE_REF } from './fixtures/confirm-space.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const input = labels => ({ now: DAY1_LATER, actor: REPORTER, reviewer: REVIEWER, sourceRef: SOURCE_REF,
  answers: [answer(B1, 'D1', { labels })] })
const run = (store, labels) => confirm(input(labels), { store, approvedReviewer: REVIEWER })

// Delay only real store I/O, once, after reading or just before the atomic append.
function pausedConfirmation(store, boundary) {
  let reached, resume, pending = true
  const paused = new Promise(resolve => { reached = resolve })
  const released = new Promise(resolve => { resume = resolve })
  const pause = async id => {
    if (!id.startsWith('qp-ailblconf-') || !pending) return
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

function expectBoundWrite(result, record, revision) {
  const confirmationId = `${record.id}:r${revision}`
  expect(result).toMatchObject({ refused: [], saved: [{ revision, confirmationId }], labelWrites: [{ confirmationId }] })
  const write = result.labelWrites[0]
  expect(write.sha256).toBe(digestValue({ issueKey: write.issueKey, addLabels: write.addLabels, confirmationId }))
  expect(record.history[revision - 1].snapshot.labelWrite).toEqual({ labels: write.addLabels, sha256: write.sha256 })
}

test.each([
  ['read', false], ['append', false], ['read', true], ['append', true],
])('T13-11 overlapping D corrections at %s (existing=%s) refuse stale writes and retry with the actual hash-bound revision',
  async (boundary, existing) => {
    const space = aiLabelConfirmSpace()
    spaces.push(space)
    await space.collectAiLabels(DAY1, packageOf([candidate()]))
    await space.batch(DAY1_BATCH)
    const store = createEvidenceStore({ fixtureRoot: space.store, collection: 'progress' })
    if (existing) await run(store, ['assisted'])
    const delay = pausedConfirmation(store, boundary)
    const overlapping = run(delay.store, ['filed'])
    await delay.paused
    let winner, accepted, before
    try {
      winner = await run(store, ['discovered'])
      accepted = await space.confirmation('SYN-101')
      before = space.storeHash()
    } finally { delay.resume() }
    const stale = await overlapping
    expectBoundWrite(winner, accepted, existing ? 2 : 1)
    expect(stale).toMatchObject({ exitCode: 0, saved: [], labelWrites: [],
      refused: [{ batchId: B1, itemNo: 'D1', issueKey: 'SYN-101', code: 'STALE_REVISION' }] })
    expect(space.storeHash()).toBe(before)

    const retried = await run(store, ['filed'])
    const corrected = await space.confirmation('SYN-101')
    expect(corrected.history).toHaveLength(accepted.history.length + 1)
    expect(corrected.history.slice(0, -1)).toEqual(accepted.history)
    expect(corrected.snapshot.labels).toEqual(['filed'])
    expectBoundWrite(retried, corrected, corrected.history.length)
    const savedBytes = space.storeHash()
    const replay = await run(store, ['filed'])
    expectBoundWrite(replay, corrected, corrected.history.length)
    expect(replay.saved[0].replay).toBe(true)
    expect(replay.labelWrites).toEqual(retried.labelWrites)
    expect(space.storeHash()).toBe(savedBytes)
  })
