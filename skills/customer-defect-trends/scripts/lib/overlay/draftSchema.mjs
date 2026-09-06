import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { FORBIDDEN_RECORD_KEYS, RCA_CLASSES } from '../record/schema.mjs'

export const DRAFT_SCHEMA_VERSION = 'customer-defect-trends-draft/v1'

const DRAFT_KEYS = Object.freeze([
  'schemaVersion',
  'key',
  'deliverySurface',
  'capability',
  'rcaClass',
  'rcaGist',
])

const KEY_PATTERN = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/

const isStringArray = (value) => Array.isArray(value) && value.every((item) => typeof item === 'string')

const throwInvalid = (message) => {
  throw new Error(message)
}

function assertDraftKeys(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throwInvalid('draft must be an object')
  }
  const present = Object.keys(value)
  const extra = present.filter((key) => !DRAFT_KEYS.includes(key))
  if (extra.length > 0) {
    const forbidden = extra.find((key) => FORBIDDEN_RECORD_KEYS.includes(key))
    if (forbidden) throwInvalid(`draft must not store forbidden key: ${forbidden}`)
    throwInvalid(`draft has unexpected key: ${extra[0]}`)
  }
  const missing = DRAFT_KEYS.filter((key) => !Object.hasOwn(value, key))
  if (missing.length > 0) throwInvalid(`draft missing key: ${missing[0]}`)
}

export function validateDraft(draft) {
  assertDraftKeys(draft)
  if (draft.schemaVersion !== DRAFT_SCHEMA_VERSION) {
    throwInvalid(`schemaVersion must be ${DRAFT_SCHEMA_VERSION}`)
  }
  if (typeof draft.key !== 'string' || !KEY_PATTERN.test(draft.key)) {
    throwInvalid('key must be a Jira issue key')
  }
  if (!isStringArray(draft.deliverySurface)) throwInvalid('deliverySurface must be a string array')
  if (!isStringArray(draft.capability)) throwInvalid('capability must be a string array')
  if (!(draft.rcaClass === null || RCA_CLASSES.includes(draft.rcaClass))) {
    throwInvalid('rcaClass must be a closed RCA class or null')
  }
  if (draft.rcaClass === null && draft.rcaGist !== null) {
    throwInvalid('rcaGist must be null when rcaClass is null')
  }
  if (draft.rcaClass !== null && (typeof draft.rcaGist !== 'string' || draft.rcaGist.length === 0)) {
    throwInvalid('rcaGist is required when rcaClass is set')
  }
  return draft
}

export function draftPath(outputRoot, key) {
  if (typeof key !== 'string' || key.includes('/') || key.includes('\\') || key.includes('..')) {
    throw new Error(`unsafe draft key: ${key}`)
  }
  return join(outputRoot, 'drafts', `${key}.json`)
}

export async function writeDraft(outputRoot, draft) {
  const valid = validateDraft(draft)
  const path = draftPath(outputRoot, valid.key)
  await writeJsonAtomic(path, valid)
  return path
}

export async function readDraft(outputRoot, key) {
  const value = await readJson(draftPath(outputRoot, key), null)
  return value ? validateDraft(value) : null
}

const byKey = (left, right) => left.key.localeCompare(right.key)

const readListedDraft = async (path) => {
  try {
    const value = await readJson(path, null)
    return value ? validateDraft(value) : null
  } catch {
    return null
  }
}

export async function listDrafts(outputRoot) {
  const dir = join(outputRoot, 'drafts')
  const entries = await readdir(dir, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const files = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
  const drafts = await Promise.all(files.map((entry) => readListedDraft(join(dir, entry.name))))
  return drafts.filter(Boolean).toSorted(byKey)
}
