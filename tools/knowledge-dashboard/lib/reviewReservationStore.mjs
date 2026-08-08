import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createProcessMutex } from '../../../lib/processMutex.mjs'
import { writeDurableJson } from './durableAtomic.mjs'

const stable = value => value && typeof value === 'object' ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}` : JSON.stringify(value)
const digest = value => `sha256:${createHash('sha256').update(stable(value)).digest('hex')}`
const name = (artifactId, requestId) => `${createHash('sha256').update(`${artifactId}:${requestId}`).digest('hex')}.json`
const conflict = (message, existing, received) => Object.assign(new Error(message), { code: 'REVIEW_REQUEST_CONFLICT', details: { request_id: received.request_id, existing_payload_digest: existing.payload_digest, received_payload_digest: digest(received) } })

export function createReviewReservationStore({ root, now = () => new Date().toISOString(), lockOptions, hooks = {} } = {}) {
  const mutex = createProcessMutex(root, 'review-reservations', { operationType: 'review.reservation', ...lockOptions })
  const pathFor = (artifactId, requestId) => join(root, name(artifactId, requestId))
  const read = async (artifactId, requestId) => readFile(pathFor(artifactId, requestId), 'utf8').then(JSON.parse).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error))
  const write = async record => {
    const path = pathFor(record.artifact_id, record.request_id)
    await writeDurableJson(path, record)
    return record
  }
  const artifactRecords = async artifactId => Promise.all((await readdir(root).catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error)))
    .filter(file => file.endsWith('.json')).map(file => readFile(join(root, file), 'utf8').then(JSON.parse))).then(records => records.filter(record => record.artifact_id === artifactId))
  const run = (artifactId, input, operation) => mutex.run(async () => {
    if (!input?.request_id) throw new Error('Review request_id is required')
    await mkdir(root, { recursive: true })
    const existing = await read(artifactId, input.request_id)
    if (existing && existing.payload_digest !== digest(input)) throw conflict('Review request ID conflicts with an existing payload', existing, input)
    const active = (await artifactRecords(artifactId)).find(record => ['reserved', 'effect-applied'].includes(record.state) && record.request_id !== input.request_id)
    if (active) throw conflict('Artifact has an active review reservation', active, input)
    let record = existing ?? { schema_version: 1, artifact_id: artifactId, request_id: input.request_id, payload_digest: digest(input), payload: input, state: 'reserved', created_at: now(), event: null }
    if (!existing) { await write(record); await hooks.afterClaimPersisted?.(record) }
    const save = async patch => {
      record = await write({ ...record, ...patch, updated_at: now() })
      return record
    }
    return operation({ record, replay: record.state === 'completed', save })
  })
  const reserve = (artifactId, input) => run(artifactId, input, async ({ record, replay }) => ({ ...record, deduplicated: replay, in_progress: !replay && record.created_at !== now() }))
  const complete = (artifactId, requestId, event) => run(artifactId, { request_id: requestId }, async ({ save }) => save({ state: 'completed', event }))
  const records = async () => Promise.all((await readdir(root).catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error)))
    .filter(file => file.endsWith('.json')).map(file => readFile(join(root, file), 'utf8').then(JSON.parse)))
  const reconcile = async handler => {
    const pending = (await records()).filter(record => ['reserved', 'effect-applied'].includes(record.state))
    const results = []
    for (const record of pending) results.push(await handler(record))
    return { recovered: results.length, results }
  }
  return Object.freeze({ run, reserve, complete, read, records, reconcile })
}
