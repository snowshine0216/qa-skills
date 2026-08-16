import { dirname } from 'node:path'
import { campaignProjectionDrift, projectCampaignEvents } from './campaignProjection.mjs'
import { frameJournalEvent, parseJournal } from './journalRecord.mjs'

const atomicProjection = async (fs, path, projection, token) => {
  const temporary = `${path}.${token}.tmp`
  await fs.writeFile(temporary, `${JSON.stringify(projection, null, 2)}\n`)
  await syncJournal(fs, temporary)
  await fs.rename(temporary, path)
  if (typeof fs.syncDirectory === 'function') await fs.syncDirectory(dirname(path))
}
const sync = async (fs, handle) => {
  if (typeof fs.syncFile === 'function') return fs.syncFile(handle)
  if (typeof handle?.sync === 'function') return handle.sync()
}
const readJournal = async (fs, path) => parseJournal(await fs.readFile(path, 'utf8'))
const repairTail = async (fs, path, journal, token) => {
  if (!journal.incompleteTail) return
  const recovery = `${path}.recovery-${token}`
  await fs.copyFile(path, recovery)
  await fs.truncate(path, journal.validByteLength)
  const handle = await fs.open(path, 'r+')
  try { await sync(fs, handle) } finally { await handle.close?.() }
}
const syncJournal = async (fs, path) => {
  if (typeof fs.open !== 'function') return
  const handle = await fs.open(path, 'r+')
  try { await sync(fs, handle) } finally { await handle.close?.() }
}
const canonicalize = value => {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).toSorted().map(key => [key, canonicalize(value[key])]))
}
const sameEvent = (left, right) => JSON.stringify(canonicalize(left)) === JSON.stringify(canonicalize(right))
const uniqueEvents = events => {
  const seen = new Map()
  return events.flatMap(event => {
    const existing = seen.get(event.event_id)
    if (!existing) { seen.set(event.event_id, event); return [event] }
    if (sameEvent(existing, event)) return []
    throw new Error(`CAMPAIGN_EVENT_STORE: event_id ${event.event_id} is already used with different content`)
  })
}
const projectJournal = journal => projectCampaignEvents(uniqueEvents(journal.events))

export const createEventStore = ({ fs, root, now, withProjectionLock, uniqueToken = () => `${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}` }) => {
  const eventPath = `${root}/events.jsonl`
  const projectionPath = `${root}/campaign-state.json`
  const replay = async () => withProjectionLock(async () => {
    const journal = await readJournal(fs, eventPath)
    const projection = projectJournal(journal)
    await repairTail(fs, eventPath, journal, uniqueToken())
    if (journal.incompleteTail) await atomicProjection(fs, projectionPath, projection, uniqueToken())
    return projection
  })
  const append = async event => {
    const durable = Object.freeze({ ...event, at: event.at ?? now() })
    if (typeof withProjectionLock !== 'function') throw new Error('CAMPAIGN_EVENT_STORE: withProjectionLock is required')
    return withProjectionLock(async () => {
      const journal = await readJournal(fs, eventPath)
      const events = uniqueEvents(journal.events)
      const existing = events.find(candidate => candidate.event_id === durable.event_id)
      if (existing) {
        if (sameEvent(existing, durable)) return projectCampaignEvents(events)
        throw new Error(`CAMPAIGN_EVENT_STORE: event_id ${durable.event_id} is already used with different content`)
      }
      const projection = projectCampaignEvents([...events, durable])
      await repairTail(fs, eventPath, journal, uniqueToken())
      await fs.appendFile(eventPath, frameJournalEvent(durable))
      await syncJournal(fs, eventPath)
      await atomicProjection(fs, projectionPath, projection, uniqueToken())
      return projection
    })
  }
  return Object.freeze({ append, replay, drift: async observed => campaignProjectionDrift(await replay(), observed) })
}
