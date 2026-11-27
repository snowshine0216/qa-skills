import { describe, expect, it } from 'vitest'

import { diffGroups, expectedGroups, parseGroupsListing, planSync } from '../group-diff.mjs'

const LISTING = [
  '  qa-sonnet-medium  group/qa-sonnet-medium  order · stays turn  claude/claude-sonnet-5-5:medium',
  '  qa-locator        group/qa-locator        order · stays turn  group/qa-sonnet-medium → codex/gpt-6.2-sol:high',
  '  other-team        group/other-team        smart · stays auto  claude/claude-opus-5-5',
  '  found groups are off · magpie group auto on brings them back',
  '',
].join('\n')

const verified = (ref, effort) => ({ ref, effort, status: 'verified' })
const pending = (ref, effort) => ({ ref, effort, status: 'pending' })
const group = (id, members) => ({ id, summary: id, routing: 'order', stays: 'turn', members })

const DEFINED = [
  group('qa-inner', [verified('claude/sonnet', 'medium'), pending('qa-bedrock/sonnet', 'medium')]),
  group('qa-empty', [pending('qa-bedrock/haiku', 'low')]),
  group('qa-outer', [{ ref: 'group/qa-inner' }, verified('codex/sol', 'high')]),
  group('qa-uses-empty', [{ ref: 'group/qa-empty' }, verified('codex/sol', 'medium')]),
]

describe('parseGroupsListing', () => {
  it('reads id, routing, stays and ordered members, ignoring notes', () => {
    expect(parseGroupsListing(LISTING)).toEqual([
      { id: 'qa-sonnet-medium', routing: 'order', stays: 'turn', members: ['claude/claude-sonnet-5-5:medium'] },
      {
        id: 'qa-locator',
        routing: 'order',
        stays: 'turn',
        members: ['group/qa-sonnet-medium', 'codex/gpt-6.2-sol:high'],
      },
      { id: 'other-team', routing: 'smart', stays: 'auto', members: ['claude/claude-opus-5-5'] },
    ])
  })

  it('returns an empty list for no groups', () => {
    expect(parseGroupsListing('  found groups are off\n')).toEqual([])
  })
})

describe('expectedGroups', () => {
  it('keeps verified members, drops empty groups and nested refs to them', () => {
    expect(expectedGroups(DEFINED)).toEqual([
      { id: 'qa-inner', routing: 'order', stays: 'turn', members: ['claude/sonnet:medium'] },
      { id: 'qa-outer', routing: 'order', stays: 'turn', members: ['group/qa-inner', 'codex/sol:high'] },
      { id: 'qa-uses-empty', routing: 'order', stays: 'turn', members: ['codex/sol:medium'] },
    ])
  })
})

describe('diffGroups', () => {
  const expected = expectedGroups(DEFINED)

  it('reports nothing when live matches', () => {
    expect(diffGroups(expected, expected)).toEqual([])
  })

  it('reports missing, changed and stale qa groups, never other groups', () => {
    const live = [
      { id: 'qa-inner', routing: 'order', stays: 'turn', members: ['claude/sonnet:high'] },
      { id: 'qa-outer', routing: 'order', stays: 'turn', members: ['group/qa-inner', 'codex/sol:high'] },
      { id: 'qa-empty', routing: 'order', stays: 'turn', members: ['claude/haiku:low'] },
      { id: 'qa-unknown', routing: 'order', stays: 'turn', members: ['x/y:low'] },
      { id: 'other-team', routing: 'smart', stays: 'auto', members: ['claude/opus'] },
    ]
    expect(diffGroups(expected, live)).toEqual([
      { id: 'qa-inner', problem: 'changed', expected: 'claude/sonnet:medium', live: 'claude/sonnet:high' },
      { id: 'qa-uses-empty', problem: 'missing', expected: 'codex/sol:medium', live: null },
      { id: 'qa-empty', problem: 'stale', expected: null, live: 'claude/haiku:low' },
      { id: 'qa-unknown', problem: 'stale', expected: null, live: 'x/y:low' },
    ])
  })

  it('treats a routing or stays change as changed', () => {
    const live = expected.map((g) => (g.id === 'qa-outer' ? { ...g, stays: 'auto' } : g))
    expect(diffGroups(expected, live)).toEqual([
      {
        id: 'qa-outer',
        problem: 'changed',
        expected: 'group/qa-inner → codex/sol:high (order, turn)',
        live: 'group/qa-inner → codex/sol:high (order, auto)',
      },
    ])
  })
})

describe('planSync', () => {
  it('adds inner groups before outer ones and removes stale qa groups', () => {
    const live = [{ id: 'qa-empty', routing: 'order', stays: 'turn', members: ['claude/haiku:low'] }]
    expect(planSync(DEFINED, live)).toEqual([
      ['group', 'add', 'qa-inner', 'models=claude/sonnet:medium', 'routing=order', 'stays=turn'],
      ['group', 'add', 'qa-outer', 'models=group/qa-inner,codex/sol:high', 'routing=order', 'stays=turn'],
      ['group', 'add', 'qa-uses-empty', 'models=codex/sol:medium', 'routing=order', 'stays=turn'],
      ['group', 'rm', 'qa-empty'],
    ])
  })

  it('never removes a group outside the qa namespace', () => {
    const live = [{ id: 'other-team', routing: 'smart', stays: 'auto', members: ['claude/opus'] }]
    expect(planSync(DEFINED, live).filter(([, verb]) => verb === 'rm')).toEqual([])
  })
})
