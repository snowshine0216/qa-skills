import { describe, it, expect } from 'vitest'
import { validateContractEnvelope } from '../../lib/contract/validate.mjs'

describe('validateContractEnvelope', () => {
  it('accepts a minimal envelope with the pinned version', () => {
    expect(validateContractEnvelope({ version: 'wdio-author-contract/v1' }))
      .toEqual({ version: 'wdio-author-contract/v1' })
  })

  it('rejects a missing version', () => {
    expect(() => validateContractEnvelope({})).toThrow(/version/)
  })

  it('rejects unknown extra top-level keys', () => {
    expect(() => validateContractEnvelope({
      version: 'wdio-author-contract/v1',
      extra: true,
    })).toThrow(/unknown/)
  })
})
