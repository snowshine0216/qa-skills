import { afterEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs'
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

  it('reclaims a same-host process-start mismatch but preserves a verifiably live owner', async () => {
    const root = freshRoot()
    const path = join(root, '.journal.lock')
    const staleOwner = {
      schema_version: 1, host: 'test-host', pid: 41, process_start: 'old-start',
      operation_id: randomUUID(), operation_type: 'journey.append', acquired_at: 't0',
    }
    writeFileSync(path, JSON.stringify(staleOwner))
    const journal = createJourneyJournal(root, {
      host: 'test-host', pid: 42, lockAttempts: 2,
      processAlive: () => true,
      processStart: async processId => processId === 41 ? 'new-start' : 'current-start',
    })

    await expect(journal.append(entry('reconciled'))).resolves.toMatchObject({ summary: 'reconciled' })

    const liveOwner = { ...staleOwner, process_start: 'new-start', operation_id: randomUUID() }
    writeFileSync(path, JSON.stringify(liveOwner))
    await expect(journal.append(entry('must wait'))).rejects.toThrow(/busy/i)
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(liveOwner)

    const remoteOwner = { ...liveOwner, host: 'remote-host', operation_id: randomUUID() }
    writeFileSync(path, JSON.stringify(remoteOwner))
    await expect(journal.append(entry('must not steal remote'))).rejects.toThrow(/busy/i)
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(remoteOwner)
  })

  it('recovers after the prior same-host journal lock owner is killed', async () => {
    const root = freshRoot()
    const script = [
      "const { execFileSync } = require('node:child_process')",
      "const { writeFileSync } = require('node:fs')",
      "const { hostname } = require('node:os')",
      "const { join } = require('node:path')",
      "const root = process.argv[1]",
      "const processStart = execFileSync('/bin/ps', ['-p', String(process.pid), '-o', 'lstart='], { encoding: 'utf8' }).trim()",
      "writeFileSync(join(root, '.journal.lock'), JSON.stringify({ schema_version: 1, host: hostname(), pid: process.pid, process_start: processStart, operation_id: 'child-operation', operation_type: 'journey.append', acquired_at: new Date().toISOString() }))",
      "process.stdout.write('ready\\n')",
      'setInterval(() => {}, 1000)',
    ].join(';')
    const child = spawn(process.execPath, ['-e', script, root], {
      stdio: ['ignore', 'pipe', 'pipe'], timeout: NODE_TIMEOUT_MS, killSignal: 'SIGKILL',
    })
    try {
      await once(child.stdout, 'data')
      child.kill('SIGKILL')
      await once(child, 'exit')

      const event = await createJourneyJournal(root).append(entry('after killed owner'))
      expect(event).toMatchObject({ summary: 'after killed owner' })
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    }
  })
})
