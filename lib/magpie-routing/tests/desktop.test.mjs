import { describe, expect, it, vi } from 'vitest'

import { desktopTargets, parseDesktopTiers, runDesktop } from '../cli/commands/desktop.mjs'

const SHOW = '  Claude Desktop  provider magpie  ·  gateway —  ·  opus claude/claude-opus-5-5  ·  sonnet claude/claude-sonnet-5-5  ·  haiku claude/claude-haiku-5-5  ~/Library/x.json\n'
const ALL_LIVE = ['group/qa-opus-high', 'group/qa-sonnet-high', 'group/qa-haiku']
const catalog = (ids) => async () => ({ ok: true, json: async () => ({ data: ids.map((id) => ({ id })) }) })

function harness({ ids = ALL_LIVE, show = SHOW, failOn = null } = {}) {
  const out = []
  const spawnSyncImpl = vi.fn((command, args) => {
    if (failOn && args.join(' ') === failOn) return { status: 1, signal: null, stdout: '', stderr: 'refused' }
    return { status: 0, signal: null, stdout: args.length === 1 ? show : '' }
  })
  const run = (args) =>
    runDesktop({ args, processEnv: {}, home: '/home/test', spawnSyncImpl, fetchImpl: catalog(ids), writeImpl: (t) => out.push(t) })
  return { run, out, spawnSyncImpl, calls: () => spawnSyncImpl.mock.calls.map(([, args]) => args) }
}

describe('desktopTargets', () => {
  it('maps each Desktop tier to its group, and back to the V1 subscription models', () => {
    expect(desktopTargets('groups')).toEqual({ opus: 'group/qa-opus-high', sonnet: 'group/qa-sonnet-high', haiku: 'group/qa-haiku' })
    expect(desktopTargets('direct')).toEqual({
      opus: 'claude/claude-opus-5-5',
      sonnet: 'claude/claude-sonnet-5-5',
      haiku: 'claude/claude-haiku-5-5',
    })
  })
})

describe('parseDesktopTiers', () => {
  it('reads the tier models from magpie claude-desktop', () => {
    expect(parseDesktopTiers(SHOW)).toEqual({
      opus: 'claude/claude-opus-5-5',
      sonnet: 'claude/claude-sonnet-5-5',
      haiku: 'claude/claude-haiku-5-5',
    })
  })
})

describe('cc-magpie desktop', () => {
  it('groups shows the groups to Desktop, then points each tier at its group', async () => {
    const { run, calls } = harness()
    expect(await run(['groups'])).toEqual({ status: 0, signal: null })
    expect(calls()).toEqual([
      ['visible', 'claude-desktop', 'claude,qa-opus-high,qa-sonnet-high,qa-haiku'],
      ['claude-desktop', 'opus', 'group/qa-opus-high'],
      ['claude-desktop', 'sonnet', 'group/qa-sonnet-high'],
      ['claude-desktop', 'haiku', 'group/qa-haiku'],
      ['claude-desktop'],
    ])
  })

  it('groups refuses, changing nothing, when a target group is not live', async () => {
    const { run, spawnSyncImpl } = harness({ ids: ['group/qa-opus-high', 'group/qa-sonnet-high'] })
    await expect(run(['groups'])).rejects.toThrow('Not switching Desktop: group/qa-haiku is not live in the pilot')
    expect(spawnSyncImpl).not.toHaveBeenCalled()
  })

  it('direct restores the V1 tiers, then narrows Desktop back to the subscription models', async () => {
    const { run, calls } = harness()
    await run(['direct'])
    expect(calls()).toEqual([
      ['claude-desktop', 'opus', 'claude/claude-opus-5-5'],
      ['claude-desktop', 'sonnet', 'claude/claude-sonnet-5-5'],
      ['claude-desktop', 'haiku', 'claude/claude-haiku-5-5'],
      ['visible', 'claude-desktop', 'claude'],
      ['claude-desktop'],
    ])
  })

  it('status prints each tier and whether it is on groups or direct', async () => {
    const { run, out } = harness()
    await run(['status'])
    expect(out.join('')).toContain('opus    claude/claude-opus-5-5')
    expect(out.join('')).toContain('mode    direct')
  })

  it('stops at the first magpie command that fails', async () => {
    const { run, calls } = harness({ failOn: 'claude-desktop sonnet group/qa-sonnet-high' })
    await expect(run(['groups'])).rejects.toThrow('magpie claude-desktop sonnet group/qa-sonnet-high failed')
    expect(calls()).toHaveLength(3)
  })

  it('runs every magpie command in the pilot profile with a timeout', async () => {
    const { run, spawnSyncImpl } = harness()
    await run(['status'])
    const [command, , options] = spawnSyncImpl.mock.calls[0]
    expect(command).toBe('magpie')
    expect(options.env).toMatchObject({ XDG_CONFIG_HOME: '/home/test/.config/qa-skills-magpie-pilot' })
    expect(options.timeout).toBeGreaterThan(0)
  })

  it('rejects other arguments', async () => {
    const { run } = harness()
    await expect(run(['auto'])).rejects.toThrow('Usage: cc-magpie desktop groups|direct|status|sync')
  })
})
