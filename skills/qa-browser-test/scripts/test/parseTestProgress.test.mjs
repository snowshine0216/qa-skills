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

describe('parseTestProgress — status glyph map', () => {
  const cases = [
    ['⏳ Pending', 'pending'],
    ['🔄 In Progress', 'in_progress'],
    ['✅ Pass', 'pass'],
    ['✅ Passed', 'pass'],
    ['❌ Fail', 'fail'],
    ['❌ Failed', 'fail'],
    ['⛔ Blocked', 'blocked'],
    ['⏭️ Skipped', 'skipped'],
    ['⏭ Skipped', 'skipped'],
    ['⚠️ Degraded', 'degraded'],
  ]
  for (const [glyph, expected] of cases) {
    it(`maps ${glyph} → ${expected}`, () => {
      const md2 = `### scenario-01 — A (P2)
**Status:** ${glyph}
**Steps:**
1. [ ] do something
`
      const { scenarios: scenarios2 } = parseTestProgress(md2)
      expect(scenarios2[0].status).toBe(expected)
    })
  }

  it('reference-only → skipped with reason regardless of glyph', () => {
    const md = `### scenario-05 — Note (P2)
**Status:** ⛔ Blocked
**Steps:** (none)
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].status).toBe('skipped')
    expect(scenarios[0].skipped_reason).toBe('reference-only')
    expect(scenarios[0].steps).toEqual([])
  })

  it('unknown glyph defaults to pending', () => {
    const md = `### scenario-01 — A (P2)
**Status:** 🤷 Unknown
**Steps:**
1. [ ] do
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].status).toBe('pending')
  })
})

describe('parseTestProgress — uses, steps, expected edge cases', () => {
  it('parses bullet-block **Uses:** as multiple entries', () => {
    const md = `### scenario-01 — A (P1)
**Status:** ⏳ Pending
**Uses:**
- webstation.default + webstation.admin
- library.default + library.admin
**Steps:**
1. [ ] do
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].uses).toEqual([
      'webstation.default + webstation.admin',
      'library.default + library.admin',
    ])
  })

  it('preserves {role.slot.*} placeholders verbatim in step actions', () => {
    const md = `### scenario-01 — A (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Navigate to {webstation.default.url} and sign in as {webstation.admin.user}
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].steps[0].action).toBe(
      'Navigate to {webstation.default.url} and sign in as {webstation.admin.user}',
    )
  })

  it('mixed [x] and [ ] checkboxes capture done boolean', () => {
    const md = `### scenario-01 — A (P1)
**Status:** ⏳ Pending
**Steps:**
1. [x] first
2. [ ] second
3. [X] third
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].steps.map(s => s.done)).toEqual([true, false, true])
  })

  it('missing Expected → empty string', () => {
    const md = `### scenario-01 — A (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] do
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].expected).toBe('')
  })

  it('header without priority defaults to P2', () => {
    const md = `### scenario-01 — A
**Status:** ⏳ Pending
**Steps:**
1. [ ] do
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].priority).toBe('P2')
  })

  it('multiple scenarios are returned in order with stable IDs', () => {
    const md = `### scenario-01 — A (P1)
**Steps:**
1. [ ] x

### scenario-02 — B (P2)
**Steps:**
1. [ ] y
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios.map(s => s.id)).toEqual(['scenario-01', 'scenario-02'])
  })
})
