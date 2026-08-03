import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSyncRunRegistry } from '../lib/syncRunRegistry.mjs'
import { appendFeedback, readFeedback } from '../lib/feedbackStore.mjs'

const roots = []
const freshRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-state-'))
  roots.push(root)
  return root
}
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

describe('configured sync registry', () => {
  it('starts one configured release, persists monotonic progress, and rejects duplicates', async () => {
    let releaseRun
    const adapter = vi.fn(async ({ update }) => {
      releaseRun = (async () => {
        await update({ stage: 'mirror', percent: 30, completed: 5, total: 17 })
        await update({ stage: 'index', percent: 90, completed: 17, total: 17 })
        return { status: 'complete', percent: 100, completed: 17, total: 17, blockers: [] }
      })()
      return releaseRun
    })
    const registry = await createSyncRunRegistry({
      stateRoot: freshRoot(), configured: [{ source_id: 'cqt-feature-qa', release: '26.08' }], adapter,
    })
    const started = await registry.start({ source_id: 'cqt-feature-qa', release: '26.08' })
    await expect(registry.start({ source_id: 'cqt-feature-qa', release: '26.08' })).rejects.toThrow(/active sync/i)
    await releaseRun
    await vi.waitUntil(async () => (await registry.get(started.run_id)).status === 'complete')
    const finished = await registry.get(started.run_id)
    expect(finished.progress_history.map(item => item.percent)).toEqual([0, 30, 90, 100])
    expect(finished.status).toBe('complete')
    expect(adapter).toHaveBeenCalledTimes(1)
  })

  it('rejects unconfigured releases', async () => {
    const registry = await createSyncRunRegistry({ stateRoot: freshRoot(), configured: [], adapter: vi.fn() })
    await expect(registry.start({ source_id: 'other', release: '99.99' })).rejects.toThrow(/configured/i)
  })

  it('marks a persisted active run interrupted and resumes the same durable run ID', async () => {
    const root = freshRoot()
    mkdirSync(root, { recursive: true })
    writeFileSync(join(root, 'run-1.json'), JSON.stringify({
      run_id: 'run-1', source_id: 'cqt-feature-qa', release: '26.08', status: 'running',
      stage: 'page-mirror', percent: 30, completed: 5, total: 17,
      created_at: '2026-08-03T00:00:00.000Z', updated_at: '2026-08-03T00:00:01.000Z', progress_history: [],
    }))
    const registry = await createSyncRunRegistry({
      stateRoot: root,
      configured: [{ source_id: 'cqt-feature-qa', release: '26.08' }],
      adapter: async () => ({ status: 'complete', stage: 'complete', percent: 100, completed: 17, total: 17 }),
    })
    expect((await registry.get('run-1')).status).toBe('interrupted')
    expect((await registry.resume('run-1')).run_id).toBe('run-1')
    await vi.waitUntil(async () => (await registry.get('run-1')).status === 'complete')
  })
})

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
