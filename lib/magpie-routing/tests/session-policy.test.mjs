import { describe, expect, it } from 'vitest'

import { AGENT_ROUTES } from '../agent-routes.mjs'
import { sessionRouting } from '../session-policy.mjs'

const agentFile = (name) =>
  `---\nname: ${name}\ndescription: ${name} agent\nmodel: sonnet\ntools:\n  - Read\n---\n\nBody of ${name}.\n`
const allAgents = (name) => agentFile(name)
const ALL_GROUPS = [...new Set([...AGENT_ROUTES.map(({ group }) => group), 'group/qa-sonnet-high', 'group/qa-haiku'])]

describe('sessionRouting', () => {
  it('starts on Sonnet high and maps every live tier to its group', () => {
    const routing = sessionRouting({ catalogIds: ALL_GROUPS, readAgentFile: allAgents })
    expect(routing.model).toBe('group/qa-sonnet-high')
    expect(routing.tierEnv).toEqual({
      ANTHROPIC_DEFAULT_MODEL: 'group/qa-sonnet-high',
      ANTHROPIC_DEFAULT_OPUS_MODEL: 'group/qa-opus-high',
      ANTHROPIC_DEFAULT_SONNET_MODEL: 'group/qa-sonnet-high',
      ANTHROPIC_DEFAULT_HAIKU_MODEL: 'group/qa-haiku',
    })
  })

  it('overrides every routed agent whose group is live and whose file exists', () => {
    const routing = sessionRouting({ catalogIds: ALL_GROUPS, readAgentFile: allAgents })
    expect(Object.keys(routing.agents)).toEqual(AGENT_ROUTES.map(({ agent }) => agent))
    expect(routing.agents['automation-review-judge']).toEqual({
      description: 'automation-review-judge agent',
      tools: ['Read'],
      prompt: 'Body of automation-review-judge.\n',
      model: 'group/qa-judge',
    })
    expect(routing.skipped).toEqual([])
  })

  it('skips routes whose group is not live and reports them', () => {
    const catalogIds = ALL_GROUPS.filter((id) => id !== 'group/qa-judge' && id !== 'group/qa-haiku')
    const routing = sessionRouting({ catalogIds, readAgentFile: allAgents })
    expect(routing.agents).not.toHaveProperty('automation-review-judge')
    expect(routing.tierEnv).not.toHaveProperty('ANTHROPIC_DEFAULT_HAIKU_MODEL')
    expect(routing.skipped).toEqual([
      'automation-review-judge (group/qa-judge not live)',
      'haiku tier (group/qa-haiku not live)',
    ])
  })

  it('leaves out agents the current project does not define', () => {
    const readAgentFile = (name) => (name === 'implementer' ? agentFile(name) : null)
    const routing = sessionRouting({ catalogIds: ALL_GROUPS, readAgentFile })
    expect(Object.keys(routing.agents)).toEqual(['implementer'])
    expect(routing.skipped).toEqual([])
  })

  it('refuses to start when the main group is not live', () => {
    const catalogIds = ALL_GROUPS.filter((id) => id !== 'group/qa-sonnet-high')
    expect(() => sessionRouting({ catalogIds, readAgentFile: allAgents })).toThrow(
      'Selected Magpie route is unavailable in pilot catalog',
    )
  })
})
