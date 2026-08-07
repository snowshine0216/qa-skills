import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createReviewReservationStore } from '../lib/reviewReservationStore.mjs'

const roots = []
const root = () => { const value = mkdtempSync(join(tmpdir(), 'review-reservation-')); roots.push(value); return value }
afterEach(() => roots.splice(0).forEach(path => rmSync(path, { recursive: true, force: true })))

describe('review reservation store', () => {
  it('deduplicates an identical request and rejects a different payload', async () => {
    const store = createReviewReservationStore({ root: root() })
    const input = { request_id: 'r-1', action: 'approve', comment: 'Looks correct.', expected_digest: 'sha256:one', expected_version: 2 }
    expect(await store.run('proposal:one', input, async ({ replay, save }) => { await save({ state: 'completed', event: { ok: true } }); return replay })).toBe(false)
    expect(await store.run('proposal:one', input, async ({ replay }) => replay)).toBe(true)
    await expect(store.run('proposal:one', { ...input, comment: 'Different.' }, async () => {})).rejects.toMatchObject({ code: 'REVIEW_REQUEST_CONFLICT' })
  })
})
