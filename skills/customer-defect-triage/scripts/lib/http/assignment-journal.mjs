import { join } from 'node:path'
import { withFsDeps } from '../journal/io.mjs'
import { appendJournalSegment, snapshotSegment } from '../journal/segment.mjs'

const WRITER_ID = 'assignment-http'

export const assignmentJournalPath = (outputDir) => join(outputDir, 'runtime', 'journal', 'assignment.jsonl')

const eventsOf = (records) => records.map((record) => record.event).filter(Boolean)

const identityKey = (event, field) => event?.[field] || null

const alreadyRecorded = (events, event) => events.some((item) => (
  (identityKey(event, 'commandId') && item.commandId === event.commandId)
  || (identityKey(event, 'eventId') && item.eventId === event.eventId)
))

export const mergeJournalEvents = (existing, incoming) => {
  const seenCommand = new Set()
  const seenEvent = new Set()
  const merged = []
  for (const event of [...(existing ?? []), ...(incoming ?? [])]) {
    const commandId = identityKey(event, 'commandId')
    const eventId = identityKey(event, 'eventId')
    if (commandId && seenCommand.has(commandId)) continue
    if (eventId && seenEvent.has(eventId)) continue
    if (commandId) seenCommand.add(commandId)
    if (eventId) seenEvent.add(eventId)
    merged.push(event)
  }
  return merged
}

export const loadAssignmentJournal = async (outputDir, deps) => {
  if (!outputDir) return []
  try {
    const snapshot = await snapshotSegment(assignmentJournalPath(outputDir), withFsDeps(deps))
    return eventsOf(snapshot.records)
  } catch {
    return []
  }
}

export const appendAssignmentJournal = async (outputDir, event, deps) => {
  if (!outputDir) return []
  const existing = await loadAssignmentJournal(outputDir, deps)
  if (alreadyRecorded(existing, event)) return existing
  await appendJournalSegment({
    path: assignmentJournalPath(outputDir),
    writerId: WRITER_ID,
    event,
    deps,
  })
  return [...existing, event]
}

export const withAssignmentJournal = async (projection, outputDir, deps) => ({
  ...(projection ?? {}),
  journal: mergeJournalEvents(projection?.journal, await loadAssignmentJournal(outputDir, deps)),
})
