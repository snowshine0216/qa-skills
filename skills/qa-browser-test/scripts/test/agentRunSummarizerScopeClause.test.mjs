import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(__dirname, '..', '..', '..', '..')
const CLAUDE_AGENT_PATH = resolve(REPO_ROOT, '.claude', 'agents', 'qa-run-summarizer.agent.md')
const GITHUB_AGENT_PATH = resolve(REPO_ROOT, '.github', 'agents', 'qa-run-summarizer.agent.md')

// S5.1 (qbt-final-report-excluded-block/v1): the final_report prompt now renders the units
// excluded by the frozen execution scope ONCE, as an `## Excluded by scope` block placed
// before the Matrix, and asks for a Matrix of SELECTED units carrying the scenario title.
// The summarizer's tracked agent definition is the consumer contract for that prompt, so
// it is updated in the same work item (readiness review CI-4) and pinned here — mirroring
// agentScenarioExecutorV2Clause.test.mjs (both .md copies) and asserting the generated
// .codex/agents/*.toml is not stale.
const MATRIX_CLAUSE = '`## Pass / Fail / Blocked Matrix` — one row per SELECTED unit `| # | Scenario (unit id — title) | Priority | Status | Steps | Notes |`'
const EXCLUDED_CLAUSE = '`## Excluded by scope` — copied verbatim from the prompt when present (omit when the prompt has no such block)'

describe('qa-run-summarizer.agent.md — Excluded by scope awareness', () => {
  const claudeMd = readFileSync(CLAUDE_AGENT_PATH, 'utf8')
  const githubMd = readFileSync(GITHUB_AGENT_PATH, 'utf8')

  it('mirrors byte-identically between .claude/agents and .github/agents', () => {
    expect(claudeMd).toBe(githubMd)
  })

  it("the summarizer's Mandatory Sections name the Excluded by scope block and a Matrix of SELECTED units in both tracked copies", () => {
    for (const md of [claudeMd, githubMd]) {
      expect(md).toContain(MATRIX_CLAUSE)
      expect(md).toContain(EXCLUDED_CLAUSE)
      expect(md).not.toContain('one row per scenario `| # | Scenario | Priority | Status | Steps | Notes |`')
    }
  })

  it('places the Excluded by scope item between Summary and the Matrix in the Mandatory Sections order', () => {
    const summaryAt = claudeMd.indexOf('`## Summary`')
    const excludedAt = claudeMd.indexOf(EXCLUDED_CLAUSE)
    const matrixAt = claudeMd.indexOf(MATRIX_CLAUSE)
    expect(summaryAt).toBeGreaterThan(-1)
    expect(excludedAt).toBeGreaterThan(summaryAt)
    expect(matrixAt).toBeGreaterThan(excludedAt)
  })

  it('the generated .codex/agents profile is not stale (generate-codex-agents.mjs --check exits 0)', () => {
    const result = spawnSync(process.execPath, ['scripts/generate-codex-agents.mjs', '--check'], {
      cwd: REPO_ROOT, encoding: 'utf8', timeout: 30000,
    })
    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
  })
})
