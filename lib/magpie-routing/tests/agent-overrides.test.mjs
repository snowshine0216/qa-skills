import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { AGENT_ROUTES } from '../agent-routes.mjs'
import { buildAgentOverrides, parseAgentFile } from '../agent-overrides.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const readAgent = (name) => readFileSync(join(REPO_ROOT, '.claude', 'agents', `${name}.agent.md`), 'utf8')

const FILE = [
  '---',
  'name: sample-agent',
  'description: Does one thing: well.',
  'model: sonnet',
  'tools:',
  '  - Read',
  '  - Bash(playwright-cli:*)',
  '---',
  '',
  'You are the sample agent.',
  '',
  '---',
  'A horizontal rule stays in the body.',
  '',
].join('\n')

describe('parseAgentFile', () => {
  it('reads frontmatter fields and keeps the body verbatim', () => {
    expect(parseAgentFile(FILE)).toEqual({
      name: 'sample-agent',
      description: 'Does one thing: well.',
      model: 'sonnet',
      tools: ['Read', 'Bash(playwright-cli:*)'],
      prompt: 'You are the sample agent.\n\n---\nA horizontal rule stays in the body.\n',
    })
  })

  it('keeps an effort pin', () => {
    const withEffort = FILE.replace('model: sonnet', 'model: sonnet\neffort: high')
    expect(parseAgentFile(withEffort)).toMatchObject({ model: 'sonnet', effort: 'high' })
    expect(parseAgentFile(FILE)).not.toHaveProperty('effort')
  })

  it('leaves tools out when the file has none', () => {
    const noTools = FILE.replace('tools:\n  - Read\n  - Bash(playwright-cli:*)\n', '')
    expect(parseAgentFile(noTools)).not.toHaveProperty('tools')
  })

  it('rejects a file without frontmatter', () => {
    expect(() => parseAgentFile('no frontmatter')).toThrow('Agent file has no frontmatter')
  })

  it('rejects frontmatter keys it does not understand', () => {
    const extra = FILE.replace('model: sonnet', 'model: sonnet\nmaxTurns: 4')
    expect(() => parseAgentFile(extra)).toThrow('Unsupported agent frontmatter key "maxTurns"')
  })

  it('rejects a file missing name, description or body', () => {
    expect(() => parseAgentFile(FILE.replace('name: sample-agent\n', ''))).toThrow('missing name')
    expect(() => parseAgentFile(FILE.replace(/---\n\nYou[\s\S]*$/, '---\n'))).toThrow('missing prompt')
  })
})

describe('buildAgentOverrides', () => {
  const routes = [{ agent: 'sample-agent', group: 'group/qa-sonnet-medium' }]

  it('keeps every field from the agent file and replaces only model', () => {
    const overrides = buildAgentOverrides({ routes, readAgentFile: () => FILE })
    const { model, ...rest } = parseAgentFile(FILE)
    expect(model).toBe('sonnet')
    const { name, ...expected } = rest
    expect(name).toBe('sample-agent')
    expect(overrides).toEqual({ 'sample-agent': { ...expected, model: 'group/qa-sonnet-medium' } })
  })

  it('fails when an agent file names a different agent', () => {
    const routesForOther = [{ agent: 'other-agent', group: 'group/qa-haiku' }]
    expect(() => buildAgentOverrides({ routes: routesForOther, readAgentFile: () => FILE })).toThrow(
      'Agent file for "other-agent" is named "sample-agent"',
    )
  })

  it('builds an override for each real routed agent file', () => {
    const overrides = buildAgentOverrides({ routes: AGENT_ROUTES, readAgentFile: readAgent })
    expect(Object.keys(overrides)).toEqual(AGENT_ROUTES.map(({ agent }) => agent))
    AGENT_ROUTES.forEach(({ agent, group }) => {
      const source = parseAgentFile(readAgent(agent))
      expect(overrides[agent]).toEqual({
        description: source.description,
        prompt: source.prompt,
        ...(source.effort ? { effort: source.effort } : {}),
        ...(source.tools ? { tools: source.tools } : {}),
        model: group,
      })
    })
  })
})
