import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repairJournal } from '../lib/reviewJournalRepair.mjs'

describe('review journal repair', () => {
  it('quarantines a torn JSONL suffix and restores committed rows', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    await writeFile(journalPath, '{"event_id":"ok"}\n{"event_id":"torn"')
    const result = await repairJournal({ journalPath, quarantineRoot: join(root, 'quarantine') })
    expect(result.mode).toBe('quarantined-tail')
    expect(await readFile(result.quarantinePath, 'utf8')).toBe('{"event_id":"torn"')
    expect(await readFile(journalPath, 'utf8')).toBe('{"event_id":"ok"}\n')
  })

  it('fails closed for a malformed committed record', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    await writeFile(journalPath, '{bad}\n')
    await expect(repairJournal({ journalPath, quarantineRoot: join(root, 'quarantine') })).rejects.toThrow('failed closed')
  })
})
