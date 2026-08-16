import { open, mkdir, readFile, rename, stat, lstat, writeFile } from 'node:fs/promises'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { canonicalJson } from '../../lib/canonical-json.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import { appendJournalSegment } from '../../lib/journal/segment.mjs'

const now = () => '2026-08-13T00:00:00.000Z'
const fsync = async (handle) => handle.sync()
const fsDeps = (overrides = {}) => ({
  open, fsync, stat, lstat, rename, mkdir, readFile, writeFile, now, ...overrides,
})

describe('appendJournalSegment', () => {
  it('exclusive segment ownership', async () => {
    const root = await mkdtemp(join(tmpdir(), 'journal-exclusive-'))
    const path = join(root, 'commands.jsonl')
    await appendJournalSegment({ path, writerId: 'serve', event: { id: 1 }, deps: fsDeps() })
    await expect(appendJournalSegment({
      path, writerId: 'run-once', event: { id: 2 }, deps: fsDeps(),
    })).rejects.toThrow('Segment is owned by a different writer')
    const lines = (await readFile(path, 'utf8')).split('\n').filter(Boolean)
    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0]).writerId).toBe('serve')
  })

  it('one-object-per-line checksum/schema', async () => {
    const root = await mkdtemp(join(tmpdir(), 'journal-checksum-'))
    const path = join(root, 'lifecycle.jsonl')
    await appendJournalSegment({ path, writerId: 'serve', event: { type: 'enter' }, deps: fsDeps() })
    await appendJournalSegment({ path, writerId: 'serve', event: { type: 'exit' }, deps: fsDeps() })
    const text = await readFile(path, 'utf8')
    expect(text.endsWith('\n')).toBe(true)
    const lines = text.split('\n').filter(Boolean)
    expect(lines).toHaveLength(2)
    for (const line of lines) {
      expect(line.includes('\n')).toBe(false)
      const record = JSON.parse(line)
      expect(record.schemaVersion).toBe('customer-defect-triage/journal-segment/v1')
      const { checksum, ...unsigned } = record
      expect(checksum).toBe(sha256(canonicalJson(unsigned)))
    }
  })

  it('flush-before-success', async () => {
    const root = await mkdtemp(join(tmpdir(), 'journal-flush-'))
    const path = join(root, 'delivery.jsonl')
    let resolved = false
    let fsyncCalled = false
    const pending = appendJournalSegment({
      path, writerId: 'notify', event: { attempt: 1 },
      deps: fsDeps({
        fsync: async (handle) => {
          expect(resolved).toBe(false)
          fsyncCalled = true
          await handle.sync()
        },
      }),
    })
    await pending
    resolved = true
    expect(fsyncCalled).toBe(true)
    expect(await readFile(path, 'utf8')).toContain('"attempt":1')
  })
})
