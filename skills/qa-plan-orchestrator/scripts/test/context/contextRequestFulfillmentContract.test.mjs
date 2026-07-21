import { describe, it, expect } from 'vitest'
import { validateRequestFulfillmentManifest, validateRequestFulfillmentStatus } from '../../lib/context/contextRequestFulfillmentContract.mjs'

describe('validateRequestFulfillmentManifest', () => {
  it('passes for a well-formed, unique-id requirement', () => {
    const task = { request_requirements: [{ requirement_id: 'R1', kind: 'evidence', required_phase: 'phase3', required_artifacts: ['x.md'] }] }
    expect(validateRequestFulfillmentManifest(task)).toEqual({ ok: true, failures: [] })
  })

  it('flags a missing id, a duplicate id, missing kind/required_phase, and empty required_artifacts', () => {
    const task = {
      request_requirements: [
        { requirement_id: '', kind: '', required_phase: '', required_artifacts: [] },
        { requirement_id: 'R1', kind: 'evidence', required_phase: 'phase3', required_artifacts: ['x.md'] },
        { requirement_id: 'R1', kind: 'evidence', required_phase: 'phase3', required_artifacts: ['x.md'] },
      ],
    }
    const result = validateRequestFulfillmentManifest(task)
    expect(result.ok).toBe(false)
    expect(result.failures).toContain('Every request requirement must include requirement_id.')
    expect(result.failures).toContain('Duplicate request requirement id: R1')
  })
})

describe('validateRequestFulfillmentStatus', () => {
  it('ignores non-blocking requirements regardless of status', () => {
    const document = { requirements: [{ requirement_id: 'R1', blocking_on_missing: false, status: 'pending' }] }
    expect(validateRequestFulfillmentStatus(document)).toEqual({ ok: true, failures: [] })
  })

  it('requires a blocking requirement to reach a terminal status', () => {
    const document = { requirements: [{ requirement_id: 'R1', blocking_on_missing: true, status: 'pending' }] }
    const result = validateRequestFulfillmentStatus(document)
    expect(result.ok).toBe(false)
    expect(result.failures).toContain('Blocking request requirement remains unresolved: R1')
  })

  it('accepts satisfied/blocked_with_reason/explicitly_waived_by_user as terminal', () => {
    for (const status of ['satisfied', 'blocked_with_reason', 'explicitly_waived_by_user']) {
      const document = { requirements: [{ requirement_id: 'R1', blocking_on_missing: true, status }] }
      expect(validateRequestFulfillmentStatus(document).ok).toBe(true)
    }
  })
})
