import { describe, it, expect } from 'vitest'
import { buildScenarioPrompt } from '../../lib/scenario-execution/scenarioRunner.mjs'

const PRIOR_UNIT_ID = 'scenario-01--Library-Report--authoring'
const FIXTURE_FAMILY = 'Country In-list'

const SCENARIO_10 = {
  id: 'scenario-10--Library-Report--authoring',
  title: 'Library Report authoring — Country In-list',
  priority: 'P1',
  testable: true,
  depends_on: [],
  fixture_family: FIXTURE_FAMILY,
  steps: [{ action: 'Add Country In-list filter', expected_result: 'Filter card remains after Apply' }],
  v3: { surface: 'Library-Report', mode: 'authoring' },
}

const ENV_INFO = {
  url: 'https://test.example.com/Library/',
  user: 'testuser',
  project: 'BCIN-2681',
}

const OPTS_BASE = {
  strategyTestRunDir: '/runs/strategy/default',
  sessionName: 'qa-default',
  credentials: { path: '/fixture/repo/.env', defines: true },
}

const PRIOR_PRODUCT_ASSERTION = {
  unit_id: PRIOR_UNIT_ID,
  failure_kind: 'product_assertion',
  fixture_family: FIXTURE_FAMILY,
}

function prompt(extraOpts = {}) {
  return buildScenarioPrompt(SCENARIO_10, ENV_INFO, '', true, '/runs/R', {
    ...OPTS_BASE,
    ...extraOpts,
  })
}

describe('buildScenarioPrompt — Recovery Budget (S4.2 / A12)', () => {
  it('renders one-attempt recovery cap when prior product_assertion exists for fixture family', () => {
    const text = prompt({ priorProductAssertions: [PRIOR_PRODUCT_ASSERTION] })
    expect(text).toContain('Recovery Budget')
    expect(text).toMatch(/max_pause_resume_attempts[`\s:]*1|\*\*1\*\*.*Pause\+Resume/)
    expect(text).toContain('max_pause_resume_attempts')
    expect(text).toMatch(/\b1\b/)
    expect(text).toContain(PRIOR_UNIT_ID)
    expect(text).toMatch(/product_assertion/)
    expect(text).toMatch(/fail/i)
  })

  it('omits the recovery cap when priorProductAssertions is missing or empty', () => {
    expect(prompt()).not.toContain('Recovery Budget')
    expect(prompt({ priorProductAssertions: [] })).not.toContain('Recovery Budget')
  })

  it('omits the recovery cap when no prior assertion matches this fixture family', () => {
    const text = prompt({
      priorProductAssertions: [{
        ...PRIOR_PRODUCT_ASSERTION,
        fixture_family: 'Region In-list',
      }],
    })
    expect(text).not.toContain('Recovery Budget')
    expect(text).not.toContain(PRIOR_UNIT_ID)
  })
})
