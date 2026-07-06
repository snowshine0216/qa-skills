import { describe, it, expect } from 'vitest'
import { detectCatchErrorIntake } from '../lib/handlers/detectCatchErrorIntake.mjs'

const intake = 'https://tec-l-1265449.labs.microstrategy.com/MicroStrategyLibrary/api/autoExpert/intake'

function ctxWithNetwork(stdout) {
  const calls = []
  return {
    runDir: '/tmp/run',
    config: {
      flags: { CatchErrorDetect: true },
      urls: { autoExpertIntake: intake },
    },
    runCommand(argv) {
      calls.push(argv)
      return { status: 0, stdout, stderr: '' }
    },
    calls,
  }
}

describe('detectCatchErrorIntake', () => {
  it('skips when CatchErrorDetect is off', async () => {
    const ctx = ctxWithNetwork('')
    ctx.config.flags.CatchErrorDetect = false
    const r = await detectCatchErrorIntake({}, ctx)
    expect(r).toEqual({ status: 'ok', text: 'CatchErrorDetect disabled' })
    expect(ctx.calls).toEqual([])
  })

  it('passes when a POST to autoExpert intake was captured', async () => {
    const ctx = ctxWithNetwork(JSON.stringify([
      { method: 'POST', url: intake, status: 200 },
    ]))
    const r = await detectCatchErrorIntake({}, ctx)
    expect(r.status).toBe('ok')
    expect(r.text).toContain('autoExpert/intake')
    expect(ctx.calls).toContainEqual(['wait', '5000'])
    expect(ctx.calls).toContainEqual(['network', 'requests', '--filter', 'autoExpert/intake'])
  })

  it('allows the post-trigger wait to be overridden', async () => {
    const ctx = ctxWithNetwork(JSON.stringify([
      { method: 'POST', url: intake, status: 200 },
    ]))
    const r = await detectCatchErrorIntake({ delayMs: 1000 }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls).toContainEqual(['wait', '1000'])
  })

  it('parses status from agent-browser human-readable request rows', async () => {
    const ctx = ctxWithNetwork(`[80133.305] POST ${intake} (Fetch) 202`)
    const r = await detectCatchErrorIntake({}, ctx)
    expect(r.status).toBe('ok')
    expect(r.detection.statusCode).toBe(202)
  })

  it('fails when no matching POST was captured', async () => {
    const ctx = ctxWithNetwork(JSON.stringify([
      { method: 'GET', url: intake, status: 200 },
    ]))
    const r = await detectCatchErrorIntake({}, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toContain('No POST request captured')
  })

  it('reports missing without failing when required is false', async () => {
    const ctx = ctxWithNetwork('')
    const r = await detectCatchErrorIntake({ required: false, label: 'P1' }, ctx)
    expect(r.status).toBe('ok')
    expect(r.detection).toMatchObject({ label: 'P1', detected: false })
  })
})
