import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { AGENT_ROUTES, MAIN_DEFAULT, TIER_DEFAULTS, routeForAgent } from '../agent-routes.mjs'
import { GROUPS } from '../groups.mjs'
import { resolveRoute } from '../route-policy.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const GROUP_IDS = GROUPS.map(({ id }) => `group/${id}`)

describe('agent routes', () => {
  it('routes the spec agents to their groups', () => {
    expect(Object.fromEntries(AGENT_ROUTES.map(({ agent, group }) => [agent, group]))).toEqual({
      'qa-wdio-planner': 'group/qa-opus-high',
      implementer: 'group/qa-opus-high',
      'automation-review-judge': 'group/qa-judge',
      'automation-review-synth': 'group/qa-sonnet-medium',
      'automation-review-hand': 'group/qa-sonnet-high',
      'automation-review-fix': 'group/qa-sonnet-high',
      'wdio-fix-diagnoser': 'group/qa-opus-high',
      'defect-verify-inclusion': 'group/qa-sonnet-medium',
      'defect-verify-planner': 'group/qa-opus-medium',
      'defect-verify-browser': 'group/qa-sonnet-high',
      'qa-test-plan-drafter': 'group/qa-opus-medium',
      'qa-test-run-lane': 'group/qa-sonnet-high',
    })
  })

  it.each(AGENT_ROUTES.map((route) => [route.agent, route]))(
    '%s agrees with the matrix row it cites',
    (_agent, { group, matrix }) => {
      expect(resolveRoute(matrix)).toBe(group)
    },
  )

  it('names only groups defined in groups.mjs', () => {
    const named = [...AGENT_ROUTES.map(({ group }) => group), ...Object.values(TIER_DEFAULTS), MAIN_DEFAULT]
    named.forEach((group) => expect(GROUP_IDS).toContain(group))
  })

  it('names only agents that exist in .claude/agents', () => {
    AGENT_ROUTES.forEach(({ agent }) => {
      expect(existsSync(join(REPO_ROOT, '.claude', 'agents', `${agent}.agent.md`))).toBe(true)
    })
  })

  it('lists each agent once', () => {
    const agents = AGENT_ROUTES.map(({ agent }) => agent)
    expect(new Set(agents).size).toBe(agents.length)
  })
})

describe('tier and main defaults', () => {
  it('maps each Claude tier to its group', () => {
    expect(TIER_DEFAULTS).toEqual({
      opus: 'group/qa-opus-high',
      sonnet: 'group/qa-sonnet-high',
      haiku: 'group/qa-haiku',
    })
  })

  it('starts the main session on Sonnet high', () => {
    expect(MAIN_DEFAULT).toBe('group/qa-sonnet-high')
  })
})

describe('routeForAgent', () => {
  it('returns the group for a routed agent', () => {
    expect(routeForAgent('automation-review-judge')).toBe('group/qa-judge')
  })

  it('returns null for an unrouted agent', () => {
    expect(routeForAgent('rca-writer')).toBeNull()
    expect(routeForAgent(undefined)).toBeNull()
  })
})

describe('immutability', () => {
  it('freezes routes and defaults', () => {
    expect(Object.isFrozen(AGENT_ROUTES)).toBe(true)
    expect(Object.isFrozen(AGENT_ROUTES[0])).toBe(true)
    expect(Object.isFrozen(AGENT_ROUTES[0].matrix)).toBe(true)
    expect(Object.isFrozen(TIER_DEFAULTS)).toBe(true)
  })
})
