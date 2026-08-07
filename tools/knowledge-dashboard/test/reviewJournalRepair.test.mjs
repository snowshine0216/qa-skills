import { createHash } from 'node:crypto'
import { appendFile, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repairJournal } from '../lib/reviewJournalRepair.mjs'
import { createJourneyJournal } from '../lib/journeyJournal.mjs'

const stable = value => Array.isArray(value)
  ? `[${value.map(stable).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
    : JSON.stringify(value)
const eventHash = event => {
  const { event_hash, ...payload } = event
  return `sha256:${createHash('sha256').update(stable(payload)).digest('hex')}`
}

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

  it('fails closed at schema-invalid committed row 2 and preserves the original journal', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    const journal = createJourneyJournal(root)
    await journal.append({ type: 'feedback.created', actor: 'test', summary: 'first' })
    await journal.append({ type: 'feedback.created', actor: 'test', summary: 'second' })
    await journal.append({ type: 'feedback.created', actor: 'test', summary: 'third' })
    const rows = (await readFile(journalPath, 'utf8')).trimEnd().split('\n')
    const invalidEvent = { ...JSON.parse(rows[2]), schema_version: 2 }
    const original = `${[...rows.slice(0, 2), JSON.stringify({ ...invalidEvent, event_hash: eventHash(invalidEvent) })].join('\n')}\n`
    await writeFile(journalPath, original)
    const expectedOffset = Buffer.byteLength(`${rows.slice(0, 2).join('\n')}\n`)

    await expect(repairJournal({ journalPath, quarantineRoot: join(root, 'quarantine'), now: () => 2 })).rejects.toMatchObject({
      name: 'JournalIntegrityError',
      diagnostics: { record_index: 2, byte_offset: expectedOffset, boundary: 'committed-record' },
      quarantinePath: join(root, 'quarantine', '2-invalid.jsonl'),
    })
    expect(await readFile(join(root, 'quarantine', '2-invalid.jsonl'), 'utf8')).toBe(original)
    expect(await readFile(journalPath, 'utf8')).toBe(original)
  })

  it('fails closed at hash-broken committed row 3', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    const journal = createJourneyJournal(root)
    await journal.append({ type: 'feedback.created', actor: 'test', summary: 'first' })
    await journal.append({ type: 'feedback.created', actor: 'test', summary: 'second' })
    await journal.append({ type: 'feedback.created', actor: 'test', summary: 'third' })
    await journal.append({ type: 'feedback.created', actor: 'test', summary: 'fourth' })
    const rows = (await readFile(journalPath, 'utf8')).trimEnd().split('\n')
    const original = `${[...rows.slice(0, 3), JSON.stringify({ ...JSON.parse(rows[3]), event_hash: 'sha256:broken' })].join('\n')}\n`
    await writeFile(journalPath, original)
    const expectedOffset = Buffer.byteLength(`${rows.slice(0, 3).join('\n')}\n`)

    await expect(repairJournal({ journalPath, quarantineRoot: join(root, 'quarantine'), now: () => 3 })).rejects.toMatchObject({
      name: 'JournalIntegrityError',
      diagnostics: { record_index: 3, byte_offset: expectedOffset, boundary: 'committed-record' },
      quarantinePath: join(root, 'quarantine', '3-invalid.jsonl'),
    })
  })
})
