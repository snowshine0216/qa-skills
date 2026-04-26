import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, readFileSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendStartEvent, appendEndEvent, appendEvent, readEvents } from '../lib/eventsLogger.mjs'

describe('eventsLogger', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-events-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('appendStartEvent creates events.jsonl with one line', async () => {
    await appendStartEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
    const raw = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
    expect(raw.trim().split('\n')).toHaveLength(1)
    const event = JSON.parse(raw.trim().split('\n')[0])
    expect(event).toEqual({ kind: 'start', stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
  })

  it('appendEndEvent appends after start', async () => {
    await appendStartEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
    await appendEndEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:01.500Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(2)
    expect(events.map(e => e.kind)).toEqual(['start', 'end'])
  })

  it('is idempotent — duplicate (stage, attempt, kind) is skipped', async () => {
    await appendStartEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
    await appendStartEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:05.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0].timestamp).toBe('2026-04-25T08:00:00.000Z')
  })

  it('appendEndEvent is idempotent — duplicate end event keeps first timestamp', async () => {
    await appendStartEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
    await appendEndEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:01.000Z' })
    await appendEndEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:10.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(2)
    expect(events[1].kind).toBe('end')
    expect(events[1].timestamp).toBe('2026-04-25T08:00:01.000Z')
  })

  it('allows distinct attempts for the same stage', async () => {
    await appendStartEvent(runDir, { stage: 'review', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
    await appendEndEvent(runDir, { stage: 'review', attempt: 1, timestamp: '2026-04-25T08:00:05.000Z' })
    await appendStartEvent(runDir, { stage: 'review', attempt: 2, timestamp: '2026-04-25T08:01:00.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(3)
  })

  it('readEvents returns [] when events.jsonl is missing', async () => {
    const events = await readEvents(runDir)
    expect(events).toEqual([])
  })

  it('readEvents re-throws non-ENOENT errors (e.g. EISDIR)', async () => {
    // Place a directory where the file should be to trigger EISDIR
    mkdirSync(join(runDir, 'events.jsonl'))
    await expect(readEvents(runDir)).rejects.toThrow()
  })

  it('readEvents skips malformed lines (defensive)', async () => {
    await appendStartEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
    const path = join(runDir, 'events.jsonl')
    const raw = readFileSync(path, 'utf8')
    writeFileSync(path, raw + 'not-json\n', 'utf8')
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
  })
})

describe('eventsLogger — D3-pre id-keyed idempotency', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-events-d3-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('two events with same kind+stage+attempt but different id both append', async () => {
    await appendEvent(runDir, { kind: 'scenario_start', stage: 'execution', attempt: 1, id: 'scenario-01', timestamp: '2026-04-26T00:00:00.000Z' })
    await appendEvent(runDir, { kind: 'scenario_start', stage: 'execution', attempt: 1, id: 'scenario-02', timestamp: '2026-04-26T00:00:01.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(2)
    expect(events.map(e => e.id)).toEqual(['scenario-01', 'scenario-02'])
  })

  it('events with same kind+stage+attempt+id deduplicate', async () => {
    await appendEvent(runDir, { kind: 'progress', stage: 'execution', attempt: 1, id: '1', timestamp: '2026-04-26T00:00:00.000Z' })
    await appendEvent(runDir, { kind: 'progress', stage: 'execution', attempt: 1, id: '1', timestamp: '2026-04-26T00:00:59.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0].timestamp).toBe('2026-04-26T00:00:00.000Z')
  })

  it('events with absent id preserve legacy keying (start::execution::1 still dedupes)', async () => {
    await appendStartEvent(runDir, { stage: 'execution', attempt: 1, timestamp: '2026-04-26T00:00:00.000Z' })
    await appendStartEvent(runDir, { stage: 'execution', attempt: 1, timestamp: '2026-04-26T00:00:59.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
  })
})
