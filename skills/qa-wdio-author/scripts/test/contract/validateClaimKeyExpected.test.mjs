import { describe, expect, it } from 'vitest'
import { claimKeyExpectedErrors } from '../../lib/contract/validateClaimKeyExpected.mjs'
import { validateContract } from '../../lib/contract/validate.mjs'
import { cloneJson, loadContractFixture } from './loadFixture.mjs'

describe('claimKeyExpectedErrors', () => {
  it('requires procedure expected to equal the source step expected for a claim_key', () => {
    const requirements = [{
      id: 'req_aaaaaaa1',
      steps: [{ action: 'Open', expected: 'The stamp is a valid timestamp', claim_keys: ['clk_widget_1'] }],
    }]
    const cases = [{
      procedure: {
        steps: [{
          action: 'Open',
          expected: 'The stamp is a valid timestamp',
          claim_keys: ['clk_widget_1'],
        }],
      },
    }]
    expect(claimKeyExpectedErrors(requirements, cases)).toEqual([])
  })

  it('allows setup steps without claim_keys and fails when expected diverges', () => {
    const requirements = [{
      id: 'req_aaaaaaa1',
      steps: [{ action: 'Open', expected: 'The stamp is a valid timestamp', claim_keys: ['clk_widget_1'] }],
    }]
    const setupOnly = [{
      procedure: { steps: [{ action: 'Reset', expected: 'Ready' }] },
    }]
    expect(claimKeyExpectedErrors(requirements, setupOnly)).toEqual([])
    const diverged = [{
      procedure: {
        steps: [{
          action: 'Open',
          expected: 'something else',
          claim_keys: ['clk_widget_1'],
        }],
      },
    }]
    expect(claimKeyExpectedErrors(requirements, diverged).join('\n')).toMatch(/expected must equal source expected/)
  })
})

describe('validateContract v3', () => {
  it('accepts the v3 fixture with required clarification_sha256', () => {
    const result = validateContract(loadContractFixture('v3-actionable'), { feature: 'FEAT-1' })
    expect(result.ok).toBe(true)
    expect(result.value.version).toBe('wdio-author-contract/v3')
    expect(result.value.clarification_sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  it('rejects a v3 contract missing clarification_sha256', () => {
    const input = cloneJson(loadContractFixture('v3-actionable'))
    delete input.clarification_sha256
    const result = validateContract(input, { feature: 'FEAT-1' })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/clarification_sha256/)
  })
})
