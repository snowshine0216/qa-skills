import { describe, it, expect } from 'vitest'
import { resolveLaneAccounts, effectiveLaneCount } from '../../lib/browser-session/laneAuth.mjs'
import { resolveLaneCount } from '../../lib/environment/envParser.mjs'

const POLICY = 'required-five-ai-admin-v1'
const APP = 'https://required-lanes.example/MicroStrategyLibrary'
const config = (overrides = {}) => ({
  library_execution_policy: POLICY, QA_APP_URL: APP,
  QA_LIBRARY_DEFAULT_USER: 'creator', QA_LIBRARY_DEFAULT_PASS: 'synthetic-default',
  ...Object.fromEntries(Array.from({ length: 5 }, (_, i) => [
    [`QA_LANE_${i + 1}_USER`, `ai-admin-${i + 1}`],
    [`QA_LANE_${i + 1}_PASS`, 'synthetic-lane-canary'],
  ]).flat()), ...overrides,
})
describe('required Library policy', () => {
  it('requires exact names, complete credentials and five lanes without serial fallback', () => {
    expect(resolveLaneAccounts(config(), 5)).toMatchObject({ mode: 'parallel', lanes: expect.any(Array) })
    for (const env of [config({ QA_LANE_5_PASS: '' }), config({ QA_LANE_4_USER: 'other' }),
      config({ QA_LANE_5_USER: 'ai-admin-1' })]) {
      const decision = resolveLaneAccounts(env, 5)
      expect(decision.mode).toBe('setup-blocked')
      expect(effectiveLaneCount(decision, 5)).toBe(0)
      expect(JSON.stringify(decision)).not.toContain('synthetic-lane-canary')
    }
    expect(resolveLaneAccounts(config(), 4).mode).toBe('setup-blocked')
  })

  it.each([{ QA_BROWSER_PARALLEL: 'false' }, { QA_BROWSER_LANES: '4' },
    { QA_BROWSER_LANES: '6' }, { QA_BROWSER_LANES: 'five' }])('blocks conflicting override %j', (override) => {
    expect(() => resolveLaneCount(config(override))).toThrow(/SETUP_BLOCKED/)
  })

})
