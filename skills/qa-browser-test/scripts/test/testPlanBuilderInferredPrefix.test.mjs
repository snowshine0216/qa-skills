import { describe, it, expect } from 'vitest'
import { buildTestPlanPrompt } from '../lib/test-plan/testPlanBuilder.mjs'

const PARSED_PLAN = {
  title: 'X-1',
  scenarios: [
    { id: 'scenario-01', title: 't', priority: 'P1', category: 'C', subcategory: 'S', steps: [{ action: 'open' }] },
  ],
}

const ENV = { url: 'http://x', user: 'u', project: 'X-1' }

describe('buildTestPlanPrompt — 🆕 marker for audit_inferred', () => {
  it('does not add 🆕 to seed or derived_from_plan entries', () => {
    const objs = {
      standalone_files: [{ name: 'a.csv', target_path: 'test-data/a.csv', when_to_use: 'use a', source: 'seed' }],
      strategy_objects: [{ name: 'DSH_A', object_type: 'dashboard', when_to_use: 'use A', source: 'derived_from_plan' }],
    }
    const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV, { strategyTestRunDir: '/runs/x' }, objs, '/run')
    const lines = prompt.split('\n').filter(l => l.startsWith('| '))
    const aLine = lines.find(l => l.includes('a.csv'))
    const dLine = lines.find(l => l.includes('DSH_A'))
    expect(aLine).not.toMatch(/🆕/)
    expect(dLine).not.toMatch(/🆕/)
  })

  it('prefixes audit_inferred entries with 🆕 in both Standalone Files and Strategy Objects tables', () => {
    const objs = {
      standalone_files: [{ name: 'inf.csv', target_path: 'test-data/inf.csv', when_to_use: 'inferred file', source: 'audit_inferred' }],
      strategy_objects: [{ name: 'DSH_Inferred', object_type: 'dashboard', when_to_use: 'inferred dash', source: 'audit_inferred' }],
    }
    const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV, { strategyTestRunDir: '/runs/x' }, objs, '/run')
    // The 🆕 marker should appear in the Origin column, NOT prefixed on the name
    expect(prompt).toMatch(/\|\s*inf\.csv\s*\|/)
    expect(prompt).toMatch(/\|\s*DSH_Inferred\s*\|/)
    // 🆕 appears in the Origin column (last pipe-delimited cell)
    expect(prompt).toMatch(/inf\.csv.*🆕/)
    expect(prompt).toMatch(/DSH_Inferred.*🆕/)
    // Name cells must NOT start with 🆕
    expect(prompt).not.toMatch(/\|\s*🆕\s*inf\.csv\s*\|/)
    expect(prompt).not.toMatch(/\|\s*🆕\s*DSH_Inferred\s*\|/)
  })
})
