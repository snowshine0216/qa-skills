import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CLAUDE_AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.claude', 'agents', 'qa-dep-classifier.agent.md')
const GITHUB_AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.github', 'agents', 'qa-dep-classifier.agent.md')

// BCIN-8194 backtest fix 4. executionCampaignGrouping.mjs:52 resolves a
// scenario's fixture with
//   fixtureByScenario.get(scenario.title) ?? fixtureByScenario.get(scenario.id)
// — the TITLE is the join key. This agent definition said "Every entry must
// list the consuming `scenarios` by ID" and its schema examples SHOWED
// `["scenario-08", "scenario-10"]`, so the classifier invented `scenario-01..81`
// (its own output said it could find no id registry). Nothing resolved: 9 P0/P1
// campaigns came back `fixture_binding: "unbound"` and refused promotion.
// Mirrors the agentDepClassifierBindingsClause.test.mjs precedent.
describe('qa-dep-classifier.agent.md — scenarios[] join key (BCIN-8194)', () => {
  const claudeMd = readFileSync(CLAUDE_AGENT_PATH, 'utf8')
  const githubMd = readFileSync(GITHUB_AGENT_PATH, 'utf8')

  it('mirrors byte-identically between .claude/agents and .github/agents', () => {
    expect(claudeMd).toBe(githubMd)
  })

  it('states that scenarios[] is keyed by exact scenario title, and that the title is the join key', () => {
    expect(claudeMd).toMatch(/consuming `scenarios` by their exact scenario TITLE/)
    expect(claudeMd).toMatch(/the title is the join key/i)
    expect(claudeMd).not.toMatch(/Every entry must list the consuming `scenarios` by ID/)
  })

  it('forbids synthetic scenario ids by name', () => {
    expect(claudeMd).toMatch(/NEVER invent ids such as `scenario-01`/)
  })

  // The schema block is what the agent actually copies. Leaving `scenario-08`
  // examples in it would re-teach the exact failure the prose now forbids.
  it('shows real titles — not scenario-NN placeholders — in every scenarios[] example', () => {
    const scenariosExamples = claudeMd.match(/"scenarios": \[[^\]]*\]/g) ?? []
    expect(scenariosExamples.length).toBeGreaterThan(0)
    for (const example of scenariosExamples) {
      expect(example, `schema example still teaches a synthetic id: ${example}`).not.toMatch(/scenario-\d/)
    }
  })

  it('tells the agent to follow a From Common Setup CS-N reference to the inherited fixture', () => {
    expect(claudeMd).toContain('From Common Setup CS-N')
    expect(claudeMd).toMatch(/inherit/i)
  })

  it('warns that environment_prerequisites entries cannot bind a scenario', () => {
    expect(claudeMd).toMatch(/`environment_prerequisites` are not consulted/)
    expect(claudeMd).toMatch(/stays `unbound`/)
  })

  it('keeps the typing rule intact — the warning is not licence to reclassify', () => {
    expect(claudeMd).toMatch(/NEVER in `strategy_objects`/)
    expect(claudeMd).toMatch(/not licence to reclassify/i)
  })
})
