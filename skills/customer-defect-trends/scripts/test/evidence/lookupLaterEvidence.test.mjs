import { mkdtempSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { listRuns } from '../../../../../lib/run-trace/runRegistry.mjs'
import { lookupHistoricalEvidence } from '../../lib/evidence/lookup.mjs'
import { writePlannerRun } from './fixtures/planner.mjs'

const CUTOFF = '2026-01-15T00:00:00.000Z'
const NOW = () => '2026-09-01T00:00:00.000Z'
const CONFIG = {
  sourcePolicyVersion: 'customer-defect-trends-evidence-source/v1',
  portal: { allowedOrigins: [] },
  planner: { skill: 'qa-plan-orchestrator' },
}

describe('lookup later planner evidence', () => {
  it('post-cutoff planner plans remain later evidence with source-text release label', async () => {
    const plannerRoot = mkdtempSync(join(tmpdir(), 'trends-lookup-later-plan-'))
    writePlannerRun(plannerRoot, 'BCIN-9122', '20250601T000000Z-old', {
      plan: '# QA Plan\n## Scenario: historical login\n',
      startedAt: '2025-06-01T00:00:00.000Z',
      finalizedAt: '2025-06-02T00:00:00.000Z',
    })
    writePlannerRun(plannerRoot, 'BCIN-9122', '20260812T000000Z-later', {
      plan: '# QA Plan\n| Target Release | 26.09 |\n## Scenario: later filter\n',
      startedAt: '2026-08-12T00:00:00.000Z',
      finalizedAt: '2026-08-12T00:00:00.000Z',
    })
    const result = await lookupHistoricalEvidence({
      complaint: { key: 'BCIN-6936', featureKey: 'BCIN-9122' },
      cutoffAt: CUTOFF,
      deps: {
        config: CONFIG, plannerRoot, listPlannerRuns: listRuns, readFile, now: NOW,
      },
    })
    expect(result.applicability.status).toBe('applicable')
    expect(result.applicability.selectedIdentity.id).toBe('20250601T000000Z-old')
    const later = result.laterEvidence.find((row) => row.id === '20260812T000000Z-later')
    expect(later).toBeTruthy()
    expect(later.reason).toBe('postdates-cutoff')
    expect(later.product?.version).toBe('26.09')
    expect(later.sourceId).toBe('BCIN-9122')
    expect(later.finishedAt).toBe('2026-08-12T00:00:00.000Z')
    expect(later.id).not.toBe('a-later-26.09')
  })
})
