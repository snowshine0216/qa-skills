import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { classifyVerifyGone, closeAndVerifyGone } from '../../lib/browser-session/laneRecovery.mjs'

const capturedList = readFileSync(
  fileURLToPath(new URL('../../../../../lib/playwright-session/tests/fixtures/list-open-cda.txt', import.meta.url)),
  'utf8',
)

function openBrowsersList(name) {
  return `### Browsers\n- ${name}:\n  - status: open\n`
}

describe('classifyVerifyGone (pure)', () => {
  it('reports gone when the session name is absent from list output', () => {
    expect(classifyVerifyGone({ session: 'qa-r-w1', listStdout: 'qa-r-w2\nqa-r-w3\n' }))
      .toEqual({ gone: true })
  })

  it('reports NOT gone when the session name still appears in list output', () => {
    expect(classifyVerifyGone({ session: 'qa-r-w1', listStdout: openBrowsersList('qa-r-w1') }))
      .toEqual({ gone: false, reason: 'session_still_listed' })
  })

  it('uses word-boundary matching (a substring lane name is not a false positive)', () => {
    // 'qa-r-w1' must not match 'qa-r-w10'
    expect(classifyVerifyGone({ session: 'qa-r-w1', listStdout: 'qa-r-w10\n' }))
      .toEqual({ gone: true })
  })

  it('open+colon captured list is NOT gone', () => {
    expect(classifyVerifyGone({ session: 'cda-BCVE-10019', listStdout: capturedList }))
      .toEqual({ gone: false, reason: 'session_still_listed' })
  })
})

describe('closeAndVerifyGone (shell, injected exec)', () => {
  it('closes then lists, returns success when the session is gone', async () => {
    const calls = []
    const exec = (cmd, args, options) => {
      calls.push([cmd, args, options])
      if (args.includes('list')) return { status: 0, stdout: 'qa-r-w2\n', stderr: '' }
      return { status: 0, stdout: '', stderr: '' }
    }
    const res = await closeAndVerifyGone({ session: 'qa-r-w1', sessionOwnerDir: '/checkout', exec })
    expect(res).toEqual({ ok: true, gone: true })
    expect(calls[0]).toEqual(['playwright-cli', ['-s=qa-r-w1', 'close'], { cwd: '/checkout' }])
    expect(calls[1]).toEqual(['playwright-cli', ['list'], { cwd: '/checkout' }])
  })

  it('NEVER calls kill-all (even when close fails)', async () => {
    const calls = []
    const exec = (cmd, args) => {
      calls.push([cmd, args])
      if (args.includes('list')) return { status: 0, stdout: openBrowsersList('qa-r-w1'), stderr: '' } // still present
      return { status: 1, stdout: '', stderr: 'close failed' }
    }
    const res = await closeAndVerifyGone({ session: 'qa-r-w1', exec })
    expect(res.ok).toBe(false)
    expect(res.gone).toBe(false)
    expect(calls.flatMap(c => c[1])).not.toContain('kill-all')
  })

  it('reports (does not swallow) a session that will not close', async () => {
    const exec = (cmd, args) =>
      args.includes('list')
        ? { status: 0, stdout: openBrowsersList('qa-r-w1'), stderr: '' }
        : { status: 0, stdout: '', stderr: '' }
    const res = await closeAndVerifyGone({ session: 'qa-r-w1', exec })
    expect(res).toEqual({ ok: false, gone: false, reason: 'session_still_listed' })
  })

  it('reports a failed list invocation rather than claiming gone', async () => {
    const exec = (cmd, args) =>
      args.includes('list') ? { status: 2, stdout: '', stderr: 'list error' } : { status: 0, stdout: '', stderr: '' }
    const res = await closeAndVerifyGone({ session: 'qa-r-w1', exec })
    expect(res).toEqual({ ok: false, gone: false, reason: 'list_failed' })
  })
})
