import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { decisionFromSidecar, decorateRecord } from './readerState.mjs'

export function assessmentsDir(snapshotRoot) {
  return join(snapshotRoot, 'assessments')
}

export async function loadAssessment(snapshotRoot, key) {
  if (!snapshotRoot || typeof key !== 'string' || key.includes('/') || key.includes('\\') || key.includes('..')) {
    return null
  }
  return readJson(join(assessmentsDir(snapshotRoot), `${key}.json`), null)
}

export async function loadAssessments(snapshotRoot) {
  if (!snapshotRoot) return []
  const dir = assessmentsDir(snapshotRoot)
  const entries = await readdir(dir, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const files = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
  const loaded = await Promise.all(files.map((entry) => readJson(join(dir, entry.name), null)))
  return loaded.filter(Boolean)
}

export function decorateWithSidecar({ record, assessment = null, draft = null, now } = {}) {
  return decorateRecord({
    record,
    assessment,
    decision: decisionFromSidecar(record, assessment, now),
    draft,
  })
}

export async function decorateRecordsFromSidecars(records, snapshotRoot, drafts = []) {
  const list = records ?? []
  if (!snapshotRoot) return list
  const assessments = await loadAssessments(snapshotRoot)
  if (assessments.length === 0) return list
  const byKey = new Map(assessments.map((assessment) => [assessment.key, assessment]))
  const draftByKey = new Map((drafts ?? []).map((draft) => [draft.key, draft]))
  return list.map((record) => decorateWithSidecar({
    record,
    assessment: byKey.get(record.key) ?? null,
    draft: draftByKey.get(record.key) ?? null,
  }))
}
