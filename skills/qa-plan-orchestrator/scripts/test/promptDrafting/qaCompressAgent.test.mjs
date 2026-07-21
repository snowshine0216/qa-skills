import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'

// File-relative so both supported invocations (repository root and
// skills/qa-plan-orchestrator) resolve the same file — drift-remediation plan §3.2.
const GH = join(repoRoot(), '.github', 'agents', 'qa-compress.agent.md')
const CL = join(repoRoot(), '.claude', 'agents', 'qa-compress.agent.md')

describe('qa-compress agent', () => {
  it('forbids sub-spawning and names the group-disposition schema', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/Do NOT spawn or dispatch any subagents/)
    for (const k of ['group_id', 'disposition', 'survivor_title', 'merged_titles', 'iterated_dimension', 'iterated_values', 'reason']) {
      expect(md).toContain(k)
    }
    expect(md).toMatch(/"merge"/)
    expect(md).toMatch(/"keep-separate"/)
  })
  it('states the steps-identical merge licence (G2) and one-group-per-call rule', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/steps.*expected results.*identical/i)
    expect(md).toMatch(/one candidate group/i)
    expect(md).toMatch(/keep-separate/)
  })
  it('is mirrored to .claude/agents verbatim', () => {
    expect(readFileSync(CL, 'utf8')).toBe(readFileSync(GH, 'utf8'))
  })
  it('pins model sonnet and the frontmatter tools list', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/^model: sonnet$/m)
    expect(md).toMatch(/^tools:\n {2}- Read\n {2}- Write$/m)
  })
})
