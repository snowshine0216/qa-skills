import { describe, expect, it } from 'vitest'
import { campaignRuntimeOutputPath } from '../../lib/campaign/cleanCheckoutVerification.mjs'

describe('clean checkout verification coordinates', () => {
  it('checks only the campaign runtime output, not tracked verification fixtures', () => {
    expect(campaignRuntimeOutputPath({ checkout: '/tmp/checkout', campaign: 'golden-backtest-v1' }))
      .toBe('/tmp/checkout/output/plan-quality/golden-backtest-v1')
  })

  it.each(['', '..', '../escape', 'nested/campaign'])('rejects unsafe campaign coordinate %j', campaign => {
    expect(() => campaignRuntimeOutputPath({ checkout: '/tmp/checkout', campaign })).toThrow(/campaign/i)
  })
})
