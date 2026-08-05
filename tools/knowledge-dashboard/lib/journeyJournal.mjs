import { createHash, randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { appendFile, link, mkdir, open, readFile, unlink } from 'node:fs/promises'
import { hostname as systemHostname } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const stable = value => Array.isArray(value)
  ? `[${value.map(stable).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
    : JSON.stringify(value)
const hash = value => `sha256:${createHash('sha256').update(stable(value)).digest('hex')}`
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))
const eventPath = root => join(root, 'events.jsonl')
const lockPath = root => join(root, '.journal.lock')
const execute = promisify(execFile)
const PROCESS_PROBE_TIMEOUT_MS = 4_000

const processIsAlive = pid => {
  if (!Number.isSafeInteger(pid) || pid < 1) return false
  try { process.kill(pid, 0); return true } catch (error) { return error.code === 'EPERM' }
}
const readProcessStart = async pid => {
  try {
    const { stdout } = await execute('/bin/ps', ['-p', String(pid), '-o', 'lstart='], { timeout: PROCESS_PROBE_TIMEOUT_MS })
    return stdout.trim() || null
  } catch { return null }
}
const SELF_PROCESS_START = readProcessStart(process.pid)
const readOwner = async root => {
  try { return JSON.parse(await readFile(lockPath(root), 'utf8')) } catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return null
    throw error
  }
}
const validOwner = owner => Boolean(
  owner && typeof owner.host === 'string' && Number.isSafeInteger(owner.pid)
  && typeof owner.process_start === 'string' && typeof owner.operation_id === 'string'
  && owner.operation_type === 'journey.append',
)
const removeIfPresent = async path => {
  try { await unlink(path) } catch (error) { if (error.code !== 'ENOENT') throw error }
}
const writeOwner = async (root, owner) => {
  const path = join(root, `.journal.${owner.operation_id}.tmp`)
  const handle = await open(path, 'wx', 0o600)
  try { await handle.writeFile(`${JSON.stringify(owner)}\n`, 'utf8'); await handle.sync() } finally { await handle.close() }
  return path
}
const reclaimable = async ({ owner, host, processAlive, processStart }) => {
  if (!validOwner(owner) || owner.host !== host) return false
  if (!await processAlive(owner.pid)) return true
  const actualStart = await processStart(owner.pid)
  return Boolean(actualStart && actualStart !== owner.process_start)
}
const reclaim = async (root, expected) => {
  const current = await readOwner(root)
  if (current?.operation_id !== expected.operation_id) return false
  await removeIfPresent(lockPath(root))
  return true
}

const acquire = async (root, {
  now, host = systemHostname(), pid = process.pid,
  processAlive = processIsAlive, processStart = readProcessStart, lockAttempts = 50,
}) => {
  await mkdir(root, { recursive: true })
  const currentStart = pid === process.pid && processStart === readProcessStart
    ? await SELF_PROCESS_START
    : await processStart(pid)
  if (!currentStart) throw new Error('Journey process start identity is unavailable')
  const owner = Object.freeze({
    schema_version: 1, host, pid, process_start: currentStart,
    operation_id: randomUUID(), operation_type: 'journey.append', acquired_at: now(),
  })
  const temporaryPath = await writeOwner(root, owner)
  try {
    for (let attempt = 0; attempt < lockAttempts; attempt += 1) {
      try {
        await link(temporaryPath, lockPath(root))
        return owner
      } catch (error) {
        if (error.code !== 'EEXIST') throw error
        const existing = await readOwner(root)
        if (await reclaimable({ owner: existing, host, processAlive, processStart })) await reclaim(root, existing)
        await delay(10)
      }
    }
    throw new Error('Journey journal is busy')
  } finally {
    await removeIfPresent(temporaryPath)
  }
}
const release = async (root, owner) => {
  const current = await readOwner(root)
  if (current?.operation_id === owner.operation_id) await removeIfPresent(lockPath(root))
}
const withLock = async (root, options, operation) => {
  const owner = await acquire(root, options)
  try { return await operation() } finally { await release(root, owner) }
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

const sameEffect = (event, input) => (
  event.type === input.type && event.actor === input.actor && event.summary === input.summary
  && event.run_id === (input.run_id ?? null) && event.attempt_id === (input.attempt_id ?? null)
  && event.artifact_id === (input.artifact_id ?? input.bundle_id ?? null)
  && event.artifact_digest === (input.artifact_digest ?? null)
  && stable(event.evidence_refs) === stable(input.evidence_refs ?? [])
  && event.application_state === (input.application_state ?? null)
  && event.reason === (input.reason ?? null) && event.review_status === (input.status ?? null)
)

export function createJourneyJournal(root, { now = () => new Date().toISOString(), ...lockOptions } = {}) {
  const read = async (filters = {}) => validateChain(await loadRows(root)).filter(event => matches(event, filters))
  const append = input => withLock(root, { now, ...lockOptions }, async () => {
    if (!input.type || !input.actor || !input.summary) throw new Error('Journey type, actor, and summary are required')
    const events = validateChain(await loadRows(root))
    const stableDuplicate = input.event_id ? events.find(event => event.event_id === input.event_id) : null
    if (stableDuplicate && !sameEffect(stableDuplicate, input)) throw new Error('Journey event ID conflict')
    if (stableDuplicate) return { ...stableDuplicate, deduplicated: true }
    const duplicate = previewDuplicate(events, input)
    if (duplicate) return { ...duplicate, deduplicated: true }
    const payload = {
      schema_version: 1, event_id: input.event_id ?? `journey:${randomUUID()}`, previous_hash: events.at(-1)?.event_hash ?? null,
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
