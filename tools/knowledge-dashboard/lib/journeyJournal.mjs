import { createHash, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import {
  appendDurableJsonl,
  preflightDurableJsonl,
  readDurableJsonl,
  syncExistingDurableJsonl,
} from './durableJsonl.mjs'
import { createProcessMutex } from '../../../lib/processMutex.mjs'
import { validateReviewEvent } from './reviewEventSchema.mjs'

const stable = value => Array.isArray(value)
  ? `[${value.map(stable).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
    : JSON.stringify(value)
const hash = value => `sha256:${createHash('sha256').update(stable(value)).digest('hex')}`
const sameLegacyHistoricalField = (event, input, key) => (
  event.schema_version !== 1 || Object.hasOwn(event, key)
    ? event[key] === (input[key] ?? null)
    : true
)
export const journeyDigest = events => `sha256:${createHash('sha256').update(events.length ? `${events.map(event => JSON.stringify(event)).join('\n')}\n` : '').digest('hex')}`
const eventPath = root => join(root, 'events.jsonl')
const loadRows = async root => {
  return readDurableJsonl(eventPath(root), { safeRoot: root })
}
export const validateJourneyEvents = events => {
  events.forEach((event, index) => {
    const { event_hash: actual, ...payload } = event
    const previous = index === 0 ? null : events[index - 1].event_hash
    if (payload.previous_hash !== previous || actual !== hash(payload)) throw Object.assign(new Error(`Journey hash chain is invalid at ${event.event_id ?? index}`), { record_index: index })
  })
  return events.map(validateReviewEvent)
}
const matches = (event, filters) => Object.entries(filters).every(([key, value]) => !value || event[key] === value)
const previewDuplicate = (events, input) => input.type === 'artifact.previewed'
  ? events.slice(-100).reverse().find(event => event.type === input.type
      && event.actor === input.actor && event.artifact_id === input.artifact_id
      && event.artifact_digest === input.artifact_digest)
  : null

const sameEffect = (event, input) => (
  event.type === input.type && event.actor === input.actor && event.summary === input.summary
  && event.run_id === (input.run_id ?? null) && event.attempt_id === (input.attempt_id ?? null)
  && event.artifact_id === (input.artifact_id ?? input.bundle_id ?? null)
  && event.artifact_digest === (input.artifact_digest ?? null)
  && stable(event.evidence_refs) === stable(input.evidence_refs ?? [])
  && stable(event.output_evidence) === stable(input.output_evidence ?? null)
  && event.application_state === (input.application_state ?? null)
  && event.reason === (input.reason ?? null) && event.review_status === (input.status ?? null)
  && event.reviewed_digest === (input.reviewed_digest ?? null) && event.resulting_digest === (input.resulting_digest ?? null)
  && event.previous_status === (input.previous_status ?? null) && event.resulting_status === (input.resulting_status ?? null)
  && sameLegacyHistoricalField(event, input, 'source_path')
  && sameLegacyHistoricalField(event, input, 'submission_status')
  && sameLegacyHistoricalField(event, input, 'query')
  && sameLegacyHistoricalField(event, input, 'result_id')
  && sameLegacyHistoricalField(event, input, 'feedback_type')
  && (input.created_at === undefined || event.created_at === input.created_at)
)

export function createJourneyJournal(root, { now = () => new Date().toISOString(), durableHooks, ...lockOptions } = {}) {
  const mutex = createProcessMutex(root, 'journey', {
    now, operationType: 'journey.append', busyLabel: 'Journey journal', ...lockOptions,
  })
  const read = async (filters = {}) => validateJourneyEvents(await loadRows(root)).filter(event => matches(event, filters))
  const preflight = () => mutex.run(async () => validateJourneyEvents(await preflightDurableJsonl(
    eventPath(root), { safeRoot: root },
  )))
  const appendLocked = async (events, input, assertOwned) => {
    if (!input.type || !input.actor || !input.summary) throw new Error('Journey type, actor, and summary are required')
    const stableDuplicate = input.event_id ? events.find(event => event.event_id === input.event_id) : null
    if (stableDuplicate && !sameEffect(stableDuplicate, input)) throw new Error('Journey event ID conflict')
    if (stableDuplicate) {
      await syncExistingDurableJsonl(eventPath(root), stableDuplicate, {
        ...durableHooks, safeRoot: root, assertFence: assertOwned,
      })
      return { ...stableDuplicate, deduplicated: true }
    }
    const duplicate = previewDuplicate(events, input)
    if (duplicate) {
      await syncExistingDurableJsonl(eventPath(root), duplicate, {
        ...durableHooks, safeRoot: root, assertFence: assertOwned,
      })
      return { ...duplicate, deduplicated: true }
    }
    const payload = {
      schema_version: input.schema_version ?? 2, event_id: input.event_id ?? `journey:${randomUUID()}`, previous_hash: events.at(-1)?.event_hash ?? null,
      created_at: input.created_at ?? now(), type: input.type, actor: input.actor, summary: input.summary,
      run_id: input.run_id ?? null, attempt_id: input.attempt_id ?? null,
      artifact_id: input.artifact_id ?? input.bundle_id ?? null, artifact_digest: input.artifact_digest ?? null,
      evidence_refs: input.evidence_refs ?? [], application_state: input.application_state ?? null,
      output_evidence: input.output_evidence ?? null,
      reason: input.reason ?? null, review_status: input.status ?? null,
      reviewed_digest: input.reviewed_digest ?? null, resulting_digest: input.resulting_digest ?? null,
      previous_status: input.previous_status ?? null, resulting_status: input.resulting_status ?? null,
      source_path: input.source_path ?? null, submission_status: input.submission_status ?? null,
      query: input.query ?? null, result_id: input.result_id ?? null, feedback_type: input.feedback_type ?? null,
    }
    const event = { ...payload, event_hash: hash(payload) }
    validateReviewEvent(event)
    await appendDurableJsonl(eventPath(root), event, {
      ...durableHooks, safeRoot: root, assertFence: assertOwned,
    })
    return event
  }
  const append = input => mutex.run(async ({ assertOwned }) => appendLocked(validateJourneyEvents(await loadRows(root)), input, assertOwned))
  const transact = operation => mutex.run(async ({ assertOwned }) => {
    const events = validateJourneyEvents(await loadRows(root))
    return operation({ read: async () => events, append: input => appendLocked(events, input, assertOwned) })
  })
  const withExclusiveAccess = operation => mutex.run(operation)
  return { append, preflight, read, transact, withExclusiveAccess, root }
}
