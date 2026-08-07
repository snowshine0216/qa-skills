import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createProcessMutex } from '../../../lib/processMutex.mjs'

const stable = value => value && typeof value === 'object'
  ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
  : JSON.stringify(value)
const digest = value => `sha256:${createHash('sha256').update(stable(value)).digest('hex')}`
const fileName = (artifactId, requestId) => `${createHash('sha256').update(`${artifactId}:${requestId}`).digest('hex')}.json`
const conflict = (existing, received) => Object.assign(new Error('Review request ID conflicts with an existing payload'), {
  code: 'REVIEW_REQUEST_CONFLICT', details: { request_id: received.request_id, existing_payload_digest: existing.payload_digest, received_payload_digest: digest(received) },
})

export function createReviewReservationStore({ root, now = () => new Date().toISOString(), lockOptions } = {}) {
  const mutex = createProcessMutex(root, 'review-reservations', { operationType: 'review.reservation', ...lockOptions })
  const read = async (artifactId, requestId) => readFile(join(root, fileName(artifactId, requestId)), 'utf8').then(JSON.parse).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error))
  const reserve = (artifactId, input) => mutex.run(async () => {
    if (!input?.request_id) throw new Error('Review request_id is required')
    await mkdir(root, { recursive: true })
    const existing = await read(artifactId, input.request_id)
    if (existing) {
      if (existing.payload_digest !== digest(input)) throw conflict(existing, input)
      return { ...existing, deduplicated: true }
    }
    const record = Object.freeze({ schema_version: 1, artifact_id: artifactId, request_id: input.request_id, payload_digest: digest(input), payload: input, state: 'reserved', created_at: now(), event: null })
    const path = join(root, fileName(artifactId, input.request_id))
    const temporary = `${path}.${process.pid}.tmp`
    await writeFile(temporary, `${JSON.stringify(record)}\n`, 'utf8'); await rename(temporary, path)
    return { ...record, deduplicated: false }
  })
  const complete = (artifactId, requestId, event) => mutex.run(async () => {
    const existing = await read(artifactId, requestId)
    if (!existing || existing.request_id !== requestId) throw new Error('Review reservation is missing')
    const record = { ...existing, state: 'completed', event }
    const path = join(root, fileName(artifactId, requestId)); const temporary = `${path}.${process.pid}.tmp`
    await writeFile(temporary, `${JSON.stringify(record)}\n`, 'utf8'); await rename(temporary, path)
    return record
  })
  return Object.freeze({ reserve, complete, read })
}
