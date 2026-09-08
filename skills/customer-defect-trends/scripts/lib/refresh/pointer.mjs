import { unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'

export const CURRENT_SCHEMA_VERSION = 'customer-defect-trends-current/v1'

export function currentPath(outputRoot) {
  return join(outputRoot, 'CURRENT.json')
}

export function pendingPath(outputRoot) {
  return join(outputRoot, 'runs', 'pending.json')
}

export function normalizeCurrent(value = {}) {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    snapshotId: value.snapshotId,
    reviewRevision: Number.isFinite(value.reviewRevision) ? value.reviewRevision : 0,
    publishedAt: value.publishedAt,
    assessmentStatus: value.assessmentStatus ?? 'pending',
    assessmentIntegrated: value.assessmentIntegrated === true,
    fullRefreshComplete: value.fullRefreshComplete === true,
    refreshStatus: value.refreshStatus ?? 'published',
  }
}

export async function readCurrent(outputRoot) {
  const value = await readJson(currentPath(outputRoot), null)
  return value == null ? null : normalizeCurrent(value)
}

export async function writeCurrent(outputRoot, value) {
  const current = normalizeCurrent(value)
  await writeJsonAtomic(currentPath(outputRoot), current)
  return current
}

export async function readPending(outputRoot) {
  return readJson(pendingPath(outputRoot), null)
}

export async function writePending(outputRoot, pending) {
  await writeJsonAtomic(pendingPath(outputRoot), pending)
  return pending
}

export async function clearPending(outputRoot) {
  try {
    await unlink(pendingPath(outputRoot))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}
