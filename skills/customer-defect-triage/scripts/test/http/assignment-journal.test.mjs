import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  appendAssignmentJournal,
  assignmentJournalPath,
  loadAssignmentJournal,
  mergeJournalEvents,
} from '../../lib/http/assignment-journal.mjs'

const eventOf = (overrides = {}) => ({
  eventId: 'journal:cmd-1',
  issueKey: 'BCFR-5960',
  eventType: 'assignment',
  recordedOperator: { accountId: 'op-1', displayName: 'Pat' },
  assignmentReason: 'capacity',
  assignmentNote: 'stage-2 live wire',
  at: '2026-08-16T12:00:00.000Z',
  commandId: 'cmd-1',
  receiptIds: [],
  proposalDecisionId: null,
  deliveryIds: [],
  recoveryCommandId: null,
  ...overrides,
})

describe('assignment journal', () => {
  it('returns an empty array when outputDir is missing', async () => {
    expect(await loadAssignmentJournal()).toEqual([])
    expect(await loadAssignmentJournal('')).toEqual([])
  })

  it('returns an empty array when the file is truncated', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'assign-journal-trunc-'))
    const path = assignmentJournalPath(outputDir)
    await mkdir(join(outputDir, 'runtime', 'journal'), { recursive: true })
    await writeFile(path, '{"schemaVersion":"customer-defect-triage/journal-segment/v1"')
    expect(await loadAssignmentJournal(outputDir)).toEqual([])
  })

  it('returns an empty array when the file is missing', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'assign-journal-missing-'))
    expect(assignmentJournalPath(outputDir)).toBe(join(outputDir, 'runtime', 'journal', 'assignment.jsonl'))
    expect(await loadAssignmentJournal(outputDir)).toEqual([])
  })

  it('appends then loads the page event', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'assign-journal-append-'))
    const event = eventOf()
    await appendAssignmentJournal(outputDir, event)
    expect(await loadAssignmentJournal(outputDir)).toEqual([event])
  })

  it('does not duplicate a second append with the same commandId', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'assign-journal-idem-'))
    const event = eventOf()
    await appendAssignmentJournal(outputDir, event)
    await appendAssignmentJournal(outputDir, eventOf({ assignmentNote: 'retry' }))
    expect(await loadAssignmentJournal(outputDir)).toEqual([event])
  })

  it('merges first-wins without mutating inputs', () => {
    const existing = [eventOf({ assignmentNote: 'kept' })]
    const incoming = [
      eventOf({ assignmentNote: 'duplicate-command' }),
      eventOf({ commandId: 'cmd-2', eventId: 'evt-2', assignmentNote: 'new' }),
    ]
    const later = [eventOf({ commandId: 'cmd-3', eventId: 'evt-2', assignmentNote: 'duplicate-event' })]
    const existingCopy = existing.map((item) => ({ ...item }))
    const incomingCopy = incoming.map((item) => ({ ...item }))
    const merged = mergeJournalEvents(existing, incoming)
    expect(merged).toEqual([existing[0], incoming[1]])
    expect(merged).not.toBe(existing)
    expect(merged).not.toBe(incoming)
    expect(mergeJournalEvents(incoming, later)).toEqual(incoming)
    expect(existing).toEqual(existingCopy)
    expect(incoming).toEqual(incomingCopy)
  })
})
