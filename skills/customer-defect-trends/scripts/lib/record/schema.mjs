export const SCHEMA_VERSION = 'customer-defect-trends-record/v2'

export const FORBIDDEN_RECORD_KEYS = Object.freeze([
  'summary',
  'affectedCustomers',
  'hasServiceNowCase',
  'customers',
  'leadTimeDays',
  'derivedFixLeadTime',
])

export const STATUS_CATEGORIES = Object.freeze(['done', 'new', 'indeterminate'])

export const RCA_CLASSES = Object.freeze([
  'missed-test',
  'no-test',
  'spec-gap',
  'environment-bound',
  'unsupported',
  'upgrade-path',
  'process-gap',
])

const RECORD_KEYS = Object.freeze([
  'schemaVersion',
  'key',
  'project',
  'defectRelease',
  'reportBuild',
  'escalated',
  'regression',
  'issueCategory',
  'deliverySurface',
  'capability',
  'rcaClass',
  'rcaGist',
  'created',
  'firstToDoneAt',
  'statusCategory',
  'overlay',
])

const OVERLAY_KEYS = Object.freeze([
  'deliverySurfaceAcceptedAt',
  'capabilityAcceptedAt',
  'rcaAcceptedAt',
])

const KEY_PATTERN = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/

export const emptyOverlay = () => ({
  deliverySurfaceAcceptedAt: null,
  capabilityAcceptedAt: null,
  rcaAcceptedAt: null,
})

const isIsoLike = (value) => typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value))

const isStringArray = (value) => Array.isArray(value) && value.every((item) => typeof item === 'string')

const throwInvalid = (message) => {
  throw new Error(message)
}

function assertExactKeys(value, keys, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throwInvalid(`${label} must be an object`)
  }
  const present = Object.keys(value)
  const extra = present.filter((key) => !keys.includes(key))
  if (extra.length > 0) {
    const forbidden = extra.filter((key) => FORBIDDEN_RECORD_KEYS.includes(key) || key === 'resolution')
    if (forbidden.includes('resolution')) {
      throwInvalid('Trends record must not store a resolution name')
    }
    if (forbidden.length > 0) {
      throwInvalid(`Trends record must not store forbidden key: ${forbidden[0]}`)
    }
    throwInvalid(`${label} has unexpected key: ${extra[0]}`)
  }
  const missing = keys.filter((key) => !Object.hasOwn(value, key))
  if (missing.length > 0) throwInvalid(`${label} missing key: ${missing[0]}`)
}

function assertClock(value, label, allowNull) {
  if (value === null && allowNull) return
  if (!isIsoLike(value)) throwInvalid(`${label} must be an ISO timestamp${allowNull ? ' or null' : ''}`)
}

export function validateRecord(record) {
  assertExactKeys(record, RECORD_KEYS, 'Trends record')
  if (record.schemaVersion !== SCHEMA_VERSION) {
    throwInvalid(`schemaVersion must be ${SCHEMA_VERSION}`)
  }
  if (typeof record.key !== 'string' || !KEY_PATTERN.test(record.key)) {
    throwInvalid('key must be a Jira issue key')
  }
  if (typeof record.project !== 'string' || record.project.length === 0) {
    throwInvalid('project must be a Jira project key')
  }
  if (typeof record.defectRelease !== 'string') throwInvalid('defectRelease must be a string')
  if (typeof record.reportBuild !== 'string') throwInvalid('reportBuild must be a string')
  if (typeof record.escalated !== 'boolean') throwInvalid('escalated must be a boolean')
  if (typeof record.regression !== 'boolean') throwInvalid('regression must be a boolean')
  if (!(record.issueCategory === null || typeof record.issueCategory === 'string')) {
    throwInvalid('issueCategory must be a string or null')
  }
  if (!isStringArray(record.deliverySurface)) throwInvalid('deliverySurface must be a string array')
  if (!isStringArray(record.capability)) throwInvalid('capability must be a string array')
  if (!(record.rcaClass === null || RCA_CLASSES.includes(record.rcaClass))) {
    throwInvalid('rcaClass must be a closed RCA class or null')
  }
  if (record.rcaClass === null && record.rcaGist !== null) {
    throwInvalid('rcaGist must be null when rcaClass is null')
  }
  if (record.rcaClass !== null && (typeof record.rcaGist !== 'string' || record.rcaGist.length === 0)) {
    throwInvalid('rcaGist is required when rcaClass is set')
  }
  assertClock(record.created, 'created', false)
  assertClock(record.firstToDoneAt, 'firstToDoneAt', true)
  if (!STATUS_CATEGORIES.includes(record.statusCategory)) {
    throwInvalid('statusCategory must be done, new, or indeterminate')
  }
  assertExactKeys(record.overlay, OVERLAY_KEYS, 'overlay')
  for (const key of OVERLAY_KEYS) assertClock(record.overlay[key], `overlay.${key}`, true)
  return record
}

export function normalizeRecord(input) {
  const record = {
    schemaVersion: input?.schemaVersion ?? SCHEMA_VERSION,
    key: input?.key,
    project: input?.project,
    defectRelease: typeof input?.defectRelease === 'string' ? input.defectRelease : '',
    reportBuild: typeof input?.reportBuild === 'string' ? input.reportBuild : '',
    escalated: Boolean(input?.escalated),
    regression: Boolean(input?.regression),
    issueCategory: input?.issueCategory ?? null,
    deliverySurface: [...(input?.deliverySurface ?? [])],
    capability: [...(input?.capability ?? [])],
    rcaClass: input?.rcaClass ?? null,
    rcaGist: input?.rcaGist ?? null,
    created: input?.created,
    firstToDoneAt: input?.firstToDoneAt ?? null,
    statusCategory: input?.statusCategory,
    overlay: {
      deliverySurfaceAcceptedAt: input?.overlay?.deliverySurfaceAcceptedAt ?? null,
      capabilityAcceptedAt: input?.overlay?.capabilityAcceptedAt ?? null,
      rcaAcceptedAt: input?.overlay?.rcaAcceptedAt ?? null,
    },
  }
  return validateRecord(record)
}

const LEGACY_SCHEMA_VERSION = 'customer-defect-trends-record/v1'

export function migrateRecord(input) {
  if (input == null) return input
  if (input.schemaVersion === LEGACY_SCHEMA_VERSION || !Object.hasOwn(input, 'reportBuild')) {
    return normalizeRecord({
      ...input,
      schemaVersion: SCHEMA_VERSION,
      reportBuild: typeof input.reportBuild === 'string' ? input.reportBuild : '',
    })
  }
  return validateRecord(input)
}
