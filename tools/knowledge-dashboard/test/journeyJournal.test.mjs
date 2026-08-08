import { afterEach, describe, expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { appendFileSync, copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createJourneyJournal } from '../lib/journeyJournal.mjs'
import { rebuildReviewState } from '../lib/reviewStateProjection.mjs'

const roots = []
// Measured three-process barrier: 344ms; each 5s child bound leaves >14x headroom.
const KNOWLEDGE_DASHBOARD_CHILD_TIMEOUT_MS = 5_000
const holdJourneyMutex = join(import.meta.dirname, 'helpers', 'holdJourneyMutex.mjs')
const freshRoot = () => { const root = mkdtempSync(join(tmpdir(), 'journey-journal-')); roots.push(root); return root }
const waitForFile = path => expect.poll(() => existsSync(path)).toBe(true)
const spawnHolder = (root, paths, prefix, summary) => spawn(
  process.execPath, [holdJourneyMutex, root,
    paths[`${prefix}-attempting`], paths[`${prefix}-blocked`], paths[`${prefix}-acquired`],
    paths[`${prefix}-release`], paths[`${prefix}-written`], summary],
  { stdio: ['ignore', 'pipe', 'pipe'], timeout: KNOWLEDGE_DASHBOARD_CHILD_TIMEOUT_MS, killSignal: 'SIGKILL' },
)
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

const entry = (summary, extra = {}) => ({
  type: 'review.feedback', actor: 'qa-owner', summary, reason: `Feedback: ${summary}`,
  artifact_id: 'artifact:fixture', artifact_digest: `sha256:${'a'.repeat(64)}`, status: 'draft', ...extra,
})

describe('journey journal', () => {
  it('preflights a confined event file, recovers a torn tail, and rejects redirects or malformed committed rows', async () => {
    const tornRoot = freshRoot()
    const tornPath = join(tornRoot, 'events.jsonl')
    writeFileSync(tornPath, '{"partial":')
    await createJourneyJournal(tornRoot).preflight()
    expect(readFileSync(tornPath, 'utf8')).toBe('')

    const malformedRoot = freshRoot()
    writeFileSync(join(malformedRoot, 'events.jsonl'), '{"malformed":}\n')
    await expect(createJourneyJournal(malformedRoot).preflight()).rejects.toThrow(/committed|JSON/i)

    const redirectedRoot = freshRoot()
    const outside = join(freshRoot(), 'outside-events.jsonl')
    writeFileSync(outside, '')
    symlinkSync(outside, join(redirectedRoot, 'events.jsonl'))
    await expect(createJourneyJournal(redirectedRoot).preflight()).rejects.toThrow(/unsafe|redirect|symbolic/i)
    expect(readFileSync(outside, 'utf8')).toBe('')
  })

  it('rejects unsupported schema records before durable write', async () => {
    const root = freshRoot()
    const journal = createJourneyJournal(root)
    await expect(journal.append({ ...entry('unsupported'), schema_version: 3 })).rejects.toThrow('Unsupported')
    expect(await journal.read()).toEqual([])
  })

  it('reads, projects, and appends after production schema-v1 bytes without rewriting them', async () => {
    const root = freshRoot()
    const source = join(import.meta.dirname, 'fixtures', 'review-center', 'journal-v1-production.jsonl')
    const path = join(root, 'events.jsonl')
    copyFileSync(source, path)
    const original = readFileSync(path)
    const journal = createJourneyJournal(root, { now: () => '2026-08-08T00:00:00.000Z' })

    const legacyEvents = await journal.read()
    expect(legacyEvents).toMatchObject([{ schema_version: 1, event_id: 'journey:legacy-approved' }])
    await expect(rebuildReviewState({
      inventory: [{ artifact_id: 'proposal:legacy', digest: `sha256:${'a'.repeat(64)}`, status: 'needs-review' }],
      journal: legacyEvents,
    })).resolves.toMatchObject({ projection: [{ projected_status: 'needs-process' }] })
    await journal.append(entry('after upgrade'))

    expect(readFileSync(path).subarray(0, original.length)).toEqual(original)
    expect(await journal.read()).toHaveLength(2)
  })

  it('recovers one unterminated trailing record but rejects malformed committed records', async () => {
    const root = freshRoot()
    const journal = createJourneyJournal(root)
    await journal.append(entry('one'))
    const path = join(root, 'events.jsonl')
    appendFileSync(path, '{"partial":')

    expect(await journal.read()).toHaveLength(1)
    await journal.append(entry('two'))
    expect(await journal.read()).toHaveLength(2)
    expect(readFileSync(path, 'utf8')).not.toContain('{"partial":')

    const [firstLine, secondLine] = readFileSync(path, 'utf8').trimEnd().split('\n')
    writeFileSync(path, `${firstLine}\n{"malformed":}\n${secondLine}\n`)
    await expect(journal.read()).rejects.toThrow(/committed|JSON/i)
  })

  it('serializes concurrent events into one verifiable chain and filters projections', async () => {
    const journal = createJourneyJournal(freshRoot(), { now: () => '2026-08-04T00:00:00.000Z' })
    await Promise.all([journal.append(entry('one', { run_id: 'run-1' })), journal.append(entry('two', { artifact_id: 'artifact-2' }))])
    const all = await journal.read()
    expect(all).toHaveLength(2)
    expect(all[1].previous_hash).toBe(all[0].event_hash)
    expect(await journal.read({ run_id: 'run-1' })).toHaveLength(1)
    expect(await journal.read({ artifact_id: 'artifact-2' })).toHaveLength(1)
  })

  it('persists an explicitly supplied event timestamp instead of the journal clock', async () => {
    const journal = createJourneyJournal(freshRoot(), { now: () => '2026-08-09T00:00:00.000Z' })
    const saved = await journal.append(entry('claimed earlier', { created_at: '2026-08-07T00:00:00.000Z' }))
    expect(saved.created_at).toBe('2026-08-07T00:00:00.000Z')
  })

  it('deduplicates repeated preview evidence without growing the log', async () => {
    const journal = createJourneyJournal(freshRoot())
    const preview = entry('previewed', { type: 'artifact.previewed', artifact_id: 'a', artifact_digest: `sha256:${'a'.repeat(64)}` })
    const first = await journal.append(preview)
    const second = await journal.append(preview)
    expect(second).toMatchObject({ event_id: first.event_id, deduplicated: true })
    expect(await journal.read()).toHaveLength(1)
  })

  it('rejects a stable event ID reused with different feedback context', async () => {
    const journal = createJourneyJournal(freshRoot())
    const feedback = entry('feedback context', {
      event_id: 'journey:feedback:stable', type: 'artifact.feedback', reason: 'Useful evidence.',
      submission_status: 'draft', source_path: 'domain/a.md', query: 'first query',
      result_id: 'result:one', feedback_type: 'retrieval',
    })
    await journal.append(feedback)

    await expect(journal.append({ ...feedback, query: 'different query' })).rejects.toThrow('event ID conflict')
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

  it('atomically replaces a killed owner while a third process waits for the live replacement', async () => {
    const root = freshRoot()
    const pathNames = ['attempting', 'blocked', 'acquired', 'release', 'written']
    const paths = Object.fromEntries(['a', 'b', 'c'].flatMap(prefix => pathNames.map(name => [`${prefix}-${name}`, join(root, `${prefix}-${name}`)])))
    const ownerA = spawnHolder(root, paths, 'a', 'stale A')
    const children = [ownerA]
    try {
      await waitForFile(paths['a-acquired'])
      const ownerAExit = once(ownerA, 'exit')
      ownerA.kill('SIGKILL')
      await ownerAExit

      const ownerB = spawnHolder(root, paths, 'b', 'live B')
      children.push(ownerB)
      await waitForFile(paths['b-acquired'])
      const ownerC = spawnHolder(root, paths, 'c', 'waiting C')
      children.push(ownerC)
      await waitForFile(paths['c-attempting'])
      await waitForFile(paths['c-blocked'])
      expect(existsSync(paths['c-acquired'])).toBe(false)
      expect(existsSync(paths['c-written'])).toBe(false)

      const ownerBExit = once(ownerB, 'exit')
      writeFileSync(paths['b-release'], 'release\n')
      await ownerBExit
      await waitForFile(paths['c-acquired'])
      const ownerCExit = once(ownerC, 'exit')
      writeFileSync(paths['c-release'], 'release\n')
      await ownerCExit
      await waitForFile(paths['c-written'])

      const owners = [paths['a-acquired'], paths['b-acquired'], paths['c-acquired']].map(path => JSON.parse(readFileSync(path, 'utf8')))
      expect(owners).toEqual(owners.map(owner => expect.objectContaining({
        host: expect.any(String), pid: expect.any(Number), process_start: expect.any(String),
        operation_id: expect.any(String), operation_type: 'journey.append', acquired_at: expect.any(String),
      })))
      const events = await createJourneyJournal(root).read()
      expect(events.map(event => event.summary)).toEqual(['live B', 'waiting C'])
      expect(events[1].previous_hash).toBe(events[0].event_hash)
      const { DatabaseSync } = await import('node:sqlite')
      const database = new DatabaseSync(join(root, '.journey.mutex.sqlite'))
      try { expect(database.prepare('SELECT * FROM mutex_owner').all()).toEqual([]) } finally { database.close() }
    } finally {
      children.forEach(child => {
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
      })
    }
  })
})
