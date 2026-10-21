import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { atomicJson } from '../../biIntake/store.mjs'
import { dueWindowEnd, nextReminderAt } from './schedule.mjs'
import { acquireHourLock } from '../../deploy/publicationLock.mjs'

export const SETTINGS_SCHEMA = 'customer-defect-triage/notification-settings/v1'
const QUEUES = ['noProgressEnabled', 'humanReviewEnabled']
const defaults = () => ({ schemaVersion: SETTINGS_SCHEMA, revision: 0,
  noProgressEnabled: true, humanReviewEnabled: true })
const exactKeys = ['humanReviewEnabled', 'noProgressEnabled', 'revision', 'schemaVersion']
const validBarriers = (value) => value && typeof value === 'object' && !Array.isArray(value)
  && Object.entries(value).every(([key, cycle]) => QUEUES.includes(key)
    && typeof cycle === 'string' && dueWindowEnd(cycle) !== null
    && cycle === new Date(Date.parse(cycle)).toISOString())
const validSettings = (value) => Boolean(value && typeof value === 'object'
  && JSON.stringify(Object.keys(value).filter((key) => key !== 'notBefore').toSorted()) === JSON.stringify(exactKeys)
  && value.schemaVersion === SETTINGS_SCHEMA && Number.isSafeInteger(value.revision)
  && (!Object.hasOwn(value, 'notBefore') || validBarriers(value.notBefore))
  && value.revision >= 0 && QUEUES.every((key) => typeof value[key] === 'boolean'))

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))

async function withSettingsLock(root, io, operation) {
  let release
  for (;;) {
    try { release = await acquireHourLock(root, io); break }
    catch (error) {
      if (error.code !== 'HOUR_PUBLICATION_BUSY') throw error
      await wait(10)
    }
  }
  try { return await operation() } finally { await release() }
}

const readSaved = async (path, io) => {
  try {
    const value = JSON.parse(await (io.readFile ?? readFile)(path, 'utf8'))
    const migrated = value && !Object.hasOwn(value, 'humanReviewEnabled')
      ? { ...value, humanReviewEnabled: true } : value
    if (!validSettings(migrated)) throw new Error('invalid_settings')
    return migrated
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw Object.assign(new Error('notification_settings_unavailable'), { cause: error })
  }
}

const validUpdate = (update) => update && typeof update === 'object'
  && Number.isSafeInteger(update.expectedRevision) && update.expectedRevision >= 0
  && Object.keys(update).every((key) => ['expectedRevision', ...QUEUES].includes(key))
  && QUEUES.some((key) => Object.hasOwn(update, key))
  && QUEUES.filter((key) => Object.hasOwn(update, key)).every((key) => typeof update[key] === 'boolean')

export const createNotificationSettingsStore = ({ outputDir, io = {}, lockIO = {}, now = () => new Date().toISOString() } = {}) => {
  if (!outputDir) throw new Error('notification_settings_output_required')
  const root = join(outputDir, 'runtime', 'notification-settings')
  const path = join(root, 'v1.json')
  return Object.freeze({
    read: async () => {
      return await readSaved(path, io) ?? defaults()
    },
    update: async (update) => {
      if (!validUpdate(update)) throw new Error('invalid_notification_settings')
      return withSettingsLock(join(root, 'lock'), lockIO, async () => {
        const current = await readSaved(path, io) ?? defaults()
        if (current.revision !== update.expectedRevision) return { conflict: true, current }
        const next = { ...current, revision: current.revision + 1 }
        for (const key of QUEUES) {
          if (!Object.hasOwn(update, key)) continue
          next[key] = update[key]
          if (current[key] === false && update[key] === true) {
            next.notBefore = { ...next.notBefore, [key]: nextReminderAt(now()) }
          }
        }
        await atomicJson(path, next, io)
        return next
      })
    },
  })
}
