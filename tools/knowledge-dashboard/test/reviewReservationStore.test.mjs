import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createReviewReservationStore } from '../lib/reviewReservationStore.mjs'

const roots = []
const root = () => { const value = mkdtempSync(join(tmpdir(), 'review-reservation-')); roots.push(value); return value }
const deferred = () => {
  let resolve
  const promise = new Promise(value => { resolve = value })
  return { promise, resolve }
}
afterEach(() => roots.splice(0).forEach(path => rmSync(path, { recursive: true, force: true })))

describe('review reservation store', () => {
  it('deduplicates an identical request and rejects a different payload', async () => {
    const store = createReviewReservationStore({ root: root() })
    const input = { request_id: 'r-1', action: 'approve', comment: 'Looks correct.', expected_digest: 'sha256:one', expected_version: 2 }
    expect(await store.run('proposal:one', input, async ({ replay, save }) => { await save({ state: 'completed', event: { ok: true } }); return replay })).toBe(false)
    expect(await store.run('proposal:one', input, async ({ replay }) => replay)).toBe(true)
    await expect(store.run('proposal:one', { ...input, comment: 'Different.' }, async () => {})).rejects.toMatchObject({ code: 'REVIEW_REQUEST_CONFLICT' })
  })

  it('serializes an active duplicate request and conflicts a different payload after the held transaction', async () => {
    const store = createReviewReservationStore({ root: root() })
    const input = { request_id: 'r-held', action: 'approve', comment: 'Looks correct.', expected_digest: 'sha256:one', expected_version: 2 }
    const entered = deferred()
    const release = deferred()
    let duplicateEntered = false
    const first = store.run('proposal:one', input, async ({ save }) => {
      entered.resolve()
      await release.promise
      return save({ state: 'completed', event: { event_id: 'e-1' } })
    })
    await entered.promise
    const duplicate = store.run('proposal:one', input, async ({ replay }) => {
      duplicateEntered = true
      return replay
    })
    const conflicting = expect(
      store.run('proposal:one', { ...input, comment: 'Different decision.' }, async () => {}),
    ).rejects.toMatchObject({ code: 'REVIEW_REQUEST_CONFLICT' })
    await Promise.resolve()
    expect(duplicateEntered).toBe(false)
    release.resolve()
    await expect(first).resolves.toMatchObject({ state: 'completed' })
    await expect(duplicate).resolves.toBe(true)
    await conflicting
  })
})
