import { describe, it, expect } from 'vitest'
import { parseTestProgress } from '../../lib/progress-tracking/parseTestProgress.mjs'
import { renderPlanAccess } from '../../lib/test-plan/planAccess.mjs'
import { redactPlanAccess } from '../../lib/test-plan/planAccessRedaction.mjs'

const access = { library: { url: 'https://synthetic.example/Library', lanes: [1, 2, 3, 4, 5]
  .map((laneId) => ({ laneId, user: `ai-admin-${laneId}`, password: 'scenario' })) } }
const header = renderPlanAccess(access, {})

describe('access passwords that overlap immutable plan vocabulary', () => {
  it('parses v2 identities and oracle before masking credential-bearing machine prose', () => {
    const text = `${header}
<!-- coverage_contract_version: 2 -->
### scenario-01--library--authoring — scenario oracle
**Status:** ⏳ Pending
**Setup:**
1. [ ] Sign in using password scenario.
**Checks:**
- [ ] \`scenario-01::check-01\` scenario value is visible
**Expected:** scenario value is visible
**Notes:** Sign in using password scenario.
`
    const { scenarios } = parseTestProgress(text)
    expect(scenarios).toHaveLength(1)
    expect(scenarios[0]).toMatchObject({ id: 'scenario-01--library--authoring', title: 'scenario oracle',
      checks: [{ check_id: 'scenario-01::check-01', status: 'pending', done: false }], expected: 'scenario value is visible' })
    expect(scenarios[0].setup_steps[0].action).toContain('${QA_LANE_1_PASS}')
    expect(scenarios[0].notes).toContain('${QA_LANE_1_PASS}')
    expect(redactPlanAccess(text)).toContain('`scenario-01::check-01` scenario value is visible')
    expect(redactPlanAccess(text)).not.toContain('password scenario.')
  })

  it('preserves v1 sid, heading, title and expected while masking step access', () => {
    const text = `${header}
<!-- sid: scenario-04 -->
### scenario-04 — scenario oracle (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Sign in using password scenario.
2. [ ] Open scenario report.
**Expected:** scenario value is visible
**Notes:** password scenario
`
    const { scenarios } = parseTestProgress(text)
    expect(scenarios[0]).toMatchObject({ id: 'scenario-04', title: 'scenario oracle', expected: 'scenario value is visible' })
    expect(scenarios[0].steps[0].action).toContain('${QA_LANE_1_PASS}')
    expect(scenarios[0].steps[1].action).toBe('Open ${QA_LANE_1_PASS} report.')
    expect(scenarios[0].steps[1].action.replaceAll('${QA_LANE_1_PASS}', 'scenario')).toBe('Open scenario report.')
    expect(text).toContain('2. [ ] Open scenario report.')
    expect(scenarios[0].notes).toContain('${QA_LANE_1_PASS}')
  })
})
