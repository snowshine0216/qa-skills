import { describe, expect, it, vi } from 'vitest'

import { runGroups } from '../cli/commands/groups.mjs'

const verified = (ref, effort) => ({ ref, effort, status: 'verified' })
const DEFINED = [
  { id: 'qa-inner', summary: '', routing: 'order', stays: 'turn', members: [verified('claude/sonnet', 'medium')] },
  {
    id: 'qa-outer',
    summary: '',
    routing: 'order',
    stays: 'turn',
    members: [{ ref: 'group/qa-inner' }, verified('codex/sol', 'high')],
  },
]

const row = (id, members) => `  ${id}  group/${id}  order · stays turn  ${members}`
const MATCHING = [row('qa-inner', 'claude/sonnet:medium'), row('qa-outer', 'group/qa-inner → codex/sol:high')].join('\n')

function fakeMagpie(listings) {
  const queue = [...listings]
  return vi.fn((command, args) => {
    if (args[0] === 'groups') return { status: 0, signal: null, stdout: queue.shift() ?? '' }
    return { status: 0, signal: null, stdout: '' }
  })
}

const run = (args, spawnSyncImpl, writeImpl = vi.fn()) =>
  runGroups({ args, processEnv: { PATH: '/bin' }, home: '/home/test', spawnSyncImpl, writeImpl, groups: DEFINED })

describe('cc-magpie groups', () => {
  it('check exits 0 and says so when live matches', () => {
    const spawnSyncImpl = fakeMagpie([MATCHING])
    const writeImpl = vi.fn()
    expect(run(['check'], spawnSyncImpl, writeImpl)).toEqual({ status: 0, signal: null })
    expect(writeImpl).toHaveBeenCalledWith('Magpie qa-* groups match the repository definitions.\n')
  })

  it('check lists each drifted group and exits 1', () => {
    const spawnSyncImpl = fakeMagpie([row('qa-inner', 'claude/sonnet:high')])
    const writeImpl = vi.fn()
    expect(run(['check'], spawnSyncImpl, writeImpl)).toEqual({ status: 1, signal: null })
    const text = writeImpl.mock.calls.map(([line]) => line).join('')
    expect(text).toContain('qa-inner changed: expected claude/sonnet:medium, live claude/sonnet:high')
    expect(text).toContain('qa-outer missing: expected group/qa-inner → codex/sol:high')
  })

  it('reads groups in the pilot profile with captured output', () => {
    const spawnSyncImpl = fakeMagpie([MATCHING])
    run(['check'], spawnSyncImpl)
    const [command, args, options] = spawnSyncImpl.mock.calls[0]
    expect([command, args]).toEqual(['magpie', ['groups']])
    expect(options.env).toMatchObject({
      XDG_CONFIG_HOME: '/home/test/.config/qa-skills-magpie-pilot',
      MAGPIE_ADDR: '127.0.0.1:3445',
    })
    expect(options.encoding).toBe('utf8')
  })

  it('sync applies the plan in order, then checks the result', () => {
    const spawnSyncImpl = fakeMagpie(['', MATCHING])
    expect(run(['sync'], spawnSyncImpl)).toEqual({ status: 0, signal: null })
    expect(spawnSyncImpl.mock.calls.map(([, args]) => args.slice(0, 3))).toEqual([
      ['groups'],
      ['group', 'add', 'qa-inner'],
      ['group', 'add', 'qa-outer'],
      ['groups'],
    ])
  })

  it('sync stops at the first failed magpie command', () => {
    const spawnSyncImpl = vi.fn((command, args) =>
      args[0] === 'groups' ? { status: 0, stdout: '' } : { status: 1, signal: null, stdout: '' },
    )
    expect(() => run(['sync'], spawnSyncImpl)).toThrow('magpie group add qa-inner failed')
    expect(spawnSyncImpl).toHaveBeenCalledTimes(2)
  })

  it('fails when the groups listing cannot be read', () => {
    const spawnSyncImpl = vi.fn(() => ({ status: 1, signal: null, stdout: '' }))
    expect(() => run(['check'], spawnSyncImpl)).toThrow('Could not read Magpie pilot groups')
  })

  it('rejects anything but sync or check', () => {
    ;[[], ['apply'], ['check', 'extra']].forEach((args) => {
      expect(() => run(args, vi.fn())).toThrow('Usage: cc-magpie groups sync|check')
    })
  })
})
