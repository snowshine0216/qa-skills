import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CLAUDE_AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.claude', 'agents', 'qa-dep-classifier.agent.md')
const GITHUB_AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.github', 'agents', 'qa-dep-classifier.agent.md')

// Phase 4b (B3 / item 9): the agent.md carried a self-contradiction — "Write ONLY
// valid JSON to the output file — no markdown wrapping, no explanations" directly
// followed by "Always include the `## Usage` section exactly as instructed in the
// prompt". buildDepClassifierPrompt (depClassifierBuilder.mjs) never actually
// injects that instruction (it cannot — the whole point is pure JSON output), so
// the clause described a prompt contract that never existed. The orchestrator now
// backfills dep-classifier.usage.json by estimation (orchestratorUsage.mjs's
// backfillOrchestratorUsageSidecars) — the SAME "orchestrator does it now" pattern
// already used for qa-object-creator / qa-scenario-executor — so the agent needs
// no usage-reporting instruction of its own.
//
// #474 later widened that backfill from this one agent to every orchestrator-level
// call and moved it out of runUsageAggregator.mjs, which is why the names above are
// not the ones this comment originally carried.
describe('qa-dep-classifier.agent.md — Usage clause (Phase 4b)', () => {
  const claudeMd = readFileSync(CLAUDE_AGENT_PATH, 'utf8')
  const githubMd = readFileSync(GITHUB_AGENT_PATH, 'utf8')

  it('mirrors byte-identically between .claude/agents and .github/agents', () => {
    expect(claudeMd).toBe(githubMd)
  })

  it('does NOT instruct the subagent to include a ## Usage section (orchestrator backfills it now)', () => {
    expect(claudeMd).not.toMatch(/Always include the `## Usage` section/)
    expect(claudeMd).not.toMatch(/^## Usage\s*$/m)
  })

  it('still instructs pure JSON output with no markdown wrapping', () => {
    expect(claudeMd).toMatch(/Write ONLY valid JSON to the output file/)
  })
})
