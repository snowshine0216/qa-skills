import { appendFile, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repairJournal } from '../lib/reviewJournalRepair.mjs'
import { createJourneyJournal } from '../lib/journeyJournal.mjs'

describe('review journal repair', () => {
  it('quarantines a torn JSONL suffix and restores committed rows', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    await createJourneyJournal(root).append({ type: 'feedback.created', actor: 'test', summary: 'ok' })
    await appendFile(journalPath, '{"event_id":"torn"')
    const result = await repairJournal({ journalPath, quarantineRoot: join(root, 'quarantine'), now: () => 1 })
    expect(result.mode).toBe('quarantined-tail')
    expect(await readFile(result.quarantinePath, 'utf8')).toBe('{"event_id":"torn"')
    expect(await readFile(journalPath, 'utf8')).toContain('feedback.created')
    expect(result.diagnostics).toMatchObject({ first_invalid_record: 1, byte_offset: expect.any(Number) })
  })

  it('fails closed for a malformed committed record', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    await writeFile(journalPath, '{bad}\n')
    await expect(repairJournal({ journalPath, quarantineRoot: join(root, 'quarantine') })).rejects.toMatchObject({ diagnostics: { record_index: 0, byte_offset: 0 } })
  })
})
