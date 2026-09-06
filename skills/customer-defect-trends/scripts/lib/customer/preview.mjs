import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { SCHEMA_VERSION } from '../record/schema.mjs'

export const ISSUE_PREVIEW_SCHEMA_VERSION = 'customer-defect-trends-issue-preview/v1'

const INDEX_KEYS = Object.freeze(['schemaVersion', 'entries'])
const ENTRY_KEYS = Object.freeze(['key', 'summary', 'status', 'customers'])
const KEY_PATTERN = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/
const LEFTOVER_RE = /\bINC\d+\b|\bSN\d+\b|microstrategy\.service-now\.com/i
const throwInvalid = (message) => {
  throw new Error(message)
}

function assertObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throwInvalid(`${label} must be an object`)
  }
}

function assertExactKeys(value, keys, label) {
  assertObject(value, label)
  const present = Object.keys(value)
  const extra = present.filter((key) => !keys.includes(key))
  if (extra.length > 0) throwInvalid(`${label} has unexpected key: ${extra[0]}`)
  const missing = keys.filter((key) => !Object.hasOwn(value, key))
  if (missing.length > 0) throwInvalid(`${label} missing key: ${missing[0]}`)
}

const assertDisplayName = (name) => {
  if (typeof name !== 'string' || name.trim().length === 0) {
    throwInvalid('customer display name must be a nonempty string')
  }
  if (LEFTOVER_RE.test(name)) {
    throwInvalid('customer display name must not contain INC or SN ids')
  }
}

function assertEntry(entry) {
  assertExactKeys(entry, ENTRY_KEYS, 'issue preview entry')
  if (typeof entry.key !== 'string' || !KEY_PATTERN.test(entry.key)) {
    throwInvalid('key must be a Jira issue key')
  }
  if (typeof entry.summary !== 'string') throwInvalid('summary must be a string')
  if (typeof entry.status !== 'string') throwInvalid('status must be a string')
  if (!Array.isArray(entry.customers) || !entry.customers.every((item) => typeof item === 'string')) {
    throwInvalid('customers must be a string array')
  }
  entry.customers.forEach(assertDisplayName)
}

const looksLikeTrendsRecord = (preview) =>
  preview.schemaVersion === SCHEMA_VERSION
  || Object.hasOwn(preview, 'defectRelease')
  || Object.hasOwn(preview, 'overlay')

export function validateIssuePreview(preview) {
  assertObject(preview, 'issue preview')
  if (looksLikeTrendsRecord(preview)) {
    throwInvalid('issue preview must not be a Trends record')
  }
  assertExactKeys(preview, INDEX_KEYS, 'issue preview')
  if (preview.schemaVersion !== ISSUE_PREVIEW_SCHEMA_VERSION) {
    throwInvalid(`schemaVersion must be ${ISSUE_PREVIEW_SCHEMA_VERSION}`)
  }
  if (!Array.isArray(preview.entries)) throwInvalid('entries must be an array')
  preview.entries.forEach(assertEntry)
  return preview
}

export function issuePreviewPath(outputRoot) {
  return join(outputRoot, 'live', 'issue-preview.json')
}

const assertLivePath = (path) => {
  if (path.includes('/records/')) {
    throw new Error(`issue preview must not resolve under records/: ${path}`)
  }
}

const toEntry = (entry) => ({
  key: entry.key,
  summary: typeof entry.summary === 'string' ? entry.summary : '',
  status: typeof entry.status === 'string' ? entry.status : '',
  customers: [...entry.customers],
})

export async function writeIssuePreview(outputRoot, entries) {
  const path = issuePreviewPath(outputRoot)
  assertLivePath(path)
  const preview = {
    schemaVersion: ISSUE_PREVIEW_SCHEMA_VERSION,
    entries: (entries ?? []).map(toEntry),
  }
  validateIssuePreview(preview)
  await writeJsonAtomic(path, preview)
  return path
}

export async function readIssuePreview(outputRoot) {
  const value = await readJson(issuePreviewPath(outputRoot), null)
  return value == null ? null : validateIssuePreview(value)
}

export function previewByKey(preview) {
  if (preview == null) return new Map()
  const entries = preview.entries ?? []
  return new Map(entries.map((entry) => [
    entry.key,
    {
      summary: typeof entry.summary === 'string' ? entry.summary : '',
      status: typeof entry.status === 'string' ? entry.status : '',
      customers: Array.isArray(entry.customers) ? [...entry.customers] : [],
    },
  ]))
}
