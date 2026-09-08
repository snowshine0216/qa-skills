import { mkdtempSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { listRuns } from '../../../../../lib/run-trace/runRegistry.mjs'
import {
  enumeratePlannerCandidates,
  selectHistoricalPlannerPlan,
} from '../../lib/evidence/planner.mjs'
import { writeFlatPlan, writePlannerRun } from './fixtures/planner.mjs'

const NOW = () => '2026-09-01T00:00:00.000Z'
const CUTOFF = '2026-01-15T00:00:00.000Z'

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
})
