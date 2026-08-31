// PURE: author coverage-receipt validation against a v2 contract. No I/O.
import { isPlainObject } from '../contract/canonicalize.mjs'
import { CONTRACT_SCHEMA_VERSION_V2 } from '../contract/schema.mjs'
import { exactKeyErrors } from '../contract/validateKeys.mjs'
import { approvedPathAllowlist } from './approvedPaths.mjs'

export const COVERAGE_RECEIPT_VERSION = 'author-coverage-receipt/v1'
export const COVERAGE_RECEIPT_KEYS = Object.freeze(['version', 'cases'])
export const COVERAGE_RECEIPT_CASE_KEYS = Object.freeze(['id', 'steps', 'cleanup'])
export const COVERAGE_RECEIPT_STEP_KEYS = Object.freeze(['index', 'action', 'expected'])
export const COVERAGE_RECEIPT_LOCATOR_KEYS = Object.freeze(['path', 'anchor'])
export const COVERAGE_RECEIPT_CLEANUP_KEYS = Object.freeze(['index', 'path', 'anchor'])

const listed = (value) => (Array.isArray(value) ? value : [])

function indexErrors(value, field) {
  if (Number.isInteger(value) && value >= 0) return []
  return [`${field} must be a non-negative integer`]
}

function locatorErrors(locator, field, allow, fileTexts) {
  if (!isPlainObject(locator)) return [`${field} must be an object`]
  const errors = exactKeyErrors(locator, COVERAGE_RECEIPT_LOCATOR_KEYS, field)
  const path = locator.path
  const anchor = locator.anchor
  if (typeof path !== 'string' || path.trim() === '') {
    errors.push(`${field}.path must be a non-empty string`)
  } else if (!allow.has(path)) {
    errors.push(`${field}.path is not in the approved path allowlist`)
  }
  if (typeof anchor !== 'string' || anchor.trim() === '') {
    errors.push(`${field}.anchor must be a non-empty string`)
  } else if (!String(fileTexts?.[path] ?? '').includes(anchor)) {
    errors.push(`${field}.anchor is absent from ${path}`)
  }
  return errors
}

function seenIndexErrors(rows, count, prefix, kind) {
  const seen = new Map()
  const extras = listed(rows).flatMap((row) => {
    const index = row?.index
    if (!Number.isInteger(index) || index < 0) return []
    if (seen.has(index)) return [`${prefix} duplicate ${kind} index ${index}`]
    seen.set(index, true)
    if (index >= count) return [`${prefix} extra ${kind} index ${index}`]
    return []
  })
  const missing = Array.from({ length: count }, (_, index) => index)
    .filter((index) => !seen.has(index))
    .map((index) => `${prefix} missing ${kind} index ${index}`)
  return [...extras, ...missing]
}

function stepErrors(step, prefix, allow, fileTexts) {
  if (!isPlainObject(step)) return [`${prefix} must be an object`]
  return [
    ...exactKeyErrors(step, COVERAGE_RECEIPT_STEP_KEYS, prefix),
    ...indexErrors(step.index, `${prefix}.index`),
    ...locatorErrors(step.action, `${prefix}.action`, allow, fileTexts),
    ...locatorErrors(step.expected, `${prefix}.expected`, allow, fileTexts),
  ]
}

function cleanupErrors(item, prefix, allow, fileTexts) {
  if (!isPlainObject(item)) return [`${prefix} must be an object`]
  return [
    ...exactKeyErrors(item, COVERAGE_RECEIPT_CLEANUP_KEYS, prefix),
    ...indexErrors(item.index, `${prefix}.index`),
    ...locatorErrors(
      { path: item.path, anchor: item.anchor },
      prefix,
      allow,
      fileTexts,
    ),
  ]
}

function selectedById(contract) {
  return new Map(
    listed(contract?.selected_cases).map((item) => [item?.id, item]),
  )
}

function caseIdentityErrors(cases, selected) {
  const seen = new Set()
  const extras = listed(cases).flatMap((row, index) => {
    const prefix = `cases[${index}]`
    const id = row?.id
    if (typeof id !== 'string' || id.trim() === '') {
      return [`${prefix}.id must be a non-empty string`]
    }
    const errors = []
    if (!selected.has(id)) errors.push(`${prefix}.id ${id} is not a selected case`)
    if (seen.has(id)) errors.push(`${prefix} duplicate case id ${id}`)
    seen.add(id)
    return errors
  })
  const missing = [...selected.keys()]
    .filter((id) => typeof id === 'string' && id.trim() !== '' && !seen.has(id))
    .map((id) => `missing coverage receipt case ${id}`)
  return [...extras, ...missing]
}

function caseBodyErrors(row, index, selected, allow, fileTexts) {
  const prefix = `cases[${index}]`
  if (!isPlainObject(row)) return [`${prefix} must be an object`]
  const errors = exactKeyErrors(row, COVERAGE_RECEIPT_CASE_KEYS, prefix)
  if (!Array.isArray(row.steps)) errors.push(`${prefix}.steps must be an array`)
  if (!Array.isArray(row.cleanup)) errors.push(`${prefix}.cleanup must be an array`)
  const expected = selected.get(row.id)
  const stepCount = listed(expected?.procedure?.steps).length
  const cleanupCount = listed(expected?.procedure?.cleanup).length
  if (Array.isArray(row.steps)) {
    errors.push(...row.steps.flatMap((step, i) => (
      stepErrors(step, `${prefix}.steps[${i}]`, allow, fileTexts)
    )))
    errors.push(...seenIndexErrors(row.steps, stepCount, prefix, 'step'))
  }
  if (Array.isArray(row.cleanup)) {
    errors.push(...row.cleanup.flatMap((item, i) => (
      cleanupErrors(item, `${prefix}.cleanup[${i}]`, allow, fileTexts)
    )))
    errors.push(...seenIndexErrors(row.cleanup, cleanupCount, prefix, 'cleanup'))
  }
  return errors
}

function receiptShapeErrors(receipt) {
  if (receipt == null) return ['missing coverage receipt']
  if (!isPlainObject(receipt)) return ['coverage receipt must be an object']
  const errors = exactKeyErrors(receipt, COVERAGE_RECEIPT_KEYS, 'coverage receipt')
  if (receipt.version !== COVERAGE_RECEIPT_VERSION) {
    errors.push(`coverage receipt version must be ${COVERAGE_RECEIPT_VERSION}`)
  }
  if (!Array.isArray(receipt.cases)) errors.push('coverage receipt cases must be an array')
  return errors
}

export function validateCoverageReceipt({ receipt, contract, fileTexts } = {}) {
  const shape = receiptShapeErrors(receipt)
  if (shape.length > 0 && (receipt == null || !isPlainObject(receipt))) {
    return { ok: false, errors: shape }
  }
  const selected = selectedById(contract)
  const allow = new Set(approvedPathAllowlist(contract))
  const cases = listed(receipt?.cases)
  const errors = [
    ...shape,
    ...caseIdentityErrors(cases, selected),
    ...cases.flatMap((row, index) => caseBodyErrors(row, index, selected, allow, fileTexts)),
  ]
  return errors.length === 0 ? { ok: true, errors: [] } : { ok: false, errors }
}

export function coverageReceiptErrors(contract, receipt, fileTexts) {
  if (contract?.version !== CONTRACT_SCHEMA_VERSION_V2) return []
  return validateCoverageReceipt({ receipt, contract, fileTexts }).errors
}
