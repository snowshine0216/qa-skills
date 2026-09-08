import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { digestOf } from '../delivery/digest.mjs'
import { readCurrent, writeCurrent } from '../refresh/pointer.mjs'
import { missingSnapshotError, migrationEventsPath, snapshotExists } from './paths.mjs'
import { MIGRATION_EVENT_SCHEMA_VERSION } from './schema.mjs'

export { migrationEventsPath }

export function buildMigrationEvent(input = {}) {
  const body = {
    schemaVersion: MIGRATION_EVENT_SCHEMA_VERSION,
    action: input.action,
    fromSnapshotId: input.fromSnapshotId ?? null,
    toSnapshotId: input.toSnapshotId ?? null,
    at: input.at ?? new Date().toISOString(),
  }
  return {
    ...body,
    reportDigest: input.reportDigest ?? digestOf(body),
  }
}

export async function appendMigrationEvent(outputRoot, event) {
  const path = migrationEventsPath(outputRoot)
  await mkdir(dirname(path), { recursive: true })
  await appendFile(path, `${JSON.stringify(event)}\n`)
  return path
}

export async function listMigrationEvents(outputRoot) {
  const text = await readFile(migrationEventsPath(outputRoot), 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return ''
    throw error
  })
  return text.split('\n').filter((line) => line.length > 0).map((line) => JSON.parse(line))
}

export async function commitMigrationAction({
  outputRoot,
  action,
  fromSnapshotId,
  toSnapshotId,
  at,
  reportDigest = null,
} = {}) {
  if (!snapshotExists(outputRoot, toSnapshotId)) throw missingSnapshotError(toSnapshotId)
  const current = await readCurrent(outputRoot)
  const next = await writeCurrent(outputRoot, { ...(current ?? {}), snapshotId: toSnapshotId })
  const event = buildMigrationEvent({
    action,
    fromSnapshotId: fromSnapshotId ?? current?.snapshotId ?? null,
    toSnapshotId,
    at,
    reportDigest,
  })
  await appendMigrationEvent(outputRoot, event)
  return { current: next, event }
}
