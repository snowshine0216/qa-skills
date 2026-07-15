import { describe, it, expect } from 'vitest'
import { biWebLogin } from '../lib/handlers/biWebLogin.mjs'

// Boundary mock: agent-browser via ctx.runCommand. `eval` answers a scripted map keyed by a
// substring of the expression. `wait --fn` returns exit 0 (form-mode welcome check).
function mockCtx({ authMode = 'form', evalMap = {}, headed = false, welcomeAfter = null } = {}) {
  const calls = []
  let welcomeChecks = 0
  const runCommand = (argv) => {
    calls.push(argv)
    if (argv[0] === 'eval') {
      const expr = argv[1]
      if (expr.includes('#Uid') && expr.includes('WELCOME') && welcomeAfter != null) {
        welcomeChecks += 1
        return { status: 0, stdout: JSON.stringify(welcomeChecks >= welcomeAfter), stderr: '' }
      }
      for (const [needle, val] of Object.entries(evalMap)) {
        if (expr.includes(needle)) return { status: 0, stdout: JSON.stringify(val), stderr: '' }
      }
      return { status: 0, stdout: 'false', stderr: '' }
    }
    return { status: 0, stdout: '', stderr: '' }
  }
  return { runDir: '/tmp/run', runCommand, calls, headed, config: { authMode } }
}

describe('biWebLogin form mode', () => {
  it('fills #Uid/#Pwd and submits when the login form is present', async () => {
    const ctx = mockCtx({ authMode: 'form', evalMap: { '#Uid' : true } })
    const r = await biWebLogin({ url: 'http://web', user: 'u1', pass: 'p1' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls).toContainEqual(['fill', '#Uid', 'u1'])
    expect(ctx.calls).toContainEqual(['fill', '#Pwd', 'p1'])
    expect(ctx.calls).toContainEqual(['click', 'input[type=submit]'])
  })
})

describe('biWebLogin oidc mode', () => {
  it('returns ok immediately when SSO already lands on the BI Web welcome', async () => {
    const ctx = mockCtx({ authMode: 'oidc', headed: true, welcomeAfter: 1 })
    const r = await biWebLogin({ url: 'http://web', user: 'u1', pass: 'p1' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls.some((c) => c[0] === 'fill')).toBe(false)
    expect(ctx.calls).toContainEqual(['open', 'http://web', '--headed'])
  })

  it('fails in oidc mode when the BI Web welcome never appears', async () => {
    const ctx = mockCtx({ authMode: 'oidc', headed: true, welcomeAfter: 9999 })
    const r = await biWebLogin({ url: 'http://web', user: 'u1', pass: 'p1' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/BI Web home/)
    expect(ctx.calls.some((c) => c[0] === 'fill')).toBe(false)
  })

  it('waits for the welcome and never fills a credential form in oidc mode', async () => {
    const ctx = mockCtx({ authMode: 'oidc', headed: true, welcomeAfter: 3 })
    const r = await biWebLogin({ url: 'http://web', user: 'u1', pass: 'p1' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls.some((c) => c[0] === 'fill')).toBe(false)
    // polled at least once before welcome appeared
    expect(ctx.calls.some((c) => c[0] === 'wait' && /^\d+$/.test(c[1]))).toBe(true)
  })
})
