import { createSourceIdentity } from '../../../lib/evidence/identity.mjs'

export const CUTOFF = '2026-01-15T00:00:00.000Z'
export const SOURCE_DIGEST = 'a'.repeat(64)
const LIMITS = Object.freeze({ maxKeys: 20, maxRuns: 50, maxFolders: 48 })

export function sourceIdentity(overrides = {}) {
  return createSourceIdentity({
    kind: 'planner',
    origin: 'local',
    id: 'run-a',
    version: 'run-a',
    digest: SOURCE_DIGEST,
    retrievedAt: '2026-09-01T00:00:00.000Z',
    ...overrides,
  })
}

export function matchingCitation(identity = sourceIdentity()) {
  return { id: identity.id, digest: identity.digest }
}

function behavioralRequirementInventory() {
  return {
    kind: 'behavioral-requirements',
    completeness: 'complete',
    admission: { sourceKind: 'requirements', evidenceIds: ['census-1'] },
    evidenceIds: ['census-1'],
  }
}

export function lookupFixture(overrides = {}) {
  const identity = overrides.identity ?? sourceIdentity()
  const { identity: _ignored, search, sources, planned, executed, applicability, ...rest } = overrides
  return {
    schemaVersion: 'customer-defect-trends-evidence-lookup/v1',
    complaintKey: 'BCIN-1',
    cutoffAt: CUTOFF,
    search: {
      scope: 'exact-key',
      complete: true,
      limits: LIMITS,
      nextLookup: null,
      ...search,
    },
    sources: sources ?? [{
      identity,
      completeness: {
        status: 'complete',
        truncated: false,
        serverHasMore: false,
        capReason: null,
        reason: 'full-body',
      },
    }],
    planned: planned ?? { status: 'unknown', scenarios: [] },
    executed: executed ?? { status: 'unknown', attempts: [] },
    applicability: applicability ?? {
      status: 'applicable',
      reason: null,
      selectedIdentity: identity,
    },
    evidenceStatus: 'partial',
    unknown: null,
    ...rest,
  }
}

export function adjacentCoverageLookup(overrides = {}) {
  return lookupFixture({
    planned: {
      status: 'supported',
      scenarios: [
        { id: 'login', title: 'login' },
        { id: 'export', title: 'export' },
      ],
    },
    complaintScenario: { id: 'export-filter', title: 'export filter' },
    evidenceStatus: 'partial',
    requirementInventory: behavioralRequirementInventory(),
    ...overrides,
  })
}

export function completeInventoryLookup(overrides = {}) {
  return lookupFixture({
    inventoryComplete: true,
    search: { inventoryComplete: true, complete: true },
    planned: { status: 'supported', scenarios: [] },
    evidenceStatus: 'supported',
    requirementInventory: behavioralRequirementInventory(),
    ...overrides,
  })
}

export function truncatedSearchLookup(overrides = {}) {
  return lookupFixture({
    search: {
      scope: 'exhausted',
      complete: false,
      nextLookup: 'BCIN-next',
      inventoryComplete: true,
    },
    planned: { status: 'unknown', scenarios: [] },
    evidenceStatus: 'unknown',
    unknown: { reason: 'exhausted-search', nextAction: 'acquire-historical-source' },
    ...overrides,
  })
}

export function exactUnexecutedLookup(overrides = {}) {
  return lookupFixture({
    planned: {
      status: 'supported',
      scenarios: [{ id: 'export-filter', title: 'export filter', exact: true }],
    },
    executed: { status: 'unknown', attempts: [] },
    complaintScenario: { id: 'export-filter', title: 'export filter' },
    evidenceStatus: 'partial',
    ...overrides,
  })
}

export function passingAssertionUnknownLookup(overrides = {}) {
  return lookupFixture({
    planned: {
      status: 'supported',
      scenarios: [{ id: 'export-filter', title: 'export filter', exact: true }],
    },
    executed: {
      status: 'supported',
      attempts: [{
        id: 'attempt-1',
        scenarioId: 'export-filter',
        result: 'passed',
      }],
    },
    complaintScenario: { id: 'export-filter', title: 'export filter' },
    evidenceStatus: 'supported',
    ...overrides,
  })
}
