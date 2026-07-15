import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CLAUDE_AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.claude', 'agents', 'qa-dep-classifier.agent.md')
const GITHUB_AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.github', 'agents', 'qa-dep-classifier.agent.md')

// Task 2 (Stage-2 fixture coverage): the qa-dep-classifier agent.md files predate the
// `covers_iterates[]` + `iteration_fixture_bindings[]` contract introduced by
// depClassifierBuilder.mjs — the per-run prompt explains both, but the subagent's own
// persistent instructions never mentioned either. Mirrors the existing
// agentTestPlannerManualExecutionClause.test.mjs precedent.
describe('qa-dep-classifier.agent.md — Iteration fixture bindings (v2) awareness', () => {
  const claudeMd = readFileSync(CLAUDE_AGENT_PATH, 'utf8')
  const githubMd = readFileSync(GITHUB_AGENT_PATH, 'utf8')

  it('mirrors byte-identically between .claude/agents and .github/agents', () => {
    expect(claudeMd).toBe(githubMd)
  })

  it('documents the Iteration fixture bindings (v2) section', () => {
    expect(claudeMd).toMatch(/## Iteration fixture bindings \(v2\)/)
  })

  it('mentions covers_iterates and iteration_fixture_bindings', () => {
    expect(claudeMd).toContain('covers_iterates')
    expect(claudeMd).toContain('iteration_fixture_bindings')
  })

  it('states the one-binding-per-exact-member rule', () => {
    expect(claudeMd).toMatch(/Iterates:.*member.*MUST appear in exactly one binding/is)
    expect(claudeMd).toMatch(/do not invent a fixture or defer a value to a human/i)
  })

  it('still documents the existing audit-and-enrich mode section (regression guard)', () => {
    expect(claudeMd).toMatch(/## Audit-and-enrich mode/)
  })
})
