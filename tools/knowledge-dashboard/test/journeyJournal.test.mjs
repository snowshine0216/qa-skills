import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createJourneyJournal } from '../lib/journeyJournal.mjs'

const roots = []
const freshRoot = () => { const root = mkdtempSync(join(tmpdir(), 'journey-journal-')); roots.push(root); return root }
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

const entry = (summary, extra = {}) => ({ type: 'review.feedback', actor: 'qa-owner', summary, ...extra })

describe('journey journal', () => {
  it('serializes concurrent events into one verifiable chain and filters projections', async () => {
    const journal = createJourneyJournal(freshRoot(), { now: () => '2026-08-04T00:00:00.000Z' })
    await Promise.all([journal.append(entry('one', { run_id: 'run-1' })), journal.append(entry('two', { artifact_id: 'artifact-2' }))])
    const all = await journal.read()
    expect(all).toHaveLength(2)
    expect(all[1].previous_hash).toBe(all[0].event_hash)
    expect(await journal.read({ run_id: 'run-1' })).toHaveLength(1)
    expect(await journal.read({ artifact_id: 'artifact-2' })).toHaveLength(1)
  })

  it('deduplicates repeated preview evidence without growing the log', async () => {
    const journal = createJourneyJournal(freshRoot())
    const preview = entry('previewed', { type: 'artifact.previewed', artifact_id: 'a', artifact_digest: `sha256:${'a'.repeat(64)}` })
    const first = await journal.append(preview)
    const second = await journal.append(preview)
    expect(second).toMatchObject({ event_id: first.event_id, deduplicated: true })
    expect(await journal.read()).toHaveLength(1)
  })

  it('refuses reads and appends after hash-chain corruption', async () => {
    const root = freshRoot(), journal = createJourneyJournal(root)
    await journal.append(entry('one'))
    const path = join(root, 'events.jsonl')
    const event = JSON.parse(readFileSync(path, 'utf8'))
    writeFileSync(path, `${JSON.stringify({ ...event, summary: 'tampered' })}\n`)
    await expect(journal.read()).rejects.toThrow(/hash chain/i)
    await expect(journal.append(entry('two'))).rejects.toThrow(/hash chain/i)
  })
})
