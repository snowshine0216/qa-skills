import { describe, expect, it } from 'vitest'
import {
  canSupportAbsence,
  completeStatus,
  truncatedStatus,
  unavailableStatus,
  unknownStatus,
} from '../../lib/evidence/completeness.mjs'

describe('completeness', () => {
  it('marks a full body as complete and able to support absence', () => {
    const completeness = completeStatus('full-body')
    expect(completeness).toEqual({
      status: 'complete',
      truncated: false,
      serverHasMore: false,
      capReason: null,
      reason: 'full-body',
    })
    expect(canSupportAbsence(completeness)).toBe(true)
  })

  it('EVD-06 truncated confluence page blocks absence confidence', () => {
    const completeness = truncatedStatus({
      capReason: 'client-row-cap',
      reason: 'server-has-more',
      serverHasMore: true,
    })
    expect(completeness.status).toBe('truncated')
    expect(completeness.truncated).toBe(true)
    expect(completeness.serverHasMore).toBe(true)
    expect(canSupportAbsence(completeness)).toBe(false)
  })

  it('unavailable conversion or permission cannot support absence', () => {
    expect(canSupportAbsence(unavailableStatus({
      capReason: 'conversion-failed',
      reason: 'xmind-convert-failed',
    }))).toBe(false)
    expect(canSupportAbsence(unavailableStatus({
      capReason: 'permission',
      reason: 'attachment-forbidden',
    }))).toBe(false)
    expect(canSupportAbsence(unknownStatus('exhausted-search'))).toBe(false)
  })
})
