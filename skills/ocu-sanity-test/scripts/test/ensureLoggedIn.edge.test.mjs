import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { ensureLoggedIn } from '../lib/handlers/ensureLoggedIn.mjs'

const handlerPath = new URL('../lib/handlers/ensureLoggedIn.mjs', import.meta.url)
const controls = {
  user: '[autocomplete="username"]',
  password: '[autocomplete="current-password"]',
  submit: 'button[type="submit"]',
}

function mockCtx({ home = [false, false, true], surface = controls, legacyUsername = false } = {}) {
  const calls = []
  let homeChecks = 0
  return {
    calls,
    config: { authMode: 'form' },
    runDir: '/tmp/run',
    runCommand: (argv) => {
      calls.push(argv)
      if (argv[0] !== 'eval') return { status: 0, stdout: '', stderr: '' }
      if (argv[1].includes('__ocuLibraryHome')) {
        return { status: 0, stdout: JSON.stringify(home[Math.min(homeChecks++, home.length - 1)]), stderr: '' }
      }
      if (argv[1].includes('__ocuLoginSurface')) return { status: 0, stdout: JSON.stringify(surface), stderr: '' }
      if (argv[1].includes('#username')) return { status: 0, stdout: JSON.stringify(legacyUsername), stderr: '' }
      return { status: 0, stdout: 'false', stderr: '' }
    },
  }
}

describe('ensureLoggedIn form-mode edges', () => {
  it('waits when only a legacy username field is visible instead of submitting an incomplete form', async () => {
    const ctx = mockCtx({ surface: null, legacyUsername: true })

    const result = await ensureLoggedIn({ url: 'http://lib', user: 'u1', pass: 'p1' }, ctx)

    expect(result.status).toBe('ok')
    expect(ctx.calls).toContainEqual(['wait', '1000'])
    expect(ctx.calls.some((call) => call[0] === 'fill')).toBe(false)
  })

  it('supports an ID-less input submit control in the discovered-login selector', () => {
    const source = readFileSync(handlerPath, 'utf8')

    expect(source).toContain("el.matches('button[type=\"submit\"],input[type=\"submit\"]')")
  })

  it('does not prompt form-login users to complete an OIDC login after submission', async () => {
    const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const ctx = mockCtx()

    await ensureLoggedIn({ url: 'http://lib', user: 'u1', pass: 'p1' }, ctx)

    expect(write).not.toHaveBeenCalledWith(expect.stringContaining('[OIDC]'))
    write.mockRestore()
  })

  it('reports a form-login timeout without mislabelling it as an OIDC failure', async () => {
    const ctx = mockCtx({ home: [false] })

    const result = await ensureLoggedIn({ url: 'http://lib', user: 'u1', pass: 'p1' }, ctx)

    expect(result.status).toBe('fail')
    expect(result.actual).toContain('after form login')
    expect(result.actual).not.toContain('OIDC')
  })
})
