import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  AgentIdentityUnresolvedError,
  assertAgentIdentity,
} from '../../lib/spawn/assertAgentIdentity.mjs'

// A real temp checkout, not a mock: the assertion's whole job is to read the two
// agent directories off disk, so stubbing the read would test nothing.
let repoRoot

async function writeAgent(dirs, name, frontmatter) {
  for (const dir of dirs) {
    await mkdir(join(repoRoot, dir), { recursive: true })
    await writeFile(join(repoRoot, dir, `${name}.agent.md`), `---\nname: ${name}\n${frontmatter}---\n\nrole prose\n`, 'utf8')
  }
}

const BOTH = ['.github/agents', '.claude/agents']

beforeAll(async () => {
  repoRoot = await mkdtemp(join(tmpdir(), 'agent-identity-'))
  await writeAgent(BOTH, 'qa-good', 'model: sonnet\n')
  await writeAgent(BOTH, 'qa-silent', '')
  await writeAgent(BOTH, 'qa-dated', 'model: claude-sonnet-4-6\n')
  await writeAgent(['.github/agents'], 'qa-unmirrored', 'model: sonnet\n')
})

afterAll(async () => {
  await rm(repoRoot, { recursive: true, force: true })
})

const assertOne = (agentName) => assertAgentIdentity([{ agentId: 'a1', agentName }], { phaseId: 'phase4a', repoRoot })

describe('assertAgentIdentity — accepts', () => {
  it('a fully declared, mirrored agent', () => {
    expect(() => assertOne('qa-good')).not.toThrow()
  })

  it('an empty agent list — there is nothing to dispatch, so nothing to refuse', () => {
    expect(() => assertAgentIdentity([], { phaseId: 'phase1', repoRoot })).not.toThrow()
  })
})

describe('assertAgentIdentity — refuses', () => {
  it.each([
    ['a null agentName', null],
    ['an absent definition', 'qa-nonexistent'],
    ['an un-mirrored definition', 'qa-unmirrored'],
    ['a definition declaring no model', 'qa-silent'],
    ['a dated model id', 'qa-dated'],
  ])('%s', (_label, agentName) => {
    expect(() => assertOne(agentName)).toThrow(AgentIdentityUnresolvedError)
  })

  it('names the halt code, the phase, the agent id and the missing piece', () => {
    let error
    try { assertOne('qa-dated') } catch (err) { error = err }
    expect(error.message).toContain('HALT_AGENT_IDENTITY_UNRESOLVED')
    expect(error.message).toContain('phase4a')
    expect(error.message).toContain('a1')
    expect(error.message).toContain('claude-sonnet-4-6')
  })

  it('carries exit code 7, so the CLI reports it distinctly from a generic throw', () => {
    let error
    try { assertOne(null) } catch (err) { error = err }
    expect(error.code).toBe(7)
    expect(error).toBeInstanceOf(Error)
  })

  it('reports EVERY unresolved agent in a fan-out, not just the first', () => {
    // Phase 1 dispatches four families at once. A gate that stops at the first
    // failure makes an operator fix them one round-trip at a time.
    let error
    try {
      assertAgentIdentity([
        { agentId: 'jira', agentName: 'qa-good' },
        { agentId: 'confluence', agentName: null },
        { agentId: 'github', agentName: 'qa-dated' },
      ], { phaseId: 'phase1', repoRoot })
    } catch (err) { error = err }
    expect(error).toBeInstanceOf(AgentIdentityUnresolvedError)
    expect(error.message).toContain('confluence')
    expect(error.message).toContain('github')
    expect(error.message).not.toContain('jira')
  })
})
