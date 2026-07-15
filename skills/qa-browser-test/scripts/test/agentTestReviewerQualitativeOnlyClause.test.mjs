import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CLAUDE_AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.claude', 'agents', 'qa-test-reviewer.agent.md')
const GITHUB_AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.github', 'agents', 'qa-test-reviewer.agent.md')

// Task 5 (coverage-contract v2, ADR 0024 decision 10): `qa-test-reviewer` is the agent
// runStage.mjs's runReview actually dispatches (agentName: 'qa-test-reviewer' —
// distinct from the generic cross-skill `qa-reviewer` used by qa-plan-orchestrator /
// defects-analysis, which this task does not touch). For a v2 run, structural
// completeness is already proven by the deterministic coverageValidator gate before
// this agent is ever invoked, and the `coverage_completeness` rubric no longer exists
// (reviewRubrics.mjs) — the reviewer's own persistent instructions never explained
// either fact. Mirrors the agentTestPlannerManualExecutionClause.test.mjs precedent.
describe('qa-test-reviewer.agent.md — coverage-contract v2 qualitative-only awareness', () => {
  const claudeMd = readFileSync(CLAUDE_AGENT_PATH, 'utf8')
  const githubMd = readFileSync(GITHUB_AGENT_PATH, 'utf8')

  it('mirrors byte-identically between .claude/agents and .github/agents', () => {
    expect(claudeMd).toBe(githubMd)
  })

  it('documents the Coverage-contract v2 awareness section', () => {
    expect(claudeMd).toMatch(/## Coverage-contract v2 awareness/)
  })

  it('states structural completeness is already deterministically validated and must not be re-judged', () => {
    expect(claudeMd).toMatch(/deterministic/i)
    expect(claudeMd).toMatch(/(already|not).*(validated|re-judge|rejudge)/is)
  })

  it('states the reviewer judges only qualitative execution/projection quality', () => {
    expect(claudeMd).toMatch(/iteration_execution_quality/)
    expect(claudeMd).toMatch(/mode_projection_quality/)
  })

  it('does not instruct the reviewer to score coverage_completeness (removed rubric)', () => {
    expect(claudeMd).not.toMatch(/coverage_completeness/)
  })

  it('still documents the existing scoring instructions (regression guard)', () => {
    expect(claudeMd).toMatch(/PASS if overall score >= 7/)
  })
})
