import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { snapshotDir } from '../refresh/store.mjs'

export function migrationDir(outputRoot) {
  return join(outputRoot, 'migration')
}

export function migrationEventsPath(outputRoot) {
  return join(migrationDir(outputRoot), 'events.jsonl')
}

export function shadowReportPath(shadowRoot) {
  return join(shadowRoot, 'migration', 'shadow-report.json')
}

export function overlayAcceptsPath(outputRoot) {
  return join(outputRoot, 'overlay-accepts.jsonl')
}

export function snapshotExists(outputRoot, snapshotId) {
  if (typeof snapshotId !== 'string' || snapshotId.length === 0) return false
  return existsSync(snapshotDir(outputRoot, snapshotId))
}

export function missingSnapshotError(snapshotId) {
  return new Error(`snapshot missing: ${snapshotId}`)
}
