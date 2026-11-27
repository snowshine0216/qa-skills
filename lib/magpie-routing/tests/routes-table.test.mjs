import { describe, expect, it } from 'vitest'

import { buildRoutesTable, renderRoutesTable } from '../routes-table.mjs'

const verified = (ref, effort) => ({ ref, effort, status: 'verified' })
const pending = (ref, effort) => ({ ref, effort, status: 'pending' })
const GROUPS = [
  { id: 'qa-pool', summary: 'Pool', routing: 'order', stays: 'turn', members: [pending('qa-bedrock/x', 'high'), verified('claude/x', 'high')] },
  { id: 'qa-wrap', summary: 'Wrap', routing: 'order', stays: 'turn', members: [{ ref: 'group/qa-pool' }, verified('codex/sol', 'medium')] },
]
const AGENTS = [{ agent: 'judge-agent', group: 'group/qa-wrap', purpose: 'Judge', matrix: { skill: 's', stage: 'judge' } }]
const TIERS = { opus: 'group/qa-pool', haiku: 'group/qa-missing' }
const MATRIX = [{ skill: 's', stages: ['judge', 'judge-repair'], group: 'group/qa-wrap' }]

const table = (catalogIds) =>
  buildRoutesTable({ groups: GROUPS, agentRoutes: AGENTS, tierDefaults: TIERS, mainDefault: 'group/qa-pool', matrix: MATRIX, catalogIds })

describe('buildRoutesTable', () => {
  it('lists groups with each member, its effort and its status', () => {
    expect(table(['group/qa-pool', 'group/qa-wrap']).groups).toEqual([
      {
        group: 'group/qa-pool',
        live: true,
        members: [
          { member: 'qa-bedrock/x', effort: 'high', status: 'pending' },
          { member: 'claude/x', effort: 'high', status: 'verified' },
        ],
      },
      {
        group: 'group/qa-wrap',
        live: true,
        members: [
          { member: 'group/qa-pool', effort: null, status: 'group' },
          { member: 'codex/sol', effort: 'medium', status: 'verified' },
        ],
      },
    ])
  })

  it('lists rules in precedence order with each group live or missing', () => {
    expect(table(['group/qa-pool']).rules).toEqual([
      { layer: 'agent', name: 'judge-agent', group: 'group/qa-wrap', live: false, note: 'Judge' },
      { layer: 'tier', name: 'opus', group: 'group/qa-pool', live: true, note: '' },
      { layer: 'tier', name: 'haiku', group: 'group/qa-missing', live: false, note: '' },
      { layer: 'main', name: 'main session', group: 'group/qa-pool', live: true, note: '' },
    ])
  })

  it('lists matrix rows with their stages', () => {
    expect(table([]).matrix).toEqual([
      { skill: 's', stages: ['judge', 'judge-repair'], group: 'group/qa-wrap', live: false },
    ])
  })
})

describe('renderRoutesTable', () => {
  const text = renderRoutesTable(table(['group/qa-pool', 'group/qa-wrap']))

  it('renders the three sections in order', () => {
    const order = ['Route rules', 'Skill and stage matrix', 'Groups']
    const positions = order.map((title) => text.indexOf(title))
    expect(positions.every((position) => position >= 0)).toBe(true)
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
  })

  it('shows each member in fallback order with effort and pending marks', () => {
    expect(text).toContain('group/qa-pool  live  qa-bedrock/x:high (pending) → claude/x:high')
    expect(text).toContain('group/qa-wrap  live  group/qa-pool → codex/sol:medium')
  })

  it('marks groups the catalog does not serve as missing', () => {
    expect(text).toContain('haiku')
    expect(text).toMatch(/haiku\s+group\/qa-missing\s+missing/)
  })
})
