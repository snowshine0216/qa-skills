import { join } from 'node:path'

export function snapshotDir(outputRoot, snapshotId) {
  return join(outputRoot, 'snapshots', snapshotId)
}

export function historyRoot(snapshotRoot) {
  return join(snapshotRoot, 'history')
}

export function createSnapshotId(now = () => new Date().toISOString()) {
  const stamp = typeof now === 'function' ? now() : now
  return String(stamp).replaceAll(':', '-').replaceAll('.', '-')
}

function assertKey(key) {
  if (typeof key !== 'string' || key.includes('/') || key.includes('\\') || key.includes('..')) {
    throw new Error(`unsafe record key: ${key}`)
  }
  return key
}

export function timingPath(snapshotRoot, key) {
  return join(snapshotRoot, 'timing', `${assertKey(key)}.json`)
}

export function evidencePath(snapshotRoot, key) {
  return join(snapshotRoot, 'evidence', `${assertKey(key)}.json`)
}

export function assessmentPath(snapshotRoot, key) {
  return join(snapshotRoot, 'assessments', `${assertKey(key)}.json`)
}
