import { describe, expect, it, vi } from 'vitest'

import { runClaudeStage } from '../cli/run.mjs'

const catalog = (...ids) => ({
  ok: true,
  json: async () => ({ data: ids.map((id) => ({ id })) }),
})

describe('interactive Magpie model picker', () => {
  it('shows unique available QA groups through native scoped Magpie', async () => {
    const fetchImpl = vi.fn(async () =>
      catalog(
        'group/qa-sonnet-high',
        'group/qa-opus-medium',
        'group/qa-locator',
        'group/qa-judge',
      ),
    )
    const spawnSyncImpl = vi.fn(() => ({ status: 0, signal: null }))
    await runClaudeStage({
      args: ['--picker', 'qa-test-plan', 'draft', '--', '--resume', 'session-id'],
      processEnv: { PATH: '/test/bin' },
      claudeSettingsEnv: {},
      home: '/test/home',
      fetchImpl,
      spawnSyncImpl,
    })

    const [command, childArgs, options] = spawnSyncImpl.mock.calls[0]
    expect(command).toBe('magpie')
    expect(childArgs.slice(0, 2)).toEqual(['claude', 'run'])
    expect(childArgs.slice(-2)).toEqual(['--resume', 'session-id'])
    expect(options.env).toMatchObject({
      XDG_CONFIG_HOME: '/test/home/.config/qa-skills-magpie-pilot',
      XDG_CACHE_HOME: '/test/home/.cache/qa-skills-magpie-pilot',
      MAGPIE_ADDR: '127.0.0.1:3445',
      MAGPIE_NO_STATS: '1',
    })
    const settings = JSON.parse(childArgs[childArgs.indexOf('--settings') + 1])
    expect(settings.modelPicker).toMatchObject({ replaceBuiltInOptions: true })
    expect(settings.modelPicker.options.map(({ model }) => model)).toEqual([
      'group/qa-locator',
      'group/qa-judge',
      'group/qa-opus-medium',
    ])
    expect(new Set(settings.modelPicker.options.map(({ label }) => label)).size).toBe(3)
    expect(settings.modelPicker.options).not.toContainEqual(
      expect.objectContaining({ model: 'group/qa-sonnet-high' }),
    )
    expect(settings.modelPicker.options).not.toContainEqual(
      expect.objectContaining({ model: 'group/qa-opus-high' }),
    )
    expect(settings.env).not.toHaveProperty('ANTHROPIC_DEFAULT_OPUS_MODEL')
  })
})
