import { describe, expect, it } from 'vitest'
import { buildRawProcessorLedger } from '../lib/owner/rawLedger.mjs'
import { SANITIZED_HISTORY } from './owner/fixtures.mjs'

describe('owner research', () => {
  it('does not derive processedBy from raw pre-roster research', () => {
    const ledger = buildRawProcessorLedger(SANITIZED_HISTORY)
    expect(ledger.every((row) => !Object.hasOwn(row, 'processedBy'))).toBe(true)
  })
})
