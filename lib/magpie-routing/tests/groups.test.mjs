import { describe, expect, it } from 'vitest'

import { GROUPS, groupById, syncOrder, toMagpieGroupArgs } from '../groups.mjs'

const BASE_POOLS = ['qa-opus-high', 'qa-opus-medium', 'qa-sonnet-high', 'qa-sonnet-medium', 'qa-haiku']
const CODEX_WRAPPERS = ['qa-judge', 'qa-locator', 'qa-sonnet-sol']
const EFFORTS = ['low', 'medium', 'high']

const isGroupRef = (member) => member.ref.startsWith('group/')
const providerOf = (member) => member.ref.split('/')[0]

describe('group definitions', () => {
  it('defines exactly the five base pools and three Codex wrappers', () => {
    expect(GROUPS.map(({ id }) => id).sort()).toEqual([...BASE_POOLS, ...CODEX_WRAPPERS].sort())
  })

  it('routes every group in order with turn affinity', () => {
    GROUPS.forEach((group) => {
      expect(group).toMatchObject({ routing: 'order', stays: 'turn' })
    })
  })

  it('pins an explicit effort on every model member', () => {
    GROUPS.flatMap(({ members }) => members)
      .filter((member) => !isGroupRef(member))
      .forEach((member) => expect(EFFORTS).toContain(member.effort))
  })

  it('marks every model member verified or pending', () => {
    GROUPS.flatMap(({ members }) => members)
      .filter((member) => !isGroupRef(member))
      .forEach((member) => expect(['verified', 'pending']).toContain(member.status))
  })

  it('keeps Codex out of every base pool', () => {
    BASE_POOLS.forEach((id) => {
      expect(groupById(id).members.map(providerOf)).not.toContain('codex')
    })
  })

  it('puts Codex only last in each wrapper, behind a whole Claude pool', () => {
    CODEX_WRAPPERS.forEach((id) => {
      const { members } = groupById(id)
      expect(members).toHaveLength(2)
      expect(isGroupRef(members[0])).toBe(true)
      expect(BASE_POOLS).toContain(members[0].ref.slice('group/'.length))
      expect(providerOf(members[1])).toBe('codex')
    })
  })

  it('allows Copilot only as Opus 5.5', () => {
    const copilot = GROUPS.flatMap(({ members }) => members).filter(
      (member) => providerOf(member) === 'copilot',
    )
    expect(copilot.length).toBeGreaterThan(0)
    copilot.forEach((member) => expect(member.ref).toBe('copilot/claude-opus-5.5'))
  })

  it('orders Opus pools Bedrock → Copilot → subscription at one effort', () => {
    ;[
      ['qa-opus-high', 'high'],
      ['qa-opus-medium', 'medium'],
    ].forEach(([id, effort]) => {
      expect(groupById(id).members.map(({ ref, effort: e }) => `${ref}:${e}`)).toEqual([
        `qa-bedrock/claude-opus-5-5:${effort}`,
        `copilot/claude-opus-5.5:${effort}`,
        `claude/claude-opus-5-5:${effort}`,
      ])
    })
  })

  it('orders Sonnet and Haiku pools Bedrock → subscription, skipping Copilot', () => {
    ;[
      ['qa-sonnet-high', 'claude-sonnet-5-5', 'high'],
      ['qa-sonnet-medium', 'claude-sonnet-5-5', 'medium'],
      ['qa-haiku', 'claude-haiku-5-5', 'low'],
    ].forEach(([id, model, effort]) => {
      expect(groupById(id).members.map(({ ref, effort: e }) => `${ref}:${e}`)).toEqual([
        `qa-bedrock/${model}:${effort}`,
        `claude/${model}:${effort}`,
      ])
    })
  })

  it('freezes the definitions', () => {
    expect(Object.isFrozen(GROUPS)).toBe(true)
    expect(Object.isFrozen(GROUPS[0])).toBe(true)
    expect(Object.isFrozen(GROUPS[0].members[0])).toBe(true)
  })

  it('throws for an unknown group id', () => {
    expect(() => groupById('qa-unknown')).toThrow('Unknown Magpie group "qa-unknown"')
  })
})

describe('syncOrder', () => {
  it('places every group after the groups it contains', () => {
    const order = syncOrder(GROUPS).map(({ id }) => id)
    expect(order).toHaveLength(GROUPS.length)
    GROUPS.forEach(({ id, members }) => {
      members.filter(isGroupRef).forEach(({ ref }) => {
        expect(order.indexOf(ref.slice('group/'.length))).toBeLessThan(order.indexOf(id))
      })
    })
  })
})

describe('toMagpieGroupArgs', () => {
  const group = {
    id: 'qa-example',
    routing: 'order',
    stays: 'turn',
    members: [
      { ref: 'a/one', effort: 'high', status: 'verified' },
      { ref: 'b/two', effort: 'high', status: 'pending' },
      { ref: 'group/qa-inner' },
    ],
  }

  it('builds group add argv with pinned efforts in order', () => {
    expect(toMagpieGroupArgs(group, { verifiedOnly: false })).toEqual([
      'group',
      'add',
      'qa-example',
      'models=a/one:high,b/two:high,group/qa-inner',
      'routing=order',
      'stays=turn',
    ])
  })

  it('drops pending members when only verified members are applied', () => {
    expect(toMagpieGroupArgs(group, { verifiedOnly: true })[3]).toBe('models=a/one:high,group/qa-inner')
  })

  it('returns null when no member would remain', () => {
    const pendingOnly = { ...group, members: [group.members[1]] }
    expect(toMagpieGroupArgs(pendingOnly, { verifiedOnly: true })).toBeNull()
  })

  it('does not mutate its input', () => {
    const before = JSON.stringify(group)
    toMagpieGroupArgs(group, { verifiedOnly: true })
    expect(JSON.stringify(group)).toBe(before)
  })
})
