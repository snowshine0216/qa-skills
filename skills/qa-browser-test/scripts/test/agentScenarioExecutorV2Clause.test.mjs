import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CLAUDE_AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.claude', 'agents', 'qa-scenario-executor.agent.md')
const GITHUB_AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.github', 'agents', 'qa-scenario-executor.agent.md')
const CODEX_AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.codex', 'agents', 'qa-scenario-executor.toml')

// Task 9 (coverage-contract v2, ADR 0024): the qa-scenario-executor agent.md files predate
// the manifest-owned check_id contract introduced by checkResult.mjs/scenarioRunner.mjs
// (Task 6) — a single dispatched execution unit can own several manifest checks
// (atomicUnitCommit.mjs's `unitChecks`), and the executor's own persistent instructions
// never explained that each must be reported independently, carrying its check_id, and
// that an unsupported execution unit must never be marked pass/skip/delegated. Mirrors the
// existing agentTestPlannerManualExecutionClause.test.mjs / agentDepClassifierBindingsClause
// / agentTestReviewerQualitativeOnlyClause precedent.
describe('qa-scenario-executor.agent.md — Coverage contract v2 awareness', () => {
  const claudeMd = readFileSync(CLAUDE_AGENT_PATH, 'utf8')
  const githubMd = readFileSync(GITHUB_AGENT_PATH, 'utf8')
  const codexRole = readFileSync(CODEX_AGENT_PATH, 'utf8')

  it('mirrors byte-identically between .claude/agents and .github/agents', () => {
    expect(claudeMd).toBe(githubMd)
  })

  it('documents the Coverage contract v2 section', () => {
    expect(claudeMd).toMatch(/## Coverage contract v2/)
  })

  it('states each manifest-owned check is reported independently, never merged even when dispatch is batched', () => {
    expect(claudeMd).toMatch(/manifest-owned check/i)
    expect(claudeMd).toMatch(/independently/i)
    expect(claudeMd).toMatch(/batched/i)
    expect(claudeMd).toMatch(/never\s+merge.*identity/is)
  })

  it('requires check_id in per-check reporting', () => {
    expect(claudeMd).toContain('check_id')
  })

  it('names the concrete CLI mechanism for reporting a check outcome', () => {
    expect(claudeMd).toContain('markCheckCli.mjs')
    expect(claudeMd).toContain('mark-check')
  })

  it('states an unsupported execution unit must never be marked pass, skip, or delegated', () => {
    expect(claudeMd).toMatch(/unsupported/i)
    expect(claudeMd).toMatch(/never.*mark.*(pass|skip|delegated)/is)
  })

  it('still documents the existing matrix (sub-object-v1) awareness section (regression guard)', () => {
    expect(claudeMd).toMatch(/## Matrix \(sub-object-v1\) scenarios/)
  })

  it('selects auxiliary versus planned output rules in all three deployed roles', () => {
    for (const role of [claudeMd, githubMd, codexRole]) {
      expect(role).toContain('QA_BROWSER_WORK_KIND')
      expect(role).toMatch(/auxiliary.*frozen auxiliary body/is)
      expect(role).toMatch(/scenario.*planned scenario/is)
    }
  })
})
