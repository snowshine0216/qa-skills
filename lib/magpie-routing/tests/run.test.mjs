import { describe, expect, it, vi } from 'vitest'
import { runClaudeStage } from '../cli/run.mjs'
import { AGENT_ROUTES } from '../agent-routes.mjs'

const catalog = (...ids) => ({
  ok: true,
  json: async () => ({ data: ids.map((id) => ({ id })) }),
})

describe('opt-in Claude stage launcher', () => {
  it('checks the loopback catalog then launches Claude with stage-scoped settings', async () => {
    const fetchImpl = vi.fn(async () => catalog('group/qa-opus-high'))
    const spawnSyncImpl = vi.fn(() => ({ status: 0, signal: null }))
    const processEnv = {
      PATH: '/test/bin',
      NO_PROXY: 'corp.example.test,localhost',
      no_proxy: 'internal.example.test',
    }

    const result = await runClaudeStage({
      args: ['qa-wdio-author', 'author', '--', '-p', 'fixture prompt'],
      processEnv,
      fetchImpl,
      spawnSyncImpl,
    })
    expect(result).toEqual({ status: 0, signal: null })
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://127.0.0.1:3445/v1/models',
      expect.objectContaining({
        method: 'GET',
        headers: { 'x-api-key': 'magpie' },
        body: undefined,
      }),
    )
    const [command, childArgs, options] = spawnSyncImpl.mock.calls[0]
    expect(command).toBe('claude')
    expect(childArgs.slice(-2)).toEqual(['-p', 'fixture prompt'])
    expect(childArgs).toContain('group/qa-opus-high')
    expect(options).toEqual({ env: processEnv, stdio: 'inherit' })
    const settings = JSON.parse(childArgs[childArgs.indexOf('--settings') + 1])
    expect(settings.env).toMatchObject({
      ANTHROPIC_BASE_URL: 'http://127.0.0.1:3445',
      ANTHROPIC_AUTH_TOKEN: 'magpie-claude',
      ANTHROPIC_API_KEY: '',
      CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: '1',
      CLAUDE_CODE_USE_BEDROCK: '',
      CLAUDE_CODE_USE_VERTEX: '',
      CLAUDE_CODE_USE_FOUNDRY: '',
      CLAUDE_CODE_USE_ANTHROPIC_AWS: '',
      CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD: '',
      CLAUDE_CODE_USE_MANTLE: '',
      ANTHROPIC_DEFAULT_OPUS_MODEL: 'group/qa-opus-high',
      ANTHROPIC_DEFAULT_SONNET_MODEL: 'group/qa-opus-high',
      ANTHROPIC_DEFAULT_HAIKU_MODEL: 'group/qa-opus-high',
      ANTHROPIC_DEFAULT_FABLE_MODEL: 'group/qa-opus-high',
      NO_PROXY: 'corp.example.test,localhost,127.0.0.1,::1',
      no_proxy: 'internal.example.test,localhost,127.0.0.1,::1',
    })
  })

  it.each([
    { status: 7, signal: null },
    { status: null, signal: 'SIGTERM' },
  ])('preserves child result %#', async (childResult) => {
    const fetchImpl = async () => catalog('group/qa-sonnet-medium')
    const result = await runClaudeStage({
      args: ['jira-cli', 'search'],
      processEnv: {},
      fetchImpl,
      spawnSyncImpl: vi.fn(() => childResult),
    })
    expect(result).toEqual(childResult)
  })

  it('preserves Claude settings proxy bypass overrides key by key', async () => {
    const spawnSyncImpl = vi.fn(() => ({ status: 0, signal: null }))
    await runClaudeStage({
      args: ['strategy-test', 'browser'],
      processEnv: {
        NO_PROXY: 'exported-upper.example.test',
        no_proxy: 'exported-lower.example.test',
      },
      claudeSettingsEnv: {
        NO_PROXY: 'settings-upper.example.test',
      },
      fetchImpl: async () => catalog('group/qa-sonnet-high'),
      spawnSyncImpl,
    })
    const childArgs = spawnSyncImpl.mock.calls[0][1]
    const settings = JSON.parse(childArgs[childArgs.indexOf('--settings') + 1])
    expect(settings.env.NO_PROXY).toBe(
      'settings-upper.example.test,localhost,127.0.0.1,::1',
    )
    expect(settings.env.no_proxy).toBe(
      'exported-lower.example.test,localhost,127.0.0.1,::1',
    )
  })

  it('reads the configured Claude settings directory without exposing its values', async () => {
    const readFileImpl = vi.fn(() =>
      JSON.stringify({ env: { no_proxy: 'settings-lower.example.test' } }),
    )
    const spawnSyncImpl = vi.fn(() => ({ status: 0, signal: null }))
    await runClaudeStage({
      args: ['strategy-test', 'browser'],
      processEnv: { CLAUDE_CONFIG_DIR: '/test/claude', no_proxy: 'exported.example.test' },
      home: '/test/home',
      readFileImpl,
      fetchImpl: async () => catalog('group/qa-sonnet-high'),
      spawnSyncImpl,
    })

    expect(readFileImpl).toHaveBeenCalledWith('/test/claude/settings.json', 'utf8')
    const childArgs = spawnSyncImpl.mock.calls[0][1]
    const settings = JSON.parse(childArgs[childArgs.indexOf('--settings') + 1])
    expect(settings.env.no_proxy).toBe(
      'settings-lower.example.test,localhost,127.0.0.1,::1',
    )
  })

  it('treats a missing Claude settings file as an empty settings env', async () => {
    const missing = Object.assign(new Error('hidden path'), { code: 'ENOENT' })
    const spawnSyncImpl = vi.fn(() => ({ status: 0, signal: null }))

    await runClaudeStage({
      args: ['jira-cli', 'search'],
      processEnv: { NO_PROXY: 'exported.example.test' },
      home: '/test/home',
      readFileImpl: () => {
        throw missing
      },
      fetchImpl: async () => catalog('group/qa-sonnet-medium'),
      spawnSyncImpl,
    })

    const childArgs = spawnSyncImpl.mock.calls[0][1]
    const settings = JSON.parse(childArgs[childArgs.indexOf('--settings') + 1])
    expect(settings.env.NO_PROXY).toBe('exported.example.test,localhost,127.0.0.1,::1')
  })

  it('refuses a route absent from the pilot catalog without launching Claude', async () => {
    const spawnSyncImpl = vi.fn()

    await expect(
      runClaudeStage({
        args: ['qa-wdio-author', 'author'],
        processEnv: {},
        fetchImpl: async () => catalog('group/another-route'),
        spawnSyncImpl,
      }),
    ).rejects.toThrow('Selected Magpie route is unavailable in pilot catalog')
    expect(spawnSyncImpl).not.toHaveBeenCalled()
  })

  it('uses only GET without a body during a failed catalog preflight', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, json: async () => ({}) }))

    await expect(
      runClaudeStage({
        args: ['qa-test-plan', 'draft'],
        processEnv: {},
        fetchImpl,
        spawnSyncImpl: vi.fn(),
      }),
    ).rejects.toThrow('Magpie pilot catalog preflight failed')
    expect(fetchImpl.mock.calls[0][1].method).toBe('GET')
    expect(fetchImpl.mock.calls[0][1].body).toBeUndefined()
  })

  it.each([
    ['qa-wdio-author', 'author', '--model', 'group/other'],
    ['qa-wdio-author', 'author', '--', '--model', 'group/other'],
    ['qa-wdio-author', 'author', '--', '--model=group/other'],
    ['qa-wdio-author', 'author', '--', '--settings', '{}'],
    ['qa-wdio-author', 'author', '--', '--fallback-model', 'sonnet'],
  ])('refuses route override arguments %#', async (...args) => {
    await expect(
      runClaudeStage({
        args,
        processEnv: {},
        fetchImpl: vi.fn(),
        spawnSyncImpl: vi.fn(),
      }),
    ).rejects.toThrow(
      'Usage: run.mjs [--picker] <skill> <explicit-stage> [-- <claude args...>]',
    )
  })

  it('rejects an unknown stage before catalog access', async () => {
    const fetchImpl = vi.fn()
    await expect(
      runClaudeStage({
        args: ['qa-wdio-fix-jobs', 'fix'],
        processEnv: {},
        fetchImpl,
        spawnSyncImpl: vi.fn(),
      }),
    ).rejects.toThrow('No Magpie route for skill')
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('cc-magpie session routing', () => {
  const SESSION_CATALOG = [
    'group/qa-sonnet-high',
    'group/qa-opus-high',
    'group/qa-opus-medium',
    'group/qa-haiku',
    'group/qa-judge',
    'group/qa-sonnet-medium',
    'group/qa-sonnet-sol',
    'group/qa-locator',
  ]
  const agentFile = (name) =>
    `---\nname: ${name}\ndescription: ${name} agent\nmodel: sonnet\ntools:\n  - Read\n---\n\nBody of ${name}.\n`
  const readFileImpl = (path) => {
    const match = /\/\.claude\/agents\/([\w-]+)\.agent\.md$/.exec(path)
    if (match) return agentFile(match[1])
    throw Object.assign(new Error('missing'), { code: 'ENOENT' })
  }
  const launch = (args, overrides = {}) => {
    const spawnSyncImpl = vi.fn(() => ({ status: 0, signal: null }))
    const run = runClaudeStage({
      args,
      processEnv: { PATH: '/test/bin' },
      claudeSettingsEnv: {},
      readFileImpl,
      cwd: '/work/qa-skills',
      existsImpl: (path) => path === '/work/qa-skills/.claude/agents',
      home: '/home/test',
      fetchImpl: async () => catalog(...SESSION_CATALOG),
      spawnSyncImpl,
      writeErrImpl: vi.fn(),
      ...overrides,
    })
    return { run, spawnSyncImpl }
  }

  it('starts on Sonnet high with tier defaults and routed agent overrides', async () => {
    const { run, spawnSyncImpl } = launch(['--session', '--', '--resume'])
    await run
    const [command, childArgs] = spawnSyncImpl.mock.calls[0]
    expect(command).toBe('magpie')
    expect(childArgs.slice(0, 2)).toEqual(['claude', 'run'])
    expect(childArgs[childArgs.indexOf('--model') + 1]).toBe('group/qa-sonnet-high')
    expect(childArgs.at(-1)).toBe('--resume')
    const settings = JSON.parse(childArgs[childArgs.indexOf('--settings') + 1])
    expect(settings.env).toMatchObject({
      ANTHROPIC_DEFAULT_OPUS_MODEL: 'group/qa-opus-high',
      ANTHROPIC_DEFAULT_SONNET_MODEL: 'group/qa-sonnet-high',
      ANTHROPIC_DEFAULT_HAIKU_MODEL: 'group/qa-haiku',
    })
    expect(settings.env).not.toHaveProperty('ANTHROPIC_DEFAULT_FABLE_MODEL')
    const agents = JSON.parse(childArgs[childArgs.indexOf('--agents') + 1])
    expect(agents['automation-review-judge']).toEqual({
      description: 'automation-review-judge agent',
      tools: ['Read'],
      prompt: 'Body of automation-review-judge.\n',
      model: 'group/qa-judge',
    })
    expect(Object.keys(agents)).toHaveLength(AGENT_ROUTES.length)
  })

  it('reads agent files from the nearest project .claude/agents above the working directory', async () => {
    const seen = []
    const { run } = launch(['--session'], {
      cwd: '/work/qa-skills/lib/deep',
      readFileImpl: (path, encoding) => {
        seen.push(path)
        return readFileImpl(path, encoding)
      },
    })
    await run
    expect(seen).toContain('/work/qa-skills/.claude/agents/automation-review-judge.agent.md')
  })

  it('passes no --agents outside a project that defines the routed agents', async () => {
    const { run, spawnSyncImpl } = launch(['--session'], { existsImpl: () => false })
    await run
    expect(spawnSyncImpl.mock.calls[0][1]).not.toContain('--agents')
  })

  it('reports routes left out because their group is not live', async () => {
    const writeErrImpl = vi.fn()
    const live = SESSION_CATALOG.filter((id) => id !== 'group/qa-judge')
    const { run } = launch(['--session'], { fetchImpl: async () => catalog(...live), writeErrImpl })
    await run
    expect(writeErrImpl).toHaveBeenCalledWith(
      'cc-magpie: not routed this session: automation-review-judge (group/qa-judge not live)\n',
    )
  })

  it('refuses an --agents argument that would replace the routing', async () => {
    const { run } = launch(['--session', '--', '--agents', '{}'])
    await expect(run).rejects.toThrow('Usage: run.mjs')
  })
})

describe('cc-magpie session gateway credentials', () => {
  it('also puts the gateway URL and token in the child environment so headless -p signs in', async () => {
    const spawnSyncImpl = vi.fn(() => ({ status: 0, signal: null }))
    await runClaudeStage({
      args: ['--session', '--', '-p', 'hi'],
      processEnv: { PATH: '/test/bin', ANTHROPIC_API_KEY: 'should-be-cleared' },
      claudeSettingsEnv: {},
      readFileImpl: () => {
        throw Object.assign(new Error('missing'), { code: 'ENOENT' })
      },
      existsImpl: () => false,
      cwd: '/work',
      home: '/home/test',
      fetchImpl: async () => catalog('group/qa-sonnet-high'),
      spawnSyncImpl,
      writeErrImpl: vi.fn(),
    })
    expect(spawnSyncImpl.mock.calls[0][2].env).toMatchObject({
      PATH: '/test/bin',
      ANTHROPIC_BASE_URL: 'http://127.0.0.1:3445',
      ANTHROPIC_AUTH_TOKEN: 'magpie-claude',
      ANTHROPIC_API_KEY: '',
      XDG_CONFIG_HOME: '/home/test/.config/qa-skills-magpie-pilot',
      ANTHROPIC_DEFAULT_SONNET_MODEL: 'group/qa-sonnet-high',
    })
  })

  it('puts tier defaults in the child environment, where magpie claude run cannot override them', async () => {
    const spawnSyncImpl = vi.fn(() => ({ status: 0, signal: null }))
    await runClaudeStage({
      args: ['--session'],
      processEnv: {},
      claudeSettingsEnv: {},
      existsImpl: () => false,
      cwd: '/work',
      home: '/home/test',
      fetchImpl: async () => catalog('group/qa-sonnet-high', 'group/qa-opus-high', 'group/qa-haiku'),
      spawnSyncImpl,
      writeErrImpl: vi.fn(),
    })
    expect(spawnSyncImpl.mock.calls[0][2].env).toMatchObject({
      ANTHROPIC_DEFAULT_OPUS_MODEL: 'group/qa-opus-high',
      ANTHROPIC_DEFAULT_SONNET_MODEL: 'group/qa-sonnet-high',
      ANTHROPIC_DEFAULT_HAIKU_MODEL: 'group/qa-haiku',
    })
  })
})

describe('cc-magpie session default model', () => {
  it('pins ANTHROPIC_DEFAULT_MODEL to the main group so an inherited value cannot replace it', async () => {
    const spawnSyncImpl = vi.fn(() => ({ status: 0, signal: null }))
    await runClaudeStage({
      args: ['--session'],
      processEnv: { ANTHROPIC_DEFAULT_MODEL: 'claude-haiku-5-5[1m]' },
      claudeSettingsEnv: {},
      existsImpl: () => false,
      cwd: '/work',
      home: '/home/test',
      fetchImpl: async () => catalog('group/qa-sonnet-high'),
      spawnSyncImpl,
      writeErrImpl: vi.fn(),
    })
    expect(spawnSyncImpl.mock.calls[0][2].env.ANTHROPIC_DEFAULT_MODEL).toBe('group/qa-sonnet-high')
  })
})
