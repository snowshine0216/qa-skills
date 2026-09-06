import { CUSTOMER_INDEX_SCHEMA_VERSION, indexByKey } from '../../../lib/customer/index.mjs'
import { ISSUE_PREVIEW_SCHEMA_VERSION } from '../../../lib/customer/preview.mjs'
import { DRAFT_SCHEMA_VERSION } from '../../../lib/overlay/draftSchema.mjs'
import { RCA_CLASSES } from '../../../lib/record/schema.mjs'
import { censusRecords } from '../../projection/fixtures/census.mjs'
import { trendsRecord } from '../../projection/fixtures/record.mjs'

export const NEVER_OPEN_KEY = 'BCFR-C0001'
export const PLANTED_INC = 'INC999'
export const FIXTURE_CUSTOMERS = Object.freeze(['Acme Fixture Co', 'Beta Fixture'])
const DAY_MS = 86400000

export const SURFACES = Object.freeze([
  'Library-Report',
  'Library-Dashboard',
  'Library-Document',
  'BIWeb-Report',
  'Workstation-Report',
  'Workstation-Dashboard',
  'Workstation-Dashboard-Editor',
  'Workstation-Dashboard-Metric-Editor',
  'iOS-Dashboard',
  'Android-Dashboard',
  'Library-Prompt',
  'iOS-Report',
  'Android-Report',
  'Workstation-Document',
  'Library-LibraryHome',
  'IntelligenceServer-Cube',
])

export const CAPABILITIES = Object.freeze([
  'export',
  'advanced-sort',
  'prompt',
  'filter',
  'transaction',
  'dossier-filter',
  'formatting',
  'metric-editor',
  'subscription',
  'login',
  'derived-metric',
  'incremental-refresh',
  'hyperlink',
  'custom-visualization',
  'auto-style',
  'bookmark',
])

export const GISTS = Object.freeze({
  'missed-test': 'Existing dashboard export coverage missed a derived metric number format.',
  'no-test': 'Metric-editor aggregation had no automated coverage.',
  'spec-gap': 'Prompt locale decimal behavior is unspecified so no oracle existed.',
  'environment-bound': 'Failure depends on a warehouse join shape in-house cubes do not reproduce.',
  'unsupported': 'The requested aggregation path is outside the supported product contract.',
  'upgrade-path': 'Behavior only appears after a version-to-version document upgrade.',
  'process-gap': 'Triage skipped a required regression check before the train closed.',
})

const overlayFor = (index) => {
  const deliverySurface = index % 10 === 0
    ? []
    : index % 17 === 0
      ? [SURFACES[0], SURFACES[1]]
      : [SURFACES[index % SURFACES.length]]
  const capability = index % 10 === 1 ? [] : [CAPABILITIES[index % CAPABILITIES.length]]
  const rcaClass = index % 10 === 2 ? null : RCA_CLASSES[index % RCA_CLASSES.length]
  return {
    deliverySurface,
    capability,
    rcaClass,
    rcaGist: rcaClass ? GISTS[rcaClass] : null,
  }
}

const clocksFor = (record, index) => {
  const open = record.defectRelease === '27-H1'
    || (record.defectRelease === 'Never' && index % 13 === 0)
  if (open) return { statusCategory: 'new', firstToDoneAt: null }
  return {
    statusCategory: 'done',
    firstToDoneAt: new Date(Date.parse(record.created) + (3 + (index % 47)) * DAY_MS).toISOString(),
  }
}

export function unlabeledRecords() {
  return censusRecords()
}

export function overlayDrafts(records) {
  return records.map((record, index) => ({
    schemaVersion: DRAFT_SCHEMA_VERSION,
    key: record.key,
    ...overlayFor(index),
  }))
}

export function syntheticCustomerIndex(records) {
  const entries = records.flatMap((record, index) => {
    const customers = [
      ...(index % 3 === 0 ? [FIXTURE_CUSTOMERS[0]] : []),
      ...(index % 5 === 0 ? [FIXTURE_CUSTOMERS[1]] : []),
    ]
    if (customers.length === 0) return []
    return [{
      key: record.key,
      customers,
      hasServiceNowCase: index % 7 === 0,
    }]
  })
  return {
    schemaVersion: CUSTOMER_INDEX_SCHEMA_VERSION,
    entries,
  }
}

export function syntheticIssuePreview(records) {
  const lookup = indexByKey(syntheticCustomerIndex(records))
  return {
    schemaVersion: ISSUE_PREVIEW_SCHEMA_VERSION,
    entries: records.map((record) => ({
      key: record.key,
      summary: `Summary for ${record.key}`,
      status: record.statusCategory === 'done' ? 'Done' : 'To Do',
      customers: [...(lookup.get(record.key)?.customers ?? [])],
    })),
  }
}

export function majorityLabeledRecords() {
  return censusRecords().map((record, index) => trendsRecord({
    key: record.key,
    project: record.project,
    defectRelease: record.defectRelease,
    reportBuild: index % 11 === 0 ? 'MicroStrategy ONE September 2025' : '',
    issueCategory: index % 19 === 0 ? 'Reliability' : null,
    created: record.created,
    escalated: index % 5 === 0,
    regression: index % 8 === 0,
    ...overlayFor(index),
    ...clocksFor(record, index),
  }))
}
