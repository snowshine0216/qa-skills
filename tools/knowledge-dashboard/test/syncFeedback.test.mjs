import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendFeedback, readFeedback } from '../lib/feedbackStore.mjs'

const roots = []
const freshRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-state-'))
  roots.push(root)
  return root
}
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

describe('digest-bound feedback', () => {
  it('appends a hash-chained approval and feedback without publishing content', async () => {
    const root = freshRoot()
    const firstDigest = `sha256:${'a'.repeat(64)}`
    const changedDigest = `sha256:${'b'.repeat(64)}`
    const approval = await appendFeedback(root, {
      action: 'approve', artifact_id: 'artifact:1', artifact_digest: firstDigest, reviewer: 'local-operator',
    }, { now: '2026-08-03T00:00:00.000Z' })
    const feedback = await appendFeedback(root, {
      action: 'feedback', artifact_id: 'artifact:1', artifact_digest: firstDigest,
      reviewer: 'local-operator', note: 'Add the document product-object tag.',
    }, { now: '2026-08-03T00:01:00.000Z' })
    expect(feedback.previous_hash).toBe(approval.event_hash)
    expect(readFileSync(join(root, 'feedback-events.jsonl'), 'utf8').trim().split('\n')).toHaveLength(2)
    const events = await readFeedback(root, new Map([['artifact:1', changedDigest]]))
    expect(events.map(event => event.status)).toEqual(['stale', 'stale'])
    expect(events.every(event => !('published' in event))).toBe(true)
  })

  it('requires content for a feedback action', async () => {
    await expect(appendFeedback(freshRoot(), {
      action: 'feedback', artifact_id: 'a', artifact_digest: `sha256:${'a'.repeat(64)}`, reviewer: 'r', note: '  ',
    })).rejects.toThrow(/note is required/i)
  })

  it('preserves arbitrary retrieval query and result context in append-only feedback', async () => {
    const root = freshRoot()
    const event = await appendFeedback(root, {
      action: 'feedback', artifact_id: 'xf:error-dismiss', artifact_digest: `sha256:${'a'.repeat(64)}`,
      reviewer: 'operator', note: 'Expected session filtering first.', query: 'retry after session timeout', result_id: 'xf:error-dismiss',
    })
    expect(event).toMatchObject({ query: 'retry after session timeout', result_id: 'xf:error-dismiss', note: 'Expected session filtering first.' })
    expect((await readFeedback(root))[0]).toEqual(event)
  })

  it('rejects an artifact digest that is not a full SHA-256', async () => {
    await expect(appendFeedback(freshRoot(), {
      action: 'approve', artifact_id: 'a', artifact_digest: 'sha256:short', reviewer: 'r',
    })).rejects.toThrow(/SHA-256/i)
  })

  it('serializes concurrent appends into one unbroken previous-hash chain', async () => {
    const root = freshRoot()
    const digest = `sha256:${'c'.repeat(64)}`
    await Promise.all(['one', 'two'].map(note => appendFeedback(root, {
      action: 'feedback', artifact_id: 'artifact:1', artifact_digest: digest, reviewer: 'r', note,
    })))
    const events = await readFeedback(root)
    expect(events).toHaveLength(2)
    expect(events[1].previous_hash).toBe(events[0].event_hash)
  })

  it('rejects a tampered previous-hash chain on read', async () => {
    const root = freshRoot()
    const digest = `sha256:${'d'.repeat(64)}`
    await appendFeedback(root, { action: 'approve', artifact_id: 'a', artifact_digest: digest, reviewer: 'r' })
    await appendFeedback(root, { action: 'feedback', artifact_id: 'a', artifact_digest: digest, reviewer: 'r', note: 'note' })
    const path = join(root, 'feedback-events.jsonl')
    const rows = readFileSync(path, 'utf8').trim().split('\n').map(JSON.parse)
    rows[1].previous_hash = null
    writeFileSync(path, `${rows.map(JSON.stringify).join('\n')}\n`)
    await expect(readFeedback(root)).rejects.toThrow(/hash chain/i)
  })
})
