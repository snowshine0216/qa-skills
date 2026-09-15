import { describe, it, expect } from 'vitest'
import { buildUnitMeta } from '../../lib/unit-commit/unitMetaBuilder.mjs'
import { sumActiveObjectMs } from '../../../../../lib/cost-tracker/index.mjs'

const FINDINGS = { findingsBefore: 0, findingsAfter: 0, findingsCaptured: 0, findingsSynced: [] }

function objectMeta({ result, admittedCompletedAt = null, objectStartAt = null, objectEndAt = null }) {
  return buildUnitMeta({
    kind: 'object',
    unitId: 'QA-Report',
    agentName: undefined,
    agentRuntime: undefined,
    fallbackUsed: false,
    attempt: 1,
    result,
    priorMeta: null,
    findings: FINDINGS,
    screenshotsCount: 0,
    writtenAt: '2026-09-14T12:20:00.123Z',
    admittedCompletedAt,
    objectStartAt,
    objectEndAt,
  })
}

describe('object admit timing (S1.5 / A7)', () => {
  it('labels admit-time completed_at as orchestrator_admit; books-after-start when object_start after started_at', () => {
    const admittedCompletedAt = '2026-09-14T12:20:00.123Z'
    const startedAt = '2026-09-14T12:00:00Z'

    const caseA = objectMeta({
      result: { status: 'created', started_at: startedAt, completed_at: admittedCompletedAt },
      admittedCompletedAt,
      objectStartAt: '2026-09-14T12:00:00.000Z',
      objectEndAt: admittedCompletedAt,
    })
    expect(caseA.timing_source).toBe('orchestrator_admit')

    const caseB = objectMeta({
      result: { status: 'created', started_at: '2026-09-14T11:59:00Z', completed_at: admittedCompletedAt },
      admittedCompletedAt,
      objectStartAt: '2026-09-14T12:00:00.500Z',
      objectEndAt: admittedCompletedAt,
    })
    expect(caseB.timing_source).toBe('dispatch_booked_after_start')

    const inverted = sumActiveObjectMs([
      { kind: 'object_start', id: 'RPT_S36_AddRF', timestamp: '2026-09-14T13:00:00.000Z' },
      { kind: 'object_end', id: 'RPT_S36_AddRF', timestamp: '2026-09-14T12:00:00.000Z' },
    ])
    expect(inverted.per_object['RPT_S36_AddRF']).toBe(0)
    expect(inverted.total_ms).toBe(0)
    expect(inverted.anomalies['RPT_S36_AddRF']).toBe('inverted_pair')
  })
})
