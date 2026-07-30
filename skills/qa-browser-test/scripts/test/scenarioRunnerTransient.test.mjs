import { describe, it, expect } from 'vitest'
import { buildScenarioPrompt } from '../lib/scenario-execution/scenarioRunner.mjs'

const SCENARIO = {
  id: 'scenario-01',
  title: 'Test',
  priority: 'P1',
  testable: true,
  depends_on: [],
  steps: [],
}

const ENV_INFO = { url: 'https://example.com/Library/', user: 'user1', project: 'PROJ' }
const OPTS = { strategyTestRunDir: '/runs/strategy/default', sessionName: 'qa-default' }

describe('buildScenarioPrompt — transient errors block injection', () => {
  it('includes the transient errors section in the prompt', () => {
    const prompt = buildScenarioPrompt(SCENARIO, ENV_INFO, '', true, '', OPTS)
    expect(prompt).toMatch(/## Transient errors/i)
  })

  it('includes the "no healthy upstream" phrase in the prompt', () => {
    const prompt = buildScenarioPrompt(SCENARIO, ENV_INFO, '', true, '', OPTS)
    expect(prompt).toMatch(/no healthy upstream/i)
  })

  it('includes the "Document model load timeout" phrase in the prompt', () => {
    const prompt = buildScenarioPrompt(SCENARIO, ENV_INFO, '', true, '', OPTS)
    expect(prompt).toMatch(/Document model load timeout/i)
  })

  it('includes the single-retry recipe in the prompt (the actual "retry ... once" sentence)', () => {
    const prompt = buildScenarioPrompt(SCENARIO, ENV_INFO, '', true, '', OPTS)
    // Match the actual retry instruction, not any incidental "once" in the prose.
    expect(prompt).toMatch(/Retry the action \*\*once\*\*|retry the action once/i)
  })

  it('includes the do-not-reload rule in the prompt', () => {
    const prompt = buildScenarioPrompt(SCENARIO, ENV_INFO, '', true, '', OPTS)
    expect(prompt).toMatch(/do not reload|NOT reload/i)
  })

  it('requires a typed failure_kind for blocked v3 result propagation', () => {
    const prompt = buildScenarioPrompt(SCENARIO, ENV_INFO, '', true, '', OPTS)
    expect(prompt).toMatch(/failure_kind/)
    expect(prompt).toMatch(/product_assertion.*fixture.*reset.*auth.*environment.*build_health/s)
    expect(prompt).toMatch(/BLOCKED.*failure_kind.*required/is)
  })
})
