import { createHash, randomUUID } from 'node:crypto'
import { link, mkdir, open, readFile, readdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'

const REQUEST_KEYS = Object.freeze(['request_id', 'artifact_id', 'artifact_digest', 'reviewer', 'note'])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SHA256 = /^sha256:[a-f0-9]{64}$/
const stable = value => Array.isArray(value)
  ? `[${value.map(stable).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
    : JSON.stringify(value)
const digest = value => `sha256:${createHash('sha256').update(stable(value)).digest('hex')}`
const conflictError = (existing, received) => {
  const differingFields = REQUEST_KEYS.filter(key => existing.payload?.[key] !== received.payload[key])
  return Object.assign(new Error(`Feedback request ID conflict: differing fields [${differingFields.join(', ')}]`), {
    code: 'FEEDBACK_REQUEST_CONFLICT',
    diff: Object.freeze({
      request_id: received.request_id, differing_fields: differingFields,
      existing_payload_digest: existing.payload_digest, received_payload_digest: received.payload_digest,
    }),
  })
}

const requiredText = (value, label) => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} is required`)
  return value.trim()
}

const canonicalRequest = input => {
  if (!input || Object.keys(input).some(key => !REQUEST_KEYS.includes(key))) throw new Error('Feedback contains unknown fields')
  if (!UUID.test(input.request_id ?? '')) throw new Error('Feedback request_id must be a UUID')
  if (!SHA256.test(input.artifact_digest ?? '')) throw new Error('Feedback requires a full SHA-256 artifact digest')
  return Object.freeze({
    request_id: input.request_id.toLowerCase(),
    artifact_id: requiredText(input.artifact_id, 'Feedback artifact'),
    artifact_digest: input.artifact_digest,
    reviewer: requiredText(input.reviewer, 'Feedback reviewer'),
    note: requiredText(input.note, 'Feedback note'),
  })
}

const claimRecord = (input, claimedAt, context = {}) => Object.freeze({
  schema_version: 1,
  request_id: input.request_id,
  payload_digest: digest(input),
  payload: input,
  feedback_event_id: `feedback:${input.request_id}`,
  activity_event_id: `journey:feedback:${input.request_id}`,
  claimed_at: claimedAt,
  context: Object.freeze({ submission_status: context.submission_status ?? null, source_path: context.source_path ?? null }),
})

const removeTemporary = async path => {
  try { await unlink(path) } catch (error) { if (error.code !== 'ENOENT') throw error }
}
const syncDirectory = async root => {
  const handle = await open(root, 'r')
  try { await handle.sync() } finally { await handle.close() }
}

const publishClaim = async (root, record) => {
  await mkdir(root, { recursive: true })
  const finalPath = join(root, `${record.request_id}.json`)
  const temporaryPath = join(root, `.${record.request_id}.${randomUUID()}.tmp`)
  try {
    const handle = await open(temporaryPath, 'wx', 0o600)
    try {
      await handle.writeFile(`${JSON.stringify(record)}\n`, 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
  } catch (error) {
    await removeTemporary(temporaryPath)
    throw error
  }
  try {
    await link(temporaryPath, finalPath)
    await syncDirectory(root)
    return { record, deduplicated: false }
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    const existing = JSON.parse(await readFile(finalPath, 'utf8'))
    if (existing.payload_digest !== record.payload_digest) throw conflictError(existing, record)
    return { record: Object.freeze(existing), deduplicated: true }
  } finally {
    await removeTemporary(temporaryPath)
  }
}

const readClaim = async (root, record) => {
  try {
    const existing = JSON.parse(await readFile(join(root, `${record.request_id}.json`), 'utf8'))
    if (existing.payload_digest !== record.payload_digest) throw conflictError(existing, record)
    return Object.freeze(existing)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

const feedbackEffect = (request, claim) => ({
  ...request, ...claim.context, action: 'feedback', event_id: claim.feedback_event_id,
})

const activityEffect = (request, claim) => ({
  schema_version: claim.context?.submission_status && claim.context?.source_path ? 2 : 1,
  event_id: claim.activity_event_id,
  type: 'artifact.feedback', actor: request.reviewer,
  summary: `Feedback recorded for ${request.artifact_id}`,
  artifact_id: request.artifact_id, artifact_digest: request.artifact_digest,
  evidence_refs: [claim.feedback_event_id], application_state: 'not-applied', reason: request.note,
  submission_status: claim.context?.submission_status, source_path: claim.context?.source_path, feedback_type: 'artifact',
})

export function createFeedbackRequestStore({
  root, persistFeedback, persistActivity,
  afterClaimPersisted = async () => {}, afterFeedbackPersisted = async () => {},
  now = () => new Date().toISOString(),
}) {
  const submit = async (input, { validateNew } = {}) => {
    const request = canonicalRequest(input)
    const candidate = claimRecord(request, now())
    const existing = await readClaim(root, candidate)
    const context = existing ? existing.context : await validateNew?.(request)
    const claim = existing
      ? { record: existing, deduplicated: true }
      : await publishClaim(root, claimRecord(request, candidate.claimed_at, context))
    await afterClaimPersisted({ request, claim: claim.record })
    const event = await persistFeedback(feedbackEffect(request, claim.record))
    await afterFeedbackPersisted({ request, claim: claim.record, event })
    const activityEvent = await persistActivity(activityEffect(request, claim.record))
    return Object.freeze({ event, activity_event: activityEvent, deduplicated: claim.deduplicated })
  }
  const claims = async () => Promise.all((await readdir(root).catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error)))
    .filter(file => file.endsWith('.json')).map(file => readFile(join(root, file), 'utf8').then(JSON.parse)))
  const reconcileAll = async () => {
    const records = await claims()
    const results = []
    for (const record of records) results.push(await submit(record.payload))
    return { recovered: results.length, results }
  }
  return Object.freeze({ submit, claims, reconcileAll })
}
