import { describe, expect, it, vi } from 'vitest'

import { runClaudeStage } from '../cli/run.mjs'
import { availablePickerOptions, describeMembers } from '../picker-policy.mjs'
import { GROUPS } from '../groups.mjs'

const ALL_IDS = GROUPS.map(({ id }) => `group/${id}`)
const option = (options, model) => options.find((entry) => entry.model === model)

describe('picker options built from the groups data', () => {
  it('lists every live qa group once: the default first, then groups.mjs order', () => {
    const options = availablePickerOptions({ catalogIds: ALL_IDS, defaultRoute: 'group/qa-sonnet-high' })
    expect(options.map(({ model }) => model)).toEqual([
      'group/qa-sonnet-high',
      'group/qa-opus-high',
      'group/qa-opus-medium',
      'group/qa-sonnet-medium',
      'group/qa-haiku',
      'group/qa-judge',
      'group/qa-locator',
      'group/qa-sonnet-sol',
    ])
  })

  it('labels each entry with the group id and its summary', () => {
    const options = availablePickerOptions({ catalogIds: ALL_IDS, defaultRoute: 'group/qa-sonnet-high' })
    expect(option(options, 'group/qa-opus-high').label).toBe('qa-opus-high · Opus 5.5 high')
    expect(option(options, 'group/qa-sonnet-high').label).toBe('qa-sonnet-high · Sonnet 5.5 high ★')
  })

  it('describes live members in fallback order and the routes that use the group', () => {
    const options = availablePickerOptions({ catalogIds: ALL_IDS, defaultRoute: 'group/qa-sonnet-high' })
    expect(option(options, 'group/qa-opus-high').description).toBe(
      'Bedrock Opus high → subscription Opus high · qa-wdio-planner, implementer, wdio-fix-diagnoser, opus tier',
    )
    expect(option(options, 'group/qa-judge').description).toBe(
      'qa-opus-medium → Sol medium · automation-review-judge',
    )
    expect(option(options, 'group/qa-haiku').description).toBe(
      'Bedrock Haiku low → subscription Haiku low · haiku tier',
    )
  })

  it('hides groups the pilot catalog does not serve', () => {
    const catalogIds = ALL_IDS.filter((id) => id !== 'group/qa-judge')
    const options = availablePickerOptions({ catalogIds, defaultRoute: 'group/qa-sonnet-high' })
    expect(option(options, 'group/qa-judge')).toBeUndefined()
  })
})

describe('describeMembers', () => {
  it('omits pending members, which sync does not apply', () => {
    const group = {
      members: [
        { ref: 'copilot/claude-opus-5.5', effort: 'high', status: 'pending' },
        { ref: 'claude/claude-opus-5-5', effort: 'high', status: 'verified' },
      ],
    }
    expect(describeMembers(group)).toBe('subscription Opus high')
  })
})

describe('session launch picker', () => {
  it('passes the group options to magpie claude run', async () => {
    const spawnSyncImpl = vi.fn(() => ({ status: 0, signal: null }))
    await runClaudeStage({
      args: ['--session'],
      processEnv: {},
      claudeSettingsEnv: {},
      existsImpl: () => false,
      cwd: '/work',
      home: '/home/test',
      fetchImpl: async () => ({ ok: true, json: async () => ({ data: ALL_IDS.map((id) => ({ id })) }) }),
      spawnSyncImpl,
      writeErrImpl: vi.fn(),
    })
    const childArgs = spawnSyncImpl.mock.calls[0][1]
    const settings = JSON.parse(childArgs[childArgs.indexOf('--settings') + 1])
    expect(settings.modelPicker.replaceBuiltInOptions).toBe(true)
    expect(settings.modelPicker.options).toHaveLength(8)
  })
})
