import { describe, it, expect } from 'vitest'
import { parseTestProgress } from '../lib/parseTestProgress.mjs'

const SINGLE = `# Test Progress — X

## Scenarios

### scenario-01 — Login (P1)
**Status:** ⏳ Pending
**Uses:** library.default + library.admin
**Steps:**
1. [ ] Navigate to {library.default.url}
2. [ ] Sign in as {library.admin.user}
3. [ ] Verify dashboard loads

**Expected:** User lands on dashboard.
**Notes:** none
`

describe('parseTestProgress — header and steps', () => {
  it('parses scenario id, title, priority from the H3 header', () => {
    const { scenarios } = parseTestProgress(SINGLE)
    expect(scenarios).toHaveLength(1)
    expect(scenarios[0].id).toBe('scenario-01')
    expect(scenarios[0].title).toBe('Login')
    expect(scenarios[0].priority).toBe('P1')
  })

  it('extracts numbered steps with done flag from the **Steps:** block', () => {
    const { scenarios } = parseTestProgress(SINGLE)
    expect(scenarios[0].steps).toHaveLength(3)
    expect(scenarios[0].steps[0]).toEqual({ action: 'Navigate to {library.default.url}', done: false })
    expect(scenarios[0].steps[2].action).toBe('Verify dashboard loads')
  })

  it('reads expected and notes sections', () => {
    const { scenarios } = parseTestProgress(SINGLE)
    expect(scenarios[0].expected).toBe('User lands on dashboard.')
    expect(scenarios[0].notes).toBe('none')
  })

  it('parses **Uses:** in inline form as a single-element array', () => {
    const { scenarios } = parseTestProgress(SINGLE)
    expect(scenarios[0].uses).toEqual(['library.default + library.admin'])
  })
})
