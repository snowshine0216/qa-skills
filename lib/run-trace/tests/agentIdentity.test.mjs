import { describe, expect, it } from 'vitest'
import { classifyAgentIdentity, AGENT_IDENTITY_HALT } from '../agentIdentity.mjs'

const BOTH = (model) => [
  { dir: '.github/agents', present: true, model },
  { dir: '.claude/agents', present: true, model },
]

describe('classifyAgentIdentity — the dispatchable case', () => {
  it('accepts a name declared in both directories with a family alias', () => {
    for (const alias of ['haiku', 'sonnet', 'opus']) {
      const verdict = classifyAgentIdentity({ agentName: 'qa-reviewer', declarations: BOTH(alias) })
      expect(verdict).toEqual({ ok: true, reason: null })
    }
  })
})

describe('classifyAgentIdentity — the three refusals', () => {
  it('refuses a missing agentName', () => {
    for (const missing of [null, undefined, '', '   ']) {
      const verdict = classifyAgentIdentity({ agentName: missing, declarations: [] })
      expect(verdict.ok).toBe(false)
      expect(verdict.reason).toMatch(/no agentName/)
    }
  })

  it('refuses a name that resolves in neither directory', () => {
    const verdict = classifyAgentIdentity({
      agentName: 'qa-plan-orchestrator',
      declarations: [
        { dir: '.github/agents', present: false, model: null },
        { dir: '.claude/agents', present: false, model: null },
      ],
    })
    expect(verdict.ok).toBe(false)
    // Names the agent AND both paths a reader has to go create.
    expect(verdict.reason).toContain('qa-plan-orchestrator')
    expect(verdict.reason).toContain('.github/agents')
    expect(verdict.reason).toContain('.claude/agents')
  })

  it('refuses a name present in only ONE directory', () => {
    // CLAUDE.md: the definition is authored in .github/agents and MIRRORED to
    // .claude/agents. A half-mirrored agent dispatches differently depending on
    // SUBAGENT_RUNTIME, which is precisely the silent divergence this gate exists
    // to stop — so an un-mirrored definition is refused, not accepted.
    const verdict = classifyAgentIdentity({
      agentName: 'qa-evidence-jira',
      declarations: [
        { dir: '.github/agents', present: true, model: 'sonnet' },
        { dir: '.claude/agents', present: false, model: null },
      ],
    })
    expect(verdict.ok).toBe(false)
    expect(verdict.reason).toContain('.claude/agents')
    expect(verdict.reason).toMatch(/mirror/i)
  })

  it('refuses a definition that declares no model at all', () => {
    const verdict = classifyAgentIdentity({ agentName: 'qa-reviewer', declarations: BOTH(null) })
    expect(verdict.ok).toBe(false)
    expect(verdict.reason).toMatch(/declares no `?model/)
  })

  it('refuses a dated model id, which is exactly what P4b.2 was filed against', () => {
    const verdict = classifyAgentIdentity({ agentName: 'qa-xf-auditor', declarations: BOTH('claude-sonnet-4-6') })
    expect(verdict.ok).toBe(false)
    expect(verdict.reason).toContain('claude-sonnet-4-6')
    expect(verdict.reason).toMatch(/haiku, sonnet, opus/)
  })

  it('refuses two directories that disagree about the model', () => {
    const verdict = classifyAgentIdentity({
      agentName: 'qa-reviewer',
      declarations: [
        { dir: '.github/agents', present: true, model: 'opus' },
        { dir: '.claude/agents', present: true, model: 'sonnet' },
      ],
    })
    expect(verdict.ok).toBe(false)
    expect(verdict.reason).toMatch(/disagree/)
    expect(verdict.reason).toContain('opus')
    expect(verdict.reason).toContain('sonnet')
  })
})

describe('classifyAgentIdentity — purity', () => {
  it('does not mutate the declarations it is given', () => {
    const declarations = BOTH('sonnet')
    const before = JSON.stringify(declarations)
    classifyAgentIdentity({ agentName: 'qa-reviewer', declarations })
    expect(JSON.stringify(declarations)).toBe(before)
  })

  it('is deterministic — the same input gives the same verdict', () => {
    const input = { agentName: 'x', declarations: BOTH('claude-sonnet-4-6') }
    expect(classifyAgentIdentity(input)).toEqual(classifyAgentIdentity(input))
  })

  it('exports the halt code the CLI contract names', () => {
    expect(AGENT_IDENTITY_HALT).toBe('HALT_AGENT_IDENTITY_UNRESOLVED')
  })
})
