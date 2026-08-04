import { createHash, randomUUID } from 'node:crypto'
import { appendFile, mkdir, open, readFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'

const stable = value => Array.isArray(value)
  ? `[${value.map(stable).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
    : JSON.stringify(value)
const hash = value => `sha256:${createHash('sha256').update(stable(value)).digest('hex')}`
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))
const eventPath = root => join(root, 'events.jsonl')
const lockPath = root => join(root, '.journal.lock')

const acquire = async root => {
  await mkdir(root, { recursive: true })
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try { return await open(lockPath(root), 'wx') } catch (error) {
      if (error.code !== 'EEXIST') throw error
      await delay(10)
    }
  }
  throw new Error('Journey journal is busy')
}
const withLock = async (root, operation) => {
  const lock = await acquire(root)
  try { return await operation() } finally { await lock.close(); await unlink(lockPath(root)) }
}
const loadRows = async root => {
  let body = ''
  try { body = await readFile(eventPath(root), 'utf8') } catch (error) { if (error.code !== 'ENOENT') throw error }
  return body.split('\n').filter(Boolean).map(JSON.parse)
}
const validateChain = events => {
  events.forEach((event, index) => {
    const { event_hash: actual, ...payload } = event
    const previous = index === 0 ? null : events[index - 1].event_hash
    if (payload.previous_hash !== previous || actual !== hash(payload)) throw new Error(`Journey hash chain is invalid at ${event.event_id ?? index}`)
  })
  return events
}
const matches = (event, filters) => Object.entries(filters).every(([key, value]) => !value || event[key] === value)
const previewDuplicate = (events, input) => input.type === 'artifact.previewed'
  ? events.slice(-100).reverse().find(event => event.type === input.type
      && event.actor === input.actor && event.artifact_id === input.artifact_id
      && event.artifact_digest === input.artifact_digest)
  : null

export function createJourneyJournal(root, { now = () => new Date().toISOString() } = {}) {
  const read = async (filters = {}) => validateChain(await loadRows(root)).filter(event => matches(event, filters))
  const append = input => withLock(root, async () => {
    if (!input.type || !input.actor || !input.summary) throw new Error('Journey type, actor, and summary are required')
    const events = validateChain(await loadRows(root))
    const duplicate = previewDuplicate(events, input)
    if (duplicate) return { ...duplicate, deduplicated: true }
    const payload = {
      schema_version: 1, event_id: `journey:${randomUUID()}`, previous_hash: events.at(-1)?.event_hash ?? null,
      created_at: now(), type: input.type, actor: input.actor, summary: input.summary,
      run_id: input.run_id ?? null, attempt_id: input.attempt_id ?? null,
      artifact_id: input.artifact_id ?? input.bundle_id ?? null, artifact_digest: input.artifact_digest ?? null,
      evidence_refs: input.evidence_refs ?? [], application_state: input.application_state ?? null,
      reason: input.reason ?? null, review_status: input.status ?? null,
    }
    const event = { ...payload, event_hash: hash(payload) }
    await appendFile(eventPath(root), `${JSON.stringify(event)}\n`, 'utf8')
    return event
  })
  return { append, read, root }
}
