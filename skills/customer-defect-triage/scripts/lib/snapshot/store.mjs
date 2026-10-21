import { mkdir, readFile, writeFile, link, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { isSnapshotId, validSnapshot } from './schema.mjs'

// Immutable content-addressed publications; the caller owns the injected service root.
export const createSnapshotStore = ({ outputDir }) => {
  if (!outputDir) throw new Error('snapshot_output_required')
  const root = join(outputDir, 'snapshots', 'no-progress', 'v1')
  const pathFor = (id) => join(root, `${id}.json`)
  return Object.freeze({
    read: async (id) => {
      if (!isSnapshotId(id)) return null
      try {
        const snapshot = JSON.parse(await readFile(pathFor(id), 'utf8'))
        return validSnapshot(snapshot) && snapshot.id === id ? snapshot : null
      } catch { return null }
    },
    write: async (snapshot) => {
      if (!validSnapshot(snapshot)) throw new Error('invalid_snapshot')
      await mkdir(root, { recursive: true })
      const temporary = join(root, `${snapshot.id}.${randomUUID()}.tmp`)
      try {
        await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, { flag: 'wx' })
        try { await link(temporary, pathFor(snapshot.id)) }
        catch (error) {
          if (error.code !== 'EEXIST') throw error
          let saved
          try { saved = JSON.parse(await readFile(pathFor(snapshot.id), 'utf8')) } catch { /* invalid publication */ }
          if (!validSnapshot(saved) || saved.id !== snapshot.id) throw new Error('snapshot_conflict')
        }
      } finally { await rm(temporary, { force: true }) }
      return { id: snapshot.id, asOf: snapshot.asOf }
    },
  })
}
