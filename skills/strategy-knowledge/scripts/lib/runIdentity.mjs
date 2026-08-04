import { randomBytes as defaultRandomBytes } from 'node:crypto'
import { isAbsolute, join } from 'node:path'

const RUN_ID = /^[a-z0-9][A-Za-z0-9._-]{0,127}$/
const safePart = value => String(value ?? '')
  .trim()
  .toLowerCase()
  .replace(/[^a-z0-9._-]+/g, '-')
  .replace(/^-+|-+$/g, '')

export const isRunId = value => typeof value === 'string' && RUN_ID.test(value)

export function createRunId({ sourceId, release, now = () => new Date(), randomBytes = defaultRandomBytes }) {
  const timestamp = now().toISOString().replace(/[-:.]/g, '')
  const bytes = randomBytes(4)
  if (!Buffer.isBuffer(bytes) || bytes.length !== 4) throw new Error('Run ID requires exactly four random bytes')
  const nonce = bytes.toString('hex')
  const runId = [safePart(sourceId), safePart(release), timestamp, nonce].filter(Boolean).join('-')
  if (!isRunId(runId)) throw new Error('Generated run ID is not path safe')
  return runId
}

export function createAttemptId(runId, sequence) {
  if (!isRunId(runId) || !Number.isSafeInteger(sequence) || sequence < 1 || sequence > 999) {
    throw new Error('Attempt ID requires a safe run ID and sequence 1..999')
  }
  return `${runId}-a${String(sequence).padStart(3, '0')}`
}

export function resolveRunDirectory(syncRoot, runId) {
  if (!isAbsolute(syncRoot)) throw new Error('Sync root must be absolute')
  if (!isRunId(runId)) throw new Error('Run ID is not path safe')
  return join(syncRoot, 'runs', runId)
}
