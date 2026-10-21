import { ensureOccurrence, claimOccurrence, cancelOccurrence, recordReceipt, missOccurrence } from './occurrence.mjs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { atomicJson } from '../../biIntake/store.mjs'
import { acquireHourLock } from '../../deploy/publicationLock.mjs'

const SCHEMA = 'customer-defect-triage/reminder-occurrences/v1'
const statuses = ['pending', 'sending', 'delivered', 'failed', 'uncertain', 'cancelled', 'missed']
const empty = () => ({ schemaVersion: SCHEMA, occurrences: [] })
const validOccurrence = (item) => item && ['no-progress', 'human-review'].includes(item.queue) && item.channel === 'teams'
  && typeof item.id === 'string' && typeof item.cycleAt === 'string'
  && (item.snapshotId === null || /^[a-f0-9]{64}$/.test(item.snapshotId))
  && statuses.includes(item.status) && Number.isSafeInteger(item.attempts)
  && Array.isArray(item.receipts)
const validState = (state) => state?.schemaVersion === SCHEMA && Array.isArray(state.occurrences)
  && state.occurrences.every(validOccurrence)

const lockWait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function serialized(lockPath, io, operation) {
  let release
  for (;;) {
    try { release = await acquireHourLock(lockPath, io); break }
    catch (error) {
      if (error.code !== 'HOUR_PUBLICATION_BUSY') throw error
      await lockWait(10)
    }
  }
  try { return await operation() } finally { await release() }
}

export const createReminderOccurrenceStore = ({ outputDir, io = {}, lockIO = {} } = {}) => {
  if (!outputDir) throw new Error('reminder_output_required')
  const root = join(outputDir, 'runtime', 'reminders')
  const path = join(root, 'v1.json')
  const read = async () => {
    try {
      const state = JSON.parse(await (io.readFile ?? readFile)(path, 'utf8'))
      if (!validState(state)) throw new Error('invalid_reminder_occurrences')
      return state
    } catch (error) {
      if (error.code === 'ENOENT') return empty()
      throw Object.assign(new Error('reminder_occurrences_unavailable'), { cause: error })
    }
  }
  const save = async (state) => atomicJson(path, state, io)
  const change = (operation) => serialized(join(root, 'lock'), lockIO, async () => {
    const state = await read()
    const result = operation(state)
    if (result.state !== state) await save(result.state)
    return result.value
  })
  return Object.freeze({
    read,
    claimMany: (inputs) => change((state) => {
      const result = inputs.reduce((acc, input) => {
        const next = claimOccurrence(acc.state, input)
        return { state: next.state, value: [...acc.value, next.value] }
      }, { state, value: [] })
      return result.value.some((item) => item.status === 'busy')
        ? { state, value: [] } : result
    }),
    ensure: (input) => change((state) => ensureOccurrence(state, input)),
    claim: (input) => change((state) => claimOccurrence(state, input)),
    cancelClaim: (id, now) => change((state) => cancelOccurrence(state, id, now)),
    receipt: (id, receipt) => change((state) => recordReceipt(state, id, receipt)),
    miss: (cycleAt, now, queue) => change((state) => missOccurrence(state, cycleAt, now, queue)),
  })
}
