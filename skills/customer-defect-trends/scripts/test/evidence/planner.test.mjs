import { mkdtempSync, utimesSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { listRuns } from '../../../../../lib/run-trace/runRegistry.mjs'
import { historicalTime } from '../../lib/evidence/applicability.mjs'
import { collectSources } from '../../lib/evidence/collect.mjs'
import { sha256Hex } from '../../lib/evidence/identity.mjs'
import { lookupHistoricalEvidence } from '../../lib/evidence/lookup.mjs'
import {
  enumeratePlannerCandidates,
  selectHistoricalPlannerPlan,
} from '../../lib/evidence/planner.mjs'
import { writeFlatPlan, writePlannerRun } from './fixtures/planner.mjs'

const NOW = () => '2026-09-01T00:00:00.000Z'
const CUTOFF = '2026-01-15T00:00:00.000Z'
const START_CUTOFF = '2025-02-01T00:00:00.000Z'

function countingReadFile() {
  const inspected = []
  const wrapped = async (path, ...args) => {
    if (String(path).endsWith('qa_plan_final.md')) inspected.push(String(path))
    return readFile(path, ...args)
  }
  return { readFile: wrapped, inspected }
}

function writeRunSeries(plannerRoot, featureKey, count) {
  Array.from({ length: count }, (_, index) => {
    const seq = String(index + 1).padStart(2, '0')
    writePlannerRun(plannerRoot, featureKey, `20250601T000000Z-r${seq}`, {
      plan: `# QA Plan\n## Scenario: series ${featureKey} ${seq}\n`,
      startedAt: '2025-06-01T00:00:00.000Z',
      finalizedAt: '2025-06-02T00:00:00.000Z',
    })
  })
}

function identityTuple(identity) {
  return {
    kind: identity.kind,
    origin: identity.origin,
    id: identity.id,
    version: identity.version,
    digest: identity.digest,
  }
}

describe('historical planner runs', () => {
  it('EVD-04 older applicable planner run selected, not latest', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-evidence-planner-'))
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
    const { candidates } = await enumeratePlannerCandidates({
      plannerRoot,
      featureKey: 'BCIN-1',
      listPlannerRuns: listRuns,
      readFile,
      now: NOW,
    })
    expect(candidates.map((item) => item.identity.id)).toEqual([
      '20250601T000000Z-old',
      '20260801T000000Z-new',
    ])
    const { applicability, plan } = selectHistoricalPlannerPlan({ candidates, cutoffAt: CUTOFF })
    expect(applicability.status).toBe('applicable')
    expect(plan.identity.id).toBe('20250601T000000Z-old')
    expect(plan.text).toContain('historical login')
    expect(plan.text).not.toContain('rewritten after release')
  })

  it('EVD-03 latest plan after cutoff is not historical coverage', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-evidence-planner-new-'))
    writePlannerRun(plannerRoot, 'BCIN-1', '20260801T000000Z-new', {
      plan: '# QA Plan\n## Scenario: after cutoff\n',
      startedAt: '2026-08-01T00:00:00.000Z',
      finalizedAt: '2026-08-02T00:00:00.000Z',
    })
    const { candidates } = await enumeratePlannerCandidates({
      plannerRoot,
      featureKey: 'BCIN-1',
      listPlannerRuns: listRuns,
      readFile,
      now: NOW,
    })
    const { applicability, plan } = selectHistoricalPlannerPlan({
      candidates,
      cutoffAt: CUTOFF,
    })
    expect(applicability.status).toBe('not-applicable')
    expect(applicability.reason).toBe('postdates-cutoff')
    expect(plan).toBeNull()
  })

  it('missing feature ID is unknown, not empty coverage', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-evidence-planner-missing-'))
    const result = await enumeratePlannerCandidates({
      plannerRoot,
      featureKey: '',
      listPlannerRuns: listRuns,
      readFile,
      now: NOW,
    })
    expect(result.reason).toBe('missing-feature-id')
    expect(result.candidates).toEqual([])
    expect(result.completeness.status).toBe('unknown')
  })

  it('includes a pre-migration flat feature directory when present', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-evidence-planner-flat-'))
    writeFlatPlan(plannerRoot, 'BCIN-1', '# QA Plan\n## Scenario: flat archive\n')
    writePlannerRun(plannerRoot, 'BCIN-1', '20250601T000000Z-old', {
      plan: '# QA Plan\n## Scenario: run archive\n',
      startedAt: '2025-06-01T00:00:00.000Z',
    })
    const { candidates } = await enumeratePlannerCandidates({
      plannerRoot,
      featureKey: 'BCIN-1',
      listPlannerRuns: listRuns,
      readFile,
      now: NOW,
    })
    expect(candidates.some((item) => item.identity.id === '20250601T000000Z-old')).toBe(true)
    expect(candidates.some((item) => item.path.endsWith(join('BCIN-1', 'qa_plan_final.md')))).toBe(true)
  })

  it('planner start is not finalized plan availability', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-evidence-planner-start-'))
    const startOnly = writePlannerRun(plannerRoot, 'BCIN-1', '20250101T000000Z-start', {
      plan: '# QA Plan\n## Scenario: started only\n',
      startedAt: '2025-01-01T00:00:00.000Z',
      finalizedAt: null,
    })
    utimesSync(join(startOnly, 'qa_plan_final.md'), new Date('2024-01-01T00:00:00Z'), new Date('2024-01-01T00:00:00Z'))
    writePlannerRun(plannerRoot, 'BCIN-1', '20250115T000000Z-late', {
      plan: '# QA Plan\n## Scenario: finalized after cutoff\n',
      startedAt: '2025-01-15T00:00:00.000Z',
      finalizedAt: '2025-03-01T00:00:00.000Z',
    })
    const { candidates } = await enumeratePlannerCandidates({
      plannerRoot,
      featureKey: 'BCIN-1',
      listPlannerRuns: listRuns,
      readFile,
      now: NOW,
    })
    const undated = candidates.find((item) => item.identity.id === '20250101T000000Z-start')
    const later = candidates.find((item) => item.identity.id === '20250115T000000Z-late')
    expect(undated.run.startedAt).toBe('2025-01-01T00:00:00.000Z')
    expect(undated.identity.availableAt).toBeNull()
    expect(historicalTime(undated)).toBeNull()
    expect(selectHistoricalPlannerPlan({
      candidates: [undated], cutoffAt: START_CUTOFF,
    }).applicability).toMatchObject({ status: 'unknown', selectedIdentity: null })
    expect(later.identity.availableAt).toBe('2025-03-01T00:00:00.000Z')
    expect(selectHistoricalPlannerPlan({
      candidates: [later], cutoffAt: START_CUTOFF,
    }).applicability).toMatchObject({ status: 'not-applicable', reason: 'postdates-cutoff' })
    const combined = selectHistoricalPlannerPlan({ candidates, cutoffAt: START_CUTOFF })
    expect(combined.applicability.status).not.toBe('applicable')
    expect(combined.plan).toBeNull()
  })

  it('duplicate plan IDs from different features remain distinct', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-evidence-planner-dup-'))
    const runId = '20250601T000000Z-shared'
    const planA = '# QA Plan\n## Scenario: feature a\n'
    const planB = '# QA Plan\n## Scenario: feature b\n'
    writePlannerRun(plannerRoot, 'FEAT-A', runId, {
      plan: planA,
      startedAt: '2025-01-01T00:00:00.000Z',
      finalizedAt: '2025-01-02T00:00:00.000Z',
    })
    writePlannerRun(plannerRoot, 'FEAT-B', runId, {
      plan: planB,
      startedAt: '2025-01-01T00:00:00.000Z',
      finalizedAt: '2025-06-01T00:00:00.000Z',
    })
    const collected = await collectSources({
      complaint: { key: 'BCIN-1', featureKey: 'FEAT-A' },
      cutoffAt: CUTOFF,
      limits: { maxKeys: 20, maxRuns: 50, maxFolders: 48 },
      now: NOW(),
      keys: ['FEAT-A', 'FEAT-B'],
      expansion: { scope: 'exact-key', complete: true, nextLookup: null },
      deps: { plannerRoot, listPlannerRuns: listRuns, readFile, now: NOW },
    })
    const digestA = sha256Hex(Buffer.from(planA))
    const digestB = sha256Hex(Buffer.from(planB))
    const { applicability, plan } = collected.plannerSelection
    expect(applicability.status).toBe('applicable')
    expect(applicability.selectedIdentity.id).toBe(runId)
    expect(applicability.selectedIdentity.digest).toBe(digestB)
    expect(applicability.selectedIdentity.origin).toContain('FEAT-B')
    expect(applicability.selectedIdentity.origin).not.toContain(plannerRoot)
    expect(plan.identity.origin).not.toBe(collected.planner.find((row) => row.identity.digest === digestA).identity.origin)
    expect(identityTuple(plan.identity)).toEqual(identityTuple(applicability.selectedIdentity))
    expect(plan.text).toContain('feature b')
    expect(plan.text).not.toContain('feature a')
  })

  it('declared maxRuns is actually enforced', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-evidence-planner-cap-'))
    writeRunSeries(plannerRoot, 'BCIN-1', 60)
    writeFlatPlan(plannerRoot, 'BCIN-1', '# QA Plan\n## Scenario: flat leftover\n')
    const { readFile: counting, inspected } = countingReadFile()
    const enumerated = await enumeratePlannerCandidates({
      plannerRoot,
      featureKey: 'BCIN-1',
      listPlannerRuns: listRuns,
      readFile: counting,
      now: NOW,
      limits: { maxRuns: 5, maxContentReads: 5 },
    })
    expect(inspected).toHaveLength(5)
    expect(enumerated.scope.contentReads).toBeLessThanOrEqual(5)
    expect(enumerated.scope.listingRows).toBe(60)
    expect(enumerated.scope.skippedLocators.length).toBeGreaterThan(0)
    expect(enumerated.completeness.status).toBe('truncated')
    expect(enumerated.scope.complete).toBe(false)
    const lookupReads = countingReadFile()
    const result = await lookupHistoricalEvidence({
      complaint: { key: 'BCIN-1', featureKey: 'BCIN-1' },
      cutoffAt: CUTOFF,
      budget: { maxRuns: 5 },
      deps: {
        plannerRoot,
        listPlannerRuns: listRuns,
        readFile: lookupReads.readFile,
        now: NOW,
      },
    })
    expect(lookupReads.inspected).toHaveLength(5)
    expect(result.search.complete).toBe(false)
    expect(JSON.stringify(result)).not.toMatch(/no-test/)
  })

  it('planner budget includes flat legacy content reads', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-evidence-planner-flat-budget-'))
    writeRunSeries(plannerRoot, 'BCIN-1', 5)
    writeFlatPlan(plannerRoot, 'BCIN-1', '# QA Plan\n## Scenario: flat counted\n')
    const { readFile: counting, inspected } = countingReadFile()
    const enumerated = await enumeratePlannerCandidates({
      plannerRoot,
      featureKey: 'BCIN-1',
      listPlannerRuns: listRuns,
      readFile: counting,
      now: NOW,
      limits: { maxRuns: 5, maxContentReads: 5 },
    })
    const locators = [
      ...(enumerated.scope.inspectedLocators ?? []),
      ...(enumerated.scope.skippedLocators ?? []),
    ]
    expect(inspected.length).toBeLessThanOrEqual(5)
    expect(enumerated.scope.contentReads).toBeLessThanOrEqual(5)
    expect(locators.some((locator) => locator === 'BCIN-1/qa_plan_final.md')).toBe(true)
    expect(enumerated.completeness.status).toBe('truncated')
  })

  it('planner budget is shared across all source keys', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-evidence-planner-shared-'))
    writeRunSeries(plannerRoot, 'FEAT-A', 4)
    writeRunSeries(plannerRoot, 'FEAT-B', 4)
    const { readFile: counting, inspected } = countingReadFile()
    const result = await lookupHistoricalEvidence({
      complaint: { key: 'BCIN-1', featureKey: 'FEAT-A', qaKeys: ['FEAT-B'] },
      cutoffAt: CUTOFF,
      budget: { maxRuns: 5 },
      deps: {
        plannerRoot,
        listPlannerRuns: listRuns,
        readFile: counting,
        now: NOW,
      },
    })
    expect(inspected.length).toBeLessThanOrEqual(5)
    expect(inspected.length).toBe(5)
    expect(result.search.complete).toBe(false)
    expect(result.search.limits.maxRuns).toBe(5)
  })

  it('flat plan remains undated without independent version receipt', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-evidence-planner-undated-'))
    writeFlatPlan(plannerRoot, 'BCIN-1', '# QA Plan\n## Scenario: flat archive\n')
    const { candidates } = await enumeratePlannerCandidates({
      plannerRoot,
      featureKey: 'BCIN-1',
      listPlannerRuns: listRuns,
      readFile,
      now: NOW,
    })
    const flat = candidates.find((item) => item.identity.id === 'flat')
    expect(flat.identity.availableAt).toBeNull()
    expect(flat.identity.version).toBeNull()
    expect(flat.identity.digest).toBe(sha256Hex(Buffer.from('# QA Plan\n## Scenario: flat archive\n')))
    expect(historicalTime(flat)).toBeNull()
    const selected = selectHistoricalPlannerPlan({ candidates, cutoffAt: CUTOFF })
    expect(selected.applicability.status).toBe('unknown')
    expect(selected.plan).toBeNull()
  })

  it('same-time different plan digests remain a conflict', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-evidence-planner-tie-'))
    const planA = '# QA Plan\n## Scenario: tie a\n'
    const planB = '# QA Plan\n## Scenario: tie b\n'
    writePlannerRun(plannerRoot, 'BCIN-1', '20250601T000000Z-a', {
      plan: planA,
      startedAt: '2025-06-01T00:00:00.000Z',
      finalizedAt: '2025-06-02T00:00:00.000Z',
    })
    writePlannerRun(plannerRoot, 'BCIN-1', '20250601T000000Z-b', {
      plan: planB,
      startedAt: '2025-06-01T00:00:00.000Z',
      finalizedAt: '2025-06-02T00:00:00.000Z',
    })
    const { candidates } = await enumeratePlannerCandidates({
      plannerRoot,
      featureKey: 'BCIN-1',
      listPlannerRuns: listRuns,
      readFile,
      now: NOW,
    })
    const { applicability, plan } = selectHistoricalPlannerPlan({ candidates, cutoffAt: CUTOFF })
    expect(applicability.status).toBe('unknown')
    expect(applicability.reason).toBe('conflicting-plan-identities')
    expect(applicability.selectedIdentity).toBeNull()
    expect(applicability.conflictIdentities).toHaveLength(2)
    expect(applicability.conflictIdentities.map((row) => row.digest).sort()).toEqual([
      sha256Hex(Buffer.from(planA)),
      sha256Hex(Buffer.from(planB)),
    ].sort())
    expect(plan).toBeNull()
  })

  it('unreadable planner metadata remains incomplete', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-evidence-planner-unread-'))
    const runId = '20250601T000000Z-old'
    writePlannerRun(plannerRoot, 'BCIN-1', runId, {
      plan: '# QA Plan\n## Scenario: unreadable metadata\n',
      startedAt: '2025-06-01T00:00:00.000Z',
      finalizedAt: '2025-06-02T00:00:00.000Z',
    })
    writeFileSync(join(plannerRoot, 'BCIN-1', 'runs', runId, 'run.json'), '{')
    const result = await enumeratePlannerCandidates({
      plannerRoot,
      featureKey: 'BCIN-1',
      listPlannerRuns: listRuns,
      readFile,
      now: NOW,
    })
    expect(result.completeness.status).toBe('unknown')
    expect(result.scope.complete).toBe(false)
    expect(result.candidates[0]?.run.runJsonReadable).toBe(false)
    expect(result.candidates[0]?.identity.availableAt).toBeNull()
    const selected = selectHistoricalPlannerPlan({
      candidates: result.candidates, cutoffAt: CUTOFF,
    })
    expect(selected.applicability.status).toBe('unknown')
  })

  it('older finalized plan is selected by complete identity', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-evidence-planner-identity-'))
    const oldPlan = '# QA Plan\n## Scenario: historical login\n'
    const newPlan = '# QA Plan\n## Scenario: rewritten after release\n'
    writePlannerRun(plannerRoot, 'BCIN-1', '20250601T000000Z-old', {
      plan: oldPlan,
      startedAt: '2025-06-01T00:00:00.000Z',
      finalizedAt: '2025-06-02T00:00:00.000Z',
    })
    writePlannerRun(plannerRoot, 'BCIN-1', '20260801T000000Z-new', {
      plan: newPlan,
      startedAt: '2026-08-01T00:00:00.000Z',
      finalizedAt: '2026-08-02T00:00:00.000Z',
    })
    const { candidates } = await enumeratePlannerCandidates({
      plannerRoot,
      featureKey: 'BCIN-1',
      listPlannerRuns: listRuns,
      readFile,
      now: NOW,
    })
    const { applicability, plan } = selectHistoricalPlannerPlan({ candidates, cutoffAt: CUTOFF })
    expect(applicability.status).toBe('applicable')
    expect(identityTuple(plan.identity)).toEqual(identityTuple(applicability.selectedIdentity))
    expect(plan.identity).toMatchObject({
      kind: 'planner',
      origin: 'local:feature:BCIN-1',
      id: '20250601T000000Z-old',
      version: '20250601T000000Z-old',
      digest: sha256Hex(Buffer.from(oldPlan)),
    })
    expect(plan.identity.origin).not.toMatch(/^\//)
    expect(plan.identity.availableAt).toBe('2025-06-02T00:00:00.000Z')
    expect(plan.run.startedAt).toBe('2025-06-01T00:00:00.000Z')
    expect(plan.text).toContain('historical login')
    expect(plan.text).not.toContain('rewritten after release')
  })
})
