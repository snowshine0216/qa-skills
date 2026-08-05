import { createHash, randomUUID } from 'node:crypto'
import { appendFile, mkdir, open, readFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'

const eventsPath = root => join(root, 'feedback-events.jsonl')
const lockPath = root => join(root, '.feedback-events.lock')
const hash = value => `sha256:${createHash('sha256').update(value).digest('hex')}`
const stable = value => JSON.stringify(value, Object.keys(value).sort())
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))

const acquireLock = async root => {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try { return await open(lockPath(root), 'wx') } catch (error) {
      if (error.code !== 'EEXIST') throw error
      await delay(10)
    }
  }
  throw new Error('Feedback event log is busy')
}

const withLock = async (root, operation) => {
  await mkdir(root, { recursive: true })
  const lock = await acquireLock(root)
  try { return await operation() } finally { await lock.close(); await unlink(lockPath(root)) }
}

const validate = event => {
  if (!['approve', 'feedback'].includes(event.action)) throw new Error('Feedback action must be approve or feedback')
  if (!event.artifact_id || !event.artifact_digest || !event.reviewer) throw new Error('Feedback artifact, digest, and reviewer are required')
  if (!/^sha256:[a-f0-9]{64}$/.test(event.artifact_digest)) throw new Error('Feedback requires a full SHA-256 artifact digest')
  if (event.action === 'feedback' && !event.note?.trim()) throw new Error('Feedback note is required')
  if (event.query !== undefined && (!event.query?.trim() || !event.result_id || event.result_id !== event.artifact_id)) throw new Error('Retrieval feedback query and matching result are required')
}

const sameEffect = (event, input) => (
  event.action === input.action
  && event.artifact_id === input.artifact_id
  && event.artifact_digest === input.artifact_digest
  && event.reviewer === input.reviewer
  && event.note === (input.note?.trim() ?? '')
  && event.request_id === (input.request_id ?? null)
  && event.query === (input.query?.trim() ?? null)
  && event.result_id === (input.result_id ?? null)
)

export async function readFeedback(root, currentDigests = new Map()) {
  let body = ''
  try { body = await readFile(eventsPath(root), 'utf8') } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const events = body.split('\n').filter(Boolean).map(JSON.parse)
  events.forEach((event, index) => {
    const { event_hash: eventHash, ...payload } = event
    const expectedPrevious = index === 0 ? null : events[index - 1].event_hash
    if (event.previous_hash !== expectedPrevious || eventHash !== hash(stable(payload))) {
      throw new Error(`Feedback hash chain is invalid at event ${event.event_id ?? index}`)
    }
  })
  return events.map(event => ({
    ...event,
    status: currentDigests.has(event.artifact_id) && currentDigests.get(event.artifact_id) !== event.artifact_digest
      ? 'stale' : event.status,
  }))
}

export async function appendFeedback(root, input, { now = new Date().toISOString() } = {}) {
  validate(input)
  return withLock(root, async () => {
    const existing = await readFeedback(root)
    const duplicate = input.event_id ? existing.find(event => event.event_id === input.event_id) : null
    if (duplicate && !sameEffect(duplicate, input)) throw new Error('Feedback event ID conflict')
    if (duplicate) return { ...duplicate, deduplicated: true }
    const payload = {
      schema_version: 1, event_id: input.event_id ?? `feedback:${randomUUID()}`, action: input.action,
      artifact_id: input.artifact_id, artifact_digest: input.artifact_digest,
      reviewer: input.reviewer, note: input.note?.trim() ?? '', created_at: now,
      query: input.query?.trim() ?? null, result_id: input.result_id ?? null,
      request_id: input.request_id ?? null, previous_hash: existing.at(-1)?.event_hash ?? null, status: 'pending',
    }
    const event = { ...payload, event_hash: hash(stable(payload)) }
    await appendFile(eventsPath(root), `${JSON.stringify(event)}\n`, 'utf8')
    return event
  })
}
