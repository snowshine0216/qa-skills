import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { createEventStore } from '../../lib/campaign/eventStore.mjs'
import { frameJournalEvent } from '../../lib/campaign/journalRecord.mjs'

const identity = { case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 }
const started = { event_id: 'start', type: 'attempt_started', identity }
const durableBytes = async root => Promise.all(['events.jsonl', 'campaign-state.json'].map(async name => readFile(join(root, name), 'utf8')))
const appendRaw = (path, value) => writeFile(path, value, { flag: 'a' })

describe('event store', () => {
  it('appends immutable events and atomically writes a replayed projection with drift reporting', async () => {
    const writes = []
    const files = new Map([['/out/events.jsonl', '']])
    const fs = {
      readFile: async path => files.get(path) ?? '', appendFile: async (path, value) => files.set(path, `${files.get(path) ?? ''}${value}`),
      writeFile: async (path, value) => { writes.push(path); files.set(path, value) }, rename: async (from, to) => files.set(to, files.get(from)), open: async () => ({ close: async () => {} }), unlink: async () => {},
    }
    const store = createEventStore({ fs, root: '/out', now: () => '2026-08-09T00:00:00.000Z', withProjectionLock: async work => work() })
    await store.append({ event_id: 'a', type: 'attempt_started', identity: { case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 } })
    expect(await store.replay()).toMatchObject({ attempts: { 'BCVE-6124/cutoff_clean/1/1': { status: 'qpo_running' } } })
    expect(writes.some(path => path.includes('.tmp'))).toBe(true)
    expect(await store.drift({ attempts: {} })).toEqual(expect.objectContaining({ drift: true }))
  })

  it('serializes append, replay, and projection publication as one transaction', async () => {
    const files = new Map([['/out/events.jsonl', '']])
    let active = 0
    let lockCalls = 0
    let queued = Promise.resolve()
    const fs = {
      readFile: async path => files.get(path) ?? '', appendFile: async (path, value) => files.set(path, `${files.get(path) ?? ''}${value}`),
      writeFile: async (path, value) => files.set(path, value), rename: async (from, to) => files.set(to, files.get(from)), open: async () => ({ close: async () => {} }),
    }
    const store = createEventStore({ fs, root: '/out', now: () => '2026-08-09T00:00:00.000Z', withProjectionLock: work => { lockCalls += 1; const next = queued.then(async () => { expect(active).toBe(0); active += 1; try { return await work() } finally { active -= 1 } }); queued = next.catch(() => {}); return next } })
    await Promise.all([
      store.append({ event_id: 'a', type: 'attempt_started', identity: { case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 } }),
      store.append({ event_id: 'b', type: 'attempt_started', identity: { case_id: 'BCFR-4963', lane: 'cutoff_clean', trial: 1, attempt: 1 } }),
    ])
    expect(lockCalls).toBe(2)
    expect(JSON.parse(files.get('/out/campaign-state.json')).attempts).toHaveProperty('BCFR-4963/cutoff_clean/1/1')
  })

  it('serializes two separate attempt processes through one campaign-global filesystem lock', async () => {
    const root = await mkdtemp(join(tmpdir(), 'campaign-event-processes-'))
    const helper = fileURLToPath(new URL('../fixtures/campaign/appendEventProcess.mjs', import.meta.url))
    await mkdir(root, { recursive: true }); await writeFile(join(root, 'events.jsonl'), '')
    const run = caseId => new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [helper, root, caseId], { stdio: 'pipe', timeout: NODE_TIMEOUT_MS })
      let stderr = ''; child.stderr.on('data', bytes => { stderr += bytes })
      child.on('error', reject); child.on('exit', code => code === 0 ? resolve() : reject(new Error(stderr)))
    })
    try {
      await Promise.all([run('BCVE-6124'), run('BCFR-4963')])
      const events = (await readFile(join(root, 'events.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse)
      const projection = JSON.parse(await readFile(join(root, 'campaign-state.json'), 'utf8'))
      expect(events).toHaveLength(2)
      expect(Object.keys(projection.attempts).toSorted()).toEqual(['BCFR-4963/cutoff_clean/1/1', 'BCVE-6124/cutoff_clean/1/1'])
    } finally { await rm(root, { recursive: true, force: true }) }
  }, 45_000)

  it('rejects a duplicate start without changing journal or projection bytes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'campaign-event-duplicate-'))
    const fs = await import('node:fs/promises')
    const store = createEventStore({ fs, root, now: () => '2026-08-09T00:00:00.000Z', withProjectionLock: async work => work(), uniqueToken: () => 'test' })
    try {
      await writeFile(join(root, 'events.jsonl'), '')
      await store.append(started)
      const before = await durableBytes(root)
      await expect(store.append({ ...started, event_id: 'duplicate-start' })).rejects.toThrow('already exists')
      expect(await durableBytes(root)).toEqual(before)
      await expect(store.replay()).resolves.toMatchObject({ attempts: { 'BCVE-6124/cutoff_clean/1/1': { stage: 'qpo_running' } } })
    } finally { await rm(root, { recursive: true, force: true }) }
  })

  it('returns the existing projection for an exact duplicate event id without rewriting bytes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'campaign-event-idempotent-'))
    const fs = await import('node:fs/promises')
    const store = createEventStore({ fs, root, now: () => '2026-08-09T00:00:00.000Z', withProjectionLock: async work => work(), uniqueToken: () => 'same' })
    try {
      await writeFile(join(root, 'events.jsonl'), '')
      const first = await store.append(started)
      const before = await durableBytes(root)
      await expect(store.append(started)).resolves.toEqual(first)
      expect(await durableBytes(root)).toEqual(before)
    } finally { await rm(root, { recursive: true, force: true }) }
  })

  it('repairs only a final non-newline fragment and rejects complete corrupt records', async () => {
    const root = await mkdtemp(join(tmpdir(), 'campaign-event-recovery-'))
    const fs = await import('node:fs/promises')
    const store = createEventStore({ fs, root, now: () => '2026-08-09T00:00:00.000Z', withProjectionLock: async work => work(), uniqueToken: () => 'recovery' })
    try {
      await writeFile(join(root, 'events.jsonl'), '')
      const validProjection = await store.append(started)
      const eventsPath = join(root, 'events.jsonl')
      await appendRaw(eventsPath, '{"partial":')
      await expect(store.replay()).resolves.toEqual(validProjection)
      await appendRaw(eventsPath, '{"complete":"corrupt"}\n')
      await expect(store.replay()).rejects.toThrow('complete journal record is corrupt')
    } finally { await rm(root, { recursive: true, force: true }) }
  })

  it('rejects complete blank journal records as corruption', async () => {
    const root = await mkdtemp(join(tmpdir(), 'campaign-event-blank-'))
    const fs = await import('node:fs/promises')
    const store = createEventStore({ fs, root, now: () => '2026-08-09T00:00:00.000Z', withProjectionLock: async work => work() })
    try {
      await writeFile(join(root, 'events.jsonl'), `${frameJournalEvent(started)}\n`)
      await expect(store.replay()).rejects.toThrow('complete journal record is corrupt')
    } finally { await rm(root, { recursive: true, force: true }) }
  })

  it('repairs replay tails while holding the campaign projection lock', async () => {
    const root = await mkdtemp(join(tmpdir(), 'campaign-event-replay-lock-'))
    const realFs = await import('node:fs/promises')
    let locked = false
    const mutations = []
    const fs = {
      readFile: realFs.readFile, appendFile: realFs.appendFile, writeFile: realFs.writeFile, rename: realFs.rename, open: realFs.open,
      copyFile: async (...args) => { mutations.push(locked); return realFs.copyFile(...args) },
      truncate: async (...args) => { mutations.push(locked); return realFs.truncate(...args) },
    }
    const store = createEventStore({ fs, root, now: () => '2026-08-09T00:00:00.000Z', uniqueToken: () => 'locked', withProjectionLock: async work => { locked = true; try { return await work() } finally { locked = false } } })
    try {
      await writeFile(join(root, 'events.jsonl'), `${frameJournalEvent(started)}{"partial":`)
      await store.replay()
      expect(mutations).toEqual([true, true])
    } finally { await rm(root, { recursive: true, force: true }) }
  })

  it('catches the production break where qpo_bound is projected before journal and projection durability barriers', async () => {
    const files = new Map([['/out/events.jsonl', '']])
    const barriers = []
    const fs = {
      readFile: async path => files.get(path) ?? '', appendFile: async (path, value) => files.set(path, `${files.get(path) ?? ''}${value}`),
      writeFile: async (path, value) => files.set(path, value), rename: async (from, to) => files.set(to, files.get(from)),
      open: async path => ({ sync: async () => barriers.push(`sync:${path}`), close: async () => {} }),
      syncDirectory: async path => barriers.push(`dir:${path}`),
    }
    const store = createEventStore({ fs, root: '/out', now: () => '2026-08-09T00:00:00.000Z', withProjectionLock: async work => work() })
    await store.append(started)
    await store.append({ event_id: 'bound', type: 'qpo_bound', identity, binding_digest: 'a'.repeat(64) })
    expect(barriers).toEqual(expect.arrayContaining(['sync:/out/events.jsonl', 'dir:/out']))
    expect(barriers.some(value => /^sync:\/out\/campaign-state\.json\..+\.tmp$/.test(value))).toBe(true)
  })

  it('deduplicates identical durable event IDs and rejects conflicting reuse on replay', async () => {
    const root = await mkdtemp(join(tmpdir(), 'campaign-event-replay-ids-'))
    const fs = await import('node:fs/promises')
    const store = createEventStore({ fs, root, now: () => '2026-08-09T00:00:00.000Z', withProjectionLock: async work => work() })
    const eventsPath = join(root, 'events.jsonl')
    try {
      await writeFile(eventsPath, `${frameJournalEvent({ ...started, at: '2026-08-09T00:00:00.000Z' })}${frameJournalEvent({ ...started, at: '2026-08-09T00:00:00.000Z' })}`)
      await expect(store.replay()).resolves.toMatchObject({ attempts: { 'BCVE-6124/cutoff_clean/1/1': { stage: 'qpo_running' } } })
      await appendRaw(eventsPath, frameJournalEvent({ ...started, at: '2026-08-09T00:00:00.000Z', reason: 'conflict' }))
      await expect(store.replay()).rejects.toThrow('event_id start is already used with different content')
    } finally { await rm(root, { recursive: true, force: true }) }
  })

  it('does not repair a torn tail when candidate projection rejects', async () => {
    const root = await mkdtemp(join(tmpdir(), 'campaign-event-rejected-tail-'))
    const fs = await import('node:fs/promises')
    const store = createEventStore({ fs, root, now: () => '2026-08-09T00:00:00.000Z', withProjectionLock: async work => work(), uniqueToken: () => 'rejected' })
    const eventsPath = join(root, 'events.jsonl')
    try {
      await writeFile(eventsPath, frameJournalEvent({ ...started, at: '2026-08-09T00:00:00.000Z' }))
      await appendRaw(eventsPath, '{"partial":')
      const before = await readFile(eventsPath, 'utf8')
      await expect(store.append({ ...started, event_id: 'duplicate-start' })).rejects.toThrow('already exists')
      expect(await readFile(eventsPath, 'utf8')).toEqual(before)
    } finally { await rm(root, { recursive: true, force: true }) }
  })
})
