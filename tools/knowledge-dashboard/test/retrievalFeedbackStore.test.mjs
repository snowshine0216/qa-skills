import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  canonicalRetrievalFeedbackRequest,
  normalizeRetrievalFeedback,
  selectedResultSnapshot,
} from '../lib/retrievalFeedbackModel.mjs'
import { createRetrievalFeedbackRequestStore } from '../lib/retrievalFeedbackRequestStore.mjs'
import { appendFeedback, readFeedback } from '../lib/feedbackStore.mjs'
import { createJourneyJournal } from '../lib/journeyJournal.mjs'

const roots = []
const freshRoot = () => { const root = mkdtempSync(join(tmpdir(), 'retrieval-feedback-')); roots.push(root); return root }
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

const result = {
  artifact_id: 'live:domain/history.md', digest: `sha256:${'a'.repeat(64)}`,
  score: 12, title: 'Web history', path: 'domain/history.md', category: 'domain',
  content: 'x'.repeat(260), matches: [{ field: 'title', tokens: ['web', 'history'], weight: 5, contribution: 10 }],
}
const request = (requestId = randomUUID(), note = 'Expected history first.') => ({
  request_id: requestId, query: ' web history ', limit: 5, rank: 1,
  result_id: result.artifact_id, result_digest: result.digest, reviewer: ' qa-owner ', note,
})

describe('retrieval feedback model', () => {
  it('accepts only the exact canonical request keys and validated trimmed fields', () => {
    expect(canonicalRetrievalFeedbackRequest(request())).toMatchObject({ query: 'web history', reviewer: 'qa-owner' })
    expect(() => canonicalRetrievalFeedbackRequest({ ...request(), extra: true })).toThrow(/unknown|exact/i)
    expect(() => canonicalRetrievalFeedbackRequest({ ...request(), request_id: 'not-a-uuid' })).toThrow(/UUID/i)
    expect(() => canonicalRetrievalFeedbackRequest({ ...request(), limit: 4 })).toThrow(/limit/i)
    expect(() => canonicalRetrievalFeedbackRequest({ ...request(), rank: 6 })).toThrow(/rank/i)
  })

  it('captures only the selected server result with a 240-character excerpt', () => {
    expect(selectedResultSnapshot(result, 1)).toEqual({
      rank: 1, score: 12, artifact_id: result.artifact_id, artifact_digest: result.digest,
      title: 'Web history', path: 'domain/history.md', category: 'domain', excerpt: 'x'.repeat(240),
      matches: [{ field: 'title', tokens: ['web', 'history'] }],
    })
  })

  it('normalizes valid v2 and legacy feedback, isolates malformed records, and orders ties by event ID', () => {
    const read = normalizeRetrievalFeedback([
      { schema_version: 1, event_id: 'feedback:legacy', created_at: '2026-08-07T00:00:00.000Z', query: 'q', reviewer: 'r', note: 'n', result_id: 'a', artifact_digest: result.digest },
      { schema_version: 2, action: 'feedback', event_id: 'feedback:b', request_id: randomUUID(), created_at: '2026-08-08T00:00:00.000Z', query: 'q', reviewer: 'r', note: 'n', selected_result: selectedResultSnapshot(result, 1) },
      { schema_version: 2, action: 'feedback', event_id: 'feedback:a', request_id: randomUUID(), created_at: '2026-08-08T00:00:00.000Z', query: 'q', reviewer: 'r', note: 'n', selected_result: selectedResultSnapshot(result, 1) },
      { schema_version: 2, action: 'approve', event_id: 'feedback:malformed', request_id: randomUUID(), created_at: '2026-08-08T00:00:00.000Z', query: 'q', reviewer: 'r', note: 'n', selected_result: { ...selectedResultSnapshot(result, 1), matches: [{ field: 7, tokens: 'not-an-array' }] } },
      { schema_version: 1, event_id: '', query: 'bad' },
    ])
    expect(read.entries.map(entry => entry.event_id)).toEqual(['feedback:b', 'feedback:a', 'feedback:legacy'])
    expect(read.entries.at(-1)).toMatchObject({ request_id: null, legacy: true, selected_result: null })
    expect(read.diagnostics).toEqual([
      expect.objectContaining({ source_id: '3', event_id: 'feedback:malformed', code: 'INVALID_RETRIEVAL_FEEDBACK' }),
      expect.objectContaining({ source_id: '4', event_id: null, code: 'INVALID_RETRIEVAL_FEEDBACK' }),
    ])
  })

  it('ignores unrelated shared-ledger events but diagnoses malformed Retrieval records', () => {
    const read = normalizeRetrievalFeedback([
      { schema_version: 1, event_id: 'feedback:approval', action: 'approve', artifact_id: 'artifact', artifact_digest: result.digest, reviewer: 'r', created_at: '2026-08-07T00:00:00.000Z' },
      { schema_version: 1, event_id: 'feedback:artifact', action: 'feedback', artifact_id: 'artifact', artifact_digest: result.digest, reviewer: 'r', note: 'ordinary artifact feedback', created_at: '2026-08-07T00:00:00.000Z' },
      { schema_version: 1, event_id: 'feedback:retrieval', action: 'feedback', artifact_id: result.artifact_id, artifact_digest: result.digest, query: 'history', result_id: result.artifact_id, reviewer: 'r', note: 'retrieval feedback', created_at: '2026-08-07T00:00:00.000Z' },
      { schema_version: 1, event_id: 'feedback:malformed-retrieval', action: 'feedback', artifact_id: result.artifact_id, artifact_digest: result.digest, query: ' ', result_id: result.artifact_id, reviewer: 'r', note: 'broken retrieval feedback', created_at: '2026-08-07T00:00:00.000Z' },
    ])
    expect(read.entries.map(entry => entry.event_id)).toEqual(['feedback:retrieval'])
    expect(read.diagnostics).toEqual([
      expect.objectContaining({ event_id: 'feedback:malformed-retrieval', code: 'INVALID_RETRIEVAL_FEEDBACK' }),
    ])
  })
})

describe('retrieval feedback request store', () => {
  it('recovers a crash after a complete claim without rerunning retrieval', async () => {
    const root = freshRoot(), calls = [], feedback = new Map(), activity = new Map()
    let fail = true
    const store = createRetrievalFeedbackRequestStore({
      root: join(root, 'requests'), now: () => '2026-08-07T00:00:00.000Z',
      retrieve: async input => { calls.push(input); return { results: [result] } },
      persistFeedback: async event => (feedback.set(event.event_id, event), feedback.get(event.event_id)),
      persistActivity: async event => (activity.set(event.event_id, event), activity.get(event.event_id)),
      afterClaimPersisted: async () => { if (fail) { fail = false; throw new Error('crash after claim') } },
    })
    const input = request()
    await expect(store.submit(input)).rejects.toThrow('crash after claim')
    const recovered = await store.submit(input)
    expect(recovered).toMatchObject({ disposition: 'existing', feedback: { created_at: '2026-08-07T00:00:00.000Z' } })
    expect(calls).toEqual([{ query: 'web history', limit: 5 }])
    expect([...feedback]).toHaveLength(1)
    expect([...activity]).toHaveLength(1)
  })

  it('claims the full immutable effect before either append and recovers without rerunning retrieval', async () => {
    const root = freshRoot(), seen = [], feedback = new Map(), activity = new Map()
    let fail = true
    const store = createRetrievalFeedbackRequestStore({
      root: join(root, 'requests'), now: () => '2026-08-07T00:00:00.000Z',
      retrieve: async input => { seen.push(input); return { results: [result] } },
      persistFeedback: async event => (feedback.set(event.event_id, event), feedback.get(event.event_id)),
      persistActivity: async event => (activity.set(event.event_id, event), activity.get(event.event_id)),
      afterFeedbackPersisted: async () => { if (fail) { fail = false; throw new Error('crash after feedback') } },
    })
    const input = request()
    await expect(store.submit(input)).rejects.toThrow('crash after feedback')
    const claim = JSON.parse(readFileSync(join(root, 'requests', `${input.request_id}.json`), 'utf8'))
    expect(claim).toMatchObject({
      created_at: '2026-08-07T00:00:00.000Z', feedback_event: { schema_version: 2 },
      activity_event: {
        schema_version: 1, event_id: `journey:retrieval-feedback:${input.request_id}`,
        created_at: '2026-08-07T00:00:00.000Z', type: 'retrieval.feedback', actor: 'qa-owner',
        artifact_id: result.artifact_id, artifact_digest: result.digest, evidence_refs: [`feedback:${input.request_id}`],
        application_state: 'not-applied', reason: input.note, run_id: null, attempt_id: null, review_status: null,
      },
    })
    const saved = await store.submit(input)
    expect(saved).toMatchObject({ disposition: 'existing', feedback: { event_id: `feedback:${input.request_id}` } })
    expect(seen).toHaveLength(1)
    expect([...feedback.keys()]).toEqual([`feedback:${input.request_id}`])
    expect([...activity.keys()]).toEqual([`journey:retrieval-feedback:${input.request_id}`])
    await expect(store.submit({ ...input, note: 'changed' })).rejects.toMatchObject({ code: 'REQUEST_ID_CONFLICT' })
  })

  it('marks effects complete only after real durable feedback and Activity appends, then skips completed effects on replay', async () => {
    const root = freshRoot(), calls = [], feedbackRoot = join(root, 'feedback'), journal = createJourneyJournal(join(root, 'journey'), { now: () => '2026-08-07T00:00:00.000Z' })
    let fail = true
    let currentResult = result
    const store = createRetrievalFeedbackRequestStore({
      root: join(root, 'requests'), now: () => '2026-08-07T00:00:00.000Z',
      retrieve: async input => { calls.push(input); return { results: [currentResult] } },
      persistFeedback: event => appendFeedback(feedbackRoot, event), persistActivity: journal.append,
      afterActivityPersisted: async () => { if (fail) { fail = false; throw new Error('crash after activity') } },
    })
    const input = request()
    await expect(store.submit(input)).rejects.toThrow('crash after activity')
    expect(await readFeedback(feedbackRoot)).toHaveLength(1)
    expect(await journal.read()).toHaveLength(1)
    const firstClaim = JSON.parse(readFileSync(join(root, 'requests', `${input.request_id}.json`), 'utf8'))
    expect(firstClaim.effects_complete).not.toBe(true)
    currentResult = { ...result, digest: `sha256:${'c'.repeat(64)}`, title: 'Changed after crash' }
    const recovered = await store.submit(input)
    expect(recovered.disposition).toBe('existing')
    expect(calls).toEqual([{ query: 'web history', limit: 5 }])
    expect(await readFeedback(feedbackRoot)).toHaveLength(1)
    expect(await journal.read()).toHaveLength(1)
    const completed = JSON.parse(readFileSync(join(root, 'requests', `${input.request_id}.json`), 'utf8'))
    expect(completed).toMatchObject({ effects_complete: true, created_at: firstClaim.created_at, selected_result: firstClaim.selected_result })
    expect(completed.selected_result.title).toBe('Web history')
    await store.submit(input)
    expect(await readFeedback(feedbackRoot)).toHaveLength(1)
    expect(await journal.read()).toHaveLength(1)
  })

  it('recovers Activity with the claimed timestamp and replays the complete persisted event', async () => {
    const root = freshRoot(), feedbackRoot = join(root, 'feedback')
    let recoveryClock = '2026-08-08T00:00:00.000Z'
    let fail = true
    const journal = createJourneyJournal(join(root, 'journey'), { now: () => recoveryClock })
    const store = createRetrievalFeedbackRequestStore({
      root: join(root, 'requests'), now: () => '2026-08-07T00:00:00.000Z',
      retrieve: async () => ({ results: [result] }), persistFeedback: event => appendFeedback(feedbackRoot, event), persistActivity: journal.append,
      afterFeedbackPersisted: async () => { if (fail) { fail = false; throw new Error('crash before Activity') } },
    })
    const input = request()
    await expect(store.submit(input)).rejects.toThrow('crash before Activity')
    recoveryClock = '2026-08-09T00:00:00.000Z'
    const recovered = await store.submit(input)
    const [persisted] = await journal.read()
    expect(persisted.created_at).toBe('2026-08-07T00:00:00.000Z')
    expect(recovered.activity_event).toEqual(persisted)
    expect((await store.submit(input)).activity_event).toEqual(persisted)
  })
})
