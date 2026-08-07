import { createHash, randomUUID } from 'node:crypto'
import { link, mkdir, open, readFile, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { createProcessMutex } from '../../../lib/processMutex.mjs'
import { canonicalRetrievalFeedbackRequest, recursiveStableStringify, selectedResultSnapshot } from './retrievalFeedbackModel.mjs'

const digest = value => `sha256:${createHash('sha256').update(recursiveStableStringify(value)).digest('hex')}`
const remove = async path => { try { await unlink(path) } catch (error) { if (error.code !== 'ENOENT') throw error } }
const syncDirectory = async root => { const handle = await open(root, 'r'); try { await handle.sync() } finally { await handle.close() } }
const conflict = (claim, request) => Object.assign(new Error('Retrieval feedback request ID conflict'), { code: 'REQUEST_ID_CONFLICT', details: { request_id: request.request_id, existing_payload_digest: claim.payload_digest, received_payload_digest: digest(request) } })
const readClaim = async (root, request) => {
  try {
    const record = JSON.parse(await readFile(join(root, `${request.request_id}.json`), 'utf8'))
    if (record.payload_digest !== digest(request)) throw conflict(record, request)
    return Object.freeze(record)
  } catch (error) { if (error.code === 'ENOENT') return null; throw error }
}
const publish = async (root, record) => {
  await mkdir(root, { recursive: true })
  const finalPath = join(root, `${record.request_id}.json`), temporaryPath = join(root, `.${record.request_id}.${randomUUID()}.tmp`)
  try {
    const handle = await open(temporaryPath, 'wx', 0o600)
    try { await handle.writeFile(`${JSON.stringify(record)}\n`); await handle.sync() } finally { await handle.close() }
    await link(temporaryPath, finalPath); await syncDirectory(root)
    return { record, existing: false }
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    const existing = await readClaim(root, record.payload)
    return { record: existing, existing: true }
  } finally { await remove(temporaryPath) }
}
const complete = async (root, claim, effects) => {
  if (claim.effects_complete === true) return claim
  const completed = Object.freeze({ ...claim, ...effects, effects_complete: true })
  const finalPath = join(root, `${claim.request_id}.json`), temporaryPath = join(root, `.${claim.request_id}.${randomUUID()}.tmp`)
  try {
    const handle = await open(temporaryPath, 'wx', 0o600)
    try { await handle.writeFile(`${JSON.stringify(completed)}\n`); await handle.sync() } finally { await handle.close() }
    await rename(temporaryPath, finalPath); await syncDirectory(root)
    return completed
  } finally { await remove(temporaryPath) }
}
const claimedEvents = (request, result, createdAt) => {
  const selected = selectedResultSnapshot(result, request.rank)
  const feedback = Object.freeze({ schema_version: 2, request_id: request.request_id, event_id: `feedback:${request.request_id}`, created_at: createdAt, action: 'feedback', query: request.query, reviewer: request.reviewer, note: request.note, selected_result: selected })
  const activity = Object.freeze({ schema_version: 1, event_id: `journey:retrieval-feedback:${request.request_id}`, created_at: createdAt, type: 'retrieval.feedback', actor: request.reviewer, summary: `Feedback recorded for ${selected.artifact_id}`, run_id: null, attempt_id: null, artifact_id: selected.artifact_id, artifact_digest: selected.artifact_digest, evidence_refs: [feedback.event_id], application_state: 'not-applied', reason: request.note, review_status: null })
  return Object.freeze({ feedback, activity })
}

const durableEffect = ({ deduplicated, ...event }) => event

export function createRetrievalFeedbackRequestStore({ root, retrieve, persistFeedback, persistActivity, now = () => new Date().toISOString(), afterClaimPersisted = async () => {}, afterFeedbackPersisted = async () => {}, afterActivityPersisted = async () => {}, lockOptions } = {}) {
  const mutex = createProcessMutex(root, 'retrieval-feedback-requests', { operationType: 'retrieval-feedback.request', busyLabel: 'Retrieval feedback request', ...lockOptions })
  const submit = input => mutex.run(async () => {
    const request = canonicalRetrievalFeedbackRequest(input)
    let claim = await readClaim(root, request), existing = Boolean(claim)
    if (!claim) {
      const retrieval = await retrieve({ query: request.query, limit: request.limit })
      const result = retrieval.results?.[request.rank - 1]
      if (!result || result.artifact_id !== request.result_id || result.digest !== request.result_digest) throw Object.assign(new Error('Retrieved result no longer matches this feedback request'), { code: 'RETRIEVAL_RESULT_STALE' })
      const events = claimedEvents(request, result, now())
      const candidate = Object.freeze({ schema_version: 1, request_id: request.request_id, payload_digest: digest(request), payload: request, created_at: events.feedback.created_at, feedback_event_id: events.feedback.event_id, activity_event_id: events.activity.event_id, selected_result: events.feedback.selected_result, feedback_event: events.feedback, activity_event: events.activity })
      const published = await publish(root, candidate); claim = published.record; existing = published.existing
    }
    await afterClaimPersisted({ request, claim })
    if (claim.effects_complete === true) return Object.freeze({ disposition: 'existing', feedback: claim.feedback_event, activity_event: claim.activity_event })
    const feedback = durableEffect(await persistFeedback(claim.feedback_event))
    await afterFeedbackPersisted({ request, claim, feedback })
    const activityEvent = durableEffect(await persistActivity(claim.activity_event))
    await afterActivityPersisted({ request, claim, activityEvent })
    await complete(root, claim, { feedback_event: feedback, activity_event: activityEvent })
    return Object.freeze({ disposition: existing ? 'existing' : 'created', feedback, activity_event: activityEvent })
  })
  return Object.freeze({ submit })
}
