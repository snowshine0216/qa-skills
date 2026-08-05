import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createFeedbackRequestStore } from '../lib/feedbackRequestStore.mjs'
import { appendFeedback, readFeedback } from '../lib/feedbackStore.mjs'
import { createJourneyJournal } from '../lib/journeyJournal.mjs'

const roots = []
const freshRoot = () => { const root = mkdtempSync(join(tmpdir(), 'feedback-request-')); roots.push(root); return root }
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

const payload = (requestId = randomUUID(), note = 'Explain why this is useful.') => ({
  request_id: requestId, artifact_id: 'draft-article', artifact_digest: `sha256:${'a'.repeat(64)}`,
  reviewer: 'qa-owner', note,
})

const createStore = (root, options = {}) => {
  const feedbackRoot = join(root, 'feedback')
  const journal = createJourneyJournal(join(root, 'journal'), { now: () => '2026-08-05T00:00:01.000Z' })
  const store = createFeedbackRequestStore({
    root: join(feedbackRoot, 'requests'),
    persistFeedback: input => appendFeedback(feedbackRoot, input, { now: '2026-08-05T00:00:00.000Z' }),
    persistActivity: journal.append,
    ...options,
  })
  return { feedbackRoot, journal, store }
}

describe('feedback request store', () => {
  it('rejects a non-UUID request before creating a claim or effects', async () => {
    const root = freshRoot()
    const { feedbackRoot, journal, store } = createStore(root)

    await expect(store.submit(payload('not-a-uuid'))).rejects.toThrow(/UUID/i)
    expect(await readFeedback(feedbackRoot)).toEqual([])
    expect(await journal.read()).toEqual([])
    expect(() => readdirSync(join(feedbackRoot, 'requests'))).toThrow()
  })

  it('retries after feedback persistence with one feedback and one stable Activity event', async () => {
    const root = freshRoot()
    let failOnce = true
    const { feedbackRoot, journal, store } = createStore(root, {
      afterFeedbackPersisted: async () => {
        if (!failOnce) return
        failOnce = false
        throw new Error('injected after feedback persistence')
      },
    })
    const request = payload()

    await expect(store.submit(request)).rejects.toThrow('injected after feedback persistence')
    expect(await readFeedback(feedbackRoot)).toHaveLength(1)
    expect(await journal.read()).toHaveLength(0)
    const claimPath = join(feedbackRoot, 'requests', `${request.request_id}.json`)
    const claimBytes = readFileSync(claimPath)
    const journalRoot = join(root, 'journal')
    mkdirSync(journalRoot, { recursive: true })
    writeFileSync(join(journalRoot, '.journal.lock'), JSON.stringify({
      schema_version: 1, host: hostname(), pid: 2_147_483_647,
      process_start: 'killed-process', operation_id: randomUUID(),
      operation_type: 'journey.append', acquired_at: '2026-08-05T00:00:00.000Z',
    }))

    const retried = await store.submit(request)
    expect(retried).toMatchObject({
      event: { event_id: `feedback:${request.request_id}` },
      activity_event: { event_id: `journey:feedback:${request.request_id}` },
    })
    expect(await readFeedback(feedbackRoot)).toHaveLength(1)
    expect(await journal.read()).toEqual([
      expect.objectContaining({
        event_id: `journey:feedback:${request.request_id}`,
        type: 'artifact.feedback', evidence_refs: [`feedback:${request.request_id}`],
      }),
    ])
    expect(readFileSync(claimPath)).toEqual(claimBytes)
  })

  it('serializes identical races and rejects a different payload for the claimed UUID', async () => {
    const root = freshRoot()
    const { feedbackRoot, journal, store } = createStore(root)
    const request = payload()

    const results = await Promise.all([store.submit(request), store.submit({ ...request })])
    expect(results.map(result => result.deduplicated).sort()).toEqual([false, true])
    expect(new Set(results.map(result => result.event.event_id))).toEqual(new Set([`feedback:${request.request_id}`]))
    expect(new Set(results.map(result => result.activity_event.event_id))).toEqual(new Set([`journey:feedback:${request.request_id}`]))
    expect(await readFeedback(feedbackRoot)).toHaveLength(1)
    expect(await journal.read()).toHaveLength(1)
    expect(readdirSync(join(feedbackRoot, 'requests'))).toEqual([`${request.request_id}.json`])

    await expect(store.submit({ ...request, note: 'A conflicting note.' })).rejects.toThrow(/conflict/i)
    expect(await readFeedback(feedbackRoot)).toHaveLength(1)
    expect(await journal.read()).toHaveLength(1)
  })
})
