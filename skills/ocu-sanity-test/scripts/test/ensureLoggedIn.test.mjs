import { describe, it, expect } from 'vitest'
import { ensureLoggedIn } from '../lib/handlers/ensureLoggedIn.mjs'

const CREATE_NEW = `!!document.querySelector('[aria-label="Create New"]')`
const LOGIN_FORM = `!!document.querySelector('#username')`

// Boundary mock: agent-browser via ctx.runCommand. `eval` answers a scripted map keyed by a
// substring of the expression; everything else (open/wait/fill/click) returns exit 0.
function mockCtx({ authMode = 'form', evalMap = {}, headed = false } = {}) {
  const calls = []
  const runCommand = (argv) => {
    calls.push(argv)
    if (argv[0] === 'eval') {
      const expr = argv[1]
      for (const [needle, val] of Object.entries(evalMap)) {
        if (expr.includes(needle)) return { status: 0, stdout: JSON.stringify(val), stderr: '' }
      }
      return { status: 0, stdout: 'false', stderr: '' }
    }
    return { status: 0, stdout: '', stderr: '' }
  }
  return { runDir: '/tmp/run', runCommand, calls, headed, config: { authMode } }
}

describe('ensureLoggedIn form mode', () => {
  it('fills the username/password form when the login form is present', async () => {
    // home absent first, login form present
    const ctx = mockCtx({ authMode: 'form', evalMap: { 'Create New': false, '#username': true } })
    const r = await ensureLoggedIn({ url: 'http://lib', user: 'u1', pass: 'p1' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls).toContainEqual(['fill', '#username', 'u1'])
    expect(ctx.calls).toContainEqual(['fill', '#password', 'p1'])
    expect(ctx.calls).toContainEqual(['click', '#loginButton'])
  })

  it('is idempotent: no login when the home is already present', async () => {
    const ctx = mockCtx({ authMode: 'form', evalMap: { 'Create New': true } })
    const r = await ensureLoggedIn({ url: 'http://lib', user: 'u1', pass: 'p1' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls.some((c) => c[0] === 'fill')).toBe(false)
  })
})

describe('ensureLoggedIn oidc mode', () => {
  it('does NOT fill any credential form and waits for the home to appear', async () => {
    // home absent on first check (triggers login path), then present after the interactive wait
    let createNewCalls = 0
    const calls = []
    const runCommand = (argv) => {
      calls.push(argv)
      if (argv[0] === 'eval' && argv[1].includes('Create New')) {
        createNewCalls += 1
        return { status: 0, stdout: JSON.stringify(createNewCalls >= 2), stderr: '' }
      }
      if (argv[0] === 'eval') return { status: 0, stdout: 'false', stderr: '' }
      return { status: 0, stdout: '', stderr: '' }
    }
    const ctx = { runDir: '/tmp/run', runCommand, calls, headed: true, config: { authMode: 'oidc' } }
    const r = await ensureLoggedIn({ url: 'http://lib', user: 'u1', pass: 'p1' }, ctx)
    expect(r.status).toBe('ok')
    // never fills username/password in oidc mode
    expect(calls.some((c) => c[0] === 'fill')).toBe(false)
    expect(calls.some((c) => c[0] === 'click' && c[1] === '#loginButton')).toBe(false)
    // opened the library url headed
    expect(calls).toContainEqual(['open', 'http://lib', '--headed'])
  })

  it('is idempotent in oidc mode: no wait when already home', async () => {
    const ctx = mockCtx({ authMode: 'oidc', headed: true, evalMap: { 'Create New': true } })
    const r = await ensureLoggedIn({ url: 'http://lib', user: 'u1', pass: 'p1' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls.some((c) => c[0] === 'open')).toBe(false)
  })
})
