import { isEvidenceLocator, isSubstantiveEvidenceValue } from '../causation/evidence-values.mjs'

export const SYMPTOM_KINDS = Object.freeze([
  'target-does-not-open',
  'target-opens-empty',
  'wrong-data',
  'other',
  'unknown',
])

export const TARGET_KINDS = Object.freeze([
  'information-window',
  'vis-as-filter',
  'other',
  'unknown',
])

const TOP_LEVEL_KEYS = Object.freeze([
  'schemaVersion',
  'vizType',
  'slots',
  'filtersAndParameters',
  'target',
  'customerSymptom',
])

export function validateComplaintContract(contract, { attachmentsPresent } = {}) {
  if (!isRecord(contract)) return { valid: false, errors: ['complaint contract must be an object'] }
  const errors = [
    ...shapeErrors(contract),
    ...statementFieldErrors(contract, 'vizType'),
    ...slotErrors(contract.slots),
    ...statementFieldErrors(contract, 'filtersAndParameters'),
    ...kindedFieldErrors(contract, 'target', TARGET_KINDS),
    ...kindedFieldErrors(contract, 'customerSymptom', SYMPTOM_KINDS),
    ...originalEvidenceErrors(contract),
    ...attachmentEvidenceErrors(contract, attachmentsPresent),
  ]
  return { valid: errors.length === 0, errors }
}

function shapeErrors(contract) {
  return [
    ...(contract.schemaVersion === 1 ? [] : ['schemaVersion must be 1']),
    ...(hasOnlyKeys(contract, TOP_LEVEL_KEYS) ? [] : ['complaint contract has extra or missing top-level keys']),
  ]
}

function statementFieldErrors(contract, field) {
  const value = contract[field]
  if (!isRecord(value) || !hasOnlyKeys(value, ['statement', 'evidence'])) {
    return [`${field} must have statement and evidence`]
  }
  return [
    ...(isSubstantiveEvidenceValue(value.statement) ? [] : [`${field}.statement must be a substantive statement`]),
    ...(hasTicketLocators(value.evidence) ? [] : [`${field}.evidence must be a nonempty array of ticket/ locators`]),
  ]
}

function kindedFieldErrors(contract, field, kinds) {
  const value = contract[field]
  if (!isRecord(value) || !hasOnlyKeys(value, ['kind', 'statement', 'evidence'])) {
    return [`${field} must have kind, statement, and evidence`]
  }
  return [
    ...(kinds.includes(value.kind) ? [] : [`${field}.kind must be one of ${kinds.join(', ')}`]),
    ...(isSubstantiveEvidenceValue(value.statement) ? [] : [`${field}.statement must be a substantive statement`]),
    ...(hasTicketLocators(value.evidence) ? [] : [`${field}.evidence must be a nonempty array of ticket/ locators`]),
  ]
}

function slotErrors(slots) {
  if (!isRecord(slots) || !hasOnlyKeys(slots, ['metrics', 'breakBy', 'trend', 'evidence'])) {
    return ['slots must have metrics, breakBy, trend, and evidence']
  }
  return [
    ...slotListErrors(slots, 'metrics'),
    ...slotListErrors(slots, 'breakBy'),
    ...slotListErrors(slots, 'trend'),
    ...(hasTicketLocators(slots.evidence) ? [] : ['slots.evidence must be a nonempty array of ticket/ locators']),
  ]
}

function slotListErrors(slots, field) {
  if (!Array.isArray(slots[field])) return [`slots.${field} must be an array of substantive strings`]
  const invalid = slots[field].some((entry) => !isSubstantiveEvidenceValue(entry))
  return invalid ? [`slots.${field} must be an array of substantive strings`] : []
}

function originalEvidenceErrors(contract) {
  const locators = evidenceLocators(contract)
  return locators.some(isOriginalTicketLocator)
    ? []
    : ['complaint contract requires original ticket/ evidence that is not under ticket/related/']
}

function attachmentEvidenceErrors(contract, attachmentsPresent) {
  if (attachmentsPresent !== true) return []
  return evidenceLocators(contract).some(isAttachmentLocator)
    ? []
    : ['attachmentsPresent requires at least one ticket/attachments/ evidence locator']
}

function evidenceLocators(contract) {
  return [
    ...(contract.vizType?.evidence ?? []),
    ...(contract.slots?.evidence ?? []),
    ...(contract.filtersAndParameters?.evidence ?? []),
    ...(contract.target?.evidence ?? []),
    ...(contract.customerSymptom?.evidence ?? []),
  ]
}

function hasTicketLocators(value) {
  return Array.isArray(value) && value.length > 0 && value.every(isTicketLocator)
}

export function isTicketLocator(value) {
  if (typeof value !== 'string' || value !== value.trim()) return false
  if (!value.startsWith('ticket/') || !isEvidenceLocator(value)) return false
  const path = value.replace(/#.*$|:\d+(?:-\d+)?$/g, '')
  const segments = path.split('/')
  return segments.every((segment) => segment.length > 0 && segment !== '.' && segment !== '..')
}

function isOriginalTicketLocator(value) {
  return isTicketLocator(value) && !value.startsWith('ticket/related/')
}

function isAttachmentLocator(value) {
  return isTicketLocator(value) && value.startsWith('ticket/attachments/')
}

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function hasOnlyKeys(value, keys) {
  const actual = Object.keys(value)
  return actual.length === keys.length && actual.every((key) => keys.includes(key))
}
