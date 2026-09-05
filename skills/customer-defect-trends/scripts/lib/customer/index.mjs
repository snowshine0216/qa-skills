import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'

export const CUSTOMER_INDEX_SCHEMA_VERSION = 'customer-defect-trends-customer-index/v1'

const INDEX_KEYS = Object.freeze(['schemaVersion', 'entries'])
const ENTRY_KEYS = Object.freeze(['key', 'customers', 'hasServiceNowCase'])
const KEY_PATTERN = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/
const LEFTOVER_RE = /\bINC\d+\b|\bSN\d+\b|microstrategy\.service-now\.com/i
const RECORD_SCHEMA_VERSION = 'customer-defect-trends-record/v1'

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
  assertExactKeys(entry, ENTRY_KEYS, 'customer index entry')
  if (typeof entry.key !== 'string' || !KEY_PATTERN.test(entry.key)) {
    throwInvalid('key must be a Jira issue key')
  }
  if (!Array.isArray(entry.customers) || !entry.customers.every((item) => typeof item === 'string')) {
    throwInvalid('customers must be a string array')
  }
  entry.customers.forEach(assertDisplayName)
  if (typeof entry.hasServiceNowCase !== 'boolean') {
    throwInvalid('hasServiceNowCase must be a boolean')
  }
}

const looksLikeTrendsRecord = (index) =>
  index.schemaVersion === RECORD_SCHEMA_VERSION
  || Object.hasOwn(index, 'defectRelease')
  || Object.hasOwn(index, 'overlay')

export function validateCustomerIndex(index) {
  assertObject(index, 'customer index')
  if (looksLikeTrendsRecord(index)) {
    throwInvalid('customer index must not be a Trends record')
  }
  assertExactKeys(index, INDEX_KEYS, 'customer index')
  if (index.schemaVersion !== CUSTOMER_INDEX_SCHEMA_VERSION) {
    throwInvalid(`schemaVersion must be ${CUSTOMER_INDEX_SCHEMA_VERSION}`)
  }
  if (!Array.isArray(index.entries)) throwInvalid('entries must be an array')
  index.entries.forEach(assertEntry)
  return index
}

export function customerIndexPath(outputRoot) {
  return join(outputRoot, 'live', 'customer-index.json')
}

const assertLivePath = (path) => {
  if (path.includes('/records/')) {
    throw new Error(`customer index must not resolve under records/: ${path}`)
  }
}

const toEntry = (entry) => ({
  key: entry.key,
  customers: [...entry.customers],
  hasServiceNowCase: entry.hasServiceNowCase,
})

export async function writeCustomerIndex(outputRoot, entries) {
  const path = customerIndexPath(outputRoot)
  assertLivePath(path)
  const index = {
    schemaVersion: CUSTOMER_INDEX_SCHEMA_VERSION,
    entries: (entries ?? []).map(toEntry),
  }
  validateCustomerIndex(index)
  await writeJsonAtomic(path, index)
  return path
}

export async function readCustomerIndex(outputRoot) {
  const value = await readJson(customerIndexPath(outputRoot), null)
  return value == null ? null : validateCustomerIndex(value)
}

export function indexByKey(index) {
  if (index == null) return new Map()
  return new Map(index.entries.map((entry) => [
    entry.key,
    { customers: [...entry.customers], hasServiceNowCase: entry.hasServiceNowCase },
  ]))
}
