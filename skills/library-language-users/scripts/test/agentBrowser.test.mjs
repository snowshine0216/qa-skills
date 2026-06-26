// skills/library-language-users/scripts/test/agentBrowser.test.mjs
import { describe, it, expect, vi } from 'vitest'
import { runCommand, isTransientBrowserError } from '../lib/agentBrowser.mjs'

describe('isTransientBrowserError', () => {
  it('flags daemon/IPC hiccups as transient', () => {
    expect(isTransientBrowserError('Resource temporarily unavailable (os error 35)')).toBe(true)
    expect(isTransientBrowserError('daemon may be busy or unresponsive')).toBe(true)
  })
  it('does not flag a real selector error as transient', () => {
    expect(isTransientBrowserError('Element not found. Verify the selector')).toBe(false)
  })
})

describe('runCommand', () => {
  it('returns the shape {status,stdout,stderr} and passes a per-command timeout to spawn', () => {
    const spawn = vi.fn(() => ({ status: 0, stdout: 'ok', stderr: '' }))
    const res = runCommand(['--version'], { spawn, sleep: () => {}, pace: 0 })
    expect(res).toEqual({ status: 0, stdout: 'ok', stderr: '' })
    expect(spawn.mock.calls[0][2]).toMatchObject({ timeout: expect.any(Number) })
  })

  it('retries a transient daemon error then succeeds', () => {
    const spawn = vi
      .fn()
      .mockReturnValueOnce({ status: 1, stdout: '', stderr: 'Resource temporarily unavailable (os error 35)' })
      .mockReturnValueOnce({ status: 0, stdout: 'done', stderr: '' })
    const sleep = vi.fn()
    const res = runCommand(['wait', '#x'], { spawn, sleep, pace: 0 })
    expect(res.status).toBe(0)
    expect(spawn).toHaveBeenCalledTimes(2)
    expect(sleep).toHaveBeenCalledTimes(1) // one backoff
  })

  it('does not retry a non-transient failure', () => {
    const spawn = vi.fn().mockReturnValue({ status: 1, stdout: '', stderr: 'Element not found' })
    const res = runCommand(['click', '#x'], { spawn, sleep: () => {}, pace: 0 })
    expect(res.status).toBe(1)
    expect(spawn).toHaveBeenCalledTimes(1)
  })

  it('paces after a successful command', () => {
    const spawn = vi.fn(() => ({ status: 0, stdout: '', stderr: '' }))
    const sleep = vi.fn()
    runCommand(['click', '#x'], { spawn, sleep, pace: 50 })
    expect(sleep).toHaveBeenCalledWith(50)
  })

  it('treats a killed/timed-out command (null status) as a non-transient failure', () => {
    const spawn = vi.fn(() => ({ status: null, signal: 'SIGTERM', stdout: '', stderr: '' }))
    const res = runCommand(['wait', '#x'], { spawn, sleep: () => {}, pace: 0 })
    expect(res.status).toBeNull()
    expect(spawn).toHaveBeenCalledTimes(1)
  })
})
