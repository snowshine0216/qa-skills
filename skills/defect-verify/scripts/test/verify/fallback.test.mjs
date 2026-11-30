// V2.3: the orchestrator reads the fallback toggle before dispatching the inclusion agents (Auto batch step 2).
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { runFallback } from '../../lib/verify/fallback.mjs'
import { runVerify } from '../../lib/verify/cli.mjs'

const SKILL_ROOT = resolve(import.meta.dirname, '..', '..', '..')

describe('runFallback', () => {
  it('--json: off by default, with no slot to pass', async () => {
    const res = await runFallback(['--json'], { env: {} })
    expect(res.code).toBe(0)
    expect(JSON.parse(res.stdout)).toEqual({ enabled: false, slot: null })
  })
  it('--json: DEFECT_VERIFY_FALLBACK=true reports the slot (default or DEFECT_VERIFY_FALLBACK_ENV)', async () => {
    expect(JSON.parse((await runFallback(['--json'], { env: { DEFECT_VERIFY_FALLBACK: 'true' } })).stdout))
      .toEqual({ enabled: true, slot: 'TEC_L_1183620' })
    const env = { DEFECT_VERIFY_FALLBACK: 'TRUE', DEFECT_VERIFY_FALLBACK_ENV: 'tec-l-99' }
    expect(JSON.parse((await runFallback(['--json'], { env })).stdout)).toEqual({ enabled: true, slot: 'TEC_L_99' })
  })
  it('text: one line', async () => {
    expect((await runFallback([], { env: {} })).stdout).toBe('fallback off\n')
    expect((await runFallback([], { env: { DEFECT_VERIFY_FALLBACK: 'true' } })).stdout).toBe('fallback on: FALLBACK_SLOT=TEC_L_1183620\n')
  })
  it('an unknown argument is a usage error (exit 1)', async () => {
    const res = await runFallback(['/some/run/dir'], { env: {} })
    expect(res.code).toBe(1)
    expect(res.stderr).toContain('Usage')
  })
  it('is wired into runVerify as the fallback verb', async () => {
    const res = await runVerify(['fallback', '--json'], { env: { DEFECT_VERIFY_FALLBACK: 'true' } })
    expect(JSON.parse(res.stdout).enabled).toBe(true)
  })
})

describe('run.sh fallback (subprocess)', () => {
  it('prints {enabled, slot} from the env and exits 0', () => {
    const env = { ...process.env, DEFECT_VERIFY_FALLBACK: 'true', DEFECT_VERIFY_FALLBACK_ENV: 'tec-l-7' }
    const res = spawnSync('bash', ['scripts/run.sh', 'fallback', '--json'], { cwd: SKILL_ROOT, env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(res.status).toBe(0)
    expect(JSON.parse(res.stdout)).toEqual({ enabled: true, slot: 'TEC_L_7' })
  })
})
