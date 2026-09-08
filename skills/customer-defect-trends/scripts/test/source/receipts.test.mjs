import { describe, expect, it } from 'vitest'
import { optionalSourceReceipt } from '../../lib/source/receipts.mjs'

describe('optionalSourceReceipt', () => {
  it('failed optional source yields complete: false and does not copy old evidence', () => {
    const previousEvidence = { plans: ['old-plan'], fetched: true }
    const receipt = optionalSourceReceipt({
      name: 'qa-plans',
      ok: false,
      failure: { message: 'unavailable' },
      previousEvidence,
    })
    expect(receipt.kind).toBe('optional-source')
    expect(receipt.complete).toBe(false)
    expect(receipt.failure).toEqual({ message: 'unavailable' })
    expect(receipt.current).not.toEqual(previousEvidence)
    expect(receipt.fetched).not.toEqual(previousEvidence)
    expect(JSON.stringify(receipt)).not.toContain('old-plan')
  })
})
