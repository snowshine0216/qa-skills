import { afterEach, describe, expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createJourneyJournal } from '../lib/journeyJournal.mjs'

const roots = []
// Measured three-process barrier: 344ms; each 5s child bound leaves >14x headroom.
const KNOWLEDGE_DASHBOARD_CHILD_TIMEOUT_MS = 5_000
const holdJourneyMutex = join(import.meta.dirname, 'helpers', 'holdJourneyMutex.mjs')
const freshRoot = () => { const root = mkdtempSync(join(tmpdir(), 'journey-journal-')); roots.push(root); return root }
const waitForFile = path => expect.poll(() => existsSync(path)).toBe(true)
const spawnHolder = (root, ready, release, summary) => spawn(
  process.execPath, [holdJourneyMutex, root, ready, release, summary],
  { stdio: ['ignore', 'pipe', 'pipe'], timeout: KNOWLEDGE_DASHBOARD_CHILD_TIMEOUT_MS, killSignal: 'SIGKILL' },
)
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

const entry = (summary, extra = {}) => ({ type: 'review.feedback', actor: 'qa-owner', summary, ...extra })

describe('journey journal', () => {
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

  it('atomically replaces a killed owner while a third process waits for the live replacement', async () => {
    const root = freshRoot()
    const paths = Object.fromEntries(['a-ready', 'a-release', 'b-ready', 'b-release', 'c-ready', 'c-release'].map(name => [name, join(root, name)]))
    const ownerA = spawnHolder(root, paths['a-ready'], paths['a-release'], 'stale A')
    const children = [ownerA]
    try {
      await waitForFile(paths['a-ready'])
      const ownerAExit = once(ownerA, 'exit')
      ownerA.kill('SIGKILL')
      await ownerAExit

      const ownerB = spawnHolder(root, paths['b-ready'], paths['b-release'], 'live B')
      children.push(ownerB)
      await waitForFile(paths['b-ready'])
      const ownerC = spawnHolder(root, paths['c-ready'], paths['c-release'], 'waiting C')
      children.push(ownerC)
      await new Promise(resolve => setTimeout(resolve, 150))
      expect(existsSync(paths['c-ready'])).toBe(false)

      const ownerBExit = once(ownerB, 'exit')
      writeFileSync(paths['b-release'], 'release\n')
      await ownerBExit
      await waitForFile(paths['c-ready'])
      const ownerCExit = once(ownerC, 'exit')
      writeFileSync(paths['c-release'], 'release\n')
      await ownerCExit

      const owners = [paths['a-ready'], paths['b-ready'], paths['c-ready']].map(path => JSON.parse(readFileSync(path, 'utf8')))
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
