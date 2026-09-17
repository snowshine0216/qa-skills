import { describe, it, expect } from 'vitest'
import { ensureLoggedIn } from '../lib/handlers/ensureLoggedIn.mjs'

// Boundary mock: agent-browser via ctx.runCommand. `eval` answers a scripted map keyed by a
// substring of the expression; everything else (open/wait/fill/click) returns exit 0.
function mockCtx({ authMode = 'form', evalMap = {}, headed = false } = {}) {
  const calls = []
  const evalCounts = new Map()
  const runCommand = (argv) => {
    calls.push(argv)
    if (argv[0] === 'eval') {
      const expr = argv[1]
      for (const [needle, val] of Object.entries(evalMap)) {
        if (expr.includes(needle)) {
          const count = evalCounts.get(needle) ?? 0
          evalCounts.set(needle, count + 1)
          const value = Array.isArray(val) ? val[Math.min(count, val.length - 1)] : val
          return { status: 0, stdout: JSON.stringify(value), stderr: '' }
        }
      }
      return { status: 0, stdout: 'false', stderr: '' }
    }
    return { status: 0, stdout: '', stderr: '' }
  }
  return { runDir: '/tmp/run', runCommand, calls, headed, config: { authMode } }
}

describe('ensureLoggedIn form mode', () => {
  it('fills controls discovered by their semantic attributes instead of legacy ids or field order', async () => {
    const controls = {
      user: '[autocomplete="username"]',
      password: '[autocomplete="current-password"]',
      submit: 'button[type="submit"]',
    }
    const ctx = mockCtx({
      authMode: 'form',
      evalMap: { __ocuLibraryHome: [false, false, true], __ocuLoginSurface: controls },
    })

    const r = await ensureLoggedIn({ url: 'http://lib', user: 'u1', pass: 'p1' }, ctx)

    expect(r.status).toBe('ok')
    expect(ctx.calls).toContainEqual(['fill', controls.user, 'u1'])
    expect(ctx.calls).toContainEqual(['fill', controls.password, 'p1'])
    expect(ctx.calls).toContainEqual(['click', controls.submit])
  })

  it('waits for the complete login control set before submitting credentials', async () => {
    const controls = {
      user: '[autocomplete="username"]',
      password: '[autocomplete="current-password"]',
      submit: 'button[type="submit"]',
    }
    const calls = []
    let controlChecks = 0
    let submitted = false
    const ctx = {
      runDir: '/tmp/run',
      calls,
      config: { authMode: 'form' },
      runCommand: (argv) => {
        calls.push(argv)
        if (argv[0] === 'click') submitted = true
        if (argv[0] !== 'eval') return { status: 0, stdout: '', stderr: '' }
        if (argv[1].includes('__ocuLibraryHome')) return { status: 0, stdout: JSON.stringify(submitted), stderr: '' }
        if (argv[1].includes('__ocuLoginSurface')) {
          return { status: 0, stdout: JSON.stringify(controlChecks++ === 0 ? null : controls), stderr: '' }
        }
        return { status: 0, stdout: 'false', stderr: '' }
      },
    }

    const r = await ensureLoggedIn({ url: 'http://lib', user: 'u1', pass: 'p1' }, ctx)

    expect(r.status).toBe('ok')
    expect(calls).toContainEqual(['wait', '1000'])
    expect(calls).toContainEqual(['fill', controls.user, 'u1'])
    expect(calls).toContainEqual(['fill', controls.password, 'p1'])
    expect(calls).toContainEqual(['click', controls.submit])
  })

  it('accepts a delayed redirect to the Library home when a session is already valid', async () => {
    const ctx = mockCtx({
      authMode: 'form',
      evalMap: { __ocuLibraryHome: [false, false, true], __ocuLoginSurface: null },
    })

    const r = await ensureLoggedIn({ url: 'http://lib', user: 'u1', pass: 'p1' }, ctx)

    expect(r.status).toBe('ok')
    expect(ctx.calls).toContainEqual(['wait', '1000'])
    expect(ctx.calls.some((call) => call[0] === 'fill')).toBe(false)
  })

  it('waits for the Library home shell and New action after credential submission', async () => {
    const controls = {
      user: '[autocomplete="username"]',
      password: '[autocomplete="current-password"]',
      submit: 'button[type="submit"]',
    }
    const calls = []
    let homeChecks = 0
    const ctx = {
      runDir: '/tmp/run',
      calls,
      config: { authMode: 'form' },
      runCommand: (argv) => {
        calls.push(argv)
        if (argv[0] !== 'eval') return { status: 0, stdout: '', stderr: '' }
        if (argv[1].includes('__ocuLibraryHome')) {
          return { status: 0, stdout: JSON.stringify(homeChecks++ >= 3), stderr: '' }
        }
        if (argv[1].includes('__ocuLoginSurface')) return { status: 0, stdout: JSON.stringify(controls), stderr: '' }
        if (argv[1].includes('Create New')) return { status: 0, stdout: 'false', stderr: '' }
        return { status: 0, stdout: 'false', stderr: '' }
      },
    }

    const r = await ensureLoggedIn({ url: 'http://lib', user: 'u1', pass: 'p1' }, ctx)

    expect(r.status).toBe('ok')
    expect(calls.filter((call) => call[0] === 'eval' && call[1].includes('__ocuLibraryHome'))).toHaveLength(4)
    expect(calls).toContainEqual(['wait', '3000'])
  })

  it('fills the username/password form when the login form is present', async () => {
    // home absent first; the semantic discovery returns legacy ID locators.
    const ctx = mockCtx({
      authMode: 'form',
      evalMap: {
        __ocuLibraryHome: [false, false, true],
        __ocuLoginSurface: { user: '#username', password: '#password', submit: '#loginButton' },
      },
    })
    const r = await ensureLoggedIn({ url: 'http://lib', user: 'u1', pass: 'p1' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls).toContainEqual(['fill', '#username', 'u1'])
    expect(ctx.calls).toContainEqual(['fill', '#password', 'p1'])
    expect(ctx.calls).toContainEqual(['click', '#loginButton'])
  })

  it('is idempotent: no login when the home is already present', async () => {
    const ctx = mockCtx({ authMode: 'form', evalMap: { __ocuLibraryHome: true } })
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
      if (argv[0] === 'eval' && argv[1].includes('__ocuLibraryHome')) {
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
    const ctx = mockCtx({ authMode: 'oidc', headed: true, evalMap: { __ocuLibraryHome: true } })
    const r = await ensureLoggedIn({ url: 'http://lib', user: 'u1', pass: 'p1' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls.some((c) => c[0] === 'open')).toBe(false)
  })
})
