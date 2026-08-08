import { createHash } from 'node:crypto'
import { appendFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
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
const deferred = () => {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

describe('review journal repair', () => {
  it('quarantines a torn JSONL suffix and restores committed rows', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    await createJourneyJournal(root).append({ type: 'feedback.created', actor: 'test', summary: 'ok' })
    await appendFile(journalPath, '{"event_id":"torn"')
    const original = await readFile(journalPath)
    const result = await repairJournal({ journalPath, quarantineRoot: join(root, 'quarantine'), now: () => 1 })
    expect(result.mode).toBe('quarantined-tail')
    expect(result).toMatchObject({
      original_quarantine_path: join(root, 'quarantine', '1-original.jsonl'),
      suffix_quarantine_path: join(root, 'quarantine', '1-suffix.jsonl'),
      diagnostics: {
        code: 'JOURNAL_TORN_TAIL', type: 'unterminated-tail', first_invalid_record: 1, byte_offset: expect.any(Number),
      },
    })
    expect(await readFile(result.original_quarantine_path)).toEqual(original)
    expect(await readFile(result.suffix_quarantine_path, 'utf8')).toBe('{"event_id":"torn"')
    expect(await readFile(journalPath)).toEqual(original.subarray(0, original.lastIndexOf(0x0a) + 1))
    expect(result.diagnostics).toMatchObject({ first_invalid_record: 1, byte_offset: expect.any(Number) })
  })

  it('holds the journey mutex from repair snapshot through journal replacement', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    await createJourneyJournal(root).append({ type: 'feedback.created', actor: 'test', summary: 'committed' })
    await appendFile(journalPath, '{"event_id":"torn"')
    const repairEntered = deferred()
    const releaseRepair = deferred()
    const repairJournalInstance = createJourneyJournal(root, {
      afterAcquire: async () => { repairEntered.resolve(); await releaseRepair.promise },
    })
    const repair = repairJournal({
      journal: repairJournalInstance, journalPath, quarantineRoot: join(root, 'quarantine'), now: () => 2,
    })
    const acquiredBeforeCompletion = await Promise.race([
      repairEntered.promise.then(() => true),
      repair.then(() => false),
    ])
    expect(acquiredBeforeCompletion).toBe(true)

    const appendAttempted = deferred()
    let appendSettled = false
    const concurrentJournal = createJourneyJournal(root, { beforeAcquireAttempt: appendAttempted.resolve })
    const append = concurrentJournal.append({ type: 'feedback.created', actor: 'concurrent', summary: 'retained' })
      .then(result => { appendSettled = true; return result })
    await appendAttempted.promise
    await Promise.resolve()
    expect(appendSettled).toBe(false)

    releaseRepair.resolve()
    await Promise.all([repair, append])
    expect((await concurrentJournal.read()).map(event => event.summary)).toEqual(['committed', 'retained'])
  })

  it('fails closed for a malformed committed record', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    await writeFile(journalPath, '{bad}\n')
    await expect(repairJournal({ journalPath, quarantineRoot: join(root, 'quarantine') })).rejects.toMatchObject({ diagnostics: { first_invalid_record: 0, byte_offset: 0 } })
  })

  it('fails closed at schema-invalid committed row 2 and preserves the original journal', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    const journal = createJourneyJournal(root)
    await journal.append({ type: 'feedback.created', actor: 'test', summary: 'first' })
    await journal.append({ type: 'feedback.created', actor: 'test', summary: 'second' })
    await journal.append({ type: 'feedback.created', actor: 'test', summary: 'third' })
    const rows = (await readFile(journalPath, 'utf8')).trimEnd().split('\n')
    const invalidEvent = { ...JSON.parse(rows[2]), schema_version: 3 }
    const original = `${[...rows.slice(0, 2), JSON.stringify({ ...invalidEvent, event_hash: eventHash(invalidEvent) })].join('\n')}\n`
    await writeFile(journalPath, original)
    const expectedOffset = Buffer.byteLength(`${rows.slice(0, 2).join('\n')}\n`)

    await expect(repairJournal({ journalPath, quarantineRoot: join(root, 'quarantine'), now: () => 2 })).rejects.toMatchObject({
      name: 'JournalIntegrityError',
      diagnostics: { first_invalid_record: 2, byte_offset: expectedOffset, boundary: 'committed-record' },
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
      diagnostics: { first_invalid_record: 3, byte_offset: expectedOffset, boundary: 'committed-record' },
      quarantinePath: join(root, 'quarantine', '3-invalid.jsonl'),
    })
  })

  it('accepts only a separately validated replacement for committed corruption', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    const replacementPath = join(root, 'validated-replacement.jsonl')
    await createJourneyJournal(root).append({ type: 'feedback.created', actor: 'operator', summary: 'trusted decision' })
    const trustedPrefix = await readFile(journalPath)
    await appendFile(journalPath, '{bad}\n')
    await writeFile(replacementPath, trustedPrefix)

    const result = await repairJournal({ journalPath, quarantineRoot: join(root, 'quarantine'), replacementPath, now: () => 4 })

    expect(result.mode).toBe('validated-replacement')
    expect(await readFile(journalPath)).toEqual(await readFile(replacementPath))
    expect(await readFile(result.original_quarantine_path)).toEqual(Buffer.concat([trustedPrefix, Buffer.from('{bad}\n')]))
  })

  it('rejects a valid replacement that changes the trusted prefix', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    const replacementPath = join(root, 'unrelated-replacement.jsonl')
    await createJourneyJournal(root).append({ type: 'feedback.created', actor: 'operator', summary: 'trusted decision' })
    await appendFile(journalPath, '{bad}\n')
    await createJourneyJournal(join(root, 'replacement')).append({ type: 'feedback.created', actor: 'operator', summary: 'different decision' })
    await writeFile(replacementPath, await readFile(join(root, 'replacement', 'events.jsonl')))
    const original = await readFile(journalPath)

    await expect(repairJournal({
      journalPath, quarantineRoot: join(root, 'quarantine'), replacementPath, now: () => 10,
    })).rejects.toThrow(/trusted prefix/i)

    expect(await readFile(journalPath)).toEqual(original)
  })

  it('rejects an empty replacement for committed corruption', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    const replacementPath = join(root, 'empty-replacement.jsonl')
    await createJourneyJournal(root).append({ type: 'feedback.created', actor: 'operator', summary: 'trusted decision' })
    await appendFile(journalPath, '{bad}\n')
    await writeFile(replacementPath, '')
    const original = await readFile(journalPath)

    await expect(repairJournal({
      journalPath, quarantineRoot: join(root, 'quarantine'), replacementPath, now: () => 11,
    })).rejects.toThrow(/empty replacement/i)

    expect(await readFile(journalPath)).toEqual(original)
  })

  it('rejects an invalid replacement before changing the live corrupted journal', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    const replacementPath = join(root, 'invalid-replacement.jsonl')
    await writeFile(journalPath, '{live-corruption}\n')
    await writeFile(replacementPath, '{invalid-replacement}\n')
    const original = await readFile(journalPath)

    await expect(repairJournal({
      journalPath, quarantineRoot: join(root, 'quarantine'), replacementPath, now: () => 6,
    })).rejects.toThrow(/committed|JSON|invalid/i)

    expect(await readFile(journalPath)).toEqual(original)
  })

  it('does not replace a corrupted journal until the repair operation is durable', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    const replacementPath = join(root, 'validated-replacement.jsonl')
    const replacementJournal = createJourneyJournal(join(root, 'replacement'))
    await replacementJournal.append({ type: 'feedback.created', actor: 'operator', summary: 'restored decision' })
    await writeFile(replacementPath, await readFile(join(root, 'replacement', 'events.jsonl')))
    await writeFile(journalPath, '{live-corruption}\n')
    const original = await readFile(journalPath)
    await mkdir(join(root, 'quarantine'))
    await writeFile(join(root, 'quarantine', '9-candidate.jsonl'), 'collision')

    await expect(repairJournal({
      journalPath, quarantineRoot: join(root, 'quarantine'), replacementPath,
      operationPath: join(root, 'repair-operation.json'), now: () => 9,
    })).rejects.toThrow()

    expect(await readFile(journalPath)).toEqual(original)
  })

  it('reconciles durable effects, rebuilds projection, appends recovery, and writes a durable report', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    const reportPath = join(root, 'repair-report.json')
    await createJourneyJournal(root).append({ type: 'feedback.created', actor: 'test', summary: 'ok' })
    await appendFile(journalPath, '{"torn":')
    const calls = []

    const result = await repairJournal({
      journalPath, quarantineRoot: join(root, 'quarantine'), reportPath, now: () => 5,
      reconcileReservations: async () => { calls.push('reservations'); return { recovered: 1 } },
      reconcileFeedback: async () => { calls.push('feedback'); return { recovered: 1 } },
      rebuildProjection: async () => { calls.push('projection'); return { records: 1 } },
      appendRecovery: async repair => { calls.push('recovery'); return { event_id: `repair:${repair.mode}` } },
    })

    expect(calls).toEqual(['reservations', 'feedback', 'projection', 'recovery'])
    expect(result).toMatchObject({ recovery_event: { event_id: 'repair:quarantined-tail' }, reconciliation: { reservations: { recovered: 1 }, feedback: { recovered: 1 } } })
    expect(JSON.parse(await readFile(reportPath, 'utf8'))).toMatchObject({ schema_version: 1, mode: 'quarantined-tail', recovery_event_id: 'repair:quarantined-tail' })
  })

  it('resumes the original repair classification after a crash following journal replacement', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    const operationPath = join(root, 'repair-operation.json')
    await createJourneyJournal(root).append({ type: 'feedback.created', actor: 'test', summary: 'committed' })
    await appendFile(journalPath, '{"torn":')
    await expect(repairJournal({
      journalPath, quarantineRoot: join(root, 'quarantine'), operationPath, now: () => 7,
      afterJournalRestored: async () => { throw new Error('crash after journal replacement') },
    })).rejects.toThrow('crash after journal replacement')

    const calls = []
    const result = await repairJournal({
      journalPath, quarantineRoot: join(root, 'quarantine'), operationPath, now: () => 8,
      reconcileReservations: async () => { calls.push('reservations'); return { recovered: 0 } },
      reconcileFeedback: async () => { calls.push('feedback'); return { recovered: 0 } },
      rebuildProjection: async () => { calls.push('projection'); return { records: 1 } },
      appendRecovery: async repair => { calls.push('recovery'); return { event_id: `repair:${repair.mode}` } },
    })

    expect(result.mode).toBe('quarantined-tail')
    expect(result.recovery_event.event_id).toBe('repair:quarantined-tail')
    expect(calls).toEqual(['reservations', 'feedback', 'projection', 'recovery'])
  })

  it('reuses the prepared recovery event ID after a crash before operation completion', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    const operationPath = join(root, 'repair-operation.json')
    const journal = createJourneyJournal(root)
    await journal.append({ type: 'feedback.created', actor: 'test', summary: 'committed' })
    await appendFile(journalPath, '{"torn":')
    const observedIds = []
    let crash = true
    const appendRecovery = async repair => {
      observedIds.push(repair.recovery_event_id)
      const event = await journal.append({
        event_id: repair.recovery_event_id, type: 'journal.repair.completed', actor: 'operator', summary: 'repaired',
      })
      if (crash) { crash = false; throw new Error('crash after recovery append') }
      return event
    }

    await expect(repairJournal({
      journalPath, quarantineRoot: join(root, 'quarantine'), operationPath, now: () => 12, appendRecovery,
    })).rejects.toThrow('crash after recovery append')
    await repairJournal({
      journalPath, quarantineRoot: join(root, 'quarantine'), operationPath, now: () => 13, appendRecovery,
    })

    expect(observedIds[0]).toMatch(/^journal:repair:[a-f0-9]{64}$/)
    expect(observedIds).toEqual([observedIds[0], observedIds[0]])
    expect((await journal.read()).filter(event => event.type === 'journal.repair.completed')).toHaveLength(1)
    expect(JSON.parse(await readFile(operationPath, 'utf8'))).toMatchObject({
      status: 'completed', recovery_event_id: observedIds[0],
    })
  })

  it('preserves a reconciled decision when a later repair stage crashes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    const operationPath = join(root, 'repair-operation.json')
    const journal = createJourneyJournal(root)
    await journal.append({ type: 'feedback.created', actor: 'test', summary: 'committed' })
    await appendFile(journalPath, '{"torn":')
    let reservationCompleted = false
    let failProjection = true
    const reconcileReservations = async () => {
      if (reservationCompleted) return { recovered: 0 }
      await journal.append({
        event_id: 'journey:review:reconciled', type: 'review.approved', actor: 'operator',
        summary: 'Approved recovered decision', artifact_id: 'proposal:recovered',
        artifact_digest: `sha256:${'a'.repeat(64)}`, status: 'needs-process',
        application_state: 'not-applied', reason: 'Recovered durable reservation.',
        source_path: 'staging/recovered.json', previous_status: 'needs-review', resulting_status: 'needs-process',
      })
      reservationCompleted = true
      return { recovered: 1 }
    }
    const rebuildProjection = async () => {
      if (failProjection) throw new Error('projection unavailable after reservation completion')
      return { records: 1 }
    }

    await expect(repairJournal({
      journalPath, quarantineRoot: join(root, 'quarantine'), operationPath, now: () => 14,
      reconcileReservations, rebuildProjection,
    })).rejects.toThrow('projection unavailable')
    expect((await journal.read()).some(event => event.event_id === 'journey:review:reconciled')).toBe(true)

    failProjection = false
    await repairJournal({
      journalPath, quarantineRoot: join(root, 'quarantine'), operationPath, now: () => 15,
      reconcileReservations, rebuildProjection,
    })
    expect((await journal.read()).filter(event => event.event_id === 'journey:review:reconciled')).toHaveLength(1)
  })

  it('rejects a valid but byte-tampered prepared candidate before resume', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    const operationPath = join(root, 'repair-operation.json')
    await createJourneyJournal(root).append({ type: 'feedback.created', actor: 'test', summary: 'committed' })
    await appendFile(journalPath, '{"torn":')
    await expect(repairJournal({
      journalPath, quarantineRoot: join(root, 'quarantine'), operationPath, now: () => 16,
      afterJournalRestored: async () => { throw new Error('crash after restore') },
    })).rejects.toThrow('crash after restore')
    const live = await readFile(journalPath)
    const operation = JSON.parse(await readFile(operationPath, 'utf8'))
    const alternateRoot = join(root, 'alternate')
    await createJourneyJournal(alternateRoot).append({ type: 'feedback.created', actor: 'test', summary: 'different valid chain' })
    await writeFile(operation.candidate_path, await readFile(join(alternateRoot, 'events.jsonl')))

    await expect(repairJournal({
      journalPath, quarantineRoot: join(root, 'quarantine'), operationPath, now: () => 17,
    })).rejects.toThrow(/candidate digest/i)
    expect(await readFile(journalPath)).toEqual(live)
  })

  it('rejects tampered original quarantine evidence before resume', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-repair-'))
    const journalPath = join(root, 'events.jsonl')
    const operationPath = join(root, 'repair-operation.json')
    await createJourneyJournal(root).append({ type: 'feedback.created', actor: 'test', summary: 'committed' })
    await appendFile(journalPath, '{"torn":')
    await expect(repairJournal({
      journalPath, quarantineRoot: join(root, 'quarantine'), operationPath, now: () => 18,
      afterJournalRestored: async () => { throw new Error('crash after restore') },
    })).rejects.toThrow('crash after restore')
    const live = await readFile(journalPath)
    const operation = JSON.parse(await readFile(operationPath, 'utf8'))
    await writeFile(operation.original_quarantine_path, 'tampered quarantine evidence\n')

    await expect(repairJournal({
      journalPath, quarantineRoot: join(root, 'quarantine'), operationPath, now: () => 19,
    })).rejects.toThrow(/original quarantine digest/i)
    expect(await readFile(journalPath)).toEqual(live)
  })
})
