import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readCurrent } from './pointer.mjs'
import { snapshotDir } from './store.mjs'

export async function resolvePublishedRoot(outputRoot) {
  const current = await readCurrent(outputRoot)
  const publishedRoot = current?.snapshotId
    ? snapshotDir(outputRoot, current.snapshotId)
    : outputRoot
  return { outputRoot, publishedRoot, current }
}

export async function resolveRecordsRoot(dir) {
  const resolved = await resolvePublishedRoot(dir)
  if (resolved.current == null && existsSync(join(dir, 'records'))) {
    return { ...resolved, publishedRoot: dir }
  }
  return resolved
}
