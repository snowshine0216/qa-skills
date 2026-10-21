import { validReminderSnapshot } from '../snapshot/reminder.mjs'
import { validSnapshot as validNoProgressSnapshot } from '../snapshot/schema.mjs'
import { createServer } from 'node:http'
import { DEFAULT_BIND } from './constants.mjs'
import { handleRequest } from './router.mjs'
import { createNotificationSettingsStore } from '../notification/reminder/settingsStore.mjs'

export { DEFAULT_BIND }

export const createTriageServer = (options = {}) => {
  const retained = new Map()
  const snapshotStore = options.snapshotStore ?? {
    read: async (id) => retained.get(id) ?? null,
    write: async (snapshot) => {
      if (!validNoProgressSnapshot(snapshot) && !validReminderSnapshot(snapshot)) throw new Error('invalid_snapshot')
      retained.set(snapshot.id, structuredClone(snapshot))
    },
  }
  const notificationSettingsStore = options.notificationSettingsStore
    ?? (options.outputDir ? createNotificationSettingsStore({ outputDir: options.outputDir, now: options.now }) : null)
  return createServer((request, response) => {
    handleRequest(request, response, { ...options, snapshotStore, notificationSettingsStore }).catch(() => {
      if (!response.headersSent) {
        response.writeHead(500, { 'content-type': 'application/json' })
        response.end('{"error":"internal_error"}\n')
      }
    })
  })

}
