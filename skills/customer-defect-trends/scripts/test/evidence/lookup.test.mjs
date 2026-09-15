import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { listRuns } from '../../../../../lib/run-trace/runRegistry.mjs'
import { lookupHistoricalEvidence } from '../../lib/evidence/lookup.mjs'
import { adaptLookupV1, interpretLegacyLookup } from '../../lib/evidence/lookupCompatibility.mjs'
import { createHistoricalAcquisitionBudget } from '../../lib/runtime/historicalAcquisitionBudget.mjs'
import { listHistoricalExecutions } from '../../lib/runtime/historicalExecutions.mjs'
import { CUTOFF_AT } from './fixtures/coverageCells.mjs'
import { FEATURE, writeV3Run } from './fixtures/executionSources.mjs'
import { writePlannerRun } from './fixtures/planner.mjs'

const NOW = () => '2026-09-01T00:00:00.000Z'
const CUTOFF = '2026-01-15T00:00:00.000Z'
const CONFIG = {
  sourcePolicyVersion: 'customer-defect-trends-evidence-source/v1',
  portal: { allowedOrigins: ['http://127.0.0.1:4173'] },
  planner: { skill: 'qa-plan-orchestrator' },
  confluence: { historicalFolderWalk: true },
}

const recordingFetch = (body) => {
  const calls = []
  const fetch = async (url, init = {}) => {
    const method = init.method ?? 'GET'
    if (method !== 'GET') throw new Error(`non-GET not allowed: ${method}`)
    calls.push({ url: String(url), method, headers: init.headers ?? {} })
    return { ok: true, status: 200, text: async () => body }
  }
  return { fetch, calls }
}

const payload = (result) => JSON.stringify(result)

describe('lookupHistoricalEvidence', () => {
  it('EVD-02 Jira plan link uses GET markdown API with no writes', async () => {
    const { fetch, calls } = recordingFetch('# QA Plan\n## Scenario: login\n')
    const result = await lookupHistoricalEvidence({
      complaint: {
        key: 'BCIN-1',
        featureKey: 'BCIN-1',
        planLinks: ['http://127.0.0.1:4173/view?key=BCIN-1'],
      },
      cutoffAt: CUTOFF,
      deps: { fetch, config: CONFIG, now: NOW },
    })
    expect(calls).toEqual([
      { url: 'http://127.0.0.1:4173/api/plan?key=BCIN-1', method: 'GET', headers: {} },
    ])
    expect(result.sources.some((row) => row.identity.kind === 'portal')).toBe(true)
    expect(result.schemaVersion).toBe('customer-defect-trends-evidence-lookup/v2')
  })

  it('EVD-03 latest plan after cutoff is not historical coverage', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-lookup-evd03-'))
    writePlannerRun(plannerRoot, 'BCIN-1', '20260801T000000Z-new', {
      plan: '# QA Plan\n## Scenario: after cutoff\n',
      startedAt: '2026-08-01T00:00:00.000Z',
      finalizedAt: '2026-08-02T00:00:00.000Z',
    })
    const result = await lookupHistoricalEvidence({
      complaint: { key: 'BCIN-1', featureKey: 'BCIN-1' },
      cutoffAt: CUTOFF,
      deps: {
        config: CONFIG,
        plannerRoot,
        listPlannerRuns: listRuns,
        readFile,
        now: NOW,
      },
    })
    expect(result.applicability.status).toBe('not-applicable')
    expect(result.applicability.reason).toBe('postdates-cutoff')
    expect(result.planned.status).not.toBe('supported')
    expect(result.planned.scenarios).toEqual([])
  })

  it('EVD-04 older applicable planner run selected, not latest', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-lookup-evd04-'))
    writePlannerRun(plannerRoot, 'BCIN-1', '20250601T000000Z-old', {
      plan: '# QA Plan\n## Scenario: historical login\n',
      startedAt: '2025-06-01T00:00:00.000Z',
      finalizedAt: '2025-06-02T00:00:00.000Z',
    })
    writePlannerRun(plannerRoot, 'BCIN-1', '20260801T000000Z-new', {
      plan: '# QA Plan\n## Scenario: rewritten after release\n',
      startedAt: '2026-08-01T00:00:00.000Z',
      finalizedAt: '2026-08-02T00:00:00.000Z',
    })
    const result = await lookupHistoricalEvidence({
      complaint: { key: 'BCIN-1', featureKey: 'BCIN-1' },
      cutoffAt: CUTOFF,
      deps: {
        config: CONFIG,
        plannerRoot,
        listPlannerRuns: listRuns,
        readFile,
        now: NOW,
      },
    })
    expect(result.applicability.status).toBe('applicable')
    expect(result.applicability.selectedIdentity.id).toBe('20250601T000000Z-old')
    expect(result.planned.status).toBe('supported')
    expect(result.planned.scenarios.map((row) => row.title).join('\n')).toContain('historical login')
    expect(result.planned.scenarios.map((row) => row.title).join('\n')).not.toContain('rewritten after release')
  })

  it('EVD-05 plan in month folder older than 12 newest folders is found', async () => {
    const folders = []
    let year = 25
    let month = 12
    while (year > 23 || (year === 23 && month >= 4)) {
      const token = `${String(year).padStart(2, '0')}.${String(month).padStart(2, '0')}`
      folders.push({ id: `folder-${token}`, title: token })
      month -= 1
      if (month === 0) {
        month = 12
        year -= 1
      }
    }
    expect(folders.slice(0, 12).map((row) => row.title)).not.toContain('23.04')
    const result = await lookupHistoricalEvidence({
      complaint: {
        key: 'BCIN-1',
        featureKey: 'BCIN-1',
        confluence: { indexPageId: 'index', targetFolder: '23.04' },
      },
      cutoffAt: CUTOFF,
      deps: {
        config: CONFIG,
        now: NOW,
        listChildren: async ({ pageId }) => {
          if (pageId === 'index') return { rows: folders, nextStart: null }
          if (pageId === 'folder-23.04') {
            return {
              rows: [{
                id: 'page-2304',
                title: 'BCIN-1 QA Plan',
                version: 2,
                createdAt: '2023-04-15T00:00:00.000Z',
              }],
              nextStart: null,
            }
          }
          return { rows: [], nextStart: null }
        },
      },
    })
    expect(result.sources.some((row) => row.identity.id === 'page-2304')).toBe(true)
    expect(result.search.limits.maxFolders).toBeGreaterThan(12)
  })

  it('EVD-06 truncated confluence page blocks absence confidence', async () => {
    const result = await lookupHistoricalEvidence({
      complaint: {
        key: 'BCIN-1',
        featureKey: 'BCIN-1',
        confluence: { indexPageId: 'index', targetFolder: '23.04' },
      },
      cutoffAt: CUTOFF,
      deps: {
        config: CONFIG,
        now: NOW,
        listChildren: async () => ({
          rows: [],
          nextStart: null,
          truncated: true,
          serverHasMore: true,
        }),
      },
    })
    expect(result.sources.some((row) => row.completeness.status === 'truncated')).toBe(true)
    expect(result.evidenceStatus).not.toBe('supported')
    expect(payload(result)).not.toMatch(/no-test|coverage_absent/)
  })

  it('EVD-07 XMind topic omitted from page body is retained with version/source', async () => {
    const result = await lookupHistoricalEvidence({
      complaint: {
        key: 'BCIN-1',
        featureKey: 'BCIN-1',
        xmind: {
          inputPath: '/tmp/plan.xmind',
          attachment: { id: 'att-9', version: 3 },
          pageBody: '# QA Plan\n## Scenario: login\n',
        },
      },
      cutoffAt: CUTOFF,
      deps: {
        config: CONFIG,
        now: NOW,
        convertXMind: async () => ({
          status: 'usable',
          text: '# QA Plan\n## Scenario: login\n## Scenario: export filter\n',
          sha256: 'b'.repeat(64),
        }),
      },
    })
    const titles = result.planned.scenarios.map((row) => row.title)
    expect(titles.join('\n')).toContain('export filter')
    const retained = result.planned.scenarios.find((row) => row.title.includes('export filter'))
    expect(retained.attachment_id).toBe('att-9')
    expect(retained.attachment_version).toBe(3)
    expect(retained.kind).toBe('xmind')
  })

  it('EVD-08 conversion/permission failure is unknown, never no-test', async () => {
    const result = await lookupHistoricalEvidence({
      complaint: {
        key: 'BCIN-1',
        featureKey: 'BCIN-1',
        xmind: {
          inputPath: '/tmp/plan.xmind',
          attachment: { id: 'att-9', version: 3 },
        },
      },
      cutoffAt: CUTOFF,
      deps: {
        config: CONFIG,
        now: NOW,
        convertXMind: async () => ({
          status: 'failed',
          error: { code: 'permission', message: 'forbidden' },
        }),
      },
    })
    expect(result.evidenceStatus).toBe('unknown')
    expect(payload(result)).not.toMatch(/no-test/)
    expect(result.sources.some((row) => row.identity.kind === 'xmind' && row.identity.id === 'att-9')).toBe(true)
  })

  it('EVD-09 portal file overwritten after incident is not pre-release coverage', async () => {
    const { fetch } = recordingFetch('# QA Plan\n## Scenario: current file\n')
    const result = await lookupHistoricalEvidence({
      complaint: {
        key: 'BCIN-1',
        featureKey: 'BCIN-1',
        planLinks: ['http://127.0.0.1:4173/view?key=BCIN-1'],
        portalMtime: '2026-08-20T00:00:00.000Z',
      },
      cutoffAt: CUTOFF,
      deps: { fetch, config: CONFIG, now: NOW },
    })
    const portal = result.sources.find((row) => row.identity.kind === 'portal')
    expect(portal.identity.availableAt).toBeNull()
    expect(result.applicability.status).toBe('unknown')
    expect(result.planned.status).not.toBe('supported')
    expect(result.evidenceStatus).toBe('unknown')
  })

  it('exhausted search remains unknown with nextLookup', async () => {
    const folders = [
      ...Array.from({ length: 20 }, (_, index) => {
        const month = 12 - (index % 12)
        const year = 25 - Math.floor(index / 12)
        const token = `${String(year).padStart(2, '0')}.${String(month).padStart(2, '0')}`
        return { id: `folder-${token}`, title: token }
      }),
      { id: 'folder-23.04', title: '23.04' },
    ]
    const result = await lookupHistoricalEvidence({
      complaint: {
        key: 'BCIN-1',
        featureKey: 'BCIN-1',
        confluence: { indexPageId: 'index', targetFolder: '23.04' },
      },
      cutoffAt: CUTOFF,
      budget: { maxFolders: 0 },
      deps: {
        config: CONFIG,
        now: NOW,
        listChildren: async ({ pageId }) => (
          pageId === 'index' ? { rows: folders, nextStart: null } : { rows: [], nextStart: null }
        ),
      },
    })
    expect(result.search.scope).toBe('exhausted')
    expect(result.search.complete).toBe(false)
    expect(result.search.nextLookup).toBeTruthy()
    expect(result.evidenceStatus).toBe('unknown')
    expect(result.unknown.nextAction).toBeTruthy()
    expect(payload(result)).not.toMatch(/no-test/)
  })

  it('missing feature ID is unknown', async () => {
    const result = await lookupHistoricalEvidence({
      complaint: { key: 'BCIN-9', featureKey: '' },
      cutoffAt: CUTOFF,
      deps: { config: CONFIG, now: NOW },
    })
    expect(result.evidenceStatus).toBe('unknown')
    expect(result.unknown.reason).toBe('missing-feature-id')
    expect(result.planned.status).toBe('unknown')
  })

  it('absent historical adapter remains not-attempted', async () => {
    const result = await lookupHistoricalEvidence({
      complaint: {
        key: 'BCDA-9507',
        sourceKind: 'defect',
        sourceId: 'DE332316',
        planLinks: [{
          href: 'https://qa.example/view?key=DE332316',
          provenance: { commentId: '101', locator: 'comment:101' },
        }],
        confluence: { indexPageId: 'index', targetFolder: '25.08' },
      },
      cutoffAt: CUTOFF,
      deps: { config: CONFIG, now: NOW },
    })
    expect(result.search.complete).toBe(false)
    expect(result.planned.status).not.toBe('supported')
    const statuses = [
      result.unknown?.reason,
      ...(result.historicalSources ?? []).map((row) => row.acquisitionStatus),
      ...(result.sources ?? []).map((row) => row.acquisitionStatus ?? row.completeness?.reason),
    ]
    expect(statuses.some((value) => value === 'not-attempted' || value === 'adapter-unavailable')).toBe(true)
    expect(result.planned.scenarios).toEqual([])
  })

  it('records predecessor and shared-suite expansion when exact keys are absent', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-lookup-pred-'))
    writePlannerRun(plannerRoot, 'BCIN-0', '20250601T000000Z-old', {
      plan: '# QA Plan\n## Scenario: predecessor login\n',
      startedAt: '2025-06-01T00:00:00.000Z',
      finalizedAt: '2025-06-02T00:00:00.000Z',
    })
    const predecessor = await lookupHistoricalEvidence({
      complaint: {
        key: 'BCIN-2',
        predecessors: ['BCIN-0'],
      },
      cutoffAt: CUTOFF,
      deps: {
        config: CONFIG,
        plannerRoot,
        listPlannerRuns: listRuns,
        readFile,
        now: NOW,
      },
    })
    expect(predecessor.search.scope).toBe('predecessor')
    expect(predecessor.planned.scenarios.map((row) => row.title).join('\n')).toContain('predecessor login')

    const shared = await lookupHistoricalEvidence({
      complaint: {
        key: 'BCIN-3',
        sharedSuites: ['REGRESSION-LIBRARY'],
      },
      cutoffAt: CUTOFF,
      deps: {
        config: CONFIG,
        plannerRoot,
        listPlannerRuns: listRuns,
        readFile,
        now: NOW,
      },
    })
    expect(shared.search.scope).toBe('shared-suite')
  })

  it('plan-to-attempt join distinguishes matching attempts from planned-only', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-lookup-join-'))
    writePlannerRun(plannerRoot, 'BCIN-1', '20250601T000000Z-old', {
      plan: '# QA Plan\n## Scenario: login\n## Scenario: export\n',
      startedAt: '2025-06-01T00:00:00.000Z',
      finalizedAt: '2025-06-02T00:00:00.000Z',
    })
    const result = await lookupHistoricalEvidence({
      complaint: { key: 'BCIN-1', featureKey: 'BCIN-1' },
      cutoffAt: CUTOFF,
      deps: {
        config: CONFIG,
        plannerRoot,
        listPlannerRuns: listRuns,
        readFile,
        now: NOW,
        listExecutions: async () => [{
          id: 'attempt-1',
          scenarioId: '20250601T000000Z-old:1',
          checkId: '20250601T000000Z-old:1',
          scenarioTitle: 'Scenario: login',
          planId: '20250601T000000Z-old',
          featureKey: 'BCIN-1',
          result: 'passed',
          finishedAt: '2025-07-01T00:00:00.000Z',
        }],
      },
    })
    expect(result.planned.status).toBe('supported')
    expect(result.executed.status).toBe('partial')
    expect(result.executed.attempts).toHaveLength(1)
    expect(result.executed.attempts[0].id).toBe('attempt-1')
  })

  it('S4 only joins historical v3 attempts with the selected plan and delivered product identity', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-lookup-v3-'))
    writePlannerRun(plannerRoot, 'BCIN-1', '20250601T000000Z-old', {
      plan: '# QA Plan\n## Scenario: login\n',
      startedAt: '2025-06-01T00:00:00.000Z',
      finalizedAt: '2025-06-02T00:00:00.000Z',
    })
    const result = await lookupHistoricalEvidence({
      complaint: { key: 'BCIN-1', featureKey: 'BCIN-1', deliveredArtifact: { digest: 'release-a' } },
      cutoffAt: CUTOFF,
      deps: {
        config: CONFIG, plannerRoot, listPlannerRuns: listRuns, readFile, now: NOW,
        listExecutions: async () => ({ v3: { execution_units: [{ unit_id: '20250601T000000Z-old:1', attempts: [
          { id: 'late', planId: '20250601T000000Z-old', outcome: 'passed', completedAt: '2026-08-01T00:00:00.000Z', artifact: { digest: 'release-a' } },
          { id: 'wrong-build', planId: '20250601T000000Z-old', outcome: 'passed', completedAt: '2025-07-01T00:00:00.000Z', artifact: { digest: 'release-b' } },
        ] }] } }),
      },
    })
    expect(result.executed.status).toBe('unknown')
    expect(result.executed.attempts).toEqual([])
    expect(result.executionLedger.rejected).toEqual([
      { id: 'late', reason: 'postdates-cutoff' },
      { id: 'wrong-build', reason: 'product-identity-mismatch' },
    ])
  })

  it('INT-04 credentials, names, and INC are stripped from persisted lookup text', async () => {
    const { fetch } = recordingFetch([
      '# QA Plan',
      'password: secret',
      'Authorization: Bearer abc',
      'Acme Fixture Co reported INC12345',
      '## Scenario: login',
    ].join('\n'))
    const result = await lookupHistoricalEvidence({
      complaint: {
        key: 'BCIN-1',
        featureKey: 'BCIN-1',
        planLinks: ['http://127.0.0.1:4173/view?key=BCIN-1'],
        customerNames: ['Acme Fixture Co'],
      },
      cutoffAt: CUTOFF,
      deps: { fetch, config: CONFIG, now: NOW },
    })
    const text = payload(result)
    expect(text).not.toContain('secret')
    expect(text).not.toContain('Bearer abc')
    expect(text).not.toContain('Acme Fixture Co')
    expect(text).not.toMatch(/INC12345/i)
  })

  it('lookup v2 keeps later attempts visible and legacy attempts applicable only', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-lookup-v2-later-'))
    writePlannerRun(plannerRoot, 'BCIN-1', '20250601T000000Z-old', {
      plan: '# QA Plan\n## Scenario: login\n',
      startedAt: '2025-06-01T00:00:00.000Z',
      finalizedAt: '2025-06-02T00:00:00.000Z',
    })
    const result = await lookupHistoricalEvidence({
      complaint: { key: 'BCIN-1', featureKey: 'BCIN-1', deliveredArtifact: { digest: 'release-a' } },
      cutoffAt: CUTOFF,
      deps: {
        config: CONFIG, plannerRoot, listPlannerRuns: listRuns, readFile, now: NOW,
        listExecutions: async () => ([
          {
            id: 'a1',
            scenarioId: '20250601T000000Z-old:1',
            checkId: '20250601T000000Z-old:1',
            planId: '20250601T000000Z-old',
            featureKey: 'BCIN-1',
            result: 'passed',
            finishedAt: '2025-07-01T00:00:00.000Z',
            artifact: { digest: 'release-a' },
          },
          {
            id: 'a2',
            scenarioId: '20250601T000000Z-old:1',
            checkId: '20250601T000000Z-old:1',
            planId: '20250601T000000Z-old',
            featureKey: 'BCIN-1',
            result: 'passed',
            finishedAt: '2026-08-01T00:00:00.000Z',
            artifact: { digest: 'release-a' },
          },
        ]),
      },
    })
    expect(result.schemaVersion).toBe('customer-defect-trends-evidence-lookup/v2')
    const laterIds = [
      ...(result.laterEvidence ?? []).map((row) => row.id ?? row.attempt?.id),
      ...(result.discoveredAttempts ?? []).map((row) => row.id),
      ...(result.executionLedger?.laterEvidence ?? []).map((row) => row.id),
      ...(result.executionLedger?.discoveredAttempts ?? []).map((row) => row.id),
    ]
    expect(laterIds).toContain('a2')
    const legacy = adaptLookupV1(result)
    expect(legacy.executed.attempts.map((row) => row.id)).toEqual(['a1'])
    expect(legacy.executed.attempts.map((row) => row.id)).not.toContain('a2')
  })

  it('legacy lookup without detailed applicability reads as unknown', () => {
    const stored = {
      schemaVersion: 'customer-defect-trends-evidence-lookup/v1',
      revision: 'lookup-rev-9',
      complaintKey: 'BCIN-1',
      cutoffAt: CUTOFF_AT,
      planned: { status: 'supported', scenarios: [{ id: 'login', title: 'login' }] },
      executed: { status: 'supported', attempts: [{ id: 'a1', result: 'passed' }] },
      applicability: { status: 'applicable', reason: null, selectedIdentity: { id: 'plan-17' } },
      evidenceStatus: 'supported',
      raw: { digest: 'ab'.repeat(32), body: 'legacy-bytes' },
    }
    const before = JSON.stringify(stored)
    const read = interpretLegacyLookup(stored)
    expect(JSON.stringify(stored)).toBe(before)
    expect(read.schemaVersion).toBe('customer-defect-trends-evidence-lookup/v1')
    expect(read.revision).toBe('lookup-rev-9')
    expect(read.raw).toEqual(stored.raw)
    expect(read.applicability.productIdentity?.status ?? read.structuredApplicability?.productIdentity).toBe('unknown')
    expect(read.supportInferred).not.toBe(true)
    expect(read.testEvidence?.cells?.[0]?.planned).not.toBe('supported')
  })

  it('persisted historical lookup retains truncated execution search and available original attempts', async () => {
    const parent = mkdtempSync(join(tmpdir(), 'cdt-lookup-exec-search-'))
    writeV3Run(parent, { runId: '20260817T050707Z-aaaaaaa1' })
    writeV3Run(parent, { runId: '20260817T050708Z-bbbbbbb2' })
    const executionRoots = [join(parent, 'qa-browser-test')]
    const budget = {
      localLimits: { maxRuns: 1, maxFiles: 120 },
      historical: { roots: { executionRoots } },
    }
    const history = await listHistoricalExecutions({
      budget,
      requestBudget: createHistoricalAcquisitionBudget({
        limits: {
          requestCeiling: 120, elapsedMs: 900000, retryCeiling: 1, requestReservation: 12,
          localLimits: budget.localLimits, providerCeilings: { 'execution-source': 48 },
        },
      }),
      featureKey: FEATURE,
    })
    const result = await lookupHistoricalEvidence({
      complaint: { key: 'BCIN-6936', featureKey: FEATURE },
      cutoffAt: CUTOFF,
      deps: {
        listExecutions: async () => history,
        now: NOW,
        config: { portal: { allowedOrigins: [] } },
      },
    })
    const lookupPath = join(parent, 'lookup.json')
    writeFileSync(lookupPath, `${JSON.stringify(result)}\n`)
    const persisted = JSON.parse(readFileSync(lookupPath, 'utf8'))
    expect(history.journal?.events?.length).toBeGreaterThan(0)
    expect(persisted.executionSearch.status).toBe('truncated')
    expect(persisted.executionSearch.complete).toBe(false)
    expect(persisted.executionSearch.inventoryComplete).toBe(false)
    expect(persisted.executionSearch.reason).toBe('max-runs')
    expect(persisted.discoveredAttempts.length).toBeGreaterThan(0)
    expect(persisted.executed.status).toBe('unknown')
    expect(JSON.stringify(persisted.executionSearch)).not.toContain(parent)
    expect(persisted.familyAcquisitions).toBeUndefined()
    expect(persisted.executionSearch.acquisitionProvenance).toBeUndefined()
  })
})
