import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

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

  it('runs the magpie subcommand in the pilot profile and passes the result through', async () => {
    const spawnSyncImpl = vi.fn(() => ({ status: 3, signal: null }))
    const fetchImpl = vi.fn()
    const result = await runTui({
      args: ['magpie', 'usage', '7d'],
      processEnv: { KEEP: 'yes' },
      home: '/test/home',
      fetchImpl,
      spawnImpl: vi.fn(),
      spawnSyncImpl,
    })

    expect(result).toEqual({ status: 3, signal: null })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(spawnSyncImpl).toHaveBeenCalledWith('magpie', ['usage', '7d'], {
      env: {
        KEEP: 'yes',
        XDG_CONFIG_HOME: '/test/home/.config/qa-skills-magpie-pilot',
        XDG_CACHE_HOME: '/test/home/.cache/qa-skills-magpie-pilot',
        MAGPIE_ADDR: '127.0.0.1:3445',
        MAGPIE_NO_STATS: '1',
      },
      stdio: 'inherit',
    })
  })

  it('passes a magpie termination signal through', async () => {
    const result = await runTui({
      args: ['magpie', 'status'],
      fetchImpl: vi.fn(),
      spawnImpl: vi.fn(),
      spawnSyncImpl: vi.fn(() => ({ status: null, signal: 'SIGINT' })),
    })
    expect(result).toEqual({ status: null, signal: 'SIGINT' })
  })

  it('reports a magpie launch failure', async () => {
    await expect(
      runTui({
        args: ['magpie', 'status'],
        fetchImpl: vi.fn(),
        spawnImpl: vi.fn(),
        spawnSyncImpl: vi.fn(() => ({ error: new Error('ENOENT') })),
      }),
    ).rejects.toThrow('Magpie shortcut launch failed')
  })

  it('prints magpie usage when the subcommand has no arguments', async () => {
    const spawnSyncImpl = vi.fn()
    await expect(
      runTui({ args: ['magpie'], fetchImpl: vi.fn(), spawnImpl: vi.fn(), spawnSyncImpl }),
    ).rejects.toThrow('Usage: cc-magpie magpie <args...>')
    expect(spawnSyncImpl).not.toHaveBeenCalled()
  })

  it.each(['routes', 'gateway', 'desktop'])(
    'refuses reserved word %s until it is implemented',
    async (name) => {
      const fetchImpl = vi.fn()
      const spawnSyncImpl = vi.fn()
      await expect(
        runTui({ args: [name], fetchImpl, spawnImpl: vi.fn(), spawnSyncImpl }),
      ).rejects.toThrow(`cc-magpie ${name} is not available yet`)
      expect(fetchImpl).not.toHaveBeenCalled()
      expect(spawnSyncImpl).not.toHaveBeenCalled()
    },
  )

  it('dispatches groups to its command without touching the gateway', async () => {
    const fetchImpl = vi.fn()
    const spawnSyncImpl = vi.fn(() => ({ status: 0, signal: null, stdout: '' }))
    await expect(
      runTui({ args: ['groups', 'nope'], fetchImpl, spawnImpl: vi.fn(), spawnSyncImpl }),
    ).rejects.toThrow('Usage: cc-magpie groups sync|check')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('sends a reserved word after -- to Claude unchanged', async () => {
    const spawnSyncImpl = vi.fn(() => ({ status: 0, signal: null }))
    await runTui({
      args: ['--', 'routes'],
      fetchImpl: vi.fn(async () => ready()),
      spawnImpl: vi.fn(),
      spawnSyncImpl,
    })

    expect(spawnSyncImpl.mock.calls[0][0]).toBe(process.execPath)
    expect(spawnSyncImpl.mock.calls[0][1]).toEqual([
      expect.stringMatching(/\/run\.mjs$/),
      '--picker',
      'qa-test-plan',
      'draft',
      '--',
      'routes',
    ])
  })

  it('exits 2 from the real entry point for an unavailable reserved word', () => {
    const entry = fileURLToPath(new URL('../cli/tui.mjs', import.meta.url))
    const child = spawnSync(process.execPath, [entry, 'routes'], { encoding: 'utf8' })
    expect(child.status).toBe(2)
    expect(child.stderr).toBe('cc-magpie routes is not available yet\n')
  })
})
