import { createHash, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { appendDurableJsonl, readDurableJsonl, syncExistingDurableJsonl } from './durableJsonl.mjs'
import { createProcessMutex } from '../../../lib/processMutex.mjs'
import { recursiveStableStringify } from './retrievalFeedbackModel.mjs'

const eventsPath = root => join(root, 'feedback-events.jsonl')
const hash = value => `sha256:${createHash('sha256').update(value).digest('hex')}`
const stable = value => JSON.stringify(value, Object.keys(value).sort())
const sameLegacyHistoricalField = (event, input, key) => (
  event.schema_version !== 1 || Object.hasOwn(event, key)
    ? event[key] === (input[key] ?? null)
    : true
)
const eventHash = payload => hash(payload.schema_version === 2 ? recursiveStableStringify(payload) : stable(payload))

const validate = event => {
  if (event.schema_version === 2) {
    const selected = event.selected_result
    if (event.action !== 'feedback' || !event.request_id || !event.event_id || !event.created_at || !event.query || !event.reviewer || !event.note || !selected?.artifact_id || !/^sha256:[a-f0-9]{64}$/.test(selected.artifact_digest ?? '')) throw new Error('Retrieval feedback event is invalid')
    return
  }
  if (!['approve', 'feedback'].includes(event.action)) throw new Error('Feedback action must be approve or feedback')
  if (!event.artifact_id || !event.artifact_digest || !event.reviewer) throw new Error('Feedback artifact, digest, and reviewer are required')
  if (!/^sha256:[a-f0-9]{64}$/.test(event.artifact_digest)) throw new Error('Feedback requires a full SHA-256 artifact digest')
  if (event.action === 'feedback' && !event.note?.trim()) throw new Error('Feedback note is required')
  if (event.query !== undefined && (!event.query?.trim() || !event.result_id || event.result_id !== event.artifact_id)) throw new Error('Retrieval feedback query and matching result are required')
}

const sameEffect = (event, input) => (
  event.schema_version === 2 || input.schema_version === 2
    ? event.schema_version === input.schema_version && event.event_id === input.event_id && event.request_id === input.request_id
      && recursiveStableStringify(event.selected_result) === recursiveStableStringify(input.selected_result)
      && event.query === input.query && event.reviewer === input.reviewer && event.note === input.note
    :
  event.action === input.action
  && event.artifact_id === input.artifact_id
  && event.artifact_digest === input.artifact_digest
  && event.reviewer === input.reviewer
  && event.note === (input.note?.trim() ?? '')
  && event.request_id === (input.request_id ?? null)
  && event.query === (input.query?.trim() ?? null)
  && event.result_id === (input.result_id ?? null)
  && sameLegacyHistoricalField(event, input, 'submission_status')
  && sameLegacyHistoricalField(event, input, 'source_path')
)

export async function readFeedback(root, currentDigests = new Map()) {
  const events = await readDurableJsonl(eventsPath(root))
  events.forEach((event, index) => {
    const { event_hash: actualHash, ...payload } = event
    const expectedPrevious = index === 0 ? null : events[index - 1].event_hash
    if (event.previous_hash !== expectedPrevious || actualHash !== eventHash(payload)) {
      throw new Error(`Feedback hash chain is invalid at event ${event.event_id ?? index}`)
    }
  })
  return events.map(event => ({
    ...event,
    status: currentDigests.has(event.artifact_id) && currentDigests.get(event.artifact_id) !== event.artifact_digest
      ? 'stale' : event.status,
  }))
}

export async function appendFeedback(root, input, { now = new Date().toISOString(), durableHooks, lockOptions } = {}) {
  validate(input)
  const mutex = createProcessMutex(root, 'feedback-events', {
    operationType: 'feedback.append', busyLabel: 'Feedback event log', ...lockOptions,
  })
  return mutex.run(async ({ assertOwned }) => {
    const existing = await readFeedback(root)
    const duplicate = input.event_id ? existing.find(event => event.event_id === input.event_id) : null
    if (duplicate && !sameEffect(duplicate, input)) throw new Error('Feedback event ID conflict')
    if (duplicate) {
      await syncExistingDurableJsonl(eventsPath(root), duplicate, { ...durableHooks, assertFence: assertOwned })
      return { ...duplicate, deduplicated: true }
    }
    const payload = input.schema_version === 2 ? {
      schema_version: 2, request_id: input.request_id, event_id: input.event_id, created_at: input.created_at,
      action: 'feedback', query: input.query, reviewer: input.reviewer, note: input.note,
      selected_result: input.selected_result, previous_hash: existing.at(-1)?.event_hash ?? null,
    } : {
      schema_version: 1, event_id: input.event_id ?? `feedback:${randomUUID()}`, action: input.action,
      artifact_id: input.artifact_id, artifact_digest: input.artifact_digest,
      reviewer: input.reviewer, note: input.note?.trim() ?? '', created_at: now,
      query: input.query?.trim() ?? null, result_id: input.result_id ?? null,
      request_id: input.request_id ?? null, previous_hash: existing.at(-1)?.event_hash ?? null, status: 'pending',
      submission_status: input.submission_status ?? null, source_path: input.source_path ?? null,
      feedback_type: input.query ? 'retrieval' : 'artifact',
    }
    const event = { ...payload, event_hash: eventHash(payload) }
    await appendDurableJsonl(eventsPath(root), event, { ...durableHooks, assertFence: assertOwned })
    return event
  })
}
