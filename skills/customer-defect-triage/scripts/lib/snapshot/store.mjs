import { validReminderSnapshot, REMINDER_SCHEMA } from './reminder.mjs'
import { mkdir, readFile, writeFile, link, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { isSnapshotId, validSnapshot as validNoProgressSnapshot } from './schema.mjs'

const validSnapshot = (value) => validNoProgressSnapshot(value) || validReminderSnapshot(value)

// Immutable content-addressed publications; the caller owns the injected service root.
export const createSnapshotStore = ({ outputDir }) => {
  if (!outputDir) throw new Error('snapshot_output_required')
  const rootFor = (reminder) => join(outputDir, 'snapshots', reminder ? 'reminders' : 'no-progress', 'v1')
  const pathFor = (id, reminder) => join(rootFor(reminder), `${id}.json`)
  return Object.freeze({
    read: async (id) => {
      if (!isSnapshotId(id)) return null
      for (const reminder of [true, false]) {
        try {
          const snapshot = JSON.parse(await readFile(pathFor(id, reminder), 'utf8'))
          if (validSnapshot(snapshot) && snapshot.id === id) return snapshot
        } catch { /* try the other versioned namespace */ }
      }
      return null
    },
    write: async (snapshot) => {
      if (!validSnapshot(snapshot)) throw new Error('invalid_snapshot')
      const reminder = snapshot.schemaVersion === REMINDER_SCHEMA
      const root = rootFor(reminder)
      await mkdir(root, { recursive: true })
      const temporary = join(root, `${snapshot.id}.${randomUUID()}.tmp`)
      try {
        await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, { flag: 'wx' })
        try { await link(temporary, pathFor(snapshot.id, reminder)) }
        catch (error) {
          if (error.code !== 'EEXIST') throw error
          let saved
          try { saved = JSON.parse(await readFile(pathFor(snapshot.id, reminder), 'utf8')) } catch { /* invalid publication */ }
          if (!validSnapshot(saved) || saved.id !== snapshot.id) throw new Error('snapshot_conflict')
        }
      } finally { await rm(temporary, { force: true }) }
      return { id: snapshot.id, asOf: snapshot.asOf }
    },
  })
}
