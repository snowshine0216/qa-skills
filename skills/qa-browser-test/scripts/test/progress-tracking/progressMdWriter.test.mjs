// Task 12: progressMdWriter.mjs is a PURE-transform module now — its direct
// file-writing exports (updatePrereqStatus/updateObjectStatus/*InFile) were
// deleted; persistence is repository-only (progressRepository.mjs /
// progressStore.mjs). Only pure transforms remain under test here.

import { describe, it, expect } from 'vitest'
import {
  updateStandaloneFileStatus,
  updateStrategyObjectStatus,
  updateScenarioStatus,
  updateScenarioStepBoxes,
  updateStatusSummary,
  hasNonPendingStepBox,
  updateMatrixObjectRow,
  updateCheckBoxById,
  updateUnitStatus,
  tickUnitSetupSteps,
} from '../../lib/progress-tracking/progressMdWriter.mjs'

// Fixture: a representative test_progress.md produced by the qa-test-planner
const FIXTURE_MD = `# Test Progress — BCED-4945

## Status Summary
- Total: 2
- Completed: 0
- Failed: 0
- Pending: 2

## Prerequisites (from objects_to_create.json)

### Standalone Files
| Name | Path | Created |
| --- | --- | --- |
| test_prompt_3col.csv | test-data/test_prompt_3col.csv | ⏳ |
| monthly_data.xlsx | test-data/monthly_data.xlsx | ⏳ |

### Strategy Objects
| Name | Type | Env | Created |
| --- | --- | --- | --- |
| QA-AttrQual-Category-Dashboard | dashboard | (pending) | ⏳ |

## Scenarios

### scenario-01 — Admin configures schedule (P1)
**Status:** ⏳ Pending
**Uses:** test_prompt_3col.csv, QA-AttrQual-Category-Dashboard

**Steps:**
1. [ ] Navigate to Library

**Expected:** Dashboard loads
**Notes:** (populated during execution)

### scenario-02 — Error on invalid input (P2)
**Status:** ⏳ Pending
**Uses:** monthly_data.xlsx

**Steps:**
1. [ ] Upload monthly_data.xlsx

**Expected:** Error shown
**Notes:** (populated during execution)
`

describe('progressMdWriter — pure functions', () => {
  describe('updateStandaloneFileStatus', () => {
    it('changes ⏳ to ✅ for the named file', () => {
      const updated = updateStandaloneFileStatus(FIXTURE_MD, 'test_prompt_3col.csv')
      // The named file row should now show ✅
      expect(updated).toContain('| test_prompt_3col.csv | test-data/test_prompt_3col.csv | ✅ |')
      // The other file should remain ⏳
      expect(updated).toContain('| monthly_data.xlsx | test-data/monthly_data.xlsx | ⏳ |')
    })

    it('does not change other files', () => {
      const updated = updateStandaloneFileStatus(FIXTURE_MD, 'test_prompt_3col.csv')
      expect(updated).toContain('monthly_data.xlsx | ⏳ |')
    })

    it('returns original when file name not found', () => {
      const updated = updateStandaloneFileStatus(FIXTURE_MD, 'nonexistent.csv')
      expect(updated).toBe(FIXTURE_MD)
    })

    it('is idempotent (calling twice gives same result)', () => {
      const once = updateStandaloneFileStatus(FIXTURE_MD, 'test_prompt_3col.csv')
      const twice = updateStandaloneFileStatus(once, 'test_prompt_3col.csv')
      // After first call, ⏳ is gone so second call can't match — result stays same
      expect(once).toContain('✅')
      expect(twice).toBe(once)
    })
  })

  describe('updateStrategyObjectStatus', () => {
    it('changes ⏳ to ✅ for the named strategy object', () => {
      const updated = updateStrategyObjectStatus(FIXTURE_MD, 'QA-AttrQual-Category-Dashboard')
      expect(updated).toContain('| QA-AttrQual-Category-Dashboard | dashboard | (pending) | ✅ |')
    })

    it('returns original when object name not found', () => {
      const updated = updateStrategyObjectStatus(FIXTURE_MD, 'NonExistent-Dashboard')
      expect(updated).toBe(FIXTURE_MD)
    })
  })

  describe('updateScenarioStatus', () => {
    it('updates the Status line for scenario-01', () => {
      const updated = updateScenarioStatus(FIXTURE_MD, 'scenario-01', '✅ Pass')
      // The status line for scenario-01 should be updated
      const lines = updated.split('\n')
      const scenarioLine = lines.findIndex(l => l.includes('### scenario-01'))
      const statusLine = lines[scenarioLine + 1]
      expect(statusLine).toBe('**Status:** ✅ Pass')
    })

    it('updates scenario-02 independently from scenario-01', () => {
      const updated = updateScenarioStatus(FIXTURE_MD, 'scenario-02', '❌ Fail')
      expect(updated).toContain('**Status:** ❌ Fail')
      // scenario-01 should remain unchanged
      const lines = updated.split('\n')
      const scenario01Idx = lines.findIndex(l => l.includes('### scenario-01'))
      expect(lines[scenario01Idx + 1]).toBe('**Status:** ⏳ Pending')
    })

    it('returns original when scenario ID not found', () => {
      const updated = updateScenarioStatus(FIXTURE_MD, 'scenario-99', '✅ Pass')
      expect(updated).toBe(FIXTURE_MD)
    })
  })
})

describe('updateScenarioStepBoxes', () => {
  const md = `### scenario-04 — Title (P1)
**Status:** ⏳ Pending

**Steps:**
1. [ ] step one
2. [ ] step two
3. [ ] step three
4. [ ] step four

**Expected:** ok
`
  it('marks all steps [x] when scenario passes', () => {
    const out = updateScenarioStepBoxes(md, 'scenario-04', { status: 'pass', stepsTotal: 4, stepsPass: 4 })
    expect(out).toContain('1. [x] step one')
    expect(out).toContain('4. [x] step four')
  })
  it('marks first stepsPass [x], the next step [!] for fail, leaves rest blank', () => {
    const out = updateScenarioStepBoxes(md, 'scenario-04', { status: 'fail', stepsTotal: 4, stepsPass: 2 })
    expect(out).toContain('1. [x] step one')
    expect(out).toContain('2. [x] step two')
    expect(out).toContain('3. [!] step three')
    expect(out).toContain('4. [ ] step four')
  })
  it('marks first stepsPass [x], the next step [~] for blocked', () => {
    const out = updateScenarioStepBoxes(md, 'scenario-04', { status: 'blocked', stepsTotal: 4, stepsPass: 1 })
    expect(out).toContain('1. [x] step one')
    expect(out).toContain('2. [~] step two')
    expect(out).toContain('3. [ ] step three')
  })
  it('returns the input unchanged when scenario anchor is missing', () => {
    const out = updateScenarioStepBoxes(md, 'scenario-99', { status: 'pass', stepsTotal: 4, stepsPass: 4 })
    expect(out).toBe(md)
  })
  it('only ticks boxes inside the scenario block (does not bleed into next scenario)', () => {
    const two = md + `\n### scenario-05 — Other (P1)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] keep me unchecked\n`
    const out = updateScenarioStepBoxes(two, 'scenario-04', { status: 'pass', stepsTotal: 4, stepsPass: 4 })
    expect(out).toContain('1. [ ] keep me unchecked')
  })
})

describe('updateStatusSummary', () => {
  const md = `# Test Progress — BCIN-2681

## Status Summary
- Total: 31
- Completed: 0
- Failed: 0
- Pending: 31

## Environment Pool
`
  it('rewrites Completed/Failed/Pending counts including blocked rolled into completed', () => {
    const out = updateStatusSummary(md, { total: 31, completed: 23, failed: 3, blocked: 5, pending: 0 })
    expect(out).toContain('- Total: 31')
    expect(out).toContain('- Completed: 23')
    expect(out).toContain('- Failed: 3')
    expect(out).toContain('- Blocked: 5')
    expect(out).toContain('- Pending: 0')
  })
  it('inserts Blocked line when missing in legacy progress files', () => {
    const out = updateStatusSummary(md, { total: 31, completed: 23, failed: 3, blocked: 5, pending: 0 })
    expect(out.match(/^- Blocked: /m)).toBeTruthy()
  })

  it('inserts a distinct No Result count when supplied', () => {
    const out = updateStatusSummary(md, {
      total: 31, completed: 23, failed: 2, blocked: 4, noResult: 1, pending: 1,
    })
    expect(out).toMatch(/^- No Result: 1$/m)
    expect(out).toMatch(/^- Pending: 1$/m)
  })
})

describe('hasNonPendingStepBox', () => {
  it('returns false when scenario is not present in the document', () => {
    const md = `### scenario-01\n**Status:** ⏳ Pending\n\n1. [ ] step one\n`
    expect(hasNonPendingStepBox(md, 'scenario-99')).toBe(false)
  })

  it('returns false when scenario is present but all boxes are pending [ ]', () => {
    const md = `### scenario-01\n**Status:** ⏳ Pending\n\n1. [ ] step one\n2. [ ] step two\n`
    expect(hasNonPendingStepBox(md, 'scenario-01')).toBe(false)
  })

  it('returns true when scenario has a [x] box', () => {
    const md = `### scenario-01\n**Status:** ✅ Pass\n\n1. [x] step one\n2. [x] step two\n`
    expect(hasNonPendingStepBox(md, 'scenario-01')).toBe(true)
  })

  it('returns true when scenario has a [!] box', () => {
    const md = `### scenario-01\n**Status:** ❌ Fail\n\n1. [x] step one\n2. [!] step two\n3. [ ] step three\n`
    expect(hasNonPendingStepBox(md, 'scenario-01')).toBe(true)
  })

  it('returns true when scenario has a [~] box', () => {
    const md = `### scenario-01\n**Status:** 🚧 Blocked\n\n1. [~] step one\n2. [ ] step two\n`
    expect(hasNonPendingStepBox(md, 'scenario-01')).toBe(true)
  })

  it('returns false when target scenario is all pending and adjacent scenario has a tick (boundary-bleed check)', () => {
    const md = [
      '### scenario-01',
      '**Status:** ⏳ Pending',
      '',
      '1. [ ] step one',
      '2. [ ] step two',
      '',
      '### scenario-02',
      '**Status:** ✅ Pass',
      '',
      '1. [x] step one',
      '',
    ].join('\n')
    expect(hasNonPendingStepBox(md, 'scenario-01')).toBe(false)
  })
})

// ── Task 4 — updateCheckBoxById (coverage-contract v2) ──────────────────────

describe('updateCheckBoxById', () => {
  const V2_MD = `### scenario-04--Library-Report--authoring — Title (Library-Report/authoring)
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** QA-MetricType-Report
**Depends on:** (none)

**Setup:**
1. [ ] Navigate to QA-MetricType-Report

**Checks:**
- [ ] \`aaa111\` metric-data-type = Date (fixture: QA-MetricType-Report)
- [ ] \`bbb222\` metric-data-type = String (fixture: QA-MetricType-Report)
- [ ] \`ccc333\` metric-data-type = Char (fixture: QA-MetricType-Report)
`

  it('ticks only the line carrying the given check_id, leaving siblings [ ]', () => {
    const out = updateCheckBoxById(V2_MD, 'bbb222', 'pass')
    expect(out).toContain('- [x] `bbb222` metric-data-type = String (fixture: QA-MetricType-Report)')
    expect(out).toContain('- [ ] `aaa111` metric-data-type = Date (fixture: QA-MetricType-Report)')
    expect(out).toContain('- [ ] `ccc333` metric-data-type = Char (fixture: QA-MetricType-Report)')
  })

  it('maps fail -> [!] and blocked -> [~]', () => {
    const failed = updateCheckBoxById(V2_MD, 'aaa111', 'fail')
    expect(failed).toContain('- [!] `aaa111`')
    const blocked = updateCheckBoxById(V2_MD, 'ccc333', 'blocked')
    expect(blocked).toContain('- [~] `ccc333`')
  })

  it('is a no-op when the check_id is not present', () => {
    const out = updateCheckBoxById(V2_MD, 'nonexistent', 'pass')
    expect(out).toBe(V2_MD)
  })

  it('does not tick a sibling check whose id is a substring/prefix of the target id', () => {
    const md = `**Checks:**
- [ ] \`abc\` d = v1
- [ ] \`abcdef\` d = v2
`
    const out = updateCheckBoxById(md, 'abc', 'pass')
    expect(out).toContain('- [x] `abc` d = v1')
    expect(out).toContain('- [ ] `abcdef` d = v2')
  })

  it('is idempotent (calling twice with the same status gives the same result)', () => {
    const once = updateCheckBoxById(V2_MD, 'aaa111', 'pass')
    const twice = updateCheckBoxById(once, 'aaa111', 'pass')
    expect(twice).toBe(once)
  })

  it('does not touch any other scenario block when check_ids happen to be unique across the document', () => {
    const two = V2_MD + `
### scenario-04--Library-Report--consumption — Title (Library-Report/consumption)
**Status:** ⏳ Pending
**Coverage depth:** secondary
**Fixture:** QA-MetricType-Report
**Depends on:** scenario-04--Library-Report--authoring (requires_artifact)

**Setup:**
1. [ ] Open for consumption

**Checks:**
- [ ] \`ddd444\` metric-data-type = Date (fixture: QA-MetricType-Report)
`
    const out = updateCheckBoxById(two, 'ddd444', 'pass')
    expect(out).toContain('- [x] `ddd444` metric-data-type = Date (fixture: QA-MetricType-Report)')
    expect(out).toContain('- [ ] `aaa111` metric-data-type = Date (fixture: QA-MetricType-Report)')
  })
})

// ── Task 17 — v2 unit-block runtime mutations (updateUnitStatus / tickUnitSetupSteps) ──
//
// mutateProgressUnit hands its transform ONE already-isolated unit block —
// these two pure transforms never see a scenario anchor to scan for.

describe('updateUnitStatus', () => {
  const BLOCK = `<!-- unit: scenario-04--Library-Report--authoring -->
### scenario-04--Library-Report--authoring — Title (Library-Report/authoring)
**Status:** ⏳ Pending
**Coverage depth:** master
`

  it('replaces the Status line with the label for a recognized status', () => {
    const out = updateUnitStatus(BLOCK, 'pass')
    expect(out).toContain('**Status:** ✅ Pass')
    expect(out).not.toContain('⏳ Pending')
  })

  it('maps the full taxonomy (fail/blocked/degraded/skipped) to their labels', () => {
    expect(updateUnitStatus(BLOCK, 'fail')).toContain('**Status:** ❌ Fail')
    expect(updateUnitStatus(BLOCK, 'blocked')).toContain('**Status:** 🚫 Blocked')
    expect(updateUnitStatus(BLOCK, 'degraded')).toContain('**Status:** ⚠️ Degraded')
    expect(updateUnitStatus(BLOCK, 'skipped')).toContain('**Status:** ⏭️ Skipped')
  })

  it('is a no-op for an unrecognized status — never guesses', () => {
    expect(updateUnitStatus(BLOCK, 'bogus')).toBe(BLOCK)
    expect(updateUnitStatus(BLOCK, undefined)).toBe(BLOCK)
  })
})

describe('tickUnitSetupSteps', () => {
  const BLOCK = `<!-- unit: scenario-04--Library-Report--authoring -->
### scenario-04--Library-Report--authoring — Title (Library-Report/authoring)
**Status:** ⏳ Pending
**Setup:**
1. [ ] step one
2. [ ] step two

**Checks:**
1. [ ] this looks like a setup step but is inside Checks
`

  it('ticks the first stepsPass boxes [x] for status=pass', () => {
    const out = tickUnitSetupSteps(BLOCK, { status: 'pass', stepsPass: 2 })
    expect(out).toContain('1. [x] step one')
    expect(out).toContain('2. [x] step two')
  })

  it('marks the next step [!] for status=fail, leaving the rest untouched', () => {
    const out = tickUnitSetupSteps(BLOCK, { status: 'fail', stepsPass: 0 })
    expect(out).toContain('1. [!] step one')
    expect(out).toContain('2. [ ] step two')
  })

  it('marks the next step [~] for status=blocked', () => {
    const out = tickUnitSetupSteps(BLOCK, { status: 'blocked', stepsPass: 0 })
    expect(out).toContain('1. [~] step one')
    expect(out).toContain('2. [ ] step two')
  })

  it('ticks only stepsPass boxes and applies no marker glyph for degraded/skipped (null-marker fallthrough)', () => {
    const degraded = tickUnitSetupSteps(BLOCK, { status: 'degraded', stepsPass: 1 })
    expect(degraded).toContain('1. [x] step one')
    expect(degraded).toContain('2. [ ] step two') // no [!]/[~] marker for degraded

    const skipped = tickUnitSetupSteps(BLOCK, { status: 'skipped', stepsPass: 1 })
    expect(skipped).toContain('1. [x] step one')
    expect(skipped).toContain('2. [ ] step two')
  })

  it('never touches a line inside Checks, even one shaped like a numbered Setup step (Setup/Checks boundary guard)', () => {
    const out = tickUnitSetupSteps(BLOCK, { status: 'pass', stepsPass: 1 })
    // Only step one (inside Setup) is ticked; the look-alike line inside
    // Checks must survive byte-for-byte.
    expect(out).toContain('1. [x] step one')
    expect(out).toContain('2. [ ] step two')
    expect(out).toContain('1. [ ] this looks like a setup step but is inside Checks')
  })

  it('is a no-op when the block has no Setup section', () => {
    const noSetup = `<!-- unit: u1 -->\n### u1 — T (S/m)\n**Status:** ⏳ Pending\n**Checks:**\n- [ ] \`c\` d = v\n`
    expect(tickUnitSetupSteps(noSetup, { status: 'pass', stepsPass: 1 })).toBe(noSetup)
  })
})

describe('updateMatrixObjectRow', () => {
  it('ticks a matrix build-inventory row by object id', () => {
    const md = [
      '| Object | Kind | Parent | Built |',
      '| --- | --- | --- | --- |',
      '| S1_1 | Element / Value Filter | DB1 | ⏳ |',
      '| V1_1 | Grid | DB1 | ✅ |',
    ].join('\n')
    const out = updateMatrixObjectRow(md, 'S1_1')
    expect(out).toContain('| S1_1 | Element / Value Filter | DB1 | ✅ |')
    expect(out).toContain('| V1_1 | Grid | DB1 | ✅ |') // untouched
  })
  it('is a no-op when the id is absent', () => {
    const md = '| Object | Kind | Parent | Built |\n| S9_9 | x | DB1 | ⏳ |'
    expect(updateMatrixObjectRow(md, 'NOPE')).toBe(md)
  })
})
