import { describe, expect, it, vi } from 'vitest'

import { runGateway } from '../cli/commands/gateway.mjs'

const ready = () => ({ ok: true, json: async () => ({ data: [] }) })
const refused = () => Object.assign(new Error('fetch failed'), { cause: { code: 'ECONNREFUSED' } })
const STATUS = JSON.stringify({ running: true, addr: '127.0.0.1:3445', role: 'serve', pid: 4242, version: '0.1.4936' })

function harness(overrides = {}) {
  const out = []
  const io = {
    processEnv: { PATH: '/bin' },
    home: '/home/test',
    fetchImpl: vi.fn(async () => ready()),
    spawnImpl: vi.fn(() => ({ unref: vi.fn() })),
    spawnSyncImpl: vi.fn(() => ({ status: 0, signal: null, stdout: STATUS })),
    sleepImpl: vi.fn(async () => {}),
    openLogImpl: vi.fn(() => 7),
    killImpl: vi.fn(),
    existsImpl: vi.fn(() => false),
    writeImpl: (text) => out.push(text),
    ...overrides,
  }
  return { io, out, run: (args) => runGateway({ args, ...io }) }
}

describe('cc-magpie gateway start', () => {
  it('does nothing when the pilot already answers', async () => {
    const { io, out, run } = harness()
    expect(await run(['start'])).toEqual({ status: 0, signal: null })
    expect(io.spawnImpl).not.toHaveBeenCalled()
    expect(out.join('')).toContain('already running')
  })

  it('starts the guarded launcher detached with output in the gateway log', async () => {
    const fetchImpl = vi.fn().mockRejectedValueOnce(refused()).mockResolvedValue(ready())
    const { io, out, run } = harness({ fetchImpl })
    await run(['start'])
    const [command, args, options] = io.spawnImpl.mock.calls[0]
    expect(command).toBe(process.execPath)
    expect(args).toEqual([expect.stringMatching(/\/cli\/serve\.mjs$/)])
    expect(options).toMatchObject({ detached: true, stdio: ['ignore', 7, 7], env: { PATH: '/bin' } })
    expect(io.openLogImpl).toHaveBeenCalledWith('/home/test/.cache/qa-skills-magpie-pilot/gateway.log')
    expect(out.join('')).toContain('started on 127.0.0.1:3445')
  })

  it('points at the log when the gateway never becomes ready', async () => {
    const fetchImpl = vi.fn(async () => {
      throw refused()
    })
    const { run } = harness({ fetchImpl })
    await expect(run(['start'])).rejects.toThrow(
      'Magpie pilot gateway did not become ready; see /home/test/.cache/qa-skills-magpie-pilot/gateway.log',
    )
  })
})

describe('cc-magpie gateway stop', () => {
  it('signals only a pilot serve process on the pilot address', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(ready()).mockRejectedValue(refused())
    const { io, out, run } = harness({ fetchImpl })
    await run(['stop'])
    expect(io.spawnSyncImpl.mock.calls[0][1]).toEqual(['status', '--json'])
    expect(io.killImpl).toHaveBeenCalledWith(4242, 'SIGTERM')
    expect(out.join('')).toContain('stopped')
  })

  it('refuses to stop a gateway that is not a pilot serve', async () => {
    const app = JSON.stringify({ running: true, addr: '127.0.0.1:3445', role: 'app', pid: 99 })
    const { io, run } = harness({ spawnSyncImpl: vi.fn(() => ({ status: 0, stdout: app })) })
    await expect(run(['stop'])).rejects.toThrow('Not stopping: the gateway on 127.0.0.1:3445 is a magpie app, not a pilot serve')
    expect(io.killImpl).not.toHaveBeenCalled()
  })

  it('reports nothing to stop when no gateway runs', async () => {
    const down = JSON.stringify({ running: false })
    const { io, out, run } = harness({ spawnSyncImpl: vi.fn(() => ({ status: 0, stdout: down })) })
    await run(['stop'])
    expect(io.killImpl).not.toHaveBeenCalled()
    expect(out.join('')).toContain('not running')
  })

  it('tells the user when launchd will restart it', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(ready()).mockRejectedValue(refused())
    const { out, run } = harness({ fetchImpl, existsImpl: vi.fn(() => true) })
    await run(['stop'])
    expect(out.join('')).toContain('launch agent will start it again; use cc-magpie gateway uninstall')
  })
})

describe('cc-magpie gateway status', () => {
  it('reports the listener and the launch agent', async () => {
    const { out, run } = harness({ existsImpl: vi.fn(() => true) })
    expect(await run(['status'])).toEqual({ status: 0, signal: null })
    const text = out.join('')
    expect(text).toContain('gateway       running · serve · pid 4242 · 127.0.0.1:3445 · magpie 0.1.4936')
    expect(text).toContain('launch agent  installed')
  })

  it('exits 1 when the gateway is not running', async () => {
    const down = JSON.stringify({ running: false })
    const { out, run } = harness({ spawnSyncImpl: vi.fn(() => ({ status: 0, stdout: down })) })
    expect(await run(['status'])).toEqual({ status: 1, signal: null })
    expect(out.join('')).toContain('gateway       not running')
    expect(out.join('')).toContain('launch agent  not installed')
  })
})

describe('cc-magpie gateway logs', () => {
  it('tails the gateway log with a bounded line count', async () => {
    const { io, run } = harness({ existsImpl: vi.fn(() => true) })
    await run(['logs'])
    expect(io.spawnSyncImpl).toHaveBeenCalledWith(
      'tail',
      ['-n', '200', '/home/test/.cache/qa-skills-magpie-pilot/gateway.log'],
      expect.objectContaining({ stdio: 'inherit' }),
    )
  })
})

describe('cc-magpie gateway usage', () => {
  it('rejects unknown actions', async () => {
    const { run } = harness()
    await expect(run(['restart'])).rejects.toThrow('Usage: cc-magpie gateway start|stop|status|logs|install|uninstall')
  })
})

describe('gateway launch environment', () => {
  it('drops the host Claude session variables so the bridge reuses the normal Claude sign-in', async () => {
    const fetchImpl = vi.fn().mockRejectedValueOnce(refused()).mockResolvedValue(ready())
    const processEnv = {
      PATH: '/bin',
      HOME: '/home/test',
      HTTPS_PROXY: 'http://127.0.0.1:7897',
      CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: '1',
      CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST: '1',
      CLAUDE_CODE_HOST_AUTH_ENV_VAR: 'X',
      CLAUDE_CODE_ENTRYPOINT: 'claude-desktop',
      CLAUDE_CODE_SESSION_ID: 's',
      ANTHROPIC_BASE_URL: 'http://desktop-host',
      ANTHROPIC_DEFAULT_MODEL: 'claude-haiku-5-5[1m]',
    }
    const { io, run } = harness({ fetchImpl, processEnv })
    await run(['start'])
    expect(io.spawnImpl.mock.calls[0][2].env).toEqual({
      PATH: '/bin',
      HOME: '/home/test',
      HTTPS_PROXY: 'http://127.0.0.1:7897',
      CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: '1',
    })
  })
})

describe('cc-magpie gateway install|uninstall', () => {
  const PLIST = '/home/test/Library/LaunchAgents/com.qa-skills.magpie-pilot.plist'
  const launchctl = (calls) => calls.filter(([command]) => command === 'launchctl').map(([, args]) => args)

  function installHarness(overrides = {}) {
    const files = new Map()
    const writes = []
    const base = harness({
      existsImpl: vi.fn((path) => files.has(path)),
      writeFileImpl: vi.fn((path, text) => {
        files.set(path, text)
        writes.push(path)
      }),
      removeFileImpl: vi.fn((path) => files.delete(path)),
      uidImpl: () => 501,
      mkdirImpl: vi.fn(),
      stopRunningImpl: vi.fn(async () => {}),
      ...overrides,
    })
    return { ...base, files, writes }
  }

  it('install stops a manual gateway, writes the plist, and bootstraps it in the user domain', async () => {
    const { io, files, run, out } = installHarness()
    await run(['install'])
    expect(files.get(PLIST)).toContain('<string>com.qa-skills.magpie-pilot</string>')
    expect(files.get(PLIST)).toContain('/cli/serve.mjs</string>')
    expect(launchctl(io.spawnSyncImpl.mock.calls)).toEqual([['bootstrap', 'gui/501', PLIST]])
    expect(io.stopRunningImpl).toHaveBeenCalledOnce()
    expect(out.join('')).toContain('Installed launch agent com.qa-skills.magpie-pilot')
  })

  it('install replaces an existing agent: bootout, rewrite, bootstrap', async () => {
    const { io, files, run } = installHarness()
    files.set(PLIST, 'old')
    await run(['install'])
    expect(launchctl(io.spawnSyncImpl.mock.calls)).toEqual([
      ['bootout', 'gui/501/com.qa-skills.magpie-pilot'],
      ['bootstrap', 'gui/501', PLIST],
    ])
    expect(files.get(PLIST)).not.toBe('old')
  })

  it('install fails loudly when launchctl bootstrap fails', async () => {
    const spawnSyncImpl = vi.fn((command) =>
      command === 'launchctl' ? { status: 5, stderr: 'Bootstrap failed: 5' } : { status: 0, stdout: STATUS },
    )
    const { run } = installHarness({ spawnSyncImpl })
    await expect(run(['install'])).rejects.toThrow('launchctl bootstrap failed (exit 5)')
  })

  it('uninstall boots out the agent and deletes only its plist', async () => {
    const { io, files, run, out } = installHarness()
    files.set(PLIST, 'x')
    files.set('/home/test/Library/LaunchAgents/other.plist', 'keep')
    await run(['uninstall'])
    expect(launchctl(io.spawnSyncImpl.mock.calls)).toEqual([['bootout', 'gui/501/com.qa-skills.magpie-pilot']])
    expect(files.has(PLIST)).toBe(false)
    expect(files.has('/home/test/Library/LaunchAgents/other.plist')).toBe(true)
    expect(out.join('')).toContain('Removed launch agent com.qa-skills.magpie-pilot')
  })

  it('uninstall is a no-op when nothing is installed', async () => {
    const { io, run, out } = installHarness()
    await run(['uninstall'])
    expect(launchctl(io.spawnSyncImpl.mock.calls)).toEqual([])
    expect(out.join('')).toContain('No launch agent installed')
  })
})
