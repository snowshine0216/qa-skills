import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'

describe('ADR 0021 (pipeline inversion)', () => {
  const adr = readFileSync(join(repoRoot(), 'docs', 'adr', '0021-generate-all-then-compress-pipeline-inversion.md'), 'utf8')
  it('records the flag, the 4c phase, the agent, the extracted engine, and budget-as-diagnostic', () => {
    expect(adr).toMatch(/Status: accepted/)
    expect(adr).toMatch(/FQPO_EXHAUSTIVE_DRAFT/)
    expect(adr).toMatch(/phase 4c|4c compress/i)
    expect(adr).toMatch(/qa-compress/)
    expect(adr).toMatch(/scenarioBlockEngine/)
    expect(adr).toMatch(/priority_budget_diagnostic|budget-as-diagnostic/i)
  })
  it('names the dead legacy-demotion removal as a bound follow-up gated on the item-005 default flip (RD-Q5)', () => {
    expect(adr).toMatch(/isDraftOverPriorityBudget/)
    expect(adr).toMatch(/follow-up/i)
    expect(adr).toMatch(/item 005|Item 005/)
  })
  it('supersedes the structural-coverage spec §3 budget-as-drafting clauses', () => {
    expect(adr).toMatch(/2026-07-11-qa-plan-structural-coverage/)
    expect(adr).toMatch(/supersede/i)
  })
})
