import { describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { buildPlanAccessContext, resolvePlanAccessContext } from '../../lib/test-plan/planAccessRuntime.mjs'

const config = { QA_LIBRARY_DEFAULT_URL: 'https://lab.example/Library', ...Object.fromEntries([1, 2, 3, 4, 5]
  .flatMap((n) => [[`QA_LANE_${n}_USER`, `ai-admin-${n}`], [`QA_LANE_${n}_PASS`, 'synthetic-runtime-canary']])) }

describe('runtime-only plan access context', () => {
  it('resolves configured values without mutating or attaching secrets to persisted environment data', () => {
    const envInfo = { library_execution_policy: 'required-five-ai-admin-v1', envs: { library: { urls: {} } } }
    const before = JSON.stringify(envInfo)
    const display = buildPlanAccessContext({ envInfo, config })
    expect(display.library.lanes[4]).toEqual({ laneId: 5, user: 'ai-admin-5', password: 'synthetic-runtime-canary' })
    expect(display.library.url).toBe('https://lab.example/Library')
    expect(JSON.stringify(envInfo)).toBe(before)
  })

  it('uses the per-run Library endpoint before the unrelated runtime default', () => {
    const display = buildPlanAccessContext({ envInfo: { envs: { library: { urls: { default: 'https://run.example/Library' } } } }, config })
    expect(display.library.url).toBe('https://run.example/Library')
  })

  it('loads a shared dotenv at the I/O boundary and gives process overrides precedence', () => {
    const root = mkdtempSync(join(tmpdir(), 'plan-access-env-'))
    try {
      writeFileSync(join(root, '.env'), Object.entries(config).map(([key, value]) => `${key}=${value}`).join('\n'))
      const result = resolvePlanAccessContext({}, { root, env: { QA_LANE_2_PASS: 'synthetic-override' } })
      expect(result.library.lanes[1].password).toBe('synthetic-override')
    } finally { rmSync(root, { recursive: true, force: true }) }
  })

  it('fails closed with value-free diagnostics for incomplete or unsafe display configuration', () => {
    expect(() => buildPlanAccessContext({ config: { ...config, QA_LANE_3_PASS: '' } })).toThrow('QA_LANE_3_PASS')
    expect(() => buildPlanAccessContext({ config: { ...config, QA_LANE_3_PASS: 'secret\ninjected' } })).toThrow('PLAN_ACCESS_VALUE_INVALID')
  })
})
