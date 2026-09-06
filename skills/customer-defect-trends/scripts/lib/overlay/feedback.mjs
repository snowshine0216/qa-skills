import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { readDraft } from './draftSchema.mjs'

export const FEEDBACK_LIMIT = 12

const LIST_FIELDS = Object.freeze(['deliverySurface', 'capability'])

const present = (overlay, field) => Boolean(overlay) && Object.hasOwn(overlay, field)

const sortedCopy = (value) => [...(value ?? [])].toSorted()

const sameList = (left, right) => {
  const a = sortedCopy(left)
  const b = sortedCopy(right)
  return a.length === b.length && a.every((item, index) => item === b[index])
}

export function fieldsChanged(overlay, draft) {
  const changed = []
  for (const field of LIST_FIELDS) {
    if (present(overlay, field) && !sameList(overlay[field], draft?.[field])) changed.push(field)
  }
  if (present(overlay, 'rcaClass') && (overlay.rcaClass ?? null) !== (draft?.rcaClass ?? null)) {
    changed.push('rcaClass')
  }
  if ((present(overlay, 'rcaClass') || present(overlay, 'rcaGist'))
    && (overlay.rcaGist ?? null) !== (draft?.rcaGist ?? null)) {
    changed.push('rcaGist')
  }
  return changed
}

export function shouldWriteFeedback({ overlay, draft, note } = {}) {
  if (!draft) return false
  const trimmed = typeof note === 'string' ? note.trim() : ''
  return fieldsChanged(overlay, draft).length > 0 || trimmed.length > 0
}

export function feedbackDir(outputRoot) {
  return join(outputRoot, 'judger-feedback')
}

export function safeIsoStamp(iso) {
  return String(iso ?? '').replaceAll(':', '-')
}

export function feedbackPath(outputRoot, key, at) {
  if (typeof key !== 'string' || key.includes('/') || key.includes('\\') || key.includes('..')) {
    throw new Error(`unsafe feedback key: ${key}`)
  }
  return join(feedbackDir(outputRoot), `${key}-${safeIsoStamp(at)}.json`)
}

export async function writeFeedback(outputRoot, entry) {
  const path = feedbackPath(outputRoot, entry.key, entry.at)
  await writeJsonAtomic(path, {
    key: entry.key,
    at: entry.at,
    fieldsChanged: [...(entry.fieldsChanged ?? [])],
    note: typeof entry.note === 'string' ? entry.note : '',
    draft: entry.draft,
    accepted: entry.accepted,
  })
  return path
}

const byAtDesc = (left, right) => String(right.at ?? '').localeCompare(String(left.at ?? ''))

export async function listRecentFeedback(outputRoot, limit = FEEDBACK_LIMIT) {
  const dir = feedbackDir(outputRoot)
  const entries = await readdir(dir, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const files = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
  const rows = await Promise.all(files.map((entry) => readJson(join(dir, entry.name), null)))
  return rows
    .filter((row) => row && typeof row === 'object' && !Array.isArray(row))
    .toSorted(byAtDesc)
    .slice(0, limit)
}

export async function maybeWriteJudgerFeedback({ outputRoot, key, overlay, note, at } = {}) {
  const draft = await readDraft(outputRoot, key)
  if (!shouldWriteFeedback({ overlay, draft, note })) return null
  return writeFeedback(outputRoot, {
    key,
    at,
    fieldsChanged: fieldsChanged(overlay, draft),
    note: typeof note === 'string' ? note : '',
    draft,
    accepted: overlay,
  })
}
