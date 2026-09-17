import { normalizeOriginalAttemptIdentity } from '../../../lib/evidence/executionIdentity.mjs'
import {
  assertionRefOf,
  buildCoverageCellIdentity,
  evidenceScopeIdOf,
  planRefOf,
  requirementCellIdOf,
} from '../../../lib/evidence/coverageCellIdentity.mjs'

export const CUTOFF_AT = '2026-01-15T12:00:00.000Z'
export const EARLY_CUTOFF_AT = '2026-01-15T10:30:00.000Z'
export const CASE_KEY = 'BCIN-9446'
export const SOURCE_RELEASE = '25.11'
export const CENSUS_EVIDENCE_ID = 'ev-census-25.11'
export const TABLE_EVIDENCE_ID = 'ev-req-table-25.11'

export const REQ_SOURCE = Object.freeze({
  kind: 'confluence',
  origin: 'confluence:space:QA',
  id: 'req-table-25.11',
  version: '3',
  digest: 'aa'.repeat(32),
})

export const PLAN_IDENTITY = Object.freeze({
  kind: 'planner',
  origin: 'local:feature:BCIN-1',
  id: '20250601T000000Z-old',
  version: 'plan-v1',
  digest: 'bb'.repeat(32),
  availableAt: '2025-06-02T00:00:00.000Z',
})

export const PRODUCT = Object.freeze({
  component: 'Library',
  version: '25.11',
  digest: 'cc'.repeat(32),
})

export const CONTEXT = Object.freeze({
  surface: 'web',
  configuration: 'default',
})

export const REQUIREMENT_IDS = Object.freeze([
  'R01', 'R02', 'R03', 'R04', 'R05', 'R06', 'R07', 'R08', 'R09', 'R10',
])

export const REQUIREMENT_COLUMNS = Object.freeze([
  'Requirement ID', 'Behavior', 'Surface', 'Configuration', 'Data', 'Upgrade',
])

function requirementOf(requirementId, behavior, extra = {}) {
  const surface = extra.surface ?? 'web'
  const configuration = extra.configuration ?? 'default'
  const data = extra.data ?? 'not-required'
  const upgrade = extra.upgrade ?? 'not-required'
  const requirement = {
    requirementId,
    behaviorId: extra.behaviorId ?? behavior,
    behavior,
    surface,
    configuration,
    dataUpgrade: { data, upgrade },
    requiredDimensions: extra.requiredDimensions ?? ['surface', 'configuration'],
    sourceLocator: extra.sourceLocator ?? { kind: 'table-row', requirementId },
    evidenceIds: extra.evidenceIds ?? [TABLE_EVIDENCE_ID],
  }
  return Object.freeze({
    ...requirement,
    requirementCellId: requirementCellIdOf({ sourceIdentity: REQ_SOURCE, requirement }),
  })
}

export function tenRequirements() {
  return Object.freeze([
    requirementOf('R01', 'login'),
    requirementOf('R02', 'export'),
    requirementOf('R03', 'filter'),
    requirementOf('R04', 'refresh'),
    requirementOf('R05', 'sort'),
    requirementOf('R06', 'prompt'),
    requirementOf('R07', 'subscribe'),
    requirementOf('R08', 'bookmark'),
    requirementOf('R09', 'share'),
    requirementOf('R10', 'print'),
  ])
}

export function markdownRequirementTable(rows = tenRequirements()) {
  const header = `| ${REQUIREMENT_COLUMNS.join(' | ')} |`
  const divider = `| ${REQUIREMENT_COLUMNS.map(() => '---').join(' | ')} |`
  const body = rows.map((row) => [
    row.requirementId, row.behavior, row.surface, row.configuration,
    row.dataUpgrade.data, row.dataUpgrade.upgrade,
  ]).map((cells) => `| ${cells.join(' | ')} |`)
  return [header, divider, ...body].join('\n')
}

export function adfRequirementTable(rows = tenRequirements()) {
  const header = {
    type: 'tableRow',
    content: REQUIREMENT_COLUMNS.map((cell) => ({
      type: 'tableHeader',
      content: [{ type: 'text', text: cell }],
    })),
  }
  const data = rows.map((row) => ({
    type: 'tableRow',
    content: [
      row.requirementId, row.behavior, row.surface, row.configuration,
      row.dataUpgrade.data, row.dataUpgrade.upgrade,
    ].map((cell) => ({
      type: 'tableCell',
      content: [{ type: 'text', text: cell }],
    })),
  }))
  return { type: 'doc', content: [{ type: 'table', content: [header, ...data] }] }
}

export function storageRequirementTable(rows = tenRequirements()) {
  const header = `<tr>${REQUIREMENT_COLUMNS.map((cell) => `<th>${cell}</th>`).join('')}</tr>`
  const body = rows.map((row) => `<tr>${[
    row.requirementId, row.behavior, row.surface, row.configuration,
    row.dataUpgrade.data, row.dataUpgrade.upgrade,
  ].map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')
  return `<table>${header}${body}</table>`
}

export function censusAdmission(overrides = {}) {
  return Object.freeze({
    sourceKind: 'requirements',
    sourceDigest: REQ_SOURCE.digest,
    scope: Object.freeze({ release: SOURCE_RELEASE, caseKey: CASE_KEY }),
    completeness: 'complete',
    evidenceIds: Object.freeze([CENSUS_EVIDENCE_ID]),
    censusStatement: Object.freeze({
      text: 'Requirement census for 25.11 is complete.',
      evidenceIds: Object.freeze([CENSUS_EVIDENCE_ID]),
    }),
    ...overrides,
  })
}

export function completeInventory(overrides = {}) {
  const { requirements: overrideRows, admission, ...rest } = overrides
  const requirements = overrideRows ?? tenRequirements()
  return Object.freeze({
    kind: 'behavioral-requirements',
    sourceId: REQ_SOURCE.id,
    version: REQ_SOURCE.version,
    digest: REQ_SOURCE.digest,
    completeness: 'complete',
    requiredCellIds: Object.freeze(requirements.map((row) => row.requirementCellId)),
    admission: censusAdmission(admission),
    reason: null,
    evidenceIds: Object.freeze([TABLE_EVIDENCE_ID, CENSUS_EVIDENCE_ID]),
    ...rest,
    requirements,
  })
}

export function emptyInventory() {
  return Object.freeze({
    kind: 'behavioral-requirements',
    sourceId: null,
    version: null,
    digest: null,
    completeness: 'unknown',
    requiredCellIds: Object.freeze([]),
    requirements: Object.freeze([]),
    admission: Object.freeze({
      sourceKind: 'requirements',
      sourceDigest: null,
      scope: Object.freeze({ release: SOURCE_RELEASE, caseKey: CASE_KEY }),
      completeness: 'unknown',
      evidenceIds: Object.freeze([]),
    }),
    reason: 'independent-requirement-source-unavailable',
    evidenceIds: Object.freeze([]),
  })
}

export const PLAN_REF = planRefOf(PLAN_IDENTITY)

function assertionOf(assertionId, requirementId, extra = {}) {
  const locator = extra.locator ?? { kind: 'table-row', assertionId }
  const planRef = extra.planRef ?? PLAN_REF.planRef
  return Object.freeze({
    assertionRef: assertionRefOf({ planRef, assertionId, locator }),
    assertionId,
    planRef,
    requirementId,
    expectedResult: extra.expectedResult ?? 'pass',
    locator,
    evidenceIds: extra.evidenceIds ?? [`ev-assert-${assertionId}`],
  })
}

export function mappedAssertions() {
  return Object.freeze([
    assertionOf('CHK-01', 'R01'),
    assertionOf('CHK-02', 'R02'),
    assertionOf('CHK-03', 'R03'),
    assertionOf('CHK-04', 'R04'),
    assertionOf('CHK-05', 'R05'),
    assertionOf('CHK-06', 'R06'),
  ])
}

function attemptOf(fields) {
  const identity = normalizeOriginalAttemptIdentity({
    attempt: fields,
    sourceIdentity: {
      sourceRoot: fields.sourceRoot ?? 'qa-browser-test',
      runFolderId: fields.runFolderId ?? 'run-hist-1',
    },
  })
  return Object.freeze({
    ...fields,
    attemptRef: identity.attemptRef,
    evidenceIds: fields.evidenceIds ?? [`ev-attempt-${fields.id}`],
  })
}

const applicable = Object.freeze({
  status: 'applicable',
  temporal: 'applicable',
  productIdentity: 'applicable',
  behavior: 'applicable',
  surface: 'applicable',
  configuration: 'applicable',
  dataUpgrade: 'applicable',
})

export function supportedAttempts() {
  return Object.freeze([
    attemptOf({
      id: 'a1', checkId: 'CHK-01', planId: PLAN_IDENTITY.id, planDigest: PLAN_IDENTITY.digest,
      result: 'failed', finishedAt: '2026-01-15T10:00:00.000Z', applicability: applicable,
    }),
    attemptOf({
      id: 'a2', checkId: 'CHK-02', planId: PLAN_IDENTITY.id, planDigest: PLAN_IDENTITY.digest,
      result: 'passed', finishedAt: '2026-01-15T10:05:00.000Z', applicability: applicable,
    }),
    attemptOf({
      id: 'a3', checkId: 'CHK-03', planId: PLAN_IDENTITY.id, planDigest: PLAN_IDENTITY.digest,
      result: 'passed', finishedAt: '2026-01-15T10:06:00.000Z', applicability: applicable,
    }),
    attemptOf({
      id: 'a4', checkId: 'CHK-04', planId: PLAN_IDENTITY.id, planDigest: PLAN_IDENTITY.digest,
      result: 'passed', finishedAt: '2026-01-15T10:07:00.000Z', applicability: applicable,
    }),
    attemptOf({
      id: 'a5', checkId: 'CHK-05', planId: PLAN_IDENTITY.id, planDigest: PLAN_IDENTITY.digest,
      result: 'passed', finishedAt: '2026-01-15T10:08:00.000Z', applicability: applicable,
    }),
    attemptOf({
      id: 'a6', checkId: 'CHK-06', planId: PLAN_IDENTITY.id, planDigest: PLAN_IDENTITY.digest,
      result: 'passed', finishedAt: '2026-01-15T10:09:00.000Z', applicability: applicable,
    }),
  ])
}

export function laterAttempt() {
  return attemptOf({
    id: 'a-later', checkId: 'CHK-01', planId: PLAN_IDENTITY.id, planDigest: PLAN_IDENTITY.digest,
    result: 'passed', finishedAt: '2026-01-15T11:00:00.000Z',
    applicability: applicable,
  })
}

export function unrelatedAttempt() {
  return attemptOf({
    id: 'a-unrelated', checkId: 'CHK-99', planId: 'other-plan', planDigest: 'dd'.repeat(32),
    result: 'passed', finishedAt: '2026-01-15T09:00:00.000Z',
    applicability: applicable,
    runFolderId: 'run-other',
  })
}

export function rerunPassAttempt() {
  return laterAttempt()
}

export const COMPLETE_PLAN = Object.freeze({
  identity: PLAN_IDENTITY,
  planRef: PLAN_REF.planRef,
  versionAvailableAt: PLAN_IDENTITY.availableAt,
  historicalStatus: 'supported',
  assertionIds: Object.freeze(mappedAssertions().map((row) => row.assertionRef)),
  inventoryComplete: true,
  scopedRequirementIds: Object.freeze(REQUIREMENT_IDS.slice(0, 7)),
  evidenceIds: Object.freeze(['ev-plan-1']),
})

export const PARTIAL_PLAN = Object.freeze({
  ...COMPLETE_PLAN,
  inventoryComplete: false,
})

export function sixScenarios() {
  return Object.freeze(mappedAssertions().map((row) => Object.freeze({
    id: `${PLAN_IDENTITY.id}:${row.assertionId}`,
    title: row.requirementId,
    checkId: row.assertionId,
    planId: PLAN_IDENTITY.id,
  })))
}

export function cellInput(overrides = {}) {
  const {
    requirementInventory,
    assertions,
    attempts,
    plans,
    cutoffAt,
    executionSearch,
    acquisitionReceiptIds,
    ...rest
  } = overrides
  return {
    caseKey: CASE_KEY,
    product: PRODUCT,
    context: CONTEXT,
    sourceIdentity: REQ_SOURCE,
    revision: 'case-rev-1',
    sourceRelease: SOURCE_RELEASE,
    executionSearch: executionSearch ?? Object.freeze({
      complete: true,
      status: 'captured',
      inventoryComplete: true,
      evidenceIds: Object.freeze(['ev-exec-search']),
    }),
    acquisitionReceiptIds: acquisitionReceiptIds ?? Object.freeze(['rcpt-exec-1', 'rcpt-req-1']),
    ...rest,
    requirementInventory: requirementInventory ?? completeInventory(),
    plans: plans ?? [COMPLETE_PLAN],
    assertions: assertions ?? mappedAssertions(),
    attempts: attempts ?? [...supportedAttempts(), laterAttempt(), unrelatedAttempt()],
    cutoffAt: cutoffAt ?? CUTOFF_AT,
  }
}

export function expectedCellIdentity(requirement, cutoffAt = CUTOFF_AT) {
  return buildCoverageCellIdentity({
    caseKey: CASE_KEY,
    sourceIdentity: REQ_SOURCE,
    revision: 'case-rev-1',
    product: PRODUCT,
    context: CONTEXT,
    cutoffAt,
    requirement,
  })
}

export function tenCellEvidenceScopeId(cutoffAt = CUTOFF_AT) {
  return evidenceScopeIdOf({
    sourceRelease: SOURCE_RELEASE,
    inventoryIdentity: REQ_SOURCE,
    product: PRODUCT,
    configuration: CONTEXT.configuration,
    cutoffAt,
  })
}

export function privateLookupSource() {
  const assertions = mappedAssertions()
  const attempts = supportedAttempts()
  const identity = expectedCellIdentity(tenRequirements()[0])
  return {
    schemaVersion: 'customer-defect-trends-evidence-lookup/v2',
    complaintKey: CASE_KEY,
    cutoffAt: CUTOFF_AT,
    content: {
      text: 'Contact qa@example.com token: sk-live-secret-value',
      path: '/Users/xuyin/.private/capture.json',
    },
    testEvidence: {
      schemaVersion: 'customer-defect-trends-test-evidence/v1',
      cells: [{
        id: identity.id,
        requirementCellId: identity.requirementCellId,
        assertionIds: [assertions[0].assertionRef],
        attemptIds: [attempts[0].attemptRef],
        evidenceIds: [TABLE_EVIDENCE_ID, 'ev-assert-CHK-01', 'ev-attempt-a1'],
      }],
      assertions,
      attempts,
    },
  }
}
