import { describe, expect, it, vi } from 'vitest'

import { runTui } from '../cli/tui.mjs'

const ready = () => ({ ok: true, json: async () => ({ data: [] }) })
const refused = () => Object.assign(new Error('fetch failed'), { cause: { code: 'ECONNREFUSED' } })

describe('cc-magpie shortcut', () => {
  it('forwards every Claude argument through qa-test-plan draft', async () => {
    const fetchImpl = vi.fn(async () => ready())
    const spawnSyncImpl = vi.fn(() => ({ status: 0, signal: null }))
    const spawnImpl = vi.fn()
    const result = await runTui({
      args: ['--resume', 'session-id'],
      processEnv: { PATH: '/test/bin' },
      fetchImpl,
      spawnImpl,
      spawnSyncImpl,
    })

    expect(result).toEqual({ status: 0, signal: null })
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://127.0.0.1:3445/v1/models',
      expect.objectContaining({ method: 'GET', body: undefined }),
    )
    expect(spawnImpl).not.toHaveBeenCalled()
    expect(spawnSyncImpl.mock.calls[0][1]).toEqual([
      expect.stringMatching(/\/run\.mjs$/),
      '--picker',
      'qa-test-plan',
      'draft',
      '--',
      '--resume',
      'session-id',
    ])
  })

  it('starts the guarded service after connection refusal and polls readiness', async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(refused())
      .mockRejectedValueOnce(refused())
      .mockResolvedValueOnce(ready())
    const child = { unref: vi.fn() }
    const spawnImpl = vi.fn(() => child)
    const sleepImpl = vi.fn(async () => {})
    await runTui({
      args: [],
      fetchImpl,
      spawnImpl,
      spawnSyncImpl: vi.fn(() => ({ status: 0, signal: null })),
      sleepImpl,
    })

    expect(spawnImpl).toHaveBeenCalledWith(
      process.execPath,
      [expect.stringMatching(/\/serve\.mjs$/)],
      expect.objectContaining({ detached: true, stdio: 'ignore' }),
    )
    expect(child.unref).toHaveBeenCalledOnce()
    expect(sleepImpl).toHaveBeenCalledOnce()
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })

  it('refuses gateway failures other than connection refusal', async () => {
    const spawnImpl = vi.fn()
    const spawnSyncImpl = vi.fn()
    await expect(
      runTui({
        args: [],
        fetchImpl: async () => ({ ok: false }),
        spawnImpl,
        spawnSyncImpl,
      }),
    ).rejects.toThrow('Magpie pilot gateway check failed')
    expect(spawnImpl).not.toHaveBeenCalled()
    expect(spawnSyncImpl).not.toHaveBeenCalled()
  })

  it('fails after a bounded startup wait', async () => {
    const fetchImpl = vi.fn(async () => {
      throw refused()
    })
    await expect(
      runTui({
        args: [],
        fetchImpl,
        spawnImpl: vi.fn(() => ({ unref: vi.fn() })),
        spawnSyncImpl: vi.fn(),
        sleepImpl: async () => {},
      }),
    ).rejects.toThrow('Magpie pilot gateway did not become ready')
    expect(fetchImpl.mock.calls.length).toBeGreaterThan(1)
    expect(fetchImpl.mock.calls.length).toBeLessThan(50)
  })

  it.each([
    [['--magpie-status'], ['status']],
    [['--magpie-settings'], ['settings', 'list']],
    [['--magpie', 'groups'], ['groups']],
    [['--magpie', 'usage', '7d'], ['usage', '7d']],
  ])('runs isolated Magpie terminal command %j', async (args, command) => {
    const spawnSyncImpl = vi.fn(() => ({ status: 0, signal: null }))
    await runTui({
      args,
      processEnv: { KEEP: 'yes' },
      home: '/test/home',
      fetchImpl: vi.fn(),
      spawnImpl: vi.fn(),
      spawnSyncImpl,
    })

    expect(spawnSyncImpl).toHaveBeenCalledWith('magpie', command, {
      env: expect.objectContaining({
        KEEP: 'yes',
        XDG_CONFIG_HOME: '/test/home/.config/qa-skills-magpie-pilot',
        XDG_CACHE_HOME: '/test/home/.cache/qa-skills-magpie-pilot',
        MAGPIE_ADDR: '127.0.0.1:3445',
      }),
      stdio: 'inherit',
    })
  })

  it.each([
    ['--magpie-status', 'extra'],
    ['--magpie-settings', 'extra'],
    ['--magpie'],
  ])('rejects invalid administrative arguments %#', async (...args) => {
    await expect(
      runTui({ args, fetchImpl: vi.fn(), spawnImpl: vi.fn(), spawnSyncImpl: vi.fn() }),
    ).rejects.toThrow(
      'Usage: cc-magpie [--magpie-status|--magpie-settings|--magpie <args...>|<claude args...>]',
    )
  })
})
