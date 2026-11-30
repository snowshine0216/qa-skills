// Claude Code applies an agent file's model and effort, and Magpie agent routes match, only when the Agent call names
// the agent by subagent_type. A call made with only description + prompt runs a general-purpose child on the parent's
// model. This gate keeps the repo's dispatch instructions (CLAUDE.md and every SKILL.md) from teaching that form.
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const AGENT_CALL = /\bAgent\(\{([^)]*)\}\)/g

const instructionFiles = () => [
  'CLAUDE.md',
  ...readdirSync(join(ROOT, 'skills')).map((name) => join('skills', name, 'SKILL.md')).filter((p) => existsSync(join(ROOT, p))),
]

/** Every Agent({...}) call in a text that does not pass subagent_type. Pure. */
export const untypedAgentCalls = (text) => [...text.matchAll(AGENT_CALL)].map((m) => m[0]).filter((call) => !/\bsubagent_type\b/.test(call))

describe('Claude dispatch names the agent', () => {
  it('flags a description + prompt call and accepts one with subagent_type', () => {
    expect(untypedAgentCalls('calls Agent({ description: label, prompt: task })')).toHaveLength(1)
    expect(untypedAgentCalls('Agent({ subagent_type: agentName, description: label, prompt: task })')).toEqual([])
  })

  it('no instruction file teaches an Agent call without subagent_type', () => {
    const offenders = instructionFiles().flatMap((path) => untypedAgentCalls(readFileSync(join(ROOT, path), 'utf8')).map((call) => `${path}: ${call}`))
    expect(offenders).toEqual([])
  })
})
