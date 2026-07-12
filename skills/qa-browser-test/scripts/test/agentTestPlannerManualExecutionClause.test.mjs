import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CLAUDE_AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.claude', 'agents', 'qa-test-planner.agent.md')
const GITHUB_AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.github', 'agents', 'qa-test-planner.agent.md')

// Task 2.2b (fast-follow from Task 2.2 review): the qa-test-planner agent.md
// files predate the Task 2.2 `## Manual Execution` section and Task 2.2b's
// Common Setup resolution — the per-run prompt explains both, but the
// subagent's own persistent instructions never mentioned either. Mirrors the
// existing "## sub-object-v1 (matrix) awareness" precedent.
describe('qa-test-planner.agent.md — Manual Execution + Common Setup awareness', () => {
  const claudeMd = readFileSync(CLAUDE_AGENT_PATH, 'utf8')
  const githubMd = readFileSync(GITHUB_AGENT_PATH, 'utf8')

  it('mirrors byte-identically between .claude/agents and .github/agents', () => {
    expect(claudeMd).toBe(githubMd)
  })

  it('documents Manual Execution awareness (Task 2.2)', () => {
    expect(claudeMd).toMatch(/## Manual Execution awareness/)
    expect(claudeMd).toMatch(/execution: manual/)
    expect(claudeMd).toMatch(/never.*dispatch(ed)?.*browser lane/i)
  })

  it('documents that Common Setup refs arrive pre-resolved (Task 2.2b)', () => {
    expect(claudeMd).toMatch(/Common Setup/)
    expect(claudeMd).toMatch(/already resolved/i)
  })

  it('still documents the existing sub-object-v1 (matrix) awareness section (regression guard)', () => {
    expect(claudeMd).toMatch(/## sub-object-v1 \(matrix\) awareness/)
  })
})
