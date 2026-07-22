import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import { parseTestProgress, parseSidFromLine } from '../../lib/progress-tracking/parseTestProgress.mjs'
import { STATUS_LABEL } from '../../lib/progress-tracking/progressReconciler.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))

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

  it('rejects an unknown glyph loudly instead of defaulting to pending', () => {
    const md = `### scenario-01 — A (P2)
**Status:** 🤷 Unknown
**Steps:**
1. [ ] do
`
    expect(() => parseTestProgress(md)).toThrow(/scenario-01/)
  })
})

// A3–A5 — a scenario block must end where the authored scenario ends, and its
// authored Status must survive whatever an executor appends below it. The real
// BCIN-8324 run re-dispatched a scenario the author had marked ⏭️ Skipped
// because 585 appended **Status:** lines ran past the block's end and the last
// one — a glyph-less `**Status:** PASS` — silently parsed as 'pending'.
describe('parseTestProgress — block termination and status precedence', () => {
  it('A3: an H2 heading terminates a scenario block', () => {
    const md = `### scenario-01 — A (P2)
**Status:** ⏳ Pending
**Steps:**
1. [ ] do
**Notes:** authored note

## Manual Execution

**Notes:** appended log noise
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].notes).toBe('authored note')
  })

  it('A3: an H3 non-scenario heading terminates a scenario block', () => {
    const md = `### scenario-01 — A (P2)
**Status:** ⏳ Pending
**Steps:**
1. [ ] do
**Notes:** authored note

### Appendix

**Notes:** appended log noise
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].notes).toBe('authored note')
  })

  it('A4: prefers the first glyph-bearing Status over a later one in the same block', () => {
    const md = `### scenario-01 — A (P2)
**Status:** ⏭️ Skipped
**Steps:**
1. [ ] do

**Status:** ✅ Pass
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].status).toBe('skipped')
  })

  it('A5: rejects a glyph-less Status rather than silently dispatching it as pending', () => {
    const md = `### scenario-01 — A (P2)
**Status:** PASS
**Steps:**
1. [ ] do
`
    expect(() => parseTestProgress(md)).toThrow(/scenario-01/)
  })

  it('A4+A5: a glyph-less Status does not outvote an authored glyph-bearing one', () => {
    const md = `### scenario-69 — Skipped by author (P2)
**Status:** ⏭️ Skipped
**Steps:**
1. [ ] do

**Status:** PASS
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].status).toBe('skipped')
  })

  it('A3: the final scenario in a document is not run to EOF by appended log noise', () => {
    const md = `### scenario-01 — A (P2)
**Status:** ⏭️ Skipped
**Steps:**
1. [ ] do

## Manual Execution

**Status:** ✅ Pass
**Status:** ✅ Pass
**Status:** ✅ Pass
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].status).toBe('skipped')
    expect(scenarios[0].status).not.toBe('pass')
  })

  // Found by A5's rejection: 18 scenarios across a real run (BCDA-9155) are
  // authored with glyphs the map never carried, so every one of them silently
  // parsed as 'pending' — a scenario the author had marked Blocked was eligible
  // for re-dispatch. 🚧 is the same word as the known ⛔ Blocked; 🟡 Partial maps
  // to the existing terminal 'degraded' bucket rather than a new status.
  it('maps 🚧 Blocked → blocked (glyph drift on a known word)', () => {
    const md = `### scenario-01 — A (P2)
**Status:** 🚧 Blocked (2026-05-21 retest — no PV with in-viz link exists)
**Steps:**
1. [ ] do
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].status).toBe('blocked')
  })

  it('maps 🟡 Partial → degraded', () => {
    const md = `### scenario-01 — A (P2)
**Status:** 🟡 Partial (2026-05-18 full retest, batch2 — Convert succeeded)
**Steps:**
1. [ ] do
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].status).toBe('degraded')
  })

  it('🟡 Partial and 🚧 Blocked are terminal — never re-dispatched as pending', () => {
    for (const glyph of ['🟡 Partial', '🚧 Blocked']) {
      const { scenarios } = parseTestProgress(`### scenario-01 — A (P2)
**Status:** ${glyph}
**Steps:**
1. [ ] do
`)
      expect(scenarios[0].status).not.toBe('pending')
    }
  })

  // A fenced code block may legitimately contain a markdown heading — an Expected:
  // block quoting exported output is the common case. The heading terminator must
  // not fire inside a fence, or the scenario is truncated: the executor receives no
  // Expected and no Notes and cannot judge the scenario at all.
  describe('fenced code blocks', () => {
    it('does not terminate a scenario at a ## heading inside a fence', () => {
      const { scenarios } = parseTestProgress(`### scenario-07 — Export (P2)
**Status:** ⏳ Pending
**Steps:**
1. [ ] export
**Expected:** Exported file begins with:
\`\`\`markdown
## Q4 Revenue
\`\`\`
and ends with a total row.
**Notes:** Blocks the 784 sign-off — see BCIN-8400.
`)
      expect(scenarios[0].expected).toContain('## Q4 Revenue')
      expect(scenarios[0].expected).toContain('ends with a total row')
      expect(scenarios[0].notes).toBe('Blocks the 784 sign-off — see BCIN-8400.')
    })

    it('handles ~~~ fences too', () => {
      const { scenarios } = parseTestProgress(`### scenario-07 — Export (P2)
**Status:** ⏳ Pending
**Steps:**
1. [ ] export
**Expected:** output:
~~~
### Section
~~~
**Notes:** kept
`)
      expect(scenarios[0].notes).toBe('kept')
    })

    it('a **Status:** line inside a fence is sample text, not a section header', () => {
      const { scenarios } = parseTestProgress(`### scenario-07 — Export (P2)
**Status:** ⏭️ Skipped
**Steps:**
1. [ ] export
**Expected:** the doc should read:
\`\`\`markdown
**Status:** ✅ Pass
\`\`\`
`)
      expect(scenarios[0].status).toBe('skipped')
    })

    it('still terminates at a real heading after the fence closes', () => {
      const { scenarios } = parseTestProgress(`### scenario-07 — Export (P2)
**Status:** ⏳ Pending
**Notes:** authored
\`\`\`
## inside
\`\`\`

## Manual Execution

**Notes:** appended noise
`)
      expect(scenarios[0].notes).not.toContain('appended noise')
    })
  })

  // Emoji variation selectors (U+FE0F) are invisible and the macOS picker emits
  // them. A hand-edited ⛔️ must not wedge a run, and ⚠ without one must not either.
  it.each([
    ['⛔ Blocked', 'blocked'], ['⛔️ Blocked', 'blocked'],
    ['🚫 Blocked', 'blocked'], ['🚫️ Blocked', 'blocked'],
    ['🚧 Blocked', 'blocked'], ['⏭ Skipped', 'skipped'], ['⏭️ Skipped', 'skipped'],
    ['⚠ Degraded', 'degraded'], ['⚠️ Degraded', 'degraded'],
    ['✅ Pass', 'pass'], ['❌ Fail', 'fail'], ['⏳ Pending', 'pending'], ['🟡 Partial', 'degraded'],
  ])('tolerates the variation selector: %s -> %s', (glyph, expected) => {
    const { scenarios } = parseTestProgress(`### scenario-01 — A (P2)
**Status:** ${glyph}
**Steps:**
1. [ ] do
`)
    expect(scenarios[0].status).toBe(expected)
  })

  // A Status body absorbs the lines under it, and those lines routinely mention
  // other statuses in prose ("prior run was ✅ Pass"). Resolving by glyph-table
  // order instead of position let ANY mentioned glyph outrank the authored one —
  // an authored ❌ Fail reported as 'pass'. That is a false pass: the defect ships
  // because the report says green. Position decides, so the authored glyph wins.
  it.each([
    ['authored FAIL, note mentions a prior pass', '**Status:** ❌ Fail\nNote: prior run was ✅ Pass', 'fail'],
    ['authored BLOCKED, note mentions pass on retry', '**Status:** ⛔ Blocked\nNote: ✅ Pass on retry', 'blocked'],
    ['authored FAIL with an inline expectation', '**Status:** ❌ Fail — expected ✅ Pass', 'fail'],
    ['authored FAIL with a pending note', '**Status:** ❌ Fail / ⏳ Pending note', 'fail'],
    ['authored SKIPPED, note mentions pass', '**Status:** ⏭️ Skipped\nNote: ✅ Pass earlier', 'skipped'],
    ['authored PASS stays pass', '**Status:** ✅ Pass\nNote: no ❌ Fail seen', 'pass'],
  ])('%s -> %s (the authored glyph wins, never a glyph named in prose)', (_name, statusBlock, expected) => {
    const { scenarios } = parseTestProgress(`### scenario-01 — A (P2)
${statusBlock}
**Steps:**
1. [ ] do
`)
    expect(scenarios[0].status).toBe(expected)
  })

  // Position alone is not enough: a retest note naturally names the OLD pass first
  // ("Was ✅ Pass on 783; now ❌ Fail on 784"), which position-scanning reads as a
  // pass. The verdict is the glyph the body STARTS with; a body that opens with
  // prose has no authored verdict and is rejected rather than guessed at.
  it.each([
    'Was ✅ Pass on 783; now ❌ Fail on 784 — regression',
    '✅ Pass criteria not met — ❌ Fail',
    'Previously ✅ Pass, now ⛔ Blocked',
  ])('rejects a Status that opens with prose rather than guessing: %s', (body) => {
    const md = `### scenario-01 — A (P2)
**Status:** ${body}
**Steps:**
1. [ ] do
`
    expect(() => parseTestProgress(md)).toThrow(/scenario-01/)
    // and it must never resolve to a pass under degrade either
    expect(parseTestProgress(md, { onUnknownStatus: 'degrade' }).scenarios[0].status).not.toBe('pass')
  })

  it('never upgrades an authored failure to a pass', () => {
    const { scenarios } = parseTestProgress(`### scenario-01 — A (P2)
**Status:** ❌ Fail
Note: this scenario used to be ✅ Pass before the regression
**Steps:**
1. [ ] do
`)
    expect(scenarios[0].status).not.toBe('pass')
    expect(scenarios[0].status).toBe('fail')
  })

  // The harm A5 prevents — a parse failure silently becoming unplanned browser work
  // — exists only where scenarios get dispatched. showStatus and reproReportBuilder
  // only read a settled run, and they are what you reach for BECAUSE a run looks
  // wrong, so crashing them there is the opposite of useful. They degrade instead;
  // the degraded status is still never 'pending', so it can never be dispatched.
  describe('unknown-status handling per consumer', () => {
    const MD = `### scenario-01 — A (P2)
**Status:** 🤷 Unknown
**Steps:**
1. [ ] do
`
    it('throws by default — the dispatch path must reject loudly', () => {
      expect(() => parseTestProgress(MD)).toThrow(/scenario-01/)
      expect(() => parseTestProgress(MD, {})).toThrow(/scenario-01/)
    })

    it('degrades to "unknown" for read-only consumers instead of crashing', () => {
      const { scenarios } = parseTestProgress(MD, { onUnknownStatus: 'degrade' })
      expect(scenarios[0].status).toBe('unknown')
    })

    it('a degraded status is never pending — it can never be re-dispatched', () => {
      const { scenarios } = parseTestProgress(MD, { onUnknownStatus: 'degrade' })
      expect(scenarios[0].status).not.toBe('pending')
    })

    it('degrade mode leaves recognized statuses untouched', () => {
      const { scenarios } = parseTestProgress(`### scenario-01 — A (P2)
**Status:** ❌ Fail
**Steps:**
1. [ ] do
`, { onUnknownStatus: 'degrade' })
      expect(scenarios[0].status).toBe('fail')
    })
  })

  // Structural guard against writer/reader glyph drift. progressReconciler.mjs writes
  // these labels straight into test_progress.md; if this parser cannot read one back,
  // that status is silently lost on the next resume and the scenario is re-dispatched.
  // `🚫 Blocked` was written and unreadable for exactly that reason.
  it.each(Object.entries(STATUS_LABEL))(
    'round-trips progressReconciler\'s %s label (%s) back to its own status',
    (status, label) => {
      const { scenarios } = parseTestProgress(`### scenario-01 — A (P2)
**Status:** ${label}
**Steps:**
1. [ ] do
`)
      expect(scenarios[0].status).toBe(status)
    },
  )

  it('A3: v2 — an H2 heading terminates a unit block', () => {
    const md = `# Test Progress — X

<!-- coverage_contract_version: 2 -->

## Scenarios

### unit-a--Library-Report--authoring — Title
**Status:** ⏳ Pending
**Notes:** authored note

## Manual Execution

**Notes:** appended log noise
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].notes).toBe('authored note')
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

const FIXTURE = readFileSync(
  resolve(__dirname, '../fixtures/test_progress_BCFR-3695.md'),
  'utf8',
)

describe('parseTestProgress — BCFR-3695 fixture', () => {
  it('parses ≥ 50 scenarios from the real run', () => {
    const { scenarios } = parseTestProgress(FIXTURE)
    expect(scenarios.length).toBeGreaterThanOrEqual(50)
  })

  it('scenario-20 has its full step list (the original defect)', () => {
    const { scenarios } = parseTestProgress(FIXTURE)
    const s20 = scenarios.find(s => s.id === 'scenario-20')
    expect(s20).toBeTruthy()
    expect(s20.priority).toBe('P1')
    expect(s20.steps.length).toBeGreaterThanOrEqual(5)
  })

  it('reference-only scenarios are marked skipped with reason reference-only', () => {
    const { scenarios } = parseTestProgress(FIXTURE)
    const s01 = scenarios.find(s => s.id === 'scenario-01')
    expect(s01.status).toBe('skipped')
    expect(s01.skipped_reason).toBe('reference-only')
    expect(s01.steps).toEqual([])
  })

  it('status_summary returns plausible counts', () => {
    const { status_summary } = parseTestProgress(FIXTURE)
    expect(status_summary.total).toBeGreaterThanOrEqual(50)
    expect(status_summary.pending + status_summary.completed + status_summary.failed + status_summary.blocked + status_summary.skipped).toBe(status_summary.total)
  })

  it('status_summary has a skipped key separate from pending', () => {
    const { status_summary } = parseTestProgress(FIXTURE)
    expect(typeof status_summary.skipped).toBe('number')
    expect(status_summary.skipped).toBeGreaterThan(0)
    // reference-only scenarios must not inflate pending
    expect(status_summary.pending).toBeLessThan(status_summary.total)
  })

  it('status_summary counts degraded as failed (terminal non-passing)', () => {
    const md = `### scenario-01 — A (P1)
**Status:** ⚠️ Degraded
**Steps:**
1. [ ] step one

### scenario-02 — B (P1)
**Status:** ✅ Pass
**Steps:**
1. [x] step two
`
    const { status_summary } = parseTestProgress(md)
    expect(status_summary.failed).toBe(1)
    expect(status_summary.completed).toBe(1)
    expect(status_summary.pending).toBe(0)
    expect(status_summary.pending + status_summary.completed + status_summary.failed + status_summary.blocked + status_summary.skipped).toBe(status_summary.total)
  })
})

// ── Req 1 & 2: stable sid anchor parsing ────────────────────────────────────

describe('parseSidFromLine', () => {
  it('returns the sid from a valid <!-- sid: scenario-NNN --> comment', () => {
    expect(parseSidFromLine('<!-- sid: scenario-001 -->')).toBe('scenario-001')
  })

  it('returns null for a non-comment line', () => {
    expect(parseSidFromLine('### scenario-01 — Title (P1)')).toBeNull()
  })

  it('returns null for a comment with wrong content', () => {
    expect(parseSidFromLine('<!-- something else -->')).toBeNull()
  })

  it('is tolerant of extra whitespace inside the comment', () => {
    expect(parseSidFromLine('<!--  sid:  scenario-042  -->')).toBe('scenario-042')
  })
})

describe('parseTestProgress — sid anchor (Req 2)', () => {
  const WITH_SID = `## Scenarios

<!-- sid: scenario-001 -->
### scenario-001 — Login (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Navigate to URL

<!-- sid: scenario-002 -->
### scenario-002 — Logout (P2)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Click logout
`

  it('parses id from sid anchor when present (canonical source)', () => {
    const { scenarios } = parseTestProgress(WITH_SID)
    expect(scenarios).toHaveLength(2)
    expect(scenarios[0].id).toBe('scenario-001')
    expect(scenarios[1].id).toBe('scenario-002')
  })

  it('returns correct title and priority when sid anchor is present', () => {
    const { scenarios } = parseTestProgress(WITH_SID)
    expect(scenarios[0].title).toBe('Login')
    expect(scenarios[0].priority).toBe('P1')
  })

  it('backward compat: parses correctly WITHOUT sid anchor (legacy files)', () => {
    const NO_SID = `### scenario-01 — A (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] do something
`
    const { scenarios } = parseTestProgress(NO_SID)
    expect(scenarios).toHaveLength(1)
    expect(scenarios[0].id).toBe('scenario-01')
  })

  it('mixed: some scenarios with sid, some without — all parse correctly', () => {
    const MIXED = `### scenario-01 — Old (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] legacy step

<!-- sid: scenario-002 -->
### scenario-002 — New (P2)
**Status:** ⏳ Pending
**Steps:**
1. [ ] new step
`
    const { scenarios } = parseTestProgress(MIXED)
    expect(scenarios).toHaveLength(2)
    expect(scenarios[0].id).toBe('scenario-01')
    expect(scenarios[1].id).toBe('scenario-002')
  })

  it('sid anchor takes precedence — heading text drift does NOT change scenario id', () => {
    // The sid comment has scenario-042; the heading says scenario-001 (simulates drift)
    const DRIFTED = `<!-- sid: scenario-042 -->
### scenario-001 — Drifted Title (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] do something
`
    const { scenarios } = parseTestProgress(DRIFTED)
    expect(scenarios[0].id).toBe('scenario-042')
  })

  it('sid anchor must be immediately above the heading — a blank line clears it (falls back to heading id)', () => {
    // Documents current behavior: any non-header/non-sid line (here a blank line)
    // between the sid comment and the heading resets pendingSid, so the heading id wins.
    const GAPPED = `<!-- sid: scenario-042 -->

### scenario-001 — Title (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] do something
`
    const { scenarios } = parseTestProgress(GAPPED)
    expect(scenarios[0].id).toBe('scenario-001')
  })
})

// ── Task 4 — v2 section parsing (coverage-contract v2) ──────────────────────
//
// v2 activates ONLY when a `coverage_contract_version: 2` marker is present in
// the document — otherwise every existing test above (and the v1 branch that
// produces it) must stay byte-identical.

describe('parseTestProgress — v1 regression: byte-identical scenario shape after v2 support is added', () => {
  it('SINGLE fixture parses to the exact same scenario shape as before v2 existed (no checks/setup_steps leakage)', () => {
    const { scenarios } = parseTestProgress(SINGLE)
    expect(scenarios).toEqual([{
      id: 'scenario-01',
      title: 'Login',
      priority: 'P1',
      status: 'pending',
      uses: ['library.default + library.admin'],
      steps: [
        { action: 'Navigate to {library.default.url}', done: false },
        { action: 'Sign in as {library.admin.user}', done: false },
        { action: 'Verify dashboard loads', done: false },
      ],
      expected: 'User lands on dashboard.',
      notes: 'none',
    }])
    expect(Object.keys(scenarios[0])).not.toContain('checks')
    expect(Object.keys(scenarios[0])).not.toContain('setup_steps')
  })

  it('the real BCFR-3695 fixture (no coverage_contract_version marker) still parses ≥ 50 scenarios with no checks/setup_steps field', () => {
    const { scenarios } = parseTestProgress(FIXTURE)
    expect(scenarios.length).toBeGreaterThanOrEqual(50)
    for (const s of scenarios) {
      expect(s).not.toHaveProperty('checks')
      expect(s).not.toHaveProperty('setup_steps')
    }
  })
})

describe('parseTestProgress — v2 sections', () => {
  const V2_MD = `# Test Progress — BCIN-9999

<!-- coverage_contract_version: 2 -->

## Unsupported Execution Units

(none)

## Scenarios

<!-- unit: scenario-04--Library-Report--authoring -->
### scenario-04--Library-Report--authoring — Metric data type formatting (Library-Report/authoring)
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** QA-MetricType-Report
**Depends on:** (none)

**Setup:**
1. [ ] Navigate to QA-MetricType-Report and open it for authoring

**Checks:**
- [ ] \`aaa111check\` metric-data-type = Date (fixture: QA-MetricType-Report)
- [ ] \`bbb222check\` metric-data-type = String (fixture: QA-MetricType-Report)

<!-- unit: scenario-04--Library-Report--consumption -->
### scenario-04--Library-Report--consumption — Metric data type formatting (Library-Report/consumption)
**Status:** ⏳ Pending
**Coverage depth:** secondary
**Fixture:** QA-MetricType-Report
**Depends on:** scenario-04--Library-Report--authoring (requires_artifact)

**Setup:**
1. [ ] Open QA-MetricType-Report for consumption

**Checks:**
- [ ] \`ccc333check\` metric-data-type = Date (fixture: QA-MetricType-Report)
`

  it('detects the coverage_contract_version: 2 marker and parses unit sections keyed by execution_unit_id', () => {
    const { scenarios } = parseTestProgress(V2_MD)
    expect(scenarios).toHaveLength(2)
    expect(scenarios.map((s) => s.id)).toEqual([
      'scenario-04--Library-Report--authoring',
      'scenario-04--Library-Report--consumption',
    ])
  })

  it('parses scenario.checks as [{ check_id, status, done }], distinct from steps', () => {
    const { scenarios } = parseTestProgress(V2_MD)
    const authoring = scenarios.find((s) => s.id === 'scenario-04--Library-Report--authoring')
    expect(authoring.checks).toEqual([
      { check_id: 'aaa111check', status: 'pending', done: false },
      { check_id: 'bbb222check', status: 'pending', done: false },
    ])
  })

  it('parses scenario.setup_steps distinct from scenario.checks', () => {
    const { scenarios } = parseTestProgress(V2_MD)
    const authoring = scenarios.find((s) => s.id === 'scenario-04--Library-Report--authoring')
    expect(authoring.setup_steps).toEqual([
      { action: 'Navigate to QA-MetricType-Report and open it for authoring', done: false },
    ])
    expect(authoring.setup_steps).not.toEqual(authoring.checks)
  })

  it('does NOT pollute Uses with check lines when a Uses section precedes Checks', () => {
    const md = `# Test Progress — X

<!-- coverage_contract_version: 2 -->

## Scenarios

### scenario-01--Library-Report--authoring — Title (Library-Report/authoring)
**Status:** ⏳ Pending
**Uses:** QA-MetricType-Report
**Coverage depth:** master
**Fixture:** QA-MetricType-Report
**Depends on:** (none)

**Setup:**
1. [ ] do setup

**Checks:**
- [ ] \`checkid1\` metric-data-type = Date
- [ ] \`checkid2\` metric-data-type = String
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].uses).toEqual(['QA-MetricType-Report'])
    expect(scenarios[0].checks).toHaveLength(2)
    expect(scenarios[0].uses.join(' ')).not.toContain('checkid1')
    expect(scenarios[0].uses.join(' ')).not.toContain('checkid2')
  })

  it('ticked checks ([x]) parse as status pass / done true; others report their own state', () => {
    const md = `# Test Progress — X

<!-- coverage_contract_version: 2 -->

## Scenarios

### scenario-01--Library-Report--authoring — Title (Library-Report/authoring)
**Status:** ✅ Pass
**Coverage depth:** master
**Fixture:** F
**Depends on:** (none)

**Setup:**
1. [x] done setup

**Checks:**
- [x] \`checkA\` d = v1
- [!] \`checkB\` d = v2
- [~] \`checkC\` d = v3
- [ ] \`checkD\` d = v4
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0].checks).toEqual([
      { check_id: 'checkA', status: 'pass', done: true },
      { check_id: 'checkB', status: 'fail', done: false },
      { check_id: 'checkC', status: 'blocked', done: false },
      { check_id: 'checkD', status: 'pending', done: false },
    ])
  })

  it('captures coverage_depth, fixture, and depends_on as raw fields', () => {
    const { scenarios } = parseTestProgress(V2_MD)
    const consumption = scenarios.find((s) => s.id === 'scenario-04--Library-Report--consumption')
    expect(consumption.coverage_depth).toBe('secondary')
    expect(consumption.fixture).toBe('QA-MetricType-Report')
    expect(consumption.depends_on).toBe('scenario-04--Library-Report--authoring (requires_artifact)')
  })

  it('a v1 document with NO coverage_contract_version marker never runs the v2 branch, even if it happens to contain the literal substring "Checks:" in prose', () => {
    const md = `### scenario-01 — Title (P1)
**Status:** ⏳ Pending
**Uses:** something
**Steps:**
1. [ ] Review the **Checks:** tab in the admin console
`
    const { scenarios } = parseTestProgress(md)
    expect(scenarios[0]).not.toHaveProperty('checks')
    expect(scenarios[0].steps[0].action).toContain('Checks:')
  })
})
