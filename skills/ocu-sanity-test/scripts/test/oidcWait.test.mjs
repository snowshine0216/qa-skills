import { describe, it, expect, vi } from 'vitest'
import { waitForAuthenticatedHome } from '../lib/handlers/oidcWait.mjs'

// Boundary mock: agent-browser via ctx.runCommand. `eval` returns the JSON-stringified check
// result; `wait <ms>` is the poll sleep. A scripted sequence of eval results drives the loop.
function mockCtx(evalResults) {
  const calls = []
  let evalIdx = 0
  const runCommand = (argv) => {
    calls.push(argv)
    if (argv[0] === 'eval') {
      const v = evalResults[Math.min(evalIdx++, evalResults.length - 1)]
      return { status: 0, stdout: JSON.stringify(v), stderr: '' }
    }
    return { status: 0, stdout: '', stderr: '' }
  }
  return { runDir: '/tmp/run', runCommand, calls }
}

describe('waitForAuthenticatedHome', () => {
  it('returns ok immediately when the home check is already true', async () => {
    const ctx = mockCtx([true])
    const r = await waitForAuthenticatedHome(ctx, 'CHECK', 'Library home', { attempts: 5, intervalMs: 10 })
    expect(r.status).toBe('ok')
    // no poll wait needed since first eval was true
    expect(ctx.calls.filter((c) => c[0] === 'wait').length).toBe(0)
  })

  it('polls until the home check turns true, then returns ok', async () => {
    const ctx = mockCtx([false, false, true])
    const r = await waitForAuthenticatedHome(ctx, 'CHECK', 'Library home', { attempts: 5, intervalMs: 10 })
    expect(r.status).toBe('ok')
    // two false evals -> two poll waits before the third eval succeeds
    expect(ctx.calls.filter((c) => c[0] === 'wait').length).toBe(2)
    expect(ctx.calls).toContainEqual(['wait', '10'])
  })

  it('fails after exhausting attempts without the home appearing', async () => {
    const ctx = mockCtx([false])
    const r = await waitForAuthenticatedHome(ctx, 'CHECK', 'BI Web home', { attempts: 3, intervalMs: 5 })
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/BI Web home/)
    expect(ctx.calls.filter((c) => c[0] === 'eval').length).toBe(3)
  })
})
