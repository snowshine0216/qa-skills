import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CLAUDE_AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.claude', 'agents', 'qa-test-planner.agent.md')
const GITHUB_AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.github', 'agents', 'qa-test-planner.agent.md')

// Task 5 (coverage-contract v2, ADR 0024 decision 1/10): for a v2 run the planner's
// prompt supplies a frozen coverage_execution_manifest.json as ground truth (Task 4's
// buildTestPlanPromptV2). The subagent's own persistent instructions never explained
// that unit ids, check_ids, fixture names, and dependency edges are the manifest's
// contract identity — copied verbatim, never invented/renumbered/renamed. Mirrors the
// existing agentTestPlannerManualExecutionClause.test.mjs / agentDepClassifierBindingsClause
// precedent.
describe('qa-test-planner.agent.md — coverage-contract v2 identity awareness', () => {
  const claudeMd = readFileSync(CLAUDE_AGENT_PATH, 'utf8')
  const githubMd = readFileSync(GITHUB_AGENT_PATH, 'utf8')

  it('mirrors byte-identically between .claude/agents and .github/agents', () => {
    expect(claudeMd).toBe(githubMd)
  })

  it('documents the Coverage-contract v2 identity section', () => {
    expect(claudeMd).toMatch(/## Coverage-contract v2 identity/)
  })

  it('states the planner cannot originate or rename contract entries', () => {
    expect(claudeMd).toMatch(/cannot originate or rename contract entries/i)
  })

  it('mentions the manifest is the ground truth / immutable and its ids must be copied verbatim', () => {
    expect(claudeMd).toMatch(/coverage_execution_manifest/)
    expect(claudeMd).toMatch(/verbatim/i)
  })

  it('mentions the deterministic gate validates the projection (planner is not the source of completeness)', () => {
    expect(claudeMd).toMatch(/deterministic/i)
  })

  it('still documents the existing Manual Execution awareness section (regression guard)', () => {
    expect(claudeMd).toMatch(/## Manual Execution awareness/)
  })

  it('still documents the existing sub-object-v1 (matrix) awareness section (regression guard)', () => {
    expect(claudeMd).toMatch(/## sub-object-v1 \(matrix\) awareness/)
  })
})

// Task 13 (run-dir-sharding, Increment 3): a v2 planner dispatch is now sometimes a
// SHARD-scoped wave edit (progressPlanningStage.mjs + shardContext.mjs), not always a
// whole-document authoring pass. The subagent's persistent instructions never explained
// edit-in-place scoping (Setup/Notes only, no new headings, no direct canonical writes) —
// mirrors this file's own precedent for the coverage-contract v2 identity section above.
describe('qa-test-planner.agent.md — shard wave editing awareness', () => {
  const claudeMd = readFileSync(CLAUDE_AGENT_PATH, 'utf8')
  const githubMd = readFileSync(GITHUB_AGENT_PATH, 'utf8')

  it('mirrors byte-identically between .claude/agents and .github/agents', () => {
    expect(claudeMd).toBe(githubMd)
  })

  it('documents a Shard wave editing section', () => {
    expect(claudeMd).toMatch(/## Shard wave editing/)
  })

  it('states edits are scoped to Setup and Notes fields only, in place', () => {
    expect(claudeMd).toMatch(/\*\*Setup:\*\*/)
    expect(claudeMd).toMatch(/\*\*Notes:\*\*/)
    expect(claudeMd).toMatch(/in place/i)
  })

  it('forbids adding, removing, or renaming a unit anchor or any global heading in this mode', () => {
    expect(claudeMd).toMatch(/Never add, remove, or rename/i)
    expect(claudeMd).toMatch(/no global[\s\S]{0,20}headings of your own/i)
  })

  it('forbids changing manifest/runtime-owned fields (Status, Coverage depth, Fixture, Depends on, Checks) in shard-wave mode', () => {
    expect(claudeMd).toMatch(/\*\*Status:\*\*/)
    expect(claudeMd).toMatch(/\*\*Coverage depth:\*\*/)
    expect(claudeMd).toMatch(/\*\*Fixture:\*\*/)
    expect(claudeMd).toMatch(/\*\*Depends on:\*\*/)
    expect(claudeMd).toMatch(/byte-for-byte unchanged/)
  })

  it('forbids writing directly to the canonical test_progress/ directory', () => {
    expect(claudeMd).toMatch(/never write to the[\s\S]{0,20}canonical `test_progress\/` directory directly/)
    expect(claudeMd).toMatch(/Direct writes to the canonical `test_progress\/` directory/)
  })

  it('still documents the existing Coverage-contract v2 identity section (regression guard)', () => {
    expect(claudeMd).toMatch(/## Coverage-contract v2 identity/)
  })
})
